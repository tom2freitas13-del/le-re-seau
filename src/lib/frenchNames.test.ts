import { describe, it, expect } from 'vitest';
import { atPlace, ofPlace } from './frenchNames';

describe('names of communes in a French sentence', () => {
  it.each([
    ['Le Bois-Plage-en-Ré', 'au Bois-Plage-en-Ré', 'du Bois-Plage-en-Ré'],
    ['Les Portes-en-Ré', 'aux Portes-en-Ré', 'des Portes-en-Ré'],
    ['La Flotte', 'à La Flotte', 'de La Flotte'],
    ['L\'Houmeau', 'à L\'Houmeau', 'de L\'Houmeau'],
    ['Ars-en-Ré', 'à Ars-en-Ré', 'd\'Ars-en-Ré'],
    ['Évreux', 'à Évreux', 'd\'Évreux'],
    ['Œuilly', 'à Œuilly', 'd\'Œuilly'],
    ['Loix', 'à Loix', 'de Loix'],
    ['Lesparre-Médoc', 'à Lesparre-Médoc', 'de Lesparre-Médoc'],
    ['Honfleur', 'à Honfleur', 'de Honfleur'],
    ['Saint-Martin-de-Ré', 'à Saint-Martin-de-Ré', 'de Saint-Martin-de-Ré'],
  ])('%s', (name, at, of) => {
    expect(atPlace(name)).toBe(at);
    expect(ofPlace(name)).toBe(of);
  });
});
