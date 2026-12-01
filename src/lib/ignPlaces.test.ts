import { describe, it, expect, vi, afterEach } from 'vitest';
import { buildUrl, IGN_CATEGORIES, parsePlaces, searchPlaces } from './ignPlaces';
import { PLACE_CATEGORIES } from './places';

const RODEZ = { code: '12202', name: 'Rodez' };
const LYON = { code: '69123', name: 'Lyon' };
const square = [[[[2, 44], [4, 44], [4, 46], [2, 46], [2, 44]]]];
const feature = (over: Record<string, string | null> = {}, coordinates: unknown = square) => ({
  geometry: { type: 'MultiPolygon', coordinates },
  properties: { cleabs: 'S1', nature: 'Musée', nature_detaillee: null, toponyme: 'Musée Fenaille', importance: '3', insee_commune: '12202', adresse_postale: '14 place Raynaldy', ...over },
});
const parse = (features: unknown[], categories = IGN_CATEGORIES, communes = [RODEZ, LYON]) => parsePlaces({ features }, communes, categories);
const filterOf = (url: string | null) => new URL(url!).searchParams.get('CQL_FILTER')!;

afterEach(() => vi.unstubAllGlobals());

describe('the question asked to the IGN', () => {
  it('names the communes by their official code, and only the wanted kinds', () => {
    const f = filterOf(buildUrl(['12202', '2A004'], ['plage', 'culture']));
    expect(f).toContain(`insee_commune IN ('12202','2A004')`);
    expect(f).toContain(`'Baignade surveillée'`);
    expect(f).toContain(`'Musée'`);
    expect(f).not.toContain('Piscine');
    expect(f).toContain(`etat_de_l_objet = 'En service'`);
  });

  it('covers the arrondissements of Paris, Lyon and Marseille', () => {
    expect(filterOf(buildUrl(['69123'], ['culture']))).toContain(`'69381','69382'`);
    expect(filterOf(buildUrl(['75056'], ['culture'])).match(/'751\d\d'/g)).toHaveLength(20);
  });

  it('escapes quotes, and lets nothing else than a commune code through', () => {
    expect(filterOf(buildUrl(['12202'], ['sport']))).toContain(`'Site d''escalade'`);
    expect(buildUrl([`12202') OR ('1'='1`, 'abc'], IGN_CATEGORIES)).toBeNull();
    expect(buildUrl(['12202'], [])).toBeNull();
    expect(filterOf(buildUrl(Array.from({ length: 90 }, (_, i) => `120${String(i).padStart(2, '0')}`), ['parc'])).match(/'120\d\d'/g)).toHaveLength(40);
  });

  it('only uses categories known by the app', () => {
    const known = PLACE_CATEGORIES.map(c => c.value);
    expect(IGN_CATEGORIES.filter(c => !known.includes(c))).toEqual([]);
  });
});

describe('reading the answer', () => {
  it('turns a place into something to show', () => {
    expect(parse([feature()])).toEqual([{
      source_id: 'S1', name: 'Musée Fenaille', category: 'culture', description: 'Musée à Rodez.', description_en: 'Museum in Rodez.',
      address: '14 place Raynaldy, Rodez', latitude: 45, longitude: 3, commune_code: '12202', notable: true,
    }]);
  });

  it('attaches an arrondissement to its city', () => {
    expect(parse([feature({ insee_commune: '69385' })])[0]).toMatchObject({ commune_code: '69123', description: 'Musée à Lyon.' });
  });

  it('puts the important ones first', () => {
    expect(parse([feature({ cleabs: 'A', toponyme: 'A', importance: '5' }), feature({ cleabs: 'Z', toponyme: 'Z', importance: '2' })]).map(p => [p.name, p.notable])).toEqual([['Z', true], ['A', false]]);
  });

  it('cleans names and addresses', () => {
    expect(parse([feature({ toponyme: 'la Pléiade', adresse_postale: 'sans objet' })])[0]).toMatchObject({ name: 'La Pléiade', address: 'Rodez' });
    expect(parse([feature({ adresse_postale: 'R DU VIEUX MARAIS' })])[0].address).toBe('R du vieux marais, Rodez');
    expect(parsePlaces({ features: [feature({ insee_commune: '17051' })] }, [{ code: '17051', name: 'Le Bois-Plage-en-Ré' }], IGN_CATEGORIES)[0].description).toBe('Musée au Bois-Plage-en-Ré.');
    expect(parse([feature({ adresse_postale: 'Place Clemenceau 12000 Rodez' })])[0].address).toBe('Place Clemenceau 12000 Rodez');
  });

  it('tells apart kinds that share a nature', () => {
    const kind = (nature: string, nature_detaillee: string | null) => parse([feature({ nature, nature_detaillee })])[0]?.category ?? null;
    expect(kind('Sports nautiques', 'Surf')).toBe('surf');
    expect(kind('Sports nautiques', 'Voile')).toBe('bateau');
    expect(kind('Sports nautiques', 'Plongée sous-marine')).toBeNull();
    expect(kind('Espace public', 'Parc')).toBe('parc');
    expect(kind('Espace public', 'Place')).toBeNull();
    expect(kind('Parc de loisirs', 'Base nautique')).toBe('bateau');
    expect(kind('Parc de loisirs', 'Base de loisirs')).toBe('sport');
    expect(kind('Monument', 'Monument aux morts')).toBeNull();
    expect(kind('Culte chrétien', 'Eglise')).toBeNull();
  });

  it('leaves out what is nameless, elsewhere, unwanted or without a position', () => {
    expect(parse([feature({ toponyme: null }), feature({ insee_commune: '75101' }), feature({}, []), feature({ cleabs: null }), feature({ nature: 'Mairie' })])).toEqual([]);
    expect(parse([feature()], ['plage'])).toEqual([]);
    expect(parsePlaces('autre chose', [RODEZ], IGN_CATEGORIES)).toEqual([]);
    expect(parse([feature(), feature()])).toHaveLength(1);
  });
});

describe('searching', () => {
  it('sends nothing but the query', async () => {
    const fetchFn = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ features: [feature()] }) });
    vi.stubGlobal('fetch', fetchFn);
    expect(await searchPlaces([RODEZ], ['culture'])).toHaveLength(1);
    expect(new URL(fetchFn.mock.calls[0][0]).host).toBe('data.geopf.fr');
    expect(await searchPlaces([], ['culture'])).toEqual([]);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('a failure is an error, never an empty list', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    await expect(searchPlaces([RODEZ], ['parc'])).rejects.toThrow('503');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: () => Promise.reject(new SyntaxError('<xml>')) }));
    await expect(searchPlaces([RODEZ], ['parc'])).rejects.toThrow();
  });
});
