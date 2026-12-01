import type { Commune } from '@/lib/communes';

// Commune a visitor checked on the home page, kept in their own browser until
// they sign up so that they are not asked twice. Never sent anywhere before.
const KEY = 'pending_commune';

export function savePendingCommune(commune: Commune): void {
  try { localStorage.setItem(KEY, JSON.stringify(commune)); } catch { /* storage blocked */ }
}

export function readPendingCommune(): Commune | null {
  try {
    const c: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return isCommune(c) ? c : null;
  } catch {
    return null;
  }
}

export function clearPendingCommune(): void {
  try { localStorage.removeItem(KEY); } catch { /* storage blocked */ }
}

function isCommune(c: unknown): c is Commune {
  if (typeof c !== 'object' || c === null) return false;
  const v = c as Record<string, unknown>;
  return typeof v.code === 'string' && typeof v.name === 'string' && typeof v.departmentCode === 'string'
    && typeof v.latitude === 'number' && typeof v.longitude === 'number' && Array.isArray(v.postcodes);
}
