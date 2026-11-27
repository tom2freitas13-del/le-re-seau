import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { searchAddress, reverseGeocode } from './geocoding';

describe('searchAddress', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('ne fait aucun appel réseau pour une requête trop courte', async () => {
    const result = await searchAddress('ab');
    expect(result).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('retourne les résultats avec des coordonnées valides', async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [
          { properties: { label: 'Plage de la Conche, Ars-en-Ré', city: 'Ars-en-Ré' }, geometry: { coordinates: [-1.51, 46.21] } },
        ],
      }),
    } as Response);
    const result = await searchAddress('Plage de la Conche');
    expect(result).toEqual([
      { label: 'Plage de la Conche, Ars-en-Ré', latitude: 46.21, longitude: -1.51, city: 'Ars-en-Ré' },
    ]);
  });

  it('biaise la recherche autour du point fourni, et cherche dans toute la France sinon', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ features: [] }) } as Response);
    await searchAddress('Place Bellecour', { latitude: 45.758, longitude: 4.8351 });
    const biased = new URL(vi.mocked(fetch).mock.calls[0][0] as string);
    expect(biased.searchParams.get('lat')).toBe('45.758');
    expect(biased.searchParams.get('lon')).toBe('4.8351');
    await searchAddress('Place Bellecour');
    const national = new URL(vi.mocked(fetch).mock.calls[1][0] as string);
    expect(national.searchParams.get('lat')).toBeNull();
  });

  it('filtre les résultats sans coordonnées', async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({
        features: [
          { properties: { label: 'Sans coordonnées' }, geometry: { coordinates: [null, null] } },
        ],
      }),
    } as Response);
    const result = await searchAddress('quelque chose');
    expect(result).toEqual([]);
  });

  it('retourne un tableau vide si l\'API répond en erreur', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false } as Response);
    const result = await searchAddress('quelque chose');
    expect(result).toEqual([]);
  });

  it('retourne un tableau vide si le réseau échoue', async () => {
    vi.mocked(fetch).mockRejectedValue(new Error('network down'));
    const result = await searchAddress('quelque chose');
    expect(result).toEqual([]);
  });
});

describe('reverseGeocode', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('retourne le label du premier résultat', async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ features: [{ properties: { label: 'Le Bois-Plage-en-Ré' } }] }),
    } as Response);
    const result = await reverseGeocode(46.18, -1.39);
    expect(result).toBe('Le Bois-Plage-en-Ré');
  });

  it('retourne null si aucun résultat (ex: en pleine mer)', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: true, json: async () => ({ features: [] }) } as Response);
    const result = await reverseGeocode(46.5, -2.0);
    expect(result).toBeNull();
  });

  it('retourne null si le réseau échoue', async () => {
    vi.mocked(fetch).mockRejectedValue(new Error('network down'));
    const result = await reverseGeocode(46.18, -1.39);
    expect(result).toBeNull();
  });
});
