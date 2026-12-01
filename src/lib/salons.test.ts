import { describe, it, expect } from 'vitest';
import { ACTIVITY_CATEGORIES } from './constants';
import { DEFAULT_SALONS, outingCategoriesFor, SALONS, salonsFor } from './salons';
import fr from '@/locales/fr.json';
import en from '@/locales/en.json';

const ids = (s: readonly { id: string }[]) => s.map(x => x.id);
const values = (c: readonly { value: string }[]) => c.map(x => x.value);

describe('salons', () => {
  it('follows the zone, in its order, ignoring what the app does not know', () => {
    expect(ids(salonsFor({ salons: ['surf', 'general', 'futur'] }, false))).toEqual(['surf', 'general']);
    expect(salonsFor(null, false)).toEqual([]);
    expect(salonsFor({ salons: undefined }, false)).toEqual([]);
  });

  it('hides drinks from minors', () => {
    expect(ids(salonsFor({ salons: ['apero', 'general'] }, true))).toEqual(['general']);
    expect(ids(salonsFor({ salons: ['apero', 'general'] }, false))).toEqual(['apero', 'general']);
  });

  it('every salon has a name and a description in both languages', () => {
    for (const s of SALONS) for (const locale of [fr, en]) {
      const entry = (locale.salons as Record<string, { label: string; desc: string }>)[s.id];
      expect(entry?.label, s.id).toBeTruthy();
      expect(entry?.desc, s.id).toBeTruthy();
    }
    expect(ids(SALONS)).toEqual(expect.arrayContaining([...DEFAULT_SALONS]));
  });
});

describe('kinds of outings', () => {
  it('sea outings are only offered where the zone has that room', () => {
    expect(values(outingCategoriesFor(ACTIVITY_CATEGORIES, { salons: ['general'] }, false))).toEqual(['velo', 'apero', 'randonnee', 'sport', 'autre']);
    expect(values(outingCategoriesFor(ACTIVITY_CATEGORIES, { salons: ['general', 'plage'] }, false))).toContain('plage');
  });

  it('drinks are not offered to minors', () => {
    expect(values(outingCategoriesFor(ACTIVITY_CATEGORIES, { salons: ['general', 'apero'] }, true))).not.toContain('apero');
  });
});
