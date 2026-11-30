import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Hourglass, MapPin } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/lib/auth-context';
import { useZoneStatus } from '@/lib/useZoneStatus';
import type { Commune } from '@/lib/communes';
import { communeFromProfile, communeToProfileColumns } from '@/lib/profileLocation';
import { clearPendingCommune, readPendingCommune } from '@/lib/pendingCommune';
import CommunePicker from '@/components/CommunePicker';

/** Onboarding step: pick the commune, saved right away, with its zone status. */
export default function CommuneStep() {
  const { t } = useTranslation();
  const { user, refreshZone } = useAuth();
  const { status, isWaiting, reload } = useZoneStatus();
  const [commune, setCommune] = useState<Commune | null>(null);

  const save = async (next: Commune | null): Promise<boolean> => {
    if (!user) return false;
    const previous = commune;
    setCommune(next);
    const { error } = await supabase.from('profiles').update(communeToProfileColumns(next)).eq('user_id', user.id);
    if (error) {
      setCommune(previous);
      toast.error(t('profile.saveError'));
      return false;
    }
    await Promise.all([refreshZone(), reload()]);
    return true;
  };
  const saveRef = useRef(save);
  saveRef.current = save;

  // Loads the saved commune; without one, takes over the commune checked on
  // the home page before signing up.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    supabase.from('profiles').select('commune_code, commune_name, department_code, latitude, longitude')
      .eq('user_id', user.id).single()
      .then(async ({ data, error }) => {
        if (cancelled) return;
        const saved = communeFromProfile(data);
        setCommune(saved);
        const pending = readPendingCommune();
        if (error || !data || !pending) return;
        if (saved || await saveRef.current(pending)) clearPendingCommune();
      });
    return () => { cancelled = true; };
  }, [user]);

  return (
    <section aria-labelledby="commune-step-title" className="card-premium p-5 space-y-3">
      <h2 id="commune-step-title" className="font-display text-lg font-semibold flex items-center gap-2">
        <MapPin className="h-5 w-5 text-primary" strokeWidth={1.5} aria-hidden="true" /> {t('welcome.communeTitle')}
      </h2>
      <p className="text-sm text-muted-foreground leading-relaxed" style={{ fontFamily: 'Jost, sans-serif' }}>{t('welcome.communeDesc')}</p>
      <CommunePicker value={commune} onChange={save} />
      <div role="status" aria-live="polite" style={{ fontFamily: 'Jost, sans-serif' }}>
        {commune && status?.zone_status === 'open' && (
          <p className="flex items-start gap-2 text-sm text-pine">
            <CheckCircle2 className="h-4 w-4 flex-shrink-0 mt-0.5" aria-hidden="true" /> {t('welcome.communeOpen', { zone: status.zone_name })}
          </p>
        )}
        {commune && isWaiting && status && (
          <p className="flex items-start gap-2 text-sm text-foreground/80">
            <Hourglass className="h-4 w-4 text-gold flex-shrink-0 mt-0.5" aria-hidden="true" /> {t('welcome.communeWaiting', { shown: status.shown_zone_name })}
          </p>
        )}
      </div>
    </section>
  );
}
