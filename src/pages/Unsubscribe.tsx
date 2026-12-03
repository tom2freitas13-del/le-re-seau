import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/integrations/supabase/client';
import { useSeo } from '@/lib/useSeo';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** /unsubscribe?token=… — the link at the bottom of the weekly email. No account needed. */
export default function Unsubscribe() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const [state, setState] = useState<'working' | 'done' | 'invalid'>('working');

  useSeo(t('emailDigest.unsubscribeMetaTitle'), t('emailDigest.unsubscribeMetaTitle'), '/unsubscribe', { noindex: true });

  useEffect(() => {
    if (!UUID.test(token)) { setState('invalid'); return; }
    let cancelled = false;
    supabase.rpc('unsubscribe_email_digest', { unsubscribe_token: token })
      .then(({ data, error }) => { if (!cancelled) setState(!error && data ? 'done' : 'invalid'); });
    return () => { cancelled = true; };
  }, [token]);

  if (state === 'working') return null;

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-6 py-10" style={{ fontFamily: 'Jost, sans-serif' }}>
      <div className="w-full max-w-sm">
        <h1 className="font-display text-4xl font-semibold">
          {t(state === 'done' ? 'emailDigest.unsubscribedTitle' : 'emailDigest.invalidTitle')}
        </h1>
        <p className="mt-3 text-base leading-relaxed text-foreground/85">
          {t(state === 'done' ? 'emailDigest.unsubscribedBody' : 'emailDigest.invalidBody')}
        </p>
        <Link to="/settings" className="btn-ocean mt-6 inline-flex min-h-12 items-center px-6 text-base font-semibold">
          {t('emailDigest.toSettings')}
        </Link>
      </div>
    </main>
  );
}
