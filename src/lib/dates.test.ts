import { describe, it, expect } from 'vitest';
import { localDateKey } from './dates';

describe('localDateKey', () => {
  it('uses the local calendar day, not the UTC one', () => {
    // 00:30 heure locale le 5 mars : le jour local est le 5, quel que soit le fuseau.
    expect(localDateKey(new Date(2026, 2, 5, 0, 30))).toBe('2026-03-05');
    expect(localDateKey(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
  });

  it('pads month and day', () => {
    expect(localDateKey(new Date(2026, 0, 7, 12))).toBe('2026-01-07');
  });
});
