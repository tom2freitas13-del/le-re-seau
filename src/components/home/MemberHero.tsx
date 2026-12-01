import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/lib/auth-context';
import { usePresence } from '@/lib/presence-context';
import HeroBackground from './HeroBackground';

const OVERLAY = 'linear-gradient(to bottom, rgba(10,30,42,0.1) 0%, rgba(10,30,42,0.2) 35%, rgba(10,30,42,0.8) 80%, rgba(8,24,34,0.95) 100%)';

/**
 * Top of the home page for members: short, their community comes first.
 * `inOpenZone` is false for members on the waitlist: the zone they see
 * meanwhile is not theirs (ZoneWaitlistBanner explains it).
 */
export default function MemberHero({ inOpenZone }: { inOpenZone: boolean }) {
  const { t } = useTranslation();
  const { zone } = useAuth();
  const { onlineCount } = usePresence();

  return (
    <div className="relative flex h-[56svh] min-h-[400px] flex-col items-center justify-end px-6 pb-10 text-center text-white">
      <HeroBackground alt="" overlay={OVERLAY} />
      <div className="relative">
        <h1 className="font-display text-5xl md:text-6xl font-bold" style={{ letterSpacing: '-0.03em' }}>Le Ré-seau</h1>
        {zone && inOpenZone && (
          <p className="mt-2 text-lg text-white/90" style={{ fontFamily: 'Jost, sans-serif' }}>{t('home.memberZone', { zone: zone.name })}</p>
        )}
        {onlineCount > 0 && (
          <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-white/80" style={{ fontFamily: 'Jost, sans-serif' }}>
            <span className="h-1.5 w-1.5 rounded-full bg-green-400" aria-hidden="true" />
            {t('home.onlineCount', { count: onlineCount })}
          </p>
        )}
      </div>
      <div className="relative mt-6 flex w-full max-w-sm flex-col gap-3 sm:flex-row">
        <Link to="/social" className="btn-ocean flex-1 py-3.5 text-center text-base font-semibold">{t('home.ctaMembers')}</Link>
        <Link to="/activities" className="flex-1 rounded-full bg-white px-6 py-3.5 text-center text-base font-semibold text-[hsl(196_60%_22%)] transition-shadow hover:shadow-lg"
          style={{ fontFamily: 'Jost, sans-serif' }}>
          {t('home.ctaActivities')}
        </Link>
      </div>
    </div>
  );
}
