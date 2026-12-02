import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ShieldAlert } from 'lucide-react';
import { activeFactor } from '@/lib/mfa';

/** Asks staff without an authenticator app to set one up (top of /admin). */
export default function TwoFactorReminder() {
  const { t } = useTranslation();
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    activeFactor().then(f => { if (!cancelled) setMissing(!f); });
    return () => { cancelled = true; };
  }, []);

  if (!missing) return null;
  return (
    <section aria-labelledby="two-factor-reminder" className="mb-6 rounded-2xl border border-destructive/30 bg-destructive/5 p-4" style={{ fontFamily: 'Jost, sans-serif' }}>
      <h2 id="two-factor-reminder" className="flex items-center gap-2 text-base font-semibold">
        <ShieldAlert className="h-5 w-5 text-destructive flex-shrink-0" aria-hidden="true" /> {t('twoFactor.adminTitle')}
      </h2>
      <p className="mt-1.5 text-sm leading-relaxed text-foreground/85">{t('twoFactor.adminBody')}</p>
      <Link to="/settings#two-factor" className="btn-ocean mt-3 inline-flex min-h-10 items-center px-4 text-sm font-semibold">{t('twoFactor.adminCta')}</Link>
    </section>
  );
}
