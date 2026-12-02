import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CalendarRange } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { localDateKey } from '@/lib/dates';

// Same limit as the database (member_stays_valid).
const MAX_DAYS = 366;
const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

/** Profile section: dates of the next stay (holidays, second home). Seen by nobody else. */
export default function StayCard() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    supabase.from('member_stays').select('stay_from, stay_to').eq('user_id', user.id).maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        if (data) { setFrom(data.stay_from); setTo(data.stay_to); setSaved(true); }
        setLoaded(true);
      });
    return () => { cancelled = true; };
  }, [user]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || busy) return;
    if (!from || !to) { setError(t('stay.datesRequired')); return; }
    if (to < from) { setError(t('stay.orderError')); return; }
    if (daysBetween(from, to) > MAX_DAYS) { setError(t('stay.tooLong')); return; }
    setBusy(true);
    const { error: saveError } = await supabase.from('member_stays').upsert({ user_id: user.id, stay_from: from, stay_to: to });
    setBusy(false);
    if (saveError) { toast.error(t('profile.saveError')); return; }
    setSaved(true);
    toast.success(t('stay.saved'));
  };

  const remove = async () => {
    if (!user || busy) return;
    setBusy(true);
    const { error: removeError } = await supabase.from('member_stays').delete().eq('user_id', user.id);
    setBusy(false);
    if (removeError) { toast.error(t('profile.saveError')); return; }
    setFrom(''); setTo(''); setSaved(false); setError('');
  };

  if (!loaded) return null;
  const today = localDateKey();
  const input = 'mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-3 text-base outline-none focus:ring-2 focus:ring-primary/30';

  return (
    <form onSubmit={save} noValidate aria-labelledby="stay-title" className="card-premium p-5" style={{ fontFamily: 'Jost, sans-serif' }}>
      <h3 id="stay-title" className="font-display text-xl font-semibold mb-1 flex items-center gap-2">
        <CalendarRange className="h-5 w-5 text-primary" strokeWidth={1.5} aria-hidden="true" /> {t('stay.title')}
      </h3>
      <p className="text-sm text-muted-foreground leading-relaxed mb-4">{t('stay.why')}</p>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="stay-from" className="block text-sm font-medium">{t('stay.from')}</label>
          <input id="stay-from" type="date" min={today} value={from} onChange={e => { setFrom(e.target.value); setError(''); }} className={input} />
        </div>
        <div>
          <label htmlFor="stay-to" className="block text-sm font-medium">{t('stay.to')}</label>
          <input id="stay-to" type="date" min={from || today} value={to} onChange={e => { setTo(e.target.value); setError(''); }}
            aria-invalid={!!error} aria-describedby={error ? 'stay-error' : undefined} className={input} />
        </div>
      </div>
      {error && <p id="stay-error" role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
      <div className="mt-4 flex gap-2">
        <button type="submit" disabled={busy} className="btn-ocean flex-1 py-3 text-sm font-semibold disabled:opacity-60">{t('stay.save')}</button>
        {saved && <button type="button" onClick={remove} disabled={busy} className="btn-ghost px-4 py-3 text-sm disabled:opacity-60">{t('stay.remove')}</button>}
      </div>
    </form>
  );
}
