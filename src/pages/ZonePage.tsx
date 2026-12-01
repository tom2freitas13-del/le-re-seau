import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Hourglass, Users } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { SITE_URL, useSeo } from '@/lib/useSeo';
import { PublicZone, isIndexable } from '@/lib/publicZones';
import PublicPage, { PublicCta } from '@/components/PublicPage';
import ZoneLoader from '@/components/ZoneLoader';

// Above this, only the communes with a page are listed.
const MAX_COMMUNES = 40;

/** Public page of a zone: /:zone */
export default function ZonePage() {
  const { zoneSlug = '' } = useParams();
  return <ZoneLoader slug={zoneSlug}>{zone => <ZoneContent key={zone.id} zone={zone} />}</ZoneLoader>;
}

function ZoneContent({ zone }: { zone: PublicZone }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const open = zone.status === 'open';
  const tagline = t(open ? 'zonePage.tagline' : 'zonePage.waitTagline');

  useSeo(
    t(open ? 'zonePage.metaTitle' : 'zonePage.waitMetaTitle', { zone: zone.name }),
    t(open ? 'zonePage.metaDescription' : 'zonePage.waitMetaDescription', { zone: zone.name }),
    `/${zone.slug}`,
    {
      noindex: !open,
      jsonLd: [{
        '@context': 'https://schema.org', '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Le Ré-seau', item: `${SITE_URL}/` },
          { '@type': 'ListItem', position: 2, name: zone.name, item: `${SITE_URL}/${zone.slug}` },
        ],
      }],
    },
  );

  const listed = zone.communes.length <= MAX_COMMUNES ? zone.communes : zone.communes.filter(c => isIndexable(zone, c));
  const hidden = zone.communes.length - listed.length;

  return (
    <PublicPage title={zone.name} tagline={tagline} crumbs={[{ to: '/', label: t('zonePage.home') }]}>
      {open ? (
        <p className="max-w-prose text-lg leading-relaxed text-foreground/90">{t('zonePage.intro', { zone: zone.name })}</p>
      ) : (
        <p className="flex max-w-prose items-start gap-3 text-lg leading-relaxed">
          <Hourglass className="mt-1 h-5 w-5 flex-shrink-0 text-gold" aria-hidden="true" /> {t('zonePage.waitBody')}
        </p>
      )}

      {zone.member_count > 0 && (
        <p className="flex items-center gap-3 text-base">
          <Users className="h-5 w-5 flex-shrink-0 text-primary" aria-hidden="true" />
          {t(open ? 'zonePage.memberCount' : 'zonePage.waitCount', { count: zone.member_count })}
        </p>
      )}

      <PublicCta
        title={t(open ? 'zonePage.ctaTitle' : 'zonePage.waitTitle', { zone: zone.name })}
        subtitle={t(open ? 'cityPage.ctaSubtitle' : 'zonePage.waitHint')}
        to={user ? (open ? '/social' : '/') : '/auth?mode=signup'}
        label={t(user ? (open ? 'cityPage.ctaJoined' : 'zonePage.home') : open ? 'cityPage.ctaJoin' : 'zonePage.waitCta')}
      />

      {listed.length > 0 && (
        <nav aria-labelledby="communes-title">
          <h2 id="communes-title" className="mb-3 font-display text-2xl font-semibold">{t('zonePage.communesTitle')}</h2>
          <ul className="flex flex-wrap gap-2">
            {listed.map(c => (
              <li key={c.code}>
                <Link to={`/${zone.slug}/${c.slug}`}
                  className="inline-flex min-h-10 items-center rounded-full bg-secondary px-4 text-sm font-medium transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
          {hidden > 0 && <p className="mt-3 text-sm text-muted-foreground">{t('zonePage.moreCommunes', { count: hidden })}</p>}
        </nav>
      )}
    </PublicPage>
  );
}
