import { isZonePath } from '@/lib/routes';

// Pages a member who has not declared an age can still open: sign-in, legal
// pages, and the settings, where the account can be deleted.
const EXEMPT = ['/about', '/auth', '/reset-password', '/community-rules', '/privacy', '/terms', '/legal-notice', '/settings'];

export function isAgeGateExempt(pathname: string): boolean {
  return EXEMPT.includes(pathname) || isZonePath(pathname);
}
