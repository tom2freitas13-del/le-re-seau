// Recherche d'adresse via l'API officielle du gouvernement français (IGN/Géoplateforme).
// Gratuite, sans clé API, pas de limite pour un usage normal.
// Doc : https://data.geopf.fr/geocodage/

export interface GeocodingResult {
  label: string;
  latitude: number;
  longitude: number;
  city: string | null;
}

// Les résultats sont biaisés autour d'un point (centre de la zone de
// l'utilisateur) pour départager les noms de lieux ambigus — "La Couarde"
// existe dans plusieurs départements. Sans point, recherche nationale.
export interface GeoPoint { latitude: number; longitude: number }

export async function searchAddress(query: string, near?: GeoPoint | null): Promise<GeocodingResult[]> {
  if (!query || query.trim().length < 3) return [];

  const url = new URL('https://data.geopf.fr/geocodage/search');
  url.searchParams.set('q', query.trim());
  url.searchParams.set('limit', '5');
  if (near) {
    url.searchParams.set('lat', String(near.latitude));
    url.searchParams.set('lon', String(near.longitude));
  }

  try {
    const res = await fetch(url.toString());
    if (!res.ok) return [];
    const data = await res.json();
    if (!data?.features) return [];

    interface IgnFeature {
      properties?: { label?: string; city?: string };
      geometry?: { coordinates?: [number, number] };
    }
    return data.features.map((f: IgnFeature) => ({
      label: f.properties?.label || query,
      latitude: f.geometry?.coordinates?.[1],
      longitude: f.geometry?.coordinates?.[0],
      city: f.properties?.city || null,
    })).filter((r: GeocodingResult) => r.latitude && r.longitude);
  } catch {
    return [];
  }
}

// Géocodage inverse : retrouve un nom de lieu lisible à partir de coordonnées GPS
// (utilisé quand l'utilisateur pointe directement un endroit sur la carte).
export async function reverseGeocode(lat: number, lon: number): Promise<string | null> {
  const url = new URL('https://data.geopf.fr/geocodage/reverse');
  url.searchParams.set('lat', String(lat));
  url.searchParams.set('lon', String(lon));

  try {
    const res = await fetch(url.toString());
    if (!res.ok) return null;
    const data = await res.json();
    return data?.features?.[0]?.properties?.label || null;
  } catch {
    return null;
  }
}
