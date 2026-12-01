import { supabase } from '@/integrations/supabase/client';

export interface PickableMember {
  user_id: string;
  name: string | null;
  photo_url: string | null;
}

/**
 * Adds people to a group one created and returns those really added: the
 * database skips blocked members and minors who are not close in age (minor_protection, groups_by_invitation).
 */
export async function addGroupMembers(groupId: string, members: PickableMember[]): Promise<PickableMember[]> {
  if (!members.length) return [];
  const { data } = await supabase.from('chat_group_members')
    .insert(members.map(m => ({ group_id: groupId, user_id: m.user_id })))
    .select('user_id');
  const added = new Set((data ?? []).map(r => r.user_id));
  return members.filter(m => added.has(m.user_id));
}
