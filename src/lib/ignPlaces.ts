import { atPlace } from '@/lib/frenchNames';
import type { PlaceCategory } from '@/lib/places';

// Places of a commune in the BD TOPO of the IGN (French mapping agency),
// through the Géoplateforme already used to search addresses: official, free,
// without a key, with the INSEE code of each place. Open licence (Etalab 2.0):
// the source is named wherever these places are shown.
// OpenStreetMap was tried first; its public query servers were too unreliable.

const API = 'https://data.geopf.fr/wfs/ows';
const LAYER = 'BDTOPO_V3:zone_d_activite_ou_d_interet';
const FIELDS = 'cleabs,nature,nature_detaillee,toponyme,importance,insee_commune,adresse_postale,geometrie';
const TIMEOUT_MS = 30_000;
const MAX_RESULTS = 500;
/** Communes searched at once. */
export const MAX_COMMUNES = 40;

interface Kind { nature: string; detail?: string[]; category: PlaceCategory; fr: string; en: string }

// First match wins. Without `detail`, any detail of that kind.
const KINDS: Kind[] = [
  { nature: 'Baignade surveillée', category: 'plage', fr: 'Baignade surveillée', en: 'Supervised swimming' },
  { nature: 'Sports nautiques', detail: ['Surf'], category: 'surf', fr: 'Spot de surf', en: 'Surf spot' },
  { nature: 'Sports nautiques', detail: ['Voile'], category: 'bateau', fr: 'Voile', en: 'Sailing' },
  { nature: 'Parc de loisirs', detail: ['Base nautique'], category: 'bateau', fr: 'Base nautique', en: 'Water sports centre' },
  { nature: 'Point de vue', category: 'nature', fr: 'Point de vue', en: 'Viewpoint' },
  { nature: 'Sentier de découverte', category: 'nature', fr: 'Sentier de découverte', en: 'Nature trail' },
  { nature: 'Parc zoologique', category: 'nature', fr: 'Parc animalier', en: 'Wildlife park' },
  { nature: 'Espace public', detail: ['Parc'], category: 'parc', fr: 'Parc', en: 'Park' },
  { nature: 'Espace public', detail: ['Jardin public', 'Jardin botanique'], category: 'parc', fr: 'Jardin', en: 'Garden' },
  { nature: 'Musée', category: 'culture', fr: 'Musée', en: 'Museum' },
  { nature: 'Ecomusée', category: 'culture', fr: 'Écomusée', en: 'Local museum' },
  { nature: 'Centre de documentation', detail: ['Bibliothèque', 'Médiathèque'], category: 'culture', fr: 'Bibliothèque', en: 'Library' },
  { nature: 'Salle de spectacle ou conférence', detail: ['Cinéma'], category: 'culture', fr: 'Cinéma', en: 'Cinema' },
  { nature: 'Salle de spectacle ou conférence', detail: ['Théâtre', 'Opéra'], category: 'culture', fr: 'Théâtre', en: 'Theatre' },
  { nature: 'Salle de spectacle ou conférence', detail: ['Centre culturel', 'Salle de spectacle'], category: 'culture', fr: 'Salle de spectacle', en: 'Venue' },
  { nature: 'Monument', category: 'patrimoine', fr: 'Monument', en: 'Monument' },
  { nature: 'Vestige archéologique', category: 'patrimoine', fr: 'Vestige archéologique', en: 'Archaeological site' },
  { nature: 'Mégalithe', category: 'patrimoine', fr: 'Mégalithe', en: 'Megalith' },
  { nature: 'Construction', category: 'patrimoine', fr: 'Patrimoine bâti', en: 'Heritage building' },
  { nature: 'Culte chrétien', detail: ['Cathédrale', 'Basilique'], category: 'patrimoine', fr: 'Édifice religieux', en: 'Religious building' },
  { nature: 'Piscine', category: 'sport', fr: 'Piscine', en: 'Swimming pool' },
  { nature: 'Patinoire', category: 'sport', fr: 'Patinoire', en: 'Ice rink' },
  { nature: 'Stade', category: 'sport', fr: 'Stade', en: 'Sports ground' },
  { nature: 'Site d\'escalade', category: 'sport', fr: 'Site d\'escalade', en: 'Climbing site' },
  { nature: 'Parc de loisirs', category: 'sport', fr: 'Parc de loisirs', en: 'Leisure park' },
  { nature: 'Centre équestre', category: 'sport', fr: 'Centre équestre', en: 'Riding centre' },
];

// War memorials are no outing idea.
const LEFT_OUT = ['Monument aux morts'];

/** Categories that can be searched, in display order. */
export const IGN_CATEGORIES: PlaceCategory[] = [...new Set(KINDS.map(k => k.category))];

export interface FoundPlace {
  source_id: string;
  name: string;
  category: PlaceCategory;
  description: string;
  description_en: string;
  address: string;
  latitude: number;
  longitude: number;
  commune_code: string;
  /** Important on the national map: worth suggesting first. */
  notable: boolean;
}

