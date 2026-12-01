// Chat rooms. Each zone picks its own among these (zones.salons, set by the
// admins): surf or boats make no sense everywhere, and a few busy rooms beat
// many empty ones. Same list as the database checks (migration zone_salons).
export const SALONS = [
  { id: 'general', emoji: '💬' },
  { id: 'sorties', emoji: '🎟️' },
  { id: 'sport', emoji: '🏃' },
  { id: 'randonnee', emoji: '🥾' },
  { id: 'velo', emoji: '🚲' },
  { id: 'famille', emoji: '👨‍👩‍👧' },
  { id: 'emploi', emoji: '💼' },
  { id: 'animaux', emoji: '🐾' },
  { id: 'apero', emoji: '🍷' },
  { id: 'plage', emoji: '🏖️' },
  { id: 'surf', emoji: '🏄' },
  { id: 'bateau', emoji: '⛵' },
] as const;

export type SalonId = typeof SALONS[number]['id'];

/** What a new zone starts with. */
export const DEFAULT_SALONS: readonly SalonId[] = ['general', 'sorties', 'sport', 'famille', 'emploi'];

/** Rooms, and kinds of outings, kept for adults. */
export const ADULT_THEME = 'apero';
/** Kinds of outings that only exist by the sea: offered where the zone has the matching room. */
const SEA_THEMES: readonly string[] = ['plage', 'surf', 'bateau'];

type ZoneSalons = { salons?: string[] | null } | null;

/** Rooms of a zone this member can enter, in the order chosen by the admins. */
export function salonsFor(zone: ZoneSalons, isMinor: boolean) {
  return (zone?.salons ?? [])
    .map(id => SALONS.find(s => s.id === id))
    .filter((s): s is typeof SALONS[number] => !!s && !(isMinor && s.id === ADULT_THEME));
}

/** Kinds of outings this member can be offered in this zone. */
export function outingCategoriesFor<T extends { value: string }>(categories: readonly T[], zone: ZoneSalons, isMinor: boolean): T[] {
  const salons = zone?.salons ?? [];
  return categories.filter(c => (!SEA_THEMES.includes(c.value) || salons.includes(c.value)) && !(isMinor && c.value === ADULT_THEME));
}
