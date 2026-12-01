import { useAuth } from '@/lib/auth-context';
import { ShieldAlert, LogOut } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import ModerationDecisions from '@/components/ModerationDecisions';

/**
 * Écran affiché en plein écran quand le compte connecté a été banni
 * par la modération. Bloque l'accès au reste de l'application, mais dit
 * pourquoi et permet de contester.
 */
export default function BannedScreen() {
  const { t } = useTranslation();
  const { signOut } = useAuth();
  const navigate = useNavigate();

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center bg-background px-6 py-12 text-center">
      <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-destructive/10">
        <ShieldAlert className="h-8 w-8 text-destructive" strokeWidth={1.5} aria-hidden="true" />
      </div>
      <h1 className="mb-3 font-display text-2xl font-semibold">{t('moderation.bannedTitle')}</h1>
      <p className="mb-6 text-sm text-muted-foreground" style={{ fontFamily: 'Jost, sans-serif', lineHeight: 1.6 }}>
        {t('moderation.bannedBody')}
      </p>
      <div className="mb-6 w-full"><ModerationDecisions onlyActiveSuspension /></div>
      <p className="mb-8 text-sm text-muted-foreground" style={{ fontFamily: 'Jost, sans-serif' }}>
        <Link to="/legal-notice" className="text-primary underline">{t('moderation.bannedContact')}</Link>
      </p>
      <button
        onClick={async () => { await signOut(); navigate('/'); }}
        className="btn-ghost flex items-center gap-2">
        <LogOut className="h-4 w-4" aria-hidden="true" /> {t('moderation.signOut')}
      </button>
    </main>
  );
}
