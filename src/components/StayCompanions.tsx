import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { avatarFallbackInitial } from '@/lib/constants';
import MiniProfileModal from '@/components/MiniProfileModal';

interface Companion { user_id: string; name: string | null; photo_url: string | null; age: number | null }

/** Top of /social: members around during my stay (stay_companions). Their dates are never shown. */
export default function StayCompanions() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [companions, setCompanions] = useState<Companion[]>([]);
  const [opened, setOpened] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    supabase.rpc('stay_companions').then(({ data }) => { if (!cancelled) setCompanions(data ?? []); });
    return () => { cancelled = true; };
  }, [user]);

  if (companions.length === 0) return null;

  return (
    <section aria-labelledby="stay-companions-title" className="mb-6" style={{ fontFamily: 'Jost, sans-serif' }}>
      <h2 id="stay-companions-title" className="font-display text-xl font-semibold">{t('stay.companionsTitle')}</h2>
      <p className="text-sm text-muted-foreground">{t('stay.companionsHint', { count: companions.length })}</p>
      <ul className="mt-3 flex gap-3 overflow-x-auto pb-1 -mx-4 px-4">
        {companions.map(c => (
          <li key={c.user_id} className="flex-shrink-0">
            <button type="button" onClick={() => setOpened(c.user_id)}
              className="flex w-20 flex-col items-center gap-1.5 rounded-xl p-1 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              {c.photo_url
                ? <img src={c.photo_url} alt="" width={56} height={56} loading="lazy" className="h-14 w-14 rounded-full object-cover" />
                : <span aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-full bg-ocean-light font-display text-xl text-primary">{avatarFallbackInitial(c.name)}</span>}
              <span className="w-full truncate text-sm">{c.name ?? t('stay.someone')}</span>
            </button>
          </li>
        ))}
      </ul>
      {opened && <MiniProfileModal userId={opened} onClose={() => setOpened(null)} />}
    </section>
  );
}
