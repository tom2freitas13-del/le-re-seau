import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import LocalImage from '@/components/LocalImage';
import { CITY_CONTENT } from '@/lib/cityContent';

/** Where the project comes from: the first open community. */
export default function OriginSection({ members }: { members: number | null }) {
  const { t } = useTranslation();

  return (
    <section aria-labelledby="origin-title" className="bg-sand-light">
      <div className="mx-auto grid max-w-5xl gap-8 px-5 py-14 md:grid-cols-2 md:items-center md:gap-12 md:px-8 md:py-20">
        <div>
          <h2 id="origin-title" className="section-title mb-4 text-4xl">{t('home.originTitle')}</h2>
          <p className="max-w-prose text-base leading-relaxed text-foreground/85" style={{ fontFamily: 'Jost, sans-serif' }}>
            {t('home.originBody')}
          </p>
          {members !== null && (
            <p className="mt-6 flex items-baseline gap-2">
              <span className="font-display text-4xl font-semibold text-primary">{t('home.memberCount', { count: members })}</span>
              <span className="text-sm text-foreground/75" style={{ fontFamily: 'Jost, sans-serif' }}>{t('home.originRegistered')}</span>
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 grid-rows-2 gap-3">
          <LocalImage src="/images/iledere/photo-5.jpg" alt={t('home.originPhotoHarbour')} fallbackEmoji="⚓"
            className="row-span-2 h-full w-full rounded-2xl object-cover" />
          <LocalImage src="/images/iledere/photo-4.jpg" alt={t('home.originPhotoBoardwalk')} fallbackEmoji="🥾"
            className="aspect-[4/3] w-full rounded-2xl object-cover" />
          <LocalImage src="/images/iledere/photo-7.jpg" alt={t('home.originPhotoMarsh')} fallbackEmoji="🚜"
            className="aspect-[4/3] w-full rounded-2xl object-cover" />
        </div>

        {/* Liens internes, utiles aussi pour le référencement */}
        <div className="md:col-span-2">
          <h3 className="mb-3 font-display text-xl font-semibold">
            <Link to="/ile-de-re" className="underline-offset-4 hover:underline">{t('home.citiesTitle')}</Link>
          </h3>
          <ul className="flex flex-wrap gap-2">
            {CITY_CONTENT.map(c => (
              <li key={c.slug}>
                <Link to={`/ile-de-re/${c.slug}`}
                  className="inline-flex min-h-10 items-center rounded-full bg-card px-4 text-sm font-medium transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  style={{ fontFamily: 'Jost, sans-serif' }}>
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
