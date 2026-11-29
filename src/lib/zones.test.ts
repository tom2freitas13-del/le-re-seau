import { describe, it, expect } from 'vitest';
import { slugify, SLUG_PATTERN, toZoneCommunePayload } from './zones';

describe('slugify', () => {
  it('builds URL-safe identifiers accepted by the database', () => {
    const cases: [string, string][] = [
      ['Île de Ré', 'ile-de-re'],
      ['Métropole de Lyon', 'metropole-de-lyon'],
      ["Pays d'Aix", 'pays-d-aix'],
      ['  Saint-Étienne  ', 'saint-etienne'],
      ['Nantes / Saint-Nazaire !', 'nantes-saint-nazaire'],
    ];
    for (const [input, expected] of cases) {
      expect(slugify(input)).toBe(expected);
      expect(expected).toMatch(SLUG_PATTERN);
    }
  });

  it('returns an empty string when nothing usable remains', () => {
    expect(slugify('—')).toBe('');
  });

  it('stays at most 60 characters without a trailing dash', () => {
    const slug = slugify('a'.repeat(59) + ' bcd');
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug).toMatch(SLUG_PATTERN);
  });
});

describe('toZoneCommunePayload', () => {
  it('maps communes to the database payload', () => {
    expect(toZoneCommunePayload([{ code: '17161', name: 'La Flotte', departmentCode: '17', latitude: 46.18, longitude: -1.32, postcodes: [] }]))
      .toEqual([{ code: '17161', name: 'La Flotte', department_code: '17', latitude: 46.18, longitude: -1.32 }]);
  });
});
