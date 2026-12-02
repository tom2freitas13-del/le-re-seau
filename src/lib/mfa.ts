import { supabase } from '@/integrations/supabase/client';

// Second sign-in step (Supabase Auth MFA, authenticator app / TOTP). Offered to
// staff: once set up, their powers need it (migration staff_two_factor).

export interface AssuranceLevel { currentLevel: string | null; nextLevel: string | null }

/** An app is set up, and this session has not given its code yet. */
export function secondStepPending(level: AssuranceLevel | null | undefined): boolean {
  return !!level && level.nextLevel === 'aal2' && level.currentLevel !== 'aal2';
}

/** Digits only, at most 6 (codes are often pasted with spaces). */
export const cleanCode = (raw: string) => raw.replace(/\D/g, '').slice(0, 6);

export interface Factor { id: string; status: string }

/** The app set up for this account, if any (`totp` only lists finished setups). */
export async function activeFactor(): Promise<Factor | null> {
  const { data } = await supabase.auth.mfa.listFactors();
  return data?.totp?.[0] ?? null;
}

/** Null when the code was right: the session then has the second step. */
export async function checkCode(factorId: string, code: string): Promise<string | null> {
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code });
  return error ? error.message : null;
}
