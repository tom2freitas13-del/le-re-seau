import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';

/** Why a decision is taken; shown to the member (moderation.grounds.*). Same list as the database check. */
export const MODERATION_GROUNDS = [
  'harcelement', 'contenu_inapproprie', 'illegal', 'mineurs', 'vie_privee',
  'faux_profil', 'arnaque', 'spam', 'rencontre', 'autre',
] as const;
export type ModerationGround = typeof MODERATION_GROUNDS[number];

export type ModeratedContent =
  | 'salon_message' | 'forum_post' | 'forum_comment' | 'feed_post' | 'feed_comment' | 'activity' | 'job_offer'
  | 'job_request' | 'story' | 'message' | 'group_message' | 'poi_review' | 'user_review';

export type MyDecision = Database['public']['Functions']['my_moderation_decisions']['Returns'][number];
export type PendingAppeal = Database['public']['Functions']['admin_pending_appeals']['Returns'][number];

export const EXPLANATION_MIN = 10;
export const EXPLANATION_MAX = 1000;
export const APPEAL_MAX = 2000;

const APPEAL_MONTHS = 6;

/** A decision can be contested once, within six months. */
export function canAppeal(d: Pick<MyDecision, 'appealed_at' | 'created_at'>, now = new Date()): boolean {
  if (d.appealed_at) return false;
  const limit = new Date(d.created_at);
  limit.setMonth(limit.getMonth() + APPEAL_MONTHS);
  return now < limit;
}

export interface Decision { ground: ModerationGround; explanation: string; reportId?: string }

export async function removeContent(type: ModeratedContent, id: string, d: Decision): Promise<boolean> {
  const { error } = await supabase.rpc('moderate_remove', { ttype: type, tid: id, ground: d.ground, explanation: d.explanation, report: d.reportId });
  return !error;
}

export async function suspendMember(userId: string, d: Decision): Promise<boolean> {
  const { error } = await supabase.rpc('moderate_suspend', { target: userId, ground: d.ground, explanation: d.explanation, report: d.reportId });
  return !error;
}

export async function warnMember(userId: string, d: Decision): Promise<boolean> {
  const { error } = await supabase.rpc('moderate_warn', { target: userId, ground: d.ground, explanation: d.explanation, report: d.reportId });
  return !error;
}

export async function restoreMember(userId: string): Promise<boolean> {
  const { error } = await supabase.rpc('moderate_restore', { target: userId });
  return !error;
}
