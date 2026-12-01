import type { Commune } from '@/lib/communes';

/**
 * Identifiant d'URL d'une zone : "Île de Ré" → "ile-de-re".
 * Même format que la contrainte en base (zones.slug).
 */
export function slugify(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '-')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 60)
    .replace(/-+$/g, '');
}

export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Format attendu par la fonction admin_add_zone_communes (zone_admin). */
export function toZoneCommunePayload(communes: Commune[]) {
  return communes.map(c => ({
    code: c.code,
    name: c.name,
    department_code: c.departmentCode,
    latitude: c.latitude,
    longitude: c.longitude,
  }));
}

/** Inscrits conseillés avant d'ouvrir une zone : en dessous, elle paraît vide. Un repère, pas une règle. */
export const OPENING_THRESHOLD = 50;

/** Zooms de carte proposés, du département au quartier. */
export const ZOOM_OPTIONS = [8, 9, 10, 11, 12, 13, 14] as const;
