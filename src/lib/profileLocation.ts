import type { Commune } from '@/lib/communes';

/**
 * Profile columns for a chosen commune (null clears the location). The
 * database recomputes the zone and, for a commune that belongs to a zone,
 * uses its official coordinates (see 076_geo_zones.sql).
 */
export function communeToProfileColumns(commune: Commune | null) {
  return {
    commune_code: commune?.code ?? null,
    commune_name: commune?.name ?? null,
    department_code: commune?.departmentCode ?? null,
    latitude: commune?.latitude ?? null,
    longitude: commune?.longitude ?? null,
    city: commune?.name ?? null,
  };
}

interface LocationRow {
  commune_code: string | null;
  commune_name: string | null;
  department_code: string | null;
  latitude: number | null;
  longitude: number | null;
}

/** Commune stored on a profile, or null when it is missing or incomplete. */
export function communeFromProfile(p: LocationRow | null | undefined): Commune | null {
  if (!p?.commune_code || !p.commune_name || !p.department_code || p.latitude == null || p.longitude == null) return null;
  return { code: p.commune_code, name: p.commune_name, departmentCode: p.department_code, latitude: p.latitude, longitude: p.longitude, postcodes: [] };
}
