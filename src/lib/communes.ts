// Recherche de communes françaises via l'API officielle "Découpage
// administratif" (geo.api.gouv.fr, Etalab) : gratuite, sans clé, sans
// traceur. On n'en garde que le centre de la commune, jamais une position
// GPS précise de la personne.

export interface Commune {
  code: string;            // code INSEE
  name: string;
  departmentCode: string;
  latitude: number;        // centre de la commune
  longitude: number;
  postcodes: string[];
}

interface ApiCommune {
  code?: string;
  nom?: string;
  codeDepartement?: string;
  codesPostaux?: string[];
  centre?: { coordinates?: [number, number] };
}

const API = 'https://geo.api.gouv.fr/communes';
const FIELDS = 'nom,code,codeDepartement,codesPostaux,centre';

function toCommune(c: ApiCommune): Commune | null {
  const coords = c.centre?.coordinates;
  if (!c.code || !c.nom || !c.codeDepartement || !coords) return null;
  return {
    code: c.code,
    name: c.nom,
    departmentCode: c.codeDepartement,
    latitude: coords[1],
    longitude: coords[0],
    postcodes: c.codesPostaux ?? [],
  };
}

async function fetchCommunes(params: Record<string, string>, signal?: AbortSignal): Promise<Commune[]> {
  const url = new URL(API);
  url.searchParams.set('fields', FIELDS);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  try {
    const res = await fetch(url.toString(), { signal });
    if (!res.ok) return [];
    const data: unknown = await res.json();
    if (!Array.isArray(data)) return [];
    return data.map(toCommune).filter((c): c is Commune => c !== null);
  } catch {
    return [];
  }
}

/** Recherche par nom (les plus peuplées d'abord) ou par code postal (5 chiffres). */
export function searchCommunes(query: string, signal?: AbortSignal): Promise<Commune[]> {
  const q = query.trim();
  if (/^\d{5}$/.test(q)) return fetchCommunes({ codePostal: q }, signal);
  if (q.length < 2) return Promise.resolve([]);
  return fetchCommunes({ nom: q, boost: 'population', limit: '8' }, signal);
}

/** Commune contenant un point (géolocalisation de l'appareil). */
export async function communeAt(latitude: number, longitude: number, signal?: AbortSignal): Promise<Commune | null> {
  const found = await fetchCommunes({ lat: String(latitude), lon: String(longitude) }, signal);
  return found[0] ?? null;
}

// ── Intercommunalités (EPCI) ────────────────────────────────────────────────
// Une zone correspond souvent à une intercommunalité (ex : « CC de l'Ile de
// Ré » = les 10 communes de l'île, « Métropole de Lyon »). Permet d'ajouter
// toutes ses communes d'un coup dans l'écran admin des zones.

export interface Intercommunality {
  code: string;            // SIREN de l'EPCI
  name: string;
  population: number | null;
}

/** Recherche d'intercommunalités par nom (les plus peuplées d'abord). */
export async function searchIntercommunalities(query: string, signal?: AbortSignal): Promise<Intercommunality[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = new URL('https://geo.api.gouv.fr/epcis');
  url.searchParams.set('nom', q);
  url.searchParams.set('fields', 'nom,code,population');
  url.searchParams.set('boost', 'population');
  url.searchParams.set('limit', '8');
  try {
    const res = await fetch(url.toString(), { signal });
    if (!res.ok) return [];
    const data: unknown = await res.json();
    if (!Array.isArray(data)) return [];
    return data
      .filter((e): e is { code: string; nom: string; population?: number } => typeof e?.code === 'string' && typeof e?.nom === 'string')
      .map(e => ({ code: e.code, name: e.nom, population: e.population ?? null }));
  } catch {
    return [];
  }
}

/** Toutes les communes d'une intercommunalité. */
export async function intercommunalityCommunes(epciCode: string, signal?: AbortSignal): Promise<Commune[]> {
  if (!/^\d{9}$/.test(epciCode)) return [];
  const url = new URL(`https://geo.api.gouv.fr/epcis/${epciCode}/communes`);
  url.searchParams.set('fields', FIELDS);
  try {
    const res = await fetch(url.toString(), { signal });
    if (!res.ok) return [];
    const data: unknown = await res.json();
    if (!Array.isArray(data)) return [];
    return data.map(toCommune).filter((c): c is Commune => c !== null);
  } catch {
    return [];
  }
}

// ── Départements ────────────────────────────────────────────────────────────

export interface Department {
  code: string;
  name: string;
}

/** Recherche d'un département par nom ou par numéro ("17", "2A", "974"). */
export async function searchDepartments(query: string, signal?: AbortSignal): Promise<Department[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = new URL('https://geo.api.gouv.fr/departements');
  url.searchParams.set(/^(\d{2,3}|2[ab])$/i.test(q) ? 'code' : 'nom', q.toUpperCase());
  url.searchParams.set('fields', 'nom,code');
  url.searchParams.set('limit', '8');
  try {
    const res = await fetch(url.toString(), { signal });
    if (!res.ok) return [];
    const data: unknown = await res.json();
    if (!Array.isArray(data)) return [];
    return data
      .filter((d): d is { code: string; nom: string } => typeof d?.code === 'string' && typeof d?.nom === 'string')
      .map(d => ({ code: d.code, name: d.nom }));
  } catch {
    return [];
  }
}

/** Toutes les communes d'un département (462 en Charente-Maritime). */
export async function departmentCommunes(code: string, signal?: AbortSignal): Promise<Commune[]> {
  if (!/^(\d{2,3}|2A|2B)$/.test(code)) return [];
  const url = new URL(`https://geo.api.gouv.fr/departements/${code}/communes`);
  url.searchParams.set('fields', FIELDS);
  try {
    const res = await fetch(url.toString(), { signal });
    if (!res.ok) return [];
    const data: unknown = await res.json();
    if (!Array.isArray(data)) return [];
    return data.map(toCommune).filter((c): c is Commune => c !== null);
  } catch {
    return [];
  }
}

/** Libellé affiché : "La Flotte (17)". */
export function communeLabel(c: { name: string; departmentCode: string }): string {
  return `${c.name} (${c.departmentCode})`;
}
