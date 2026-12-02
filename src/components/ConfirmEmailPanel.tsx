import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MailCheck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { translateAuthError } from '@/lib/authErrors';

// Supabase accepts one confirmation email a minute per address.
const WAIT_SECONDS = 60;

/** After signing up, or signing in before confirming: where the email went, and sending it again. */
export default function ConfirmEmailPanel({ email, onBack }: { email: string; onBack: () => void }) {
  const { t } = useTranslation();
  const [until, setUntil] = useState(0);
  const [wait, setWait] = useState(0);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  // From a deadline: right even when the phone puts the page to sleep.
  useEffect(() => {
    const tick = () => setWait(Math.max(0, Math.ceil((until - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [until]);

  const resend = async () => {
    setSending(true); setError(''); setSent(false);
    const { error: resendError } = await supabase.auth.resend({
      type: 'signup', email, options: { emailRedirectTo: `${window.location.origin}/welcome` },
    });
    setSending(false);
    if (resendError) { setError(translateAuthError(t, resendError)); return; }
    setSent(true);
    setUntil(Date.now() + WAIT_SECONDS * 1000);
  };

  return (
    <div className="text-center" style={{ fontFamily: 'Jost, sans-serif' }}>
      <MailCheck className="mx-auto h-10 w-10 text-primary" strokeWidth={1.5} aria-hidden="true" />
      <h2 className="mt-3 font-display text-2xl font-semibold">{t('confirmEmail.title')}</h2>
      <p className="mt-2 text-sm leading-relaxed text-foreground/85">
        {t('confirmEmail.sentTo')} <strong className="break-all">{email}</strong>
      </p>
      <p className="mt-2 text-sm leading-relaxed text-foreground/75">{t('confirmEmail.hint')}</p>

      <div aria-live="polite" className="min-h-6">
        {sent && <p className="mt-3 text-sm text-pine">{t('confirmEmail.resent')}</p>}
        {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      </div>

      <button type="button" onClick={resend} disabled={sending || wait > 0}
        className="btn-ghost mt-3 w-full py-3 text-sm font-medium disabled:opacity-60">
        {wait > 0 ? t('confirmEmail.resendIn', { seconds: wait }) : t('confirmEmail.resend')}
      </button>
      <button type="button" onClick={onBack} className="btn-ocean mt-2 w-full py-3.5 text-base font-semibold">
        {t('confirmEmail.done')}
      </button>
    </div>
  );
}
