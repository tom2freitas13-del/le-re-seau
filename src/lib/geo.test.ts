import { describe, it, expect } from 'vitest';
import { distanceKm, distanceBetween, formatDistance } from './geo';

describe('distanceKm', () => {
  it('matches known distances', () => {
    // Ars-en-Ré ↔ Rivedoux-Plage : ~18,6 km ; Paris ↔ Lyon : ~392 km.
    expect(distanceKm(46.2121, -1.5084, 46.1587, -1.2791)).toBeCloseTo(18.6, 0);
    expect(distanceKm(48.8566, 2.3522, 45.758, 4.8351)).toBeCloseTo(392, -1);
    expect(distanceKm(46.2, -1.4, 46.2, -1.4)).toBe(0);
  });
});

describe('distanceBetween', () => {
  it('returns null when a point has no coordinates', () => {
    expect(distanceBetween({ latitude: 46, longitude: -1 }, { latitude: null, longitude: null })).toBeNull();
    expect(distanceBetween(null, { latitude: 46, longitude: -1 })).toBeNull();
  });

  it('accepts coordinates at 0', () => {
    expect(distanceBetween({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 1 })).toBeCloseTo(111.2, 0);
  });
});

describe('formatDistance', () => {
  it('rounds for display', () => {
    expect(formatDistance(0.04)).toBe('100 m');
    expect(formatDistance(0.83)).toBe('800 m');
    expect(formatDistance(4.26)).toBe('4,3 km');
    expect(formatDistance(18.6)).toBe('19 km');
  });
});
