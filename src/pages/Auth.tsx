import { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { useTranslation, Trans } from 'react-i18next';
import { useAuth } from '@/lib/auth-context';
import { Eye, EyeOff, Waves } from 'lucide-react';
import { getStoredReferralCode, clearStoredReferralCode } from '@/lib/referral';
import { consumePostAuthRedirect } from '@/lib/postAuthRedirect';
import { translateAuthError } from '@/lib/authErrors';
import ConfirmEmailPanel from '@/components/ConfirmEmailPanel';

// Fond en dégradé CSS plutôt qu'une photo stock — fiable à 100%, pas de risque
// d'afficher une image qui ne correspond pas à son contexte.

type AuthMode = 'login' | 'signup' | 'forgot';

export default function Auth() {
  const { t } = useTranslation();
  const [mode, setMode] = useState<AuthMode>(() =>
    new URLSearchParams(window.location.search).get('mode') === 'signup' ? 'signup' : 'login');
  const isLogin = mode === 'login';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  // Fait clignoter le bouton « S'inscrire » quand on tente de se connecter
  // avec un email qui n'a pas de compte.
  const [signupBlink, setSignupBlink] = useState(false);
  // Address waiting for its confirmation link (after signing up, or signing in too early).
  const [confirmFor, setConfirmFor] = useState<string | null>(null);
  const navigate = useNavigate();
  const { user } = useAuth();

  // Un compte créé il y a moins de 10 minutes = nouvel inscrit (couvre aussi
  // les arrivées Google OAuth et les retours de confirmation d'email, qui
  // passent par cet effet et non par handleSubmit) → écran de bienvenue.
  useEffect(() => {
    if (!user) return;
    const isNewAccount = Date.now() - new Date(user.created_at).getTime() < 10 * 60 * 1000;
    navigate(consumePostAuthRedirect(isNewAccount ? '/welcome' : '/profile'));
  }, [user, navigate]);

  // BUG FIX (#1) : Quand l'utilisateur clique "Deny" sur le consentement Google,
  // Supabase redirige vers cette page avec un paramètre d'erreur dans l'URL
  // (soit en query string, soit dans le hash). Sans ce code, l'appli plantait
  // car elle essayait de traiter une session inexistante.
  useEffect(() => {
    const search = new URLSearchParams(window.location.search);
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const error = search.get('error') || hash.get('error');
    const errorDescription = search.get('error_description') || hash.get('error_description');

    if (error) {
      if (error === 'access_denied') {
        toast.error(t('auth.googleCancelled'));
      } else {
        toast.error(errorDescription || t('auth.oauthGenericError'));
      }
      // On nettoie l'URL pour ne pas re-déclencher le message au refresh
      window.history.replaceState({}, document.title, '/auth');
    }
  }, [t]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === 'signup' && !acceptedTerms) {
      toast.error(t('auth.acceptTermsError'));
      return;
    }
    setLoading(true);
    try {
      if (mode === 'forgot') {
        // Supabase répond succès même si l'email n'existe pas (anti-énumération),
        // le message reste donc volontairement neutre.
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        toast.success(t('auth.resetEmailSent'));
        setMode('login');
      } else if (mode === 'login') {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          // Supabase renvoie la même erreur pour "mauvais mot de passe" et
          // "compte inexistant" (anti-énumération) — on distingue les deux
          // via la fonction SQL email_exists pour guider clairement.
          if (error.message.toLowerCase().includes('invalid login credentials')) {
            const { data: exists } = await supabase.rpc('email_exists', { check_email: email });
            if (exists === false) {
              toast.error(t('auth.noAccountForEmail'));
              setSignupBlink(true);
              setTimeout(() => setSignupBlink(false), 6000);
            } else {
              toast.error(t('auth.wrongPassword'));
            }
            return;
          }
          if (error.message.toLowerCase().includes('email not confirmed')) {
            toast.error(t('auth.emailNotConfirmed'));
            setConfirmFor(email);
            return;
          }
          throw error;
        }
        toast.success(t('auth.loginSuccess'));
        // Première connexion d'un compte tout juste créé (ex: retour après
        // la confirmation d'email) → écran de bienvenue plutôt que /social.
        const isNewAccount = data.user && Date.now() - new Date(data.user.created_at).getTime() < 10 * 60 * 1000;
        navigate(consumePostAuthRedirect(isNewAccount ? '/welcome' : '/social'));
      } else {
        const referredBy = getStoredReferralCode();
        const { data, error } = await supabase.auth.signUp({
          email, password,
          // Le lien de confirmation d'email doit atterrir sur l'écran de
          // bienvenue — vers la racine, un nouvel inscrit arrivait sur la
          // page d'accueil sans jamais voir /welcome.
          options: { emailRedirectTo: `${window.location.origin}/welcome`, data: referredBy ? { referred_by: referredBy } : undefined },
        });
        if (error) throw error;
        // BUG FIX : avec la confirmation d'email activée, Supabase ne renvoie
        // pas d'erreur pour un email déjà inscrit (anti-énumération) — il
        // renvoie un faux utilisateur SANS identities. Avant ce check, l'appli
        // affichait "inscription réussie" et personne ne recevait jamais de mail.
        if (data.user && data.user.identities?.length === 0) {
          toast.error(t('auth.accountExists'));
          setMode('login');
          return;
        }
        clearStoredReferralCode();
        if (data.session) {
          // Confirmation d'email désactivée : session immédiate, on entre.
          toast.success(t('auth.signupSuccess'));
          navigate(consumePostAuthRedirect('/welcome'));
        } else {
          // Confirmation d'email activée : pas de session tant que le lien
          // reçu par mail n'est pas cliqué — on l'explique au lieu de
          // rediriger vers une page qui renverrait ici, avec de quoi le renvoyer.
          setMode('login');
          setConfirmFor(email);
        }
      }
    } catch (error) {
      // Toujours un message en français — les messages bruts de Supabase
      // sont en anglais. Le détail reste en console pour le débogage.
      console.error('Auth error:', error);
      toast.error(translateAuthError(t, error));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setGoogleLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin + '/auth' },
      });
      // Si error est défini ici, c'est un problème de configuration (avant la redirection).
      // Le refus de l'utilisateur ("Deny") est géré plus tard par le useEffect ci-dessus,
      // au retour sur cette page.
      if (error) {
        toast.error(t('auth.googleError'));
        setGoogleLoading(false);
      }
      // Si pas d'erreur, le navigateur est redirigé vers Google — pas besoin de faire autre chose ici.
    } catch {
      toast.error(t('auth.googleError'));
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col relative overflow-hidden"
      style={{ background: 'linear-gradient(160deg, hsl(196 55% 28%) 0%, hsl(199 60% 18%) 55%, hsl(200 65% 12%) 100%)' }}>
      {/* Photo locale : public/images/auth-bg.jpg — disparaît proprement si absente */}
      <picture>
        <source type="image/avif" sizes="100vw"
          srcSet="/images/auth-bg-800.avif 800w, /images/auth-bg-1280.avif 1280w, /images/auth-bg-1920.avif 1920w" />
        <source type="image/webp" sizes="100vw"
          srcSet="/images/auth-bg-800.webp 800w, /images/auth-bg-1280.webp 1280w, /images/auth-bg-1920.webp 1920w" />
        <img
          src="/images/auth-bg.jpg"
          srcSet="/images/auth-bg-800.jpg 800w, /images/auth-bg-1280.jpg 1280w, /images/auth-bg-1920.jpg 1920w"
          sizes="100vw"
          width={1920}
          height={1280}
          alt=""
          {...{ fetchpriority: 'high' }}
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover"
          onError={(e) => { e.currentTarget.style.display = 'none'; }}
        />
      </picture>
      <div className="absolute inset-0" style={{ background: 'linear-gradient(to bottom, rgba(10,30,42,0.3), rgba(10,30,42,0.6))' }} />

      <div className="relative flex flex-col items-center justify-center min-h-screen px-5">
        {/* Logo */}
        <div className="text-center mb-8 animate-fade-up">
          <div className="flex items-center justify-center gap-2 mb-2">
            <Waves className="h-6 w-6 text-sky-300" />
          </div>
          <h1 className="font-display text-5xl font-bold text-white mb-1" style={{ letterSpacing: '-0.03em', textShadow: '0 2px 20px rgba(0,0,0,0.3)' }}>
            Le Ré-seau
          </h1>
          <p className="text-white/70 text-sm" style={{ fontFamily: 'Jost, sans-serif' }}>
            {mode === 'forgot' ? t('auth.forgotSubtitle') : isLogin ? t('auth.welcomeBack') : t('auth.joinCommunity')}
          </p>
        </div>

        {/* Card */}
        <div className="w-full max-w-sm glass rounded-3xl p-6 shadow-2xl animate-fade-up anim-d1">
          {confirmFor ? (
            <ConfirmEmailPanel email={confirmFor} onBack={() => { setConfirmFor(null); setMode('login'); }} />
          ) : (
          <>
          {/* Google — sans objet pour la réinitialisation de mot de passe */}
          {mode !== 'forgot' && (
          <>
          <button onClick={handleGoogle} disabled={googleLoading}
            className="w-full flex items-center justify-center gap-3 rounded-full border border-border/60 bg-white py-3.5 text-sm font-medium text-foreground hover:shadow-md transition-all mb-5 disabled:opacity-60"
            style={{ fontFamily: 'Jost, sans-serif' }}>
            <svg className="w-4 h-4" viewBox="0 0 24 24">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
            </svg>
            {googleLoading ? t('auth.redirecting') : t('auth.continueWithGoogle')}
          </button>

          <div className="flex items-center gap-3 mb-5">
            <div className="flex-1 h-px bg-border/60" />
            <span className="text-xs text-muted-foreground" style={{ fontFamily: 'Jost, sans-serif' }}>{t('common.or')}</span>
            <div className="flex-1 h-px bg-border/60" />
          </div>
          </>
          )}

          {mode === 'forgot' && (
            <p className="text-sm text-muted-foreground mb-4" style={{ fontFamily: 'Jost, sans-serif', lineHeight: 1.6 }}>
              {t('auth.forgotDesc')}
            </p>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            <input type="email" placeholder={t('auth.email')} aria-label={t('auth.email')} autoComplete="email" value={email}
              onChange={e => setEmail(e.target.value)} required
              className="w-full px-4 py-3.5 rounded-xl border border-border/60 bg-white/80 text-sm outline-none focus:ring-2 focus:ring-primary/30"
              style={{ fontFamily: 'Jost, sans-serif' }} />
            {mode !== 'forgot' && (
            <div className="relative">
              <input type={showPwd ? 'text' : 'password'} placeholder={t('auth.password')} aria-label={t('auth.password')} value={password}
                autoComplete={isLogin ? 'current-password' : 'new-password'}
                onChange={e => setPassword(e.target.value)} required minLength={8}
                className="w-full px-4 py-3.5 rounded-xl border border-border/60 bg-white/80 text-sm outline-none focus:ring-2 focus:ring-primary/30 pr-10"
                style={{ fontFamily: 'Jost, sans-serif' }} />
              <button type="button" onClick={() => setShowPwd(!showPwd)} aria-label={t(showPwd ? 'auth.hidePassword' : 'auth.showPassword')} aria-pressed={showPwd}
                className="absolute right-1 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center text-muted-foreground hover:text-foreground">
                {showPwd ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
            )}
            {isLogin && (
              <div className="text-right">
                <button type="button" onClick={() => setMode('forgot')}
                  className="text-xs text-primary hover:underline"
                  style={{ fontFamily: 'Jost, sans-serif' }}>
                  {t('auth.forgotPassword')}
                </button>
              </div>
            )}
            {mode === 'signup' && (
              <p className="text-xs text-muted-foreground -mt-1 px-1" style={{ fontFamily: 'Jost, sans-serif' }}>
                {t('auth.minPassword')}
              </p>
            )}
            {mode === 'signup' && (
              <label className="flex items-start gap-2 text-xs text-muted-foreground" style={{ fontFamily: 'Jost, sans-serif' }}>
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={e => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5"
                  required
                />
                <span>
                  <Trans i18nKey="auth.consent"
                    components={{
                      terms: <Link to="/terms" target="_blank" className="text-primary underline" />,
                      privacy: <Link to="/privacy" target="_blank" className="text-primary underline" />,
                    }} />
                </span>
              </label>
            )}
            <button type="submit" disabled={loading} className="btn-ocean w-full py-4 text-base font-semibold disabled:opacity-60">
              {loading ? '...' : mode === 'forgot' ? t('auth.sendResetLink') : isLogin ? t('auth.login') : t('auth.signup')}
            </button>
          </form>

          {mode === 'forgot' ? (
            <button onClick={() => setMode('login')}
              className="mt-4 w-full text-center text-sm text-muted-foreground hover:text-foreground transition-colors"
              style={{ fontFamily: 'Jost, sans-serif' }}>
              {t('auth.backToLogin')}
            </button>
          ) : (
            <button onClick={() => { setSignupBlink(false); setMode(isLogin ? 'signup' : 'login'); }}
              className="mt-4 w-full text-center text-sm text-muted-foreground hover:text-foreground transition-colors"
              style={{ fontFamily: 'Jost, sans-serif' }}>
              {isLogin ? t('auth.noAccount') : t('auth.hasAccount')}
              <span className={signupBlink
                ? 'inline-block rounded-full bg-primary px-3 py-1 text-white font-semibold animate-pulse [animation-duration:0.9s]'
                : 'text-primary font-medium'}>
                {isLogin ? t('auth.signup') : t('auth.login')}
              </span>
            </button>
          )}
          </>
          )}
        </div>
      </div>
    </div>
  );
}
