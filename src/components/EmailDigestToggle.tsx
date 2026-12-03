import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Mail } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { cn } from '@/lib/utils';

/** Settings: the weekly summary by email, off until the member turns it on. */
export default function EmailDigestToggle() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    supabase.from('email_digest_subscriptions').select('user_id').eq('user_id', user.id).maybeSingle()
      .then(({ data }) => { if (!cancelled) setOn(!!data); });
    return () => { cancelled = true; };
  }, [user]);

  const toggle = async () => {
    if (!user || busy || on === null) return;
    setBusy(true);
    const { error } = on
      ? await supabase.from('email_digest_subscriptions').delete().eq('user_id', user.id)
      : await supabase.from('email_digest_subscriptions').insert({ user_id: user.id });
    setBusy(false);
    if (error) { toast.error(t('emailDigest.error')); return; }
    setOn(!on);
    toast.success(t(on ? 'emailDigest.turnedOff' : 'emailDigest.turnedOn'));
  };

  if (on === null) return null;

  return (
    <div className="card-premium p-5" style={{ fontFamily: 'Jost, sans-serif' }}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 id="email-digest-title" className="font-display text-xl font-semibold flex items-center gap-2">
            <Mail className="h-5 w-5 text-primary" strokeWidth={1.5} aria-hidden="true" /> {t('emailDigest.title')}
          </h3>
          <p id="email-digest-desc" className="mt-1 text-sm text-muted-foreground leading-relaxed">
            {t('emailDigest.description', { email: user?.email ?? '' })}
          </p>
        </div>
        <button type="button" role="switch" aria-checked={on} aria-labelledby="email-digest-title" aria-describedby="email-digest-desc"
          onClick={toggle} disabled={busy}
          className={cn('relative mt-1 h-7 w-12 flex-shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-60',
            on ? 'bg-primary' : 'bg-muted')}>
          <span aria-hidden="true" className={cn('absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform', on ? 'translate-x-6' : 'translate-x-1')} />
        </button>
      </div>
    </div>
  );
}
