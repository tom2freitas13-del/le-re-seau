import { describe, it, expect, vi } from 'vitest';
import { isIndexable, nearbyCommunes, toPublicZone, PublicZoneRow } from './publicZones';

vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));

const commune = (code: string, name: string, over: Partial<PublicZoneRow['communes'][number]> = {}) =>
  ({ code, name, department_code: code.slice(0, 2), latitude: 45, longitude: 4, member_count: 0, place_count: 0, ...over });
const zone = (over: Partial<PublicZoneRow>): PublicZoneRow => ({ id: 'z', slug: 'rodez', name: 'Rodez', status: 'open', member_count: 0, communes: [], ...over });

describe('public zones', () => {
  it('keeps the addresses already indexed on Île de Ré', () => {
    const names = ['Saint-Clément-des-Baleines', 'Le Bois-Plage-en-Ré', 'Loix', 'La Flotte', 'Sainte-Marie-de-Ré'];
    const z = toPublicZone(zone({ slug: 'ile-de-re', communes: names.map((n, i) => commune(`1700${i}`, n)) }));
    expect(z.communes.map(c => c.slug)).toEqual(['saint-clement-des-baleines', 'le-bois-plage-en-re', 'loix', 'la-flotte', 'sainte-marie-de-re']);
  });

  it('tells apart communes with the same name', () => {
    const z = toPublicZone(zone({ communes: [commune('12001', 'Sainte-Colombe'), commune('12002', 'Sainte-Colombe'), commune('12003', 'Rodez')] }));
    expect(z.communes.map(c => c.slug)).toEqual(['sainte-colombe-12001', 'sainte-colombe-12002', 'rodez']);
  });

  it.each([
    ['rodez', 'open', 'rodez', 0, 0, false],
    ['rodez', 'open', 'rodez', 5, 0, true],
    ['rodez', 'open', 'rodez', 0, 2, true],
    ['rodez', 'waitlist', 'rodez', 50, 2, false],
    ['ile-de-re', 'open', 'loix', 0, 0, true],
    ['rodez', 'open', 'loix', 0, 0, false],
  ] as const)('%s (%s) / %s with %i members and %i places: indexable %s', (slug, status, communeSlug, member_count, place_count, expected) => {
    expect(isIndexable({ slug, status }, { slug: communeSlug, member_count, place_count })).toBe(expected);
  });

  it('suggests the nearest communes that have a page', () => {
    const z = toPublicZone(zone({ communes: [
      commune('1', 'Ici', { member_count: 5 }), commune('2', 'Loin', { member_count: 5, latitude: 46 }),
      commune('3', 'Vide', { latitude: 45.01 }), commune('4', 'Près', { place_count: 1, latitude: 45.1 }),
    ] }));
    expect(nearbyCommunes(z, z.communes[0]).map(c => c.name)).toEqual(['Près', 'Loin']);
    expect(nearbyCommunes(z, z.communes[0], 1).map(c => c.name)).toEqual(['Près']);
  });
});
