import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { activeFactor, checkCode, cleanCode } from '@/lib/mfa';

/**
 * Full-screen step after the password, for accounts with an authenticator app:
 * without it, staff powers stay closed (see migration staff_two_factor).
 */
export default function SecondStepScreen() {
  const { t } = useTranslation();
  const { signOut, refreshSecondStep } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (checking) return;
    if (code.length !== 6) { setError(t('twoFactor.codeLength')); return; }
    setChecking(true);
    const factor = await activeFactor();
    const failure = factor ? await checkCode(factor.id, code) : 'no factor';
    setChecking(false);
    if (failure) { setError(t('twoFactor.wrongCode')); setCode(''); return; }
    refreshSecondStep();
  };

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-6 py-10" style={{ fontFamily: 'Jost, sans-serif' }}>
      <form onSubmit={submit} noValidate className="w-full max-w-sm">
        <ShieldCheck className="h-10 w-10 text-primary" aria-hidden="true" />
        <h1 className="mt-4 font-display text-4xl font-semibold">{t('twoFactor.stepTitle')}</h1>
        <p className="mt-3 text-base leading-relaxed text-foreground/85">{t('twoFactor.stepWhy')}</p>

        <label htmlFor="second-step-code" className="mt-6 block text-sm font-medium">{t('twoFactor.codeLabel')}</label>
        <input
          id="second-step-code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          value={code}
          onChange={e => { setCode(cleanCode(e.target.value)); setError(''); }}
          aria-invalid={!!error}
          aria-describedby={error ? 'second-step-error' : undefined}
          className="mt-1.5 w-full rounded-xl border border-border bg-background px-4 py-3 text-2xl tracking-[0.3em] outline-none focus:ring-2 focus:ring-primary/30"
        />
        {error && <p id="second-step-error" role="alert" className="mt-1.5 text-sm text-destructive">{error}</p>}

        <button type="submit" disabled={checking} className="btn-ocean mt-6 w-full py-3.5 text-base font-semibold disabled:opacity-60">
          {checking ? t('twoFactor.checking') : t('twoFactor.submit')}
        </button>
      </form>

      <div className="mt-8 w-full max-w-sm text-sm">
        <p className="text-foreground/75">{t('twoFactor.lostPhone')}</p>
        <button type="button" onClick={() => signOut()} className="mt-2 min-h-10 text-primary hover:underline">{t('twoFactor.signOut')}</button>
      </div>
    </main>
  );
}
