import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ShieldCheck } from 'lucide-react';

/** Replaces the message field when a minor has to write first. */
export default function MinorMessageNotice({ name }: { name: string }) {
  const { t } = useTranslation();
  return (
    <div role="status" className="sticky bottom-0 border-t border-border/50 bg-background px-4 py-4 safe-area-bottom">
      <div className="mx-auto flex max-w-lg items-start gap-3" style={{ fontFamily: 'Jost, sans-serif' }}>
        <ShieldCheck className="h-5 w-5 flex-shrink-0 text-pine" aria-hidden="true" />
        <div className="text-sm leading-relaxed">
          <p>{t('minors.mustWriteFirst', { name })}</p>
          <p className="mt-1 text-foreground/75">
            {t('minors.closeInAge')} <Link to="/profile" className="text-primary underline">{t('minors.checkProfile')}</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
