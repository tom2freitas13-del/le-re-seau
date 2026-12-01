import { useId, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { EXPLANATION_MAX, EXPLANATION_MIN, MODERATION_GROUNDS, ModeratedContent, ModerationGround, removeContent } from '@/lib/moderation';

const font = { fontFamily: 'Jost, sans-serif' } as const;
const fieldClass = 'w-full px-4 py-3 rounded-xl border border-border bg-background text-base sm:text-sm outline-none focus:ring-2 focus:ring-primary/40';

interface ModerationDialogProps {
  title: string;
  confirmLabel: string;
  /** Returns false when the decision could not be recorded: the dialog stays open. */
  onConfirm: (ground: ModerationGround, explanation: string) => Promise<boolean>;
  onClose: () => void;
}

/**
 * Asks staff why before a moderation decision. The member reads this text and
 * can contest it (migration moderation_decisions refuses a decision without one).
 */
export default function ModerationDialog({ title, confirmLabel, onConfirm, onClose }: ModerationDialogProps) {
  const { t } = useTranslation();
  const id = useId();
  const [ground, setGround] = useState<ModerationGround | ''>('');
  const [explanation, setExplanation] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);

  const groundError = submitted && !ground;
  const explanationError = submitted && explanation.trim().length < EXPLANATION_MIN;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!ground || explanation.trim().length < EXPLANATION_MIN) return;
    setSaving(true);
    const done = await onConfirm(ground, explanation.trim());
    setSaving(false);
    if (done) onClose();
  };

  return (
    // React events go through portals: without this, a click in the dialog
    // would also reach the sheet or the card it was opened from.
    <div className="contents" onClick={e => e.stopPropagation()}>
      <DialogPrimitive.Root open onOpenChange={open => { if (!open && !saving) onClose(); }}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-[110] bg-black/50" />
          <DialogPrimitive.Content
            className="fixed left-1/2 top-1/2 z-[110] max-h-[90vh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-3xl bg-card p-6 shadow-2xl"
            style={font}>
            <DialogPrimitive.Title className="font-display text-xl font-semibold">{title}</DialogPrimitive.Title>
            <DialogPrimitive.Description className="mt-1 text-sm text-muted-foreground">{t('moderation.dialogHint')}</DialogPrimitive.Description>
            <form onSubmit={submit} noValidate className="mt-4 space-y-4">
              <div>
                <label htmlFor={`${id}-ground`} className="mb-1.5 block text-sm font-medium">{t('moderation.groundLabel')}</label>
                <select id={`${id}-ground`} value={ground} onChange={e => setGround(e.target.value as ModerationGround)} className={fieldClass}
                  aria-invalid={groundError} aria-describedby={groundError ? `${id}-ground-error` : undefined}>
                  <option value="" disabled>{t('moderation.groundPlaceholder')}</option>
                  {MODERATION_GROUNDS.map(g => <option key={g} value={g}>{t(`moderation.grounds.${g}`)}</option>)}
                </select>
                {groundError && <p id={`${id}-ground-error`} className="mt-1 text-xs text-destructive">{t('moderation.groundRequired')}</p>}
              </div>
              <div>
                <label htmlFor={`${id}-why`} className="mb-1.5 block text-sm font-medium">{t('moderation.explanationLabel')}</label>
                <textarea id={`${id}-why`} value={explanation} onChange={e => setExplanation(e.target.value)} rows={4} maxLength={EXPLANATION_MAX}
                  placeholder={t('moderation.explanationPlaceholder')} className={`${fieldClass} resize-none`}
                  aria-invalid={explanationError} aria-describedby={explanationError ? `${id}-why-error` : undefined} />
                {explanationError && <p id={`${id}-why-error`} className="mt-1 text-xs text-destructive">{t('moderation.explanationRequired')}</p>}
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={onClose} disabled={saving}
                  className="flex-1 rounded-xl border border-border py-3 text-sm font-medium hover:bg-secondary disabled:opacity-50">
                  {t('common.cancel')}
                </button>
                <button type="submit" disabled={saving}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-destructive py-3 text-sm font-semibold text-white hover:bg-destructive/90 disabled:opacity-50">
                  {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  {confirmLabel}
                </button>
              </div>
            </form>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>
    </div>
  );
}

/** Staff removing the content of someone else. */
export function RemoveContentDialog({ type, id, reportId, onRemoved, onClose }: {
  type: ModeratedContent;
  id: string;
  reportId?: string;
  onRemoved: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <ModerationDialog
      title={t('moderation.removeTitle')}
      confirmLabel={t('moderation.remove')}
      onClose={onClose}
      onConfirm={async (ground, explanation) => {
        const done = await removeContent(type, id, { ground, explanation, reportId });
        if (!done) { toast.error(t('moderation.failed')); return false; }
        toast.success(t('moderation.removed'));
        onRemoved();
        return true;
      }}
    />
  );
}