interface Commune { code: string; name: string }

interface Feature {
  properties?: Record<string, string | null | undefined>;
  geometry?: { type?: string; coordinates?: unknown };
}

// Paris, Lyon and Marseille: places carry the code of their arrondissement.
const ARRONDISSEMENTS: Record<string, [first: number, last: number]> = {
  75056: [75101, 75120], 69123: [69381, 69389], 13055: [13201, 13216],
};

function expand(code: string): string[] {
  const range = ARRONDISSEMENTS[code];
  return range ? Array.from({ length: range[1] - range[0] + 1 }, (_, i) => String(range[0] + i)) : [code];
}

const quoted = (values: Iterable<string>) => [...values].map(v => `'${v.replace(/'/g, '\'\'')}'`).join(',');

export function buildUrl(communeCodes: string[], categories: PlaceCategory[]): string | null {
  const codes = communeCodes.filter(c => /^([0-9]{2}|2A|2B)[0-9]{3}$/.test(c)).slice(0, MAX_COMMUNES).flatMap(expand);
  const natures = new Set(KINDS.filter(k => categories.includes(k.category)).map(k => k.nature));
  if (codes.length === 0 || natures.size === 0) return null;
  const url = new URL(API);
  const params = {
    SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: LAYER, OUTPUTFORMAT: 'application/json', SRSNAME: 'EPSG:4326',
    COUNT: String(MAX_RESULTS), PROPERTYNAME: FIELDS,
    CQL_FILTER: `insee_commune IN (${quoted(codes)}) AND nature IN (${quoted(natures)}) AND toponyme IS NOT NULL AND etat_de_l_objet = 'En service'`,
  };
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  return url.toString();
}

/** Middle of the box around a shape, enough for a marker. */
function centre(coordinates: unknown): { latitude: number; longitude: number } | null {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const visit = (c: unknown) => {
    if (!Array.isArray(c)) return;
    if (typeof c[0] === 'number' && typeof c[1] === 'number') {
      minX = Math.min(minX, c[0]); maxX = Math.max(maxX, c[0]);
      minY = Math.min(minY, c[1]); maxY = Math.max(maxY, c[1]);
    } else c.forEach(visit);
  };
  visit(coordinates);
  return Number.isFinite(minX) ? { latitude: (minY + maxY) / 2, longitude: (minX + maxX) / 2 } : null;
}

// Some addresses are all capitals.
const readable = (s: string) => (s === s.toUpperCase() ? capitalised(s.toLocaleLowerCase('fr')) : s);
const capitalised = (s: string) => s.charAt(0).toLocaleUpperCase('fr') + s.slice(1);

export function parsePlaces(data: unknown, communes: Commune[], categories: PlaceCategory[]): FoundPlace[] {
  const features = (data as { features?: Feature[] } | null)?.features;
  if (!Array.isArray(features)) return [];
  const byCode = new Map(communes.flatMap(c => expand(c.code).map(code => [code, c] as const)));
  const places = new Map<string, FoundPlace>();
  for (const { properties: p, geometry } of features) {
    const commune = p?.insee_commune ? byCode.get(p.insee_commune) : undefined;
    const name = p?.toponyme?.trim();
    const kind = KINDS.find(k => k.nature === p?.nature && (!k.detail || (!!p?.nature_detaillee && k.detail.includes(p.nature_detaillee))));
    const position = centre(geometry?.coordinates);
    if (!p?.cleabs || !commune || !name || !kind || !position || !categories.includes(kind.category)) continue;
    if (p.nature_detaillee && LEFT_OUT.includes(p.nature_detaillee)) continue;
    const street = p.adresse_postale && p.adresse_postale !== 'sans objet' ? readable(p.adresse_postale.trim()) : '';
    places.set(p.cleabs, {
      source_id: p.cleabs,
      name: capitalised(name).slice(0, 100),
      category: kind.category,
      description: `${kind.fr} ${atPlace(commune.name)}.`,
      description_en: `${kind.en} in ${commune.name}.`,
      address: street.toLowerCase().includes(commune.name.toLowerCase()) ? street : [street, commune.name].filter(Boolean).join(', '),
      ...position,
      commune_code: commune.code,
      notable: Number(p.importance) > 0 && Number(p.importance) <= 4,
    });
  }
  return [...places.values()].sort((a, b) => Number(b.notable) - Number(a.notable) || a.name.localeCompare(b.name, 'fr'));
}

/** Throws when the IGN could not answer. */
export async function searchPlaces(communes: Commune[], categories: PlaceCategory[], signal?: AbortSignal): Promise<FoundPlace[]> {
  const url = buildUrl(communes.map(c => c.code), categories);
  if (!url) return [];
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const res = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!res.ok) throw new Error(`IGN ${res.status}`);
  // Errors come as XML with a 200.
  return parsePlaces(await res.json(), communes, categories);
}
