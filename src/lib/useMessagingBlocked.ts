import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { isUuid } from '@/lib/utils';

/**
 * True when the current member cannot write first to this person (a minor who
 * is not close in age). `hasReceived`: they already wrote, so answering is
 * allowed. Display only: the database refuses the message anyway.
 */
export function useMessagingBlocked(partnerId: string | undefined, hasReceived: boolean): boolean {
  const { user } = useAuth();
  const [refused, setRefused] = useState(false);
  const userId = user?.id;

  useEffect(() => {
    setRefused(false);
    if (!userId || !isUuid(partnerId)) return;
    let cancelled = false;
    supabase.rpc('can_message', { receiver: partnerId }).then(({ data }) => {
      if (!cancelled) setRefused(data === false);
    });
    return () => { cancelled = true; };
  }, [userId, partnerId]);

  return refused && !hasReceived;
}
