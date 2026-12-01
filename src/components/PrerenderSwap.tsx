import { useLayoutEffect } from 'react';
import { useAuth } from '@/lib/auth-context';
import { showLiveApp } from '@/lib/prerender';

/**
 * Placed next to the routes, inside their Suspense: only mounts once the page
 * has loaded. Waits for the session too, so that the live page is complete.
 */
export default function PrerenderSwap() {
  const { loading } = useAuth();
  useLayoutEffect(() => { if (!loading) showLiveApp(); }, [loading]);
  return null;
}
