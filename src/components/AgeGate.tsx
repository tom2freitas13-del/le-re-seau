import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { MAX_AGE, MIN_AGE } from '@/lib/constants';

/**
 * Full-screen step for members who never declared their age: it is needed to
 * protect minors (minor_protection) and for the minimum age of activities.
 */
export default function AgeGate() {
  const { t } = useTranslation();
  const { user, ageSaved, signOut } = useAuth();
  const [age, setAge] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || saving) return;
    const value = parseInt(age, 10);
    if (Number.isNaN(value)) { setError(t('ageGate.required')); return; }
    if (value < MIN_AGE) { setError(t('ageGate.tooYoung', { min: MIN_AGE })); return; }
    if (value > MAX_AGE) { setError(t('profile.ageMaxError', { max: MAX_AGE })); return; }

    setSaving(true);
    const { error: saveError } = await supabase.from('profiles').update({ age: value }).eq('user_id', user.id);
    setSaving(false);
    if (saveError) { toast.error(t('profile.saveError')); return; }
    ageSaved(value);
  };

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-6 py-10" style={{ fontFamily: 'Jost, sans-serif' }}>
      <form onSubmit={submit} noValidate className="w-full max-w-sm">
        <h1 className="font-display text-4xl font-semibold">{t('ageGate.title')}</h1>
        <p className="mt-3 text-base leading-relaxed text-foreground/85">{t('ageGate.why')}</p>

        <label htmlFor="age-gate-input" className="mt-6 block text-sm font-medium">{t('ageGate.label')}</label>
        <input
          id="age-gate-input"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={age}
          onChange={e => { setAge(e.target.value.replace(/[^0-9]/g, '').slice(0, 3)); setError(''); }}
          aria-invalid={!!error}
          aria-describedby={error ? 'age-gate-error' : 'age-gate-hint'}
          className="mt-1.5 w-full rounded-xl border border-border bg-background px-4 py-3 text-lg outline-none focus:ring-2 focus:ring-primary/30"
        />
        {error
          ? <p id="age-gate-error" role="alert" className="mt-1.5 text-sm text-destructive">{error}</p>
          : <p id="age-gate-hint" className="mt-1.5 text-sm text-foreground/75">{t('ageGate.hint')}</p>}

        <button type="submit" disabled={saving} className="btn-ocean mt-6 w-full py-3.5 text-base font-semibold disabled:opacity-60">
          {t('ageGate.continue')}
        </button>
      </form>

      <div className="mt-8 flex w-full max-w-sm flex-wrap gap-x-5 gap-y-1 text-sm">
        <button type="button" onClick={() => signOut()} className="min-h-10 text-primary hover:underline">{t('ageGate.signOut')}</button>
        <Link to="/settings" className="inline-flex min-h-10 items-center text-primary hover:underline">{t('ageGate.deleteAccount')}</Link>
        <Link to="/privacy" className="inline-flex min-h-10 items-center text-primary hover:underline">{t('home.footerPrivacy')}</Link>
      </div>
    </main>
  );
}
