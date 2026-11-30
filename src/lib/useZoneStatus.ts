import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { useAuth } from '@/lib/auth-context';

export type ZoneStatus = Database['public']['Functions']['my_zone_status']['Returns'][number];

/** Where the signed-in member stands (open zone, waitlist, or no zone yet). */
export function useZoneStatus() {
  const { user, zone } = useAuth();
  const [status, setStatus] = useState<ZoneStatus | null>(null);

  const reload = useCallback(async () => {
    if (!user) { setStatus(null); return; }
    const { data } = await supabase.rpc('my_zone_status');
    setStatus(data?.[0] ?? null);
  }, [user]);

  // Also refreshed when the effective zone changes (an admin opened it).
  useEffect(() => { reload(); }, [reload, zone?.id]);

  const isWaiting = !!status?.commune_name && status.zone_status !== 'open';
  return { status, isWaiting, reload };
}
