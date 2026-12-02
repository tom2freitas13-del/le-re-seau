import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { interestsFor } from '@/lib/minors';
import { cn } from '@/lib/utils';

/** First name known from the sign-up (Google gives a full name). */
function firstNameOf(metadata: Record<string, unknown> | undefined): string {
  const full = [metadata?.given_name, metadata?.full_name, metadata?.name].find(v => typeof v === 'string' && v.trim());
  return typeof full === 'string' ? full.trim().split(/\s+/)[0].slice(0, 50) : '';
}

/**
 * Onboarding step: just a first name and what the member likes, enough to be
 * found and suggested. Photo, bio and the rest can wait (/profile).
 */
export default function QuickProfileStep({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [age, setAge] = useState<number | null>(null);
  const [interests, setInterests] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    supabase.from('profiles').select('name, interests, age').eq('user_id', user.id).single()
      .then(({ data }) => {
        if (cancelled) return;
        setName(data?.name?.trim() || firstNameOf(user.user_metadata));
        setInterests(data?.interests ?? []);
        setAge(data?.age ?? null);
        setLoaded(true);
      });
    return () => { cancelled = true; };
  }, [user]);

  const toggle = (value: string) =>
    setInterests(prev => (prev.includes(value) ? prev.filter(i => i !== value) : [...prev, value]));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || saving) return;
    const clean = name.trim();
    if (!clean) { setError(t('quickProfile.nameRequired')); return; }
    setSaving(true);
    const { error: saveError } = await supabase.from('profiles').update({ name: clean, interests }).eq('user_id', user.id);
    setSaving(false);
    if (saveError) { toast.error(t('profile.saveError')); return; }
    onDone();
  };

  if (!loaded) return null;

  return (
    <form onSubmit={save} noValidate aria-labelledby="quick-profile-title" className="card-premium p-5 space-y-4" style={{ fontFamily: 'Jost, sans-serif' }}>
      <h2 id="quick-profile-title" className="font-display text-lg font-semibold">{t('quickProfile.title')}</h2>

      <div>
        <label htmlFor="quick-profile-name" className="block text-sm font-medium">{t('quickProfile.nameLabel')}</label>
        <input id="quick-profile-name" type="text" autoComplete="given-name" maxLength={50} value={name}
          onChange={e => { setName(e.target.value); setError(''); }}
          aria-invalid={!!error} aria-describedby={error ? 'quick-profile-error' : undefined}
          className="mt-1.5 w-full rounded-xl border border-border bg-background px-4 py-3 text-base outline-none focus:ring-2 focus:ring-primary/30" />
        {error && <p id="quick-profile-error" role="alert" className="mt-1.5 text-sm text-destructive">{error}</p>}
      </div>

      <fieldset>
        <legend className="text-sm font-medium">{t('quickProfile.interestsLabel')}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {interestsFor(age).map(opt => (
            <button key={opt.value} type="button" onClick={() => toggle(opt.value)} aria-pressed={interests.includes(opt.value)}
              className={cn(
                'rounded-full border px-4 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                interests.includes(opt.value) ? 'border-primary bg-ocean-light text-primary' : 'border-border bg-background hover:bg-secondary',
              )}>
              <span aria-hidden="true">{opt.emoji}</span> {t(`interestOptions.${opt.value}`)}
            </button>
          ))}
        </div>
      </fieldset>

      <button type="submit" disabled={saving} className="btn-ocean w-full py-3.5 text-base font-semibold disabled:opacity-60">
        {t('quickProfile.submit')}
      </button>
    </form>
  );
}
