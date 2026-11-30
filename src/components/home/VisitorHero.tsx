import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import HeroBackground from './HeroBackground';
import ZoneCheck from './ZoneCheck';

const OVERLAY = 'linear-gradient(to right, rgba(8,24,34,0.55) 0%, rgba(8,24,34,0) 75%), linear-gradient(to bottom, rgba(8,24,34,0.55) 0%, rgba(8,24,34,0.15) 22%, rgba(8,24,34,0.55) 50%, rgba(8,24,34,0.92) 100%)';

/** Top of the home page for people without an account. */
export default function VisitorHero({ loading }: { loading: boolean }) {
  const { t } = useTranslation();

  return (
    // z-10: the list of communes may overflow onto the next section.
    <div className="relative z-10">
      <HeroBackground alt={t('home.heroPhotoAlt')} overlay={OVERLAY} />
      <div className="relative mx-auto flex min-h-[100svh] max-w-5xl flex-col px-5 pb-8 pt-4 text-white md:min-h-[min(100svh,860px)] md:px-8 md:pb-14">
        <header className="flex items-center justify-between">
          <span className="font-display text-2xl font-semibold">Le Ré-seau</span>
          {!loading && (
            <Link to="/auth" className="inline-flex min-h-11 items-center rounded-full px-4 text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              style={{ fontFamily: 'Jost, sans-serif' }}>
              {t('home.login')}
            </Link>
          )}
        </header>

        {!loading && (
          <div className="mt-auto max-w-xl pt-20">
            <h1 className="font-display font-bold leading-none text-[clamp(2.75rem,11vw,4.75rem)]" style={{ letterSpacing: '-0.03em', textWrap: 'balance' }}>
              {t('home.heroTitle')}
            </h1>
            <p className="mt-4 mb-6 max-w-md text-lg leading-snug text-white/90" style={{ fontFamily: 'Jost, sans-serif' }}>
              {t('home.heroSubtitle')}
            </p>
            <ZoneCheck />
            <p className="mt-4 text-sm text-white/80" style={{ fontFamily: 'Jost, sans-serif' }}>{t('home.heroNote')}</p>
          </div>
        )}
      </div>
    </div>
  );
}
