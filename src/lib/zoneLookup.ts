import { supabase } from '@/integrations/supabase/client';

export interface CommuneZone {
  name: string;
  status: 'open' | 'waitlist';
}

/**
 * Zone a commune belongs to, or null when no zone covers it yet. Readable
 * without an account. Throws when the answer could not be obtained, so that
 * "unknown" is never mistaken for "not open".
 */
export async function findZoneOfCommune(communeCode: string): Promise<CommuneZone | null> {
  const { data: link, error } = await supabase
    .from('zone_communes').select('zone_id').eq('commune_code', communeCode).maybeSingle();
  if (error) throw error;
  if (!link) return null;
  const { data: zone, error: zoneError } = await supabase
    .from('zones').select('name, status').eq('id', link.zone_id).maybeSingle();
  if (zoneError) throw zoneError;
  return zone;
}
