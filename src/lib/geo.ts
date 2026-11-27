// Distance orthodromique (haversine), même formule que public.distance_km()
// côté base, pour trier / filtrer côté client sans aller-retour serveur.
const EARTH_RADIUS_KM = 6371;
const rad = (deg: number) => (deg * Math.PI) / 180;

export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const a = Math.sin(rad(lat2 - lat1) / 2) ** 2
    + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

type Located = { latitude?: number | null; longitude?: number | null };

/** Distance entre deux éléments localisés, ou null si l'un n'a pas de coordonnées. */
export function distanceBetween(a: Located | null | undefined, b: Located | null | undefined): number | null {
  if (a?.latitude == null || a.longitude == null || b?.latitude == null || b.longitude == null) return null;
  return distanceKm(a.latitude, a.longitude, b.latitude, b.longitude);
}

/** "800 m", "4 km", "12 km" — arrondi lisible pour l'affichage. */
export function formatDistance(km: number): string {
  if (km < 1) return `${Math.max(100, Math.round(km * 10) * 100)} m`;
  if (km < 10) return `${Math.round(km * 10) / 10} km`.replace('.', ',');
  return `${Math.round(km)} km`;
}
