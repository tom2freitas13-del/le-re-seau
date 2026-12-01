import { supabase } from '@/integrations/supabase/client';
import { findCityBySlug } from '@/lib/cityContent';
import { distanceKm } from '@/lib/geo';
import { slugify } from '@/lib/zones';

export interface PublicCommune {
  code: string;
  slug: string;
  name: string;
  department_code: string;
  latitude: number;
  longitude: number;
  member_count: number;
  place_count: number;
}

export interface PublicZone {
  id: string;
  slug: string;
  name: string;
  status: 'open' | 'waitlist';
  member_count: number;
  communes: PublicCommune[];
}

export type PublicZoneRow = Omit<PublicZone, 'communes'> & { communes: Omit<PublicCommune, 'slug'>[] };

/** Adds the address of each commune. Two communes of a zone can share a name: their code tells them apart. */
export function toPublicZone(row: PublicZoneRow): PublicZone {
  const bySlug = new Map<string, number>();
  for (const c of row.communes) bySlug.set(slugify(c.name), (bySlug.get(slugify(c.name)) ?? 0) + 1);
  return {
    ...row,
    communes: row.communes.map(c => {
      const slug = slugify(c.name);
      return { ...c, slug: bySlug.get(slug)! > 1 ? `${slug}-${c.code.toLowerCase()}` : slug };
    }),
  };
}

/** Null when there is no such zone; throws when the answer could not be obtained. */
export async function fetchPublicZone(slug: string): Promise<PublicZone | null> {
  const { data, error } = await supabase.rpc('public_zones', { only_slug: slug });
  if (error) throw error;
  const row = data?.[0];
  return row ? toPublicZone(row as PublicZoneRow) : null;
}

/** Villages of Île de Ré have a text of their own (cityVillages.*). */
export function ownText(zoneSlug: string, communeSlug: string) {
  return zoneSlug === 'ile-de-re' ? findCityBySlug(communeSlug) : undefined;
}

/**
 * Whether a page has something to say. Search engines treat hundreds of empty
 * pages as spam, so the others are neither listed nor indexed.
 */
export function isIndexable(zone: Pick<PublicZone, 'slug' | 'status'>, c: Pick<PublicCommune, 'slug' | 'member_count' | 'place_count'>): boolean {
  return zone.status === 'open' && (!!ownText(zone.slug, c.slug) || c.member_count > 0 || c.place_count > 0);
}

/** Other communes of the zone with a page, nearest first. */
export function nearbyCommunes(zone: PublicZone, from: PublicCommune, max = 12): PublicCommune[] {
  return zone.communes
    .filter(c => c.code !== from.code && isIndexable(zone, c))
    .map(c => ({ c, km: distanceKm(from.latitude, from.longitude, c.latitude, c.longitude) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, max)
    .map(x => x.c);
}
