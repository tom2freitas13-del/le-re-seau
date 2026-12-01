import { INTEREST_OPTIONS } from '@/lib/constants';

// The rules themselves are enforced by the database (migration minor_protection); these
// helpers only keep the forms consistent with them.
export const ADULT_AGE = 18;

/** A declared age under 18. An unknown age is not considered a minor. */
export function isMinor(age: number | null | undefined): boolean {
  return age != null && age < ADULT_AGE;
}

/** Interests a member of this age can pick. */
export function interestsFor(age: number | null | undefined) {
  return INTEREST_OPTIONS.filter(o => o.value !== 'apéro' || !isMinor(age));
}

/** Age change refused by the database to protect minors. */
export function isAgeLockError(error: { code?: string } | null): boolean {
  return error?.code === 'AG001';
}
