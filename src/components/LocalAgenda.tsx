import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CalendarDays, ExternalLink, Plus, Trash2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { localDateKey } from '@/lib/dates';

interface LocalEvent {
  id: string; title: string; description: string | null; starts_on: string; ends_on: string | null;
  time_text: string | null; place: string | null; url: string | null;
}

const SHOWN = 12;
const EMPTY = { title: '', starts_on: '', ends_on: '', time_text: '', place: '', description: '', url: '' };
const isWebLink = (url: string) => /^https?:\/\/\S+$/i.test(url);

/** Top of the outings: markets, festivals… of the zone (local_events), added by its staff. */
export default function LocalAgenda() {
  const { t, i18n } = useTranslation();
  const { user, zone, canModerate } = useAuth();
  const [events, setEvents] = useState<LocalEvent[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const staff = !!zone && canModerate(zone.id);

  const load = useCallback(async () => {
    if (!zone) return;
    const today = localDateKey();
    const { data } = await supabase.from('local_events')
      .select('id, title, description, starts_on, ends_on, time_text, place, url')
      .eq('zone_id', zone.id)
      .or(`starts_on.gte.${today},ends_on.gte.${today}`)
      .order('starts_on').limit(SHOWN);
    setEvents(data ?? []);
  }, [zone]);

  useEffect(() => { load(); }, [load]);

  const day = (iso: string, options: Intl.DateTimeFormatOptions) =>
    new Date(`${iso}T12:00:00`).toLocaleDateString(i18n.language === 'en' ? 'en-GB' : 'fr-FR', options);

  const set = (key: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setForm(f => ({ ...f, [key]: e.target.value })); setError('');
  };

  const publish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !zone || busy) return;
    const clean = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim() || null])) as Record<keyof typeof EMPTY, string | null>;
    if (!clean.title || !clean.starts_on) { setError(t('agenda.required')); return; }
    if (clean.ends_on && clean.ends_on < clean.starts_on) { setError(t('agenda.orderError')); return; }
    if (clean.url && !isWebLink(clean.url)) { setError(t('agenda.urlError')); return; }
    setBusy(true);
    const { error: insertError } = await supabase.from('local_events').insert({
      zone_id: zone.id, created_by: user.id, title: clean.title, starts_on: clean.starts_on,
      ends_on: clean.ends_on, time_text: clean.time_text, place: clean.place, description: clean.description, url: clean.url,
    });
    setBusy(false);
    if (insertError) { toast.error(t('agenda.saveError')); return; }
    setForm(EMPTY); setAdding(false);
    toast.success(t('agenda.published'));
    load();
  };

  const remove = async (event: LocalEvent) => {
    if (!window.confirm(t('agenda.removeConfirm', { title: event.title }))) return;
    const { error: deleteError } = await supabase.from('local_events').delete().eq('id', event.id);
    if (deleteError) { toast.error(t('agenda.saveError')); return; }
    setEvents(list => list?.filter(x => x.id !== event.id) ?? null);
  };

  if (events === null || (events.length === 0 && !staff)) return null;
  const field = 'mt-1 w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30';

  return (
    <section aria-labelledby="agenda-title" className="mb-6" style={{ fontFamily: 'Jost, sans-serif' }}>
      <div className="flex items-center justify-between gap-3">
        <h2 id="agenda-title" className="font-display text-xl font-semibold flex items-center gap-2">
          <CalendarDays className="h-5 w-5 text-pine" strokeWidth={1.5} aria-hidden="true" /> {t('agenda.title', { zone: zone?.name })}
        </h2>
        {staff && !adding && (
          <button type="button" onClick={() => setAdding(true)} className="btn-ghost flex items-center gap-1.5 px-3 py-2 text-sm">
            <Plus className="h-4 w-4" aria-hidden="true" /> {t('agenda.add')}
          </button>
        )}
      </div>

      {adding && (
        <form onSubmit={publish} noValidate className="card-premium mt-3 space-y-3 p-4">
          <div>
            <label htmlFor="agenda-title-input" className="text-sm font-medium">{t('agenda.fieldTitle')}</label>
            <input id="agenda-title-input" maxLength={100} value={form.title} onChange={set('title')} className={field} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="agenda-start" className="text-sm font-medium">{t('agenda.fieldStart')}</label>
              <input id="agenda-start" type="date" min={localDateKey()} value={form.starts_on} onChange={set('starts_on')} className={field} />
            </div>
            <div>
              <label htmlFor="agenda-end" className="text-sm font-medium">{t('agenda.fieldEnd')}</label>
              <input id="agenda-end" type="date" min={form.starts_on || localDateKey()} value={form.ends_on} onChange={set('ends_on')} className={field} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="agenda-time" className="text-sm font-medium">{t('agenda.fieldTime')}</label>
              <input id="agenda-time" maxLength={40} value={form.time_text} onChange={set('time_text')} className={field} />
            </div>
            <div>
              <label htmlFor="agenda-place" className="text-sm font-medium">{t('agenda.fieldPlace')}</label>
              <input id="agenda-place" maxLength={120} value={form.place} onChange={set('place')} className={field} />
            </div>
          </div>
          <div>
            <label htmlFor="agenda-description" className="text-sm font-medium">{t('agenda.fieldDescription')}</label>
            <textarea id="agenda-description" maxLength={600} rows={3} value={form.description} onChange={set('description')} className={field} />
          </div>
          <div>
            <label htmlFor="agenda-url" className="text-sm font-medium">{t('agenda.fieldUrl')}</label>
            <input id="agenda-url" type="url" inputMode="url" maxLength={300} placeholder="https://" value={form.url} onChange={set('url')} className={field} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="btn-ocean flex-1 py-2.5 text-sm font-semibold disabled:opacity-60">{t('agenda.publish')}</button>
            <button type="button" onClick={() => { setAdding(false); setForm(EMPTY); setError(''); }} className="btn-ghost px-4 py-2.5 text-sm">{t('agenda.cancel')}</button>
          </div>
        </form>
      )}

      {events.length === 0 ? (
        !adding && <p className="mt-2 text-sm text-muted-foreground">{t('agenda.emptyStaff')}</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {events.map(event => (
            <li key={event.id} className="card-premium flex gap-4 p-4">
              <div className="flex w-12 flex-shrink-0 flex-col items-center rounded-xl bg-pine-light py-1.5 text-pine" aria-hidden="true">
                <span className="font-display text-xl font-semibold leading-none">{day(event.starts_on, { day: 'numeric' })}</span>
                <span className="text-xs">{day(event.starts_on, { month: 'short' })}</span>
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-lg font-semibold leading-tight">{event.title}</h3>
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {[
                    event.ends_on && event.ends_on !== event.starts_on
                      ? t('agenda.span', { from: day(event.starts_on, { day: 'numeric', month: 'long' }), to: day(event.ends_on, { day: 'numeric', month: 'long' }) })
                      : day(event.starts_on, { weekday: 'long', day: 'numeric', month: 'long' }),
                    event.time_text, event.place,
                  ].filter(Boolean).join(', ')}
                </p>
                {event.description && <p className="mt-1.5 text-sm leading-relaxed">{event.description}</p>}
                <div className="mt-1.5 flex items-center gap-4">
                  {event.url && (
                    <a href={event.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1 text-sm font-medium text-primary hover:underline">
                      {t('agenda.more')} <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  )}
                  {staff && (
                    <button type="button" onClick={() => remove(event)} aria-label={t('agenda.remove', { title: event.title })}
                      className="ml-auto flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive">
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
