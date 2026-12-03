/**
 * First segment of every page of the app (App.tsx). Zones live at the root
 * too (/ile-de-re, /ile-de-re/loix), so none of these can be a zone address:
 * the database refuses them (zones_slug_not_reserved).
 */
export const APP_SEGMENTS = [
  'about', 'activities', 'admin', 'auth', 'become-moderator', 'chat', 'community-rules', 'decisions', 'discussions', 'groups', 'jobs',
  'legal-notice', 'map', 'notifications', 'privacy', 'profile', 'reset-password', 'settings', 'social', 'terms', 'unsubscribe', 'welcome',
] as const;

/** Public page of a zone or of one of its communes. */
export function isZonePath(pathname: string): boolean {
  const [first] = pathname.split('/').filter(Boolean);
  return !!first && !(APP_SEGMENTS as readonly string[]).includes(first);
}
