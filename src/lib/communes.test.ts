import { describe, it, expect, vi, afterEach } from 'vitest';
import { searchCommunes, communeAt, communeLabel, searchIntercommunalities, intercommunalityCommunes, departmentCommunes, searchDepartments } from './communes';

const LA_FLOTTE = {
  nom: 'La Flotte', code: '17161', codeDepartement: '17', codesPostaux: ['17630'],
  centre: { type: 'Point', coordinates: [-1.3194, 46.1829] },
};

function mockFetch(body: unknown, ok = true) {
  const fn = vi.fn().mockResolvedValue({ ok, json: async () => body });
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe('searchCommunes', () => {
  it('searches by name, most populated first, and maps the API shape', async () => {
    const fetchFn = mockFetch([LA_FLOTTE]);
    const result = await searchCommunes('  la flotte ');
    const url = new URL(fetchFn.mock.calls[0][0]);
    expect(url.searchParams.get('nom')).toBe('la flotte');
    expect(url.searchParams.get('boost')).toBe('population');
    expect(result).toEqual([{
      code: '17161', name: 'La Flotte', departmentCode: '17',
      latitude: 46.1829, longitude: -1.3194, postcodes: ['17630'],
    }]);
  });

  it('searches by postcode when given 5 digits', async () => {
    const fetchFn = mockFetch([LA_FLOTTE]);
    await searchCommunes('17630');
    const url = new URL(fetchFn.mock.calls[0][0]);
    expect(url.searchParams.get('codePostal')).toBe('17630');
    expect(url.searchParams.get('nom')).toBeNull();
  });

  it('does not call the API for a single character', async () => {
    const fetchFn = mockFetch([]);
    expect(await searchCommunes('l')).toEqual([]);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('returns an empty list on HTTP or network errors, and skips incomplete entries', async () => {
    mockFetch([], false);
    expect(await searchCommunes('lyon')).toEqual([]);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    expect(await searchCommunes('lyon')).toEqual([]);
    mockFetch([{ nom: 'Sans centre', code: '00000', codeDepartement: '00' }, LA_FLOTTE]);
    expect((await searchCommunes('x y')).map(c => c.code)).toEqual(['17161']);
  });
});

describe('communeAt', () => {
  it('finds the commune containing a point', async () => {
    const fetchFn = mockFetch([LA_FLOTTE]);
    expect((await communeAt(46.18, -1.32))?.name).toBe('La Flotte');
    const url = new URL(fetchFn.mock.calls[0][0]);
    expect(url.searchParams.get('lat')).toBe('46.18');
    expect(url.searchParams.get('lon')).toBe('-1.32');
  });

  it('returns null outside France', async () => {
    mockFetch([]);
    expect(await communeAt(0, 0)).toBeNull();
  });
});

describe('intercommunalities', () => {
  it('searches intercommunalities by name', async () => {
    const fetchFn = mockFetch([{ nom: "CC de l'Ile de Ré", code: '241700459', population: 17891 }, { nom: 'sans code' }]);
    expect(await searchIntercommunalities('ile de re')).toEqual([{ code: '241700459', name: "CC de l'Ile de Ré", population: 17891 }]);
    expect(new URL(fetchFn.mock.calls[0][0]).pathname).toBe('/epcis');
  });

  it('lists the communes of an intercommunality, and rejects malformed codes', async () => {
    const fetchFn = mockFetch([LA_FLOTTE]);
    expect((await intercommunalityCommunes('241700459')).map(c => c.code)).toEqual(['17161']);
    expect(new URL(fetchFn.mock.calls[0][0]).pathname).toBe('/epcis/241700459/communes');
    expect(await intercommunalityCommunes('../communes')).toEqual([]);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});

describe('departments', () => {
  it('searches by name, or by number', async () => {
    const fetchFn = mockFetch([{ nom: 'Charente-Maritime', code: '17' }, { nom: 'sans code' }]);
    expect(await searchDepartments('charente')).toEqual([{ code: '17', name: 'Charente-Maritime' }]);
    await searchDepartments('17');
    await searchDepartments('2a');
    const params = fetchFn.mock.calls.map(c => new URL(c[0]).searchParams);
    expect(params.map(p => [p.get('nom'), p.get('code')])).toEqual([['CHARENTE', null], [null, '17'], [null, '2A']]);
    expect(await searchDepartments('1')).toEqual([]);
  });

  it('lists the communes of a department, and rejects malformed codes', async () => {
    const fetchFn = mockFetch([LA_FLOTTE]);
    expect((await departmentCommunes('17')).map(c => c.code)).toEqual(['17161']);
    expect(new URL(fetchFn.mock.calls[0][0]).pathname).toBe('/departements/17/communes');
    expect(await departmentCommunes('../epcis')).toEqual([]);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});

describe('communeLabel', () => {
  it('shows the department code', () => {
    expect(communeLabel({ name: 'Lyon', departmentCode: '69' })).toBe('Lyon (69)');
  });
});
