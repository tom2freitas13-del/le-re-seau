import { ReactNode, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchPublicZone, PublicZone } from '@/lib/publicZones';
import { usePrerendered } from '@/lib/prerender';
import NotFound from '@/pages/NotFound';

type State = { slug: string; zone: PublicZone | null | undefined; failed: boolean };

/** Loads the public zone of an address: unknown zones get the 404 page, failures a retry. */
export default function ZoneLoader({ slug, children }: { slug: string; children: (zone: PublicZone) => ReactNode }) {
  const { t } = useTranslation();
  const prerendered = usePrerendered<PublicZone>(`zone:${slug}`);
  const [state, setState] = useState<State>({ slug, zone: prerendered, failed: false });

  const load = useCallback(async () => {
    try {
      setState({ slug, zone: await fetchPublicZone(slug), failed: false });
    } catch {
      // What was rendered at build time is better than an error.
      setState(prev => (prev.slug === slug && prev.zone ? prev : { slug, zone: undefined, failed: true }));
    }
  }, [slug]);

  useEffect(() => { load(); }, [load]);

  // Answer about another address, still on screen while this one loads.
  const current: State = state.slug === slug ? state : { slug, zone: undefined, failed: false };
  if (current.zone) return <>{children(current.zone)}</>;
  if (current.zone === null) return <NotFound />;
  if (current.failed) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-6 text-center" style={{ fontFamily: 'Jost, sans-serif' }}>
        <p role="alert">{t('zonePage.loadError')}</p>
        <button onClick={load} className="btn-ocean px-6 py-3">{t('moderation.retry')}</button>
      </div>
    );
  }
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary/20 border-t-primary motion-reduce:animate-none" />
    </div>
  );
}
