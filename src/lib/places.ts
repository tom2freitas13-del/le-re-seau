/** Kinds of places shown on the map and the outings page. Same list as the database check (migration places_import). */
export const PLACE_CATEGORIES = [
  { value: 'plage', emoji: '🏖️', bg: 'bg-ocean-light' },
  { value: 'nature', emoji: '🥾', bg: 'bg-pine-light' },
  { value: 'parc', emoji: '🌳', bg: 'bg-pine-light' },
  { value: 'velo', emoji: '🚲', bg: 'bg-pine-light' },
  { value: 'culture', emoji: '🎭', bg: 'bg-sand-light' },
  { value: 'patrimoine', emoji: '🏰', bg: 'bg-sand-light' },
  { value: 'surf', emoji: '🏄', bg: 'bg-ocean-light' },
  { value: 'apero', emoji: '🍹', bg: 'bg-sand-light' },
  { value: 'sport', emoji: '🎾', bg: 'bg-sand-light' },
  { value: 'bateau', emoji: '⛵', bg: 'bg-ocean-light' },
  { value: 'marche', emoji: '🧺', bg: 'bg-pine-light' },
  { value: 'festival', emoji: '🎷', bg: 'bg-sand-light' },
] as const;

export type PlaceCategory = typeof PLACE_CATEGORIES[number]['value'];

const byValue = new Map<string, typeof PLACE_CATEGORIES[number]>(PLACE_CATEGORIES.map(c => [c.value, c]));

export function placeStyle(category: string): { emoji: string; bg: string } {
  return byValue.get(category) ?? { emoji: '📍', bg: 'bg-muted' };
}

/** Categories that have at least one place, in display order. */
export function presentCategories(places: { category: string }[]) {
  const present = new Set(places.map(p => p.category));
  return PLACE_CATEGORIES.filter(c => present.has(c.value));
}
