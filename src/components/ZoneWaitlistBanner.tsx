import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Hourglass, Share2 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/lib/auth-context';
import type { ZoneStatus } from '@/lib/useZoneStatus';
import { shareReferralLink } from '@/lib/referral';

/**
 * Shown to members whose commune is in no open zone. Deliberately not a wall:
 * they keep seeing the default zone, and are told so.
 */
export default function ZoneWaitlistBanner({ status, isWaiting }: { status: ZoneStatus | null; isWaiting: boolean }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  if (!user || !isWaiting || !status) return null;

  const share = async () => {
    const result = await shareReferralLink(user.id, t('waitlist.shareText', { commune: status.commune_name }));
    if (result === 'copied') toast.success(t('profile.referralLinkCopied'));
    if (result === 'failed') toast.error(t('profile.referralCopyError'));
  };

  return (
    <section aria-labelledby="waitlist-title" className="rounded-2xl border border-gold/30 bg-sand-light p-5 space-y-3" style={{ fontFamily: 'Jost, sans-serif' }}>
      <div className="flex items-start gap-3">
        <Hourglass className="h-5 w-5 text-gold flex-shrink-0 mt-0.5" strokeWidth={1.5} aria-hidden="true" />
        <div className="min-w-0">
          <h2 id="waitlist-title" className="font-display text-lg font-semibold">
            {t('waitlist.title', { place: status.zone_name ?? status.commune_name })}
          </h2>
          <p className="text-sm text-foreground/80 mt-1 leading-relaxed">
            {t('waitlist.body', { shown: status.shown_zone_name })}
          </p>
          <p className="text-sm font-medium mt-2">
            {status.zone_name
              ? t('waitlist.countZone', { count: status.waiting_count })
              : t('waitlist.countDepartment', { count: status.waiting_count, department: status.department_code })}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button onClick={share} className="btn-ocean inline-flex items-center gap-1.5 py-2.5 px-4 text-sm">
          <Share2 className="h-4 w-4" aria-hidden="true" /> {t('waitlist.invite')}
        </button>
        <Link to="/profile" className="inline-flex items-center rounded-full border border-border bg-background px-4 py-2.5 text-sm font-medium hover:bg-secondary">
          {t('waitlist.changeCommune')}
        </Link>
      </div>
      <Link to="/become-moderator" className="inline-flex min-h-10 items-center text-sm font-medium text-primary underline underline-offset-4">
        {t('becomeModerator.waitlistLink')}
      </Link>
    </section>
  );
}
