import { useCallback, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { APPEAL_MAX, EXPLANATION_MIN, MyDecision, canAppeal } from '@/lib/moderation';

const font = { fontFamily: 'Jost, sans-serif' } as const;

/** The moderation decisions about the signed-in member: why, and how to contest them. */
export default function ModerationDecisions({ onlyActiveSuspension = false }: { onlyActiveSuspension?: boolean }) {
  const { t } = useTranslation();
  const [decisions, setDecisions] = useState<MyDecision[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('my_moderation_decisions');
    setFailed(!!error);
    if (!error) setDecisions(data ?? []);
  }, []);

  useEffect(() => { load(); }, [load]);

  if (failed) {
    return (
      <p role="alert" className="text-sm text-center" style={font}>
        {t('moderation.loadError')}{' '}
        <button onClick={load} className="font-medium text-primary underline">{t('moderation.retry')}</button>
      </p>
    );
  }
  if (!decisions) return <div className="h-28 rounded-2xl bg-muted animate-pulse" />;

  const shown = onlyActiveSuspension ? decisions.filter(d => d.kind === 'account_suspended' && !d.lifted_at) : decisions;
  if (shown.length === 0) {
    return onlyActiveSuspension ? null : <p className="py-12 text-center text-sm text-muted-foreground" style={font}>{t('moderation.none')}</p>;
  }

  return (
    <ul className="space-y-3 text-left">
      {shown.map(d => <li key={d.id}><DecisionCard decision={d} onAppealed={load} /></li>)}
    </ul>
  );
}

function DecisionCard({ decision: d, onAppealed }: { decision: MyDecision; onAppealed: () => void }) {
  const { t, i18n } = useTranslation();
  const date = (iso: string) => new Date(iso).toLocaleDateString(i18n.language === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <article className="card-premium space-y-3 p-5" style={font}>
      <header>
        <h2 className="font-display text-lg font-semibold">{t(`moderation.kinds.${d.kind}`)}</h2>
        <p className="text-xs text-muted-foreground">
          {date(d.created_at)}
          {d.lifted_at && <>, {t('moderation.lifted', { date: date(d.lifted_at) })}</>}
        </p>
      </header>
      {d.content_type && (
        <p className="rounded-xl bg-secondary/60 px-3 py-2.5 text-sm">
          <span className="font-medium">{t(`moderation.content.${d.content_type}`)}</span>
          {d.content_excerpt && <> : « {d.content_excerpt} »</>}
        </p>
      )}
      <dl className="space-y-2 text-sm leading-relaxed">
        <div><dt className="font-medium">{t('moderation.ruleLabel')}</dt><dd className="text-foreground/80">{t(`moderation.grounds.${d.ground}`)}</dd></div>
        <div><dt className="font-medium">{t('moderation.reasonLabel')}</dt><dd className="whitespace-pre-line text-foreground/80">{d.explanation}</dd></div>
      </dl>
      <p className="text-xs text-muted-foreground">{t('moderation.humanNote')}</p>

      {d.appeal_status ? (
        <div className="space-y-2 border-t border-border/60 pt-3 text-sm">
          <p className="font-medium">{t(`moderation.appealStatus.${d.appeal_status}`)}</p>
          {d.appeal_answer && <p className="whitespace-pre-line text-foreground/80">{d.appeal_answer}</p>}
        </div>
      ) : canAppeal(d) ? (
        <AppealForm decisionId={d.id} onSent={onAppealed} />
      ) : null}
    </article>
  );
}

function AppealForm({ decisionId, onSent }: { decisionId: string; onSent: () => void }) {
  const { t } = useTranslation();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [sending, setSending] = useState(false);
  const invalid = submitted && text.trim().length < EXPLANATION_MIN;

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (text.trim().length < EXPLANATION_MIN) return;
    setSending(true);
    const { error } = await supabase.rpc('appeal_moderation_decision', { decision: decisionId, message: text.trim() });
    setSending(false);
    if (error) { toast.error(t('moderation.appealError')); return; }
    toast.success(t('moderation.appealSent'));
    onSent();
  };

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="min-h-10 text-sm font-medium text-primary underline underline-offset-4">
        {t('moderation.appeal')}
      </button>
    );
  }

  return (
    <form onSubmit={send} noValidate className="space-y-2 border-t border-border/60 pt-3">
      <label htmlFor={id} className="block text-sm font-medium">{t('moderation.appealLabel')}</label>
      <textarea id={id} value={text} onChange={e => setText(e.target.value)} rows={4} maxLength={APPEAL_MAX}
        aria-invalid={invalid} aria-describedby={`${id}-hint`}
        className="w-full resize-none rounded-xl border border-border bg-background px-4 py-3 text-base outline-none focus:ring-2 focus:ring-primary/40 sm:text-sm" />
      <p id={`${id}-hint`} className={`text-xs ${invalid ? 'text-destructive' : 'text-muted-foreground'}`}>
        {invalid ? t('moderation.appealRequired') : t('moderation.appealHint')}
      </p>
      <div className="flex gap-2">
        <button type="button" onClick={() => setOpen(false)} className="flex-1 rounded-xl border border-border py-2.5 text-sm font-medium hover:bg-secondary">{t('common.cancel')}</button>
        <button type="submit" disabled={sending} className="btn-ocean flex-1 py-2.5 text-sm disabled:opacity-50">{t('moderation.appealSend')}</button>
      </div>
    </form>
  );
}
