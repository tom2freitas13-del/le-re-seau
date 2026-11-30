import { describe, it, expect } from 'vitest';
import { interestsFor, isMinor, isAgeLockError } from './minors';

describe('minors', () => {
  it.each([[15, true], [17, true], [18, false], [40, false], [null, false], [undefined, false]])('age %s is a minor: %s', (age, expected) => {
    expect(isMinor(age)).toBe(expected);
  });

  it('offers every interest but drinks to minors', () => {
    expect(interestsFor(16).map(i => i.value)).not.toContain('apéro');
    expect(interestsFor(16)).toHaveLength(interestsFor(18).length - 1);
    expect(interestsFor(null).map(i => i.value)).toContain('apéro');
  });

  it('recognises the age lock error of the database', () => {
    expect(isAgeLockError({ code: 'AG001' })).toBe(true);
    expect(isAgeLockError({ code: '23505' })).toBe(false);
    expect(isAgeLockError(null)).toBe(false);
  });
});
