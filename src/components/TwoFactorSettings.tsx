import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ShieldCheck } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { activeFactor, checkCode, cleanCode, type Factor } from '@/lib/mfa';

interface Setup { factorId: string; qr: string; secret: string }

/** Settings section: set up, or turn off, the authenticator app. */
export default function TwoFactorSettings() {
  const { t } = useTranslation();
  const { refreshSecondStep } = useAuth();
  const [factor, setFactor] = useState<Factor | null | undefined>(undefined);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { activeFactor().then(setFactor); }, []);

  // Reached from the reminder of /admin: /settings#two-factor
  useEffect(() => {
    if (factor !== undefined && window.location.hash === '#two-factor') document.getElementById('two-factor')?.scrollIntoView({ block: 'start' });
  }, [factor]);

  const start = async () => {
    setBusy(true);
    // An unfinished setup left earlier would get in the way.
    const { data } = await supabase.auth.mfa.listFactors();
    for (const f of data?.all ?? []) {
      if (f.status !== 'verified') await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
    const { data: enrolled, error: enrollError } = await supabase.auth.mfa.enroll({ factorType: 'totp' });
    setBusy(false);
    if (enrollError || !enrolled) { toast.error(t('twoFactor.setupError')); return; }
    setSetup({ factorId: enrolled.id, qr: enrolled.totp.qr_code, secret: enrolled.totp.secret });
  };

  const cancel = async () => {
    if (setup) await supabase.auth.mfa.unenroll({ factorId: setup.factorId });
    setSetup(null); setCode(''); setError('');
  };

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!setup || busy) return;
    if (code.length !== 6) { setError(t('twoFactor.codeLength')); return; }
    setBusy(true);
    const failure = await checkCode(setup.factorId, code);
    setBusy(false);
    if (failure) { setError(t('twoFactor.wrongCode')); setCode(''); return; }
    setSetup(null); setCode('');
    setFactor(await activeFactor());
    refreshSecondStep();
    toast.success(t('twoFactor.enabled'));
  };

  const turnOff = async () => {
    if (!factor || !window.confirm(t('twoFactor.turnOffConfirm'))) return;
    setBusy(true);
    const { error: unenrollError } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
    setBusy(false);
    if (unenrollError) { toast.error(t('twoFactor.turnOffError')); return; }
    setFactor(null);
    refreshSecondStep();
  };

  if (factor === undefined) return null;

  return (
    <div id="two-factor" className="card-premium p-5" style={{ fontFamily: 'Jost, sans-serif' }}>
      <h3 className="font-display text-xl font-semibold mb-3">{t('twoFactor.title')}</h3>

      {factor ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary flex-shrink-0" aria-hidden="true" /> {t('twoFactor.active')}
          </p>
          <button type="button" onClick={turnOff} disabled={busy} className="btn-ghost py-2 px-3 text-sm disabled:opacity-50">
            {t('twoFactor.turnOff')}
          </button>
        </div>
      ) : setup ? (
        <form onSubmit={confirm} noValidate className="space-y-4">
          <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-foreground/85">
            <li>{t('twoFactor.stepInstall')}</li>
            <li>{t('twoFactor.stepScan')}</li>
            <li>{t('twoFactor.stepCode')}</li>
          </ol>
          <img src={setup.qr} alt={t('twoFactor.qrAlt')} width={184} height={184} className="mx-auto rounded-xl bg-white p-2" />
          <div className="text-sm">
            <p className="text-foreground/75">{t('twoFactor.secretLabel')}</p>
            <p className="mt-1 break-all rounded-lg bg-secondary px-3 py-2 font-mono text-sm select-all">{setup.secret}</p>
          </div>
          <div>
            <label htmlFor="two-factor-code" className="block text-sm font-medium">{t('twoFactor.codeLabel')}</label>
            <input
              id="two-factor-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              value={code}
              onChange={e => { setCode(cleanCode(e.target.value)); setError(''); }}
              aria-invalid={!!error}
              aria-describedby={error ? 'two-factor-error' : undefined}
              className="mt-1.5 w-full rounded-xl border border-border bg-background px-4 py-3 text-xl tracking-[0.3em] outline-none focus:ring-2 focus:ring-primary/30"
            />
            {error && <p id="two-factor-error" role="alert" className="mt-1.5 text-sm text-destructive">{error}</p>}
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="btn-ocean flex-1 py-3 text-sm font-semibold disabled:opacity-60">{t('twoFactor.confirm')}</button>
            <button type="button" onClick={cancel} className="btn-ghost px-4 py-3 text-sm">{t('twoFactor.cancel')}</button>
          </div>
        </form>
      ) : (
        <>
          <p className="text-sm leading-relaxed text-foreground/85">{t('twoFactor.why')}</p>
          <button type="button" onClick={start} disabled={busy} className="btn-ocean mt-4 w-full py-3 text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-60">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" /> {t('twoFactor.turnOn')}
          </button>
        </>
      )}
    </div>
  );
}
