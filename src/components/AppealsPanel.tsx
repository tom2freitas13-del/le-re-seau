import { useCallback, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { EXPLANATION_MAX, EXPLANATION_MIN, PendingAppeal } from '@/lib/moderation';

const font = { fontFamily: 'Jost, sans-serif' } as const;

/** Contested decisions waiting for an answer (admins). Renders nothing when there are none. */
export default function AppealsPanel() {
  const { t } = useTranslation();
  const [appeals, setAppeals] = useState<PendingAppeal[]>([]);

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('admin_pending_appeals');
    setAppeals(data ?? []);
  }, []);

  useEffect(() => { load(); }, [load]);

  if (appeals.length === 0) return null;

  return (
    <section aria-labelledby="appeals-title" className="mb-8 space-y-3">
      <h2 id="appeals-title" className="font-display text-xl font-semibold">{t('moderation.appealsTitle', { count: appeals.length })}</h2>
      <ul className="space-y-3">{appeals.map(a => <li key={a.id}><AppealCard appeal={a} onAnswered={load} /></li>)}</ul>
    </section>
  );
}

function AppealCard({ appeal: a, onAnswered }: { appeal: PendingAppeal; onAnswered: () => void }) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const [answer, setAnswer] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const invalid = submitted && answer.trim().length < EXPLANATION_MIN;
  const date = new Date(a.created_at).toLocaleDateString(i18n.language === 'en' ? 'en-GB' : 'fr-FR');

  const decide = async (overturn: boolean) => {
    setSubmitted(true);
    if (answer.trim().length < EXPLANATION_MIN) return;
    setSaving(true);
    const { error } = await supabase.rpc('answer_moderation_appeal', { decision: a.id, overturn, answer: answer.trim() });
    setSaving(false);
    if (error) { toast.error(t('moderation.failed')); return; }
    toast.success(t('moderation.answered'));
    onAnswered();
  };

  return (
    <article className="card-premium space-y-3 p-5 text-sm" style={font}>
      <header>
        <h3 className="font-display text-lg font-semibold">{t(`moderation.kinds.${a.kind}`)} : {a.user_name || t('admin.defaultUser')}</h3>
        <p className="text-xs text-muted-foreground">{t('moderation.decidedBy', { name: a.decided_by_name || t('admin.defaultUser'), date })}</p>
      </header>
      {a.content_type && (
        <p className="rounded-xl bg-secondary/60 px-3 py-2.5">
          <span className="font-medium">{t(`moderation.content.${a.content_type}`)}</span>{a.content_excerpt && <> : « {a.content_excerpt} »</>}
        </p>
      )}
      <p>
        <span className="font-medium">{t(`moderation.grounds.${a.ground}`)}</span><br />
        <span className="whitespace-pre-line text-foreground/80">{a.explanation}</span>
      </p>
      <blockquote className="whitespace-pre-line border-l-2 border-primary/40 pl-3">{a.appeal_text}</blockquote>
      {a.can_answer ? (
        <div className="space-y-2">
          <label htmlFor={id} className="block font-medium">{t('moderation.answerLabel')}</label>
          <textarea id={id} value={answer} onChange={e => setAnswer(e.target.value)} rows={3} maxLength={EXPLANATION_MAX}
            aria-invalid={invalid} aria-describedby={invalid ? `${id}-error` : undefined}
            className="w-full resize-none rounded-xl border border-border bg-background px-4 py-3 text-base outline-none focus:ring-2 focus:ring-primary/40 sm:text-sm" />
          {invalid && <p id={`${id}-error`} className="text-xs text-destructive">{t('moderation.explanationRequired')}</p>}
          <div className="flex flex-wrap gap-2">
            <button onClick={() => decide(false)} disabled={saving} className="min-h-10 flex-1 rounded-xl border border-border px-3 py-2 text-sm font-medium hover:bg-secondary disabled:opacity-50">
              {t('moderation.uphold')}
            </button>
            <button onClick={() => decide(true)} disabled={saving} className="min-h-10 flex-1 rounded-xl bg-pine-light px-3 py-2 text-sm font-medium text-pine disabled:opacity-50">
              {t(a.kind === 'account_suspended' ? 'moderation.overturnSuspension' : 'moderation.overturn')}
            </button>
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">{t('moderation.otherAdmin')}</p>
      )}
    </article>
  );
}
