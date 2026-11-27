import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/lib/auth-context';

interface PresenceContextType {
  onlineUserIds: Set<string>;
  onlineCount: number;
  isOnline: (userId: string) => boolean;
}

const PresenceContext = createContext<PresenceContextType>({
  onlineUserIds: new Set(),
  onlineCount: 0,
  isOnline: () => false,
});

export const usePresence = () => useContext(PresenceContext);

const HEARTBEAT_MS = 60_000;

export function PresenceProvider({ children }: { children: ReactNode }) {
  const { user, zone } = useAuth();
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!user || !zone) { setOnlineUserIds(new Set()); return; }

    // Un canal de présence par zone : sur un canal unique, chaque arrivée /
    // départ serait diffusé à tous les connectés de France (coût quadratique).
    // Un correspondant d'une autre zone s'affiche via last_seen (« vu à l'instant »).
    const channel = supabase.channel(`online-users:${zone.id}`, {
      config: { presence: { key: user.id } },
    });

    const syncState = () => {
      const state = channel.presenceState();
      setOnlineUserIds(new Set(Object.keys(state)));
    };

    channel
      .on('presence', { event: 'sync' }, syncState)
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({ online_at: new Date().toISOString() });
        }
      });

    const touchLastSeen = () => {
      supabase.from('profiles').update({ last_seen: new Date().toISOString() }).eq('user_id', user.id).then();
    };
    const heartbeat = setInterval(touchLastSeen, HEARTBEAT_MS);

    return () => {
      clearInterval(heartbeat);
      touchLastSeen();
      supabase.removeChannel(channel);
    };
  }, [user, zone]);

  const value: PresenceContextType = {
    onlineUserIds,
    onlineCount: onlineUserIds.size,
    isOnline: (userId: string) => onlineUserIds.has(userId),
  };

  return <PresenceContext.Provider value={value}>{children}</PresenceContext.Provider>;
}
