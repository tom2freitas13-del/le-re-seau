import { ComponentType } from 'react';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { Route, Routes } from 'react-router-dom';
import '@/lib/i18n';
import { AuthContext, VISITOR } from '@/lib/auth-context';
import { PrerenderContext, PrerenderHead } from '@/lib/prerender';
import { isIndexable, PublicZoneRow, toPublicZone } from '@/lib/publicZones';
import Index from '@/pages/Index';
import About from '@/pages/About';
import CommunityRules from '@/pages/CommunityRules';
import PrivacyPolicy from '@/pages/PrivacyPolicy';
import TermsOfService from '@/pages/TermsOfService';
import LegalNotice from '@/pages/LegalNotice';
import ZonePage from '@/pages/ZonePage';
import CityPage, { NearbyPoi, PLACES_SHOWN } from '@/pages/CityPage';

export { pageHtml, sitemap } from './document';

const PAGES: [string, ComponentType][] = [
  ['/', Index],
  ['/about', About],
  ['/community-rules', CommunityRules],
  ['/privacy', PrivacyPolicy],
  ['/terms', TermsOfService],
  ['/legal-notice', LegalNotice],
  ['/:zoneSlug', ZonePage],
  ['/:zoneSlug/:communeSlug', CityPage],
];

export interface BuildData {
  zones: PublicZoneRow[];
  pois: (NearbyPoi & { zone_id: string; commune_code: string | null })[];
  members?: number;
}

export interface PrerenderPage { path: string; data: Record<string, unknown> }

/** Every page worth rendering: the fixed ones, open zones, and communes with something to say. */
export function publicPages({ zones, pois, members }: BuildData): PrerenderPage[] {
  const pages: PrerenderPage[] = [
    { path: '/', data: members === undefined ? {} : { members } },
    ...PAGES.map(([path]) => path).filter(p => p !== '/' && !p.includes(':')).map(path => ({ path, data: {} })),
  ];
  for (const zone of zones.map(toPublicZone).filter(z => z.status === 'open')) {
    const data = { [`zone:${zone.slug}`]: zone };
    pages.push({ path: `/${zone.slug}`, data });
    for (const commune of zone.communes.filter(c => isIndexable(zone, c))) {
      const places = pois
        .filter(p => p.zone_id === zone.id && p.commune_code === commune.code)
        .sort((a, b) => a.source.localeCompare(b.source) || a.name.localeCompare(b.name, 'fr')).slice(0, PLACES_SHOWN)
        .map(({ id, name, category, description, description_en, source }) => ({ id, name, category, description, description_en, source }));
      pages.push({ path: `/${zone.slug}/${commune.slug}`, data: { ...data, [`pois:${commune.code}`]: places } });
    }
  }
  return pages;
}

/** Used when the database cannot be reached during the build: the pages with a text of their own. */
export const FALLBACK: BuildData = {
  pois: [],
  zones: [{
    id: 'ile-de-re', slug: 'ile-de-re', name: 'Île de Ré', status: 'open', member_count: 0,
    // Official codes and centres (geo.api.gouv.fr), same as the geo_zones migration.
    communes: ([
      ['17019', 'Ars-en-Ré', 46.2121, -1.5084],
      ['17051', 'Le Bois-Plage-en-Ré', 46.1811, -1.3782],
      ['17121', 'La Couarde-sur-Mer', 46.1994, -1.4403],
      ['17161', 'La Flotte', 46.1829, -1.3194],
      ['17207', 'Loix', 46.2202, -1.4468],
      ['17286', 'Les Portes-en-Ré', 46.2423, -1.4988],
      ['17297', 'Rivedoux-Plage', 46.1587, -1.2791],
      ['17318', 'Saint-Clément-des-Baleines', 46.2355, -1.5386],
      ['17360', 'Sainte-Marie-de-Ré', 46.1559, -1.3232],
      ['17369', 'Saint-Martin-de-Ré', 46.1987, -1.3714],
    ] as const).map(([code, name, latitude, longitude]) => ({ code, name, department_code: '17', latitude, longitude, member_count: 0, place_count: 0 })),
  }],
};

export function render(page: PrerenderPage): { html: string; head: PrerenderHead } {
  const head: PrerenderHead = {};
  const html = renderToString(
    <PrerenderContext.Provider value={{ data: page.data, head }}>
      <StaticRouter location={page.path}>
        <AuthContext.Provider value={VISITOR}>
          <Routes>{PAGES.map(([path, Page]) => <Route key={path} path={path} element={<Page />} />)}</Routes>
        </AuthContext.Provider>
      </StaticRouter>
    </PrerenderContext.Provider>,
  );
  return { html, head };
}
