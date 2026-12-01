import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Users } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { supabase } from '@/integrations/supabase/client';
import { SITE_URL, useSeo } from '@/lib/useSeo';
import { usePrerendered } from '@/lib/prerender';
import { PublicCommune, PublicZone, isIndexable, nearbyCommunes, ownText } from '@/lib/publicZones';
import { localizedPoiDescription } from '@/lib/constants';
import { atPlace, ofPlace } from '@/lib/frenchNames';
import { placeStyle } from '@/lib/places';
import PlaceCredit from '@/components/PlaceCredit';
import PublicPage, { PublicCta } from '@/components/PublicPage';
import ZoneLoader from '@/components/ZoneLoader';
import NotFound from '@/pages/NotFound';

export interface NearbyPoi {
  id: string;
  name: string;
  category: string;
  description: string;
  description_en: string | null;
  source: 'manual' | 'ign';
}

/** Places shown on the page of a commune. */
export const PLACES_SHOWN = 6;

/** Public page of a commune: /:zone/:commune */
export default function CityPage() {
  const { zoneSlug = '', communeSlug = '' } = useParams();
  return (
    <ZoneLoader slug={zoneSlug}>
      {zone => {
        const commune = zone.communes.find(c => c.slug === communeSlug);
        return commune ? <CommunePage key={commune.code} zone={zone} commune={commune} /> : <NotFound />;
      }}
    </ZoneLoader>
  );
}

function CommunePage({ zone, commune }: { zone: PublicZone; commune: PublicCommune }) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const prerendered = usePrerendered<NearbyPoi[]>(`pois:${commune.code}`);
  const [pois, setPois] = useState<NearbyPoi[]>(prerendered ?? []);

  useEffect(() => {
    let cancelled = false;
    // Places described by hand first: they say more than an imported name.
    supabase.from('points_of_interest').select('id, name, category, description, description_en, source')
      .eq('zone_id', zone.id).eq('commune_code', commune.code).order('source').order('name').limit(PLACES_SHOWN)
      .then(({ data }) => { if (!cancelled && data) setPois(data); });
    return () => { cancelled = true; };
  }, [zone.id, commune.code]);

  const own = ownText(zone.slug, commune.slug);
  const open = zone.status === 'open';
  const path = `/${zone.slug}/${commune.slug}`;
  const nearby = nearbyCommunes(zone, commune);
  const tagline = own ? t(`cityVillages.${own.slug}.tagline`) : t('cityPage.tagline', { zone: zone.name });
  const names = { city: commune.name, atCity: atPlace(commune.name), ofCity: ofPlace(commune.name) };
  const description = own
    ? t(`cityVillages.${own.slug}.description`)
    : t('cityPage.description', { ...names, department: commune.department_code, zone: zone.name });

  useSeo(
    t('cityPage.metaTitle', { city: commune.name }),
    t('cityPage.metaDescription', { tagline, ...names }),
    path,
    {
      noindex: !isIndexable(zone, commune),
      jsonLd: [
        {
          '@context': 'https://schema.org', '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Le Ré-seau', item: `${SITE_URL}/` },
            { '@type': 'ListItem', position: 2, name: zone.name, item: `${SITE_URL}/${zone.slug}` },
            { '@type': 'ListItem', position: 3, name: commune.name, item: SITE_URL + path },
          ],
        },
        {
          '@context': 'https://schema.org', '@type': 'City', name: commune.name,
          geo: { '@type': 'GeoCoordinates', latitude: commune.latitude, longitude: commune.longitude },
          containedInPlace: { '@type': 'Place', name: zone.name },
        },
      ],
    },
  );

  return (
    <PublicPage
      title={commune.name}
      tagline={tagline}
      crumbs={[{ to: '/', label: t('zonePage.home') }, { to: `/${zone.slug}`, label: zone.name }]}>
      <p className="max-w-prose text-lg leading-relaxed text-foreground/90">{description}</p>

      {commune.member_count > 0 && (
        <p className="flex items-center gap-3 text-base">
          <Users className="h-5 w-5 flex-shrink-0 text-primary" aria-hidden="true" />
          {t('cityPage.memberCount', { count: commune.member_count, ...names })}
        </p>
      )}

      {pois.length > 0 && (
        <section aria-labelledby="places-title">
          <h2 id="places-title" className="section-title mb-5 text-3xl">{t('cityPage.nearbyTitle')}</h2>
          <ul className="grid gap-5 md:grid-cols-2">
            {pois.map(poi => (
              <li key={poi.id} className="flex gap-3">
                <span className="text-2xl" aria-hidden="true">{placeStyle(poi.category).emoji}</span>
                <div>
                  <h3 className="font-display text-xl font-semibold leading-tight">{poi.name}</h3>
                  <p className="mt-1 text-base leading-relaxed text-foreground/80">{localizedPoiDescription(poi.description, poi.description_en, i18n.language)}</p>
                </div>
              </li>
            ))}
          </ul>
          {pois.some(p => p.source === 'ign') && <div className="mt-4"><PlaceCredit /></div>}
        </section>
      )}

      <PublicCta
        title={t(open ? 'cityPage.ctaTitle' : 'zonePage.waitTitle', { ...names, zone: zone.name })}
        subtitle={t(open ? 'cityPage.ctaSubtitle' : 'zonePage.waitBody')}
        to={user ? (open ? `/social?city=${encodeURIComponent(commune.name)}` : '/') : '/auth?mode=signup'}
        label={t(user ? (open ? 'cityPage.ctaJoined' : 'zonePage.home') : open ? 'cityPage.ctaJoin' : 'zonePage.waitCta')}
      />

      {nearby.length > 0 && (
        <nav aria-labelledby="nearby-title">
          <h2 id="nearby-title" className="mb-3 font-display text-2xl font-semibold">{t('cityPage.otherCitiesTitle')}</h2>
          <ul className="flex flex-wrap gap-2">
            {nearby.map(c => (
              <li key={c.code}>
                <Link to={`/${zone.slug}/${c.slug}`}
                  className="inline-flex min-h-10 items-center rounded-full bg-secondary px-4 text-sm font-medium transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </PublicPage>
  );
}
