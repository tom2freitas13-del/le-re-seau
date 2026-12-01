import { useCallback, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';

type Application = Database['public']['Functions']['admin_moderator_applications']['Returns'][number];

const font = { fontFamily: 'Jost, sans-serif' } as const;

/** Applications waiting for an answer (admins). Renders nothing when there are none. */
export default function ModeratorApplications({ zones }: { zones: { id: string; name: string }[] }) {
  const { t } = useTranslation();
  const [applications, setApplications] = useState<Application[]>([]);

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('admin_moderator_applications');
    setApplications(data ?? []);
  }, []);

  useEffect(() => { load(); }, [load]);

  if (applications.length === 0) return null;

  return (
    <section aria-labelledby="applications-title" className="space-y-3">
      <h3 id="applications-title" className="font-display text-lg font-semibold">{t('becomeModerator.applicationsTitle', { count: applications.length })}</h3>
      <ul className="space-y-3">{applications.map(a => <li key={a.id}><ApplicationCard application={a} zones={zones} onAnswered={load} /></li>)}</ul>
    </section>
  );
}

function ApplicationCard({ application: a, zones, onAnswered }: { application: Application; zones: { id: string; name: string }[]; onAnswered: () => void }) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const [zoneId, setZoneId] = useState(a.zone_id ?? '');
  const [answer, setAnswer] = useState('');
  const [saving, setSaving] = useState(false);
  const date = (iso: string) => new Date(iso).toLocaleDateString(i18n.language === 'en' ? 'en-GB' : 'fr-FR');

  const decide = async (accept: boolean) => {
    if (accept && !zoneId) { toast.error(t('becomeModerator.chooseZone')); return; }
    setSaving(true);
    const { error } = await supabase.rpc('answer_moderator_application', { application: a.id, accept, answer: answer.trim(), zid: zoneId || undefined });
    setSaving(false);
    if (error) { toast.error(t('becomeModerator.error')); return; }
    toast.success(t(accept ? 'becomeModerator.accepted' : 'becomeModerator.refused'));
    onAnswered();
  };

  return (
    <article className="card-premium space-y-3 p-5 text-sm" style={font}>
      <header>
        <h4 className="font-display text-lg font-semibold">{a.user_name || t('admin.defaultUser')}</h4>
        <p className="text-xs text-muted-foreground">
          {t('becomeModerator.applicant', { age: a.age, commune: a.commune_name ?? '–', since: date(a.member_since) })}
          {a.decisions > 0 && <span className="ml-1 font-medium text-destructive">{t('becomeModerator.sanctions', { count: a.decisions })}</span>}
        </p>
      </header>
      <blockquote className="whitespace-pre-line border-l-2 border-primary/40 pl-3">{a.motivation}</blockquote>
      <div>
        <label htmlFor={`${id}-zone`} className="mb-1 block font-medium">{t('becomeModerator.zoneLabel')}</label>
        <select id={`${id}-zone`} value={zoneId} onChange={e => setZoneId(e.target.value)}
          className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-base outline-none focus:ring-2 focus:ring-primary/40 sm:text-sm">
          <option value="">{t('becomeModerator.chooseZone')}</option>
          {zones.map(z => <option key={z.id} value={z.id}>{z.name}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor={`${id}-answer`} className="mb-1 block font-medium">{t('becomeModerator.answerLabel')}</label>
        <textarea id={`${id}-answer`} value={answer} onChange={e => setAnswer(e.target.value)} rows={2} maxLength={1000}
          className="w-full resize-none rounded-xl border border-border bg-background px-3 py-2.5 text-base outline-none focus:ring-2 focus:ring-primary/40 sm:text-sm" />
      </div>
      <div className="flex gap-2">
        <button onClick={() => decide(false)} disabled={saving} className="min-h-10 flex-1 rounded-xl border border-border text-sm font-medium hover:bg-secondary disabled:opacity-50">{t('becomeModerator.decline')}</button>
        <button onClick={() => decide(true)} disabled={saving} className="min-h-10 flex-1 rounded-xl bg-pine-light text-sm font-medium text-pine disabled:opacity-50">{t('becomeModerator.acceptApplication')}</button>
      </div>
    </article>
  );
}
