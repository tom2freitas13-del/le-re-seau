import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Hourglass } from 'lucide-react';
import type { Commune } from '@/lib/communes';
import { clearPendingCommune, readPendingCommune, savePendingCommune } from '@/lib/pendingCommune';
import { atPlace } from '@/lib/frenchNames';
import { findZoneOfCommune } from '@/lib/zoneLookup';
import CommunePicker from '@/components/CommunePicker';

type Result =
  | { kind: 'idle' | 'checking' | 'waiting' | 'error' }
  | { kind: 'open'; zone: string };

/** "Is it open where I live?" — the question every new visitor has. */
export default function ZoneCheck() {
  const { t } = useTranslation();
  const [commune, setCommune] = useState<Commune | null>(readPendingCommune);
  const [result, setResult] = useState<Result>({ kind: 'idle' });
  const latest = useRef(0);

  const check = useCallback(async (code: string) => {
    const request = ++latest.current;
    setResult({ kind: 'checking' });
    let next: Result;
    try {
      const zone = await findZoneOfCommune(code);
      next = zone?.status === 'open' ? { kind: 'open', zone: zone.name } : { kind: 'waiting' };
    } catch {
      next = { kind: 'error' };
    }
    // A slower answer about a previous commune must not replace this one.
    if (request === latest.current) setResult(next);
  }, []);

  // Commune remembered from a previous visit.
  useEffect(() => {
    const remembered = readPendingCommune();
    if (remembered) check(remembered.code);
  }, [check]);

  const choose = (next: Commune | null) => {
    setCommune(next);
    if (!next) {
      latest.current++;
      clearPendingCommune();
      setResult({ kind: 'idle' });
      return;
    }
    savePendingCommune(next);
    check(next.code);
  };

  const cta = result.kind === 'open' ? 'home.zoneCheck.ctaOpen'
    : result.kind === 'waiting' ? 'home.zoneCheck.ctaWaiting'
    : 'home.zoneCheck.ctaDefault';

  return (
    <section aria-labelledby="zone-check-title" className="rounded-3xl bg-card text-foreground p-5 shadow-2xl space-y-3 text-left" style={{ fontFamily: 'Jost, sans-serif' }}>
      <h2 id="zone-check-title" className="font-display text-2xl font-semibold">{t('home.zoneCheck.title')}</h2>
      <CommunePicker value={commune} onChange={choose} />
      <div role="status" aria-live="polite" className="text-sm leading-relaxed">
        {result.kind === 'checking' && <p className="text-muted-foreground">{t('home.zoneCheck.checking')}</p>}
        {result.kind === 'open' && (
          <p className="flex items-start gap-2 font-medium text-pine">
            <CheckCircle2 className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
            <span>{t('home.zoneCheck.open', { zone: result.zone })}</span>
          </p>
        )}
        {result.kind === 'waiting' && commune && (
          <p className="flex items-start gap-2">
            <Hourglass className="h-5 w-5 flex-shrink-0 text-gold" aria-hidden="true" />
            <span>{t('home.zoneCheck.waiting', { commune: commune.name, atCommune: atPlace(commune.name) })}</span>
          </p>
        )}
        {result.kind === 'error' && <p>{t('home.zoneCheck.error')}</p>}
      </div>
      <Link to="/auth?mode=signup" className="btn-ocean block text-center py-3.5 text-base font-semibold">
        {t(cta)}
      </Link>
    </section>
  );
}
