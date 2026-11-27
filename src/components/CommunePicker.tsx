import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MapPin, Search, X, Loader2, LocateFixed } from 'lucide-react';
import { Commune, communeAt, communeLabel, searchCommunes } from '@/lib/communes';
import { cn } from '@/lib/utils';

interface CommunePickerProps {
  value: Commune | null;
  onChange: (commune: Commune | null) => void;
}

type GeoState = 'idle' | 'locating' | 'denied' | 'unavailable';

/**
 * Choix de la commune de résidence, partout en France : recherche par nom ou
 * code postal (API Géo officielle), ou détection depuis la position de
 * l'appareil. Seule la commune est retenue, jamais la position exacte.
 *
 * Combobox accessible (motif ARIA 1.2) : flèches haut/bas, Entrée, Échap.
 */
export default function CommunePicker({ value, onChange }: CommunePickerProps) {
  const { t } = useTranslation();
  const listId = useId();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Commune[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [geo, setGeo] = useState<GeoState>('idle');
  const [editing, setEditing] = useState(!value);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => { if (value) setEditing(false); }, [value]);

  // Recherche avec anti-rebond ; la requête précédente est annulée.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) { setResults([]); setSearched(false); setSearching(false); return; }
    const controller = new AbortController();
    setSearching(true);
    const handle = setTimeout(async () => {
      const found = await searchCommunes(q, controller.signal);
      if (controller.signal.aborted) return;
      setResults(found);
      setSearched(true);
      setSearching(false);
      setActive(found.length ? 0 : -1);
      setOpen(true);
    }, 250);
    return () => { clearTimeout(handle); controller.abort(); };
  }, [query]);

  const select = (c: Commune) => {
    onChange(c);
    setQuery('');
    setResults([]);
    setOpen(false);
    setEditing(false);
    setGeo('idle');
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) { setGeo('unavailable'); return; }
    setGeo('locating');
    navigator.geolocation.getCurrentPosition(
      async pos => {
        const c = await communeAt(pos.coords.latitude, pos.coords.longitude);
        if (c) select(c); else setGeo('unavailable');
      },
      err => setGeo(err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      // Précision basse : une commune suffit, et c'est plus rapide / économe.
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 600_000 },
    );
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && results.length) {
      e.preventDefault(); setOpen(true); setActive(i => (i + 1) % results.length);
    } else if (e.key === 'ArrowUp' && results.length) {
      e.preventDefault(); setOpen(true); setActive(i => (i <= 0 ? results.length - 1 : i - 1));
    } else if (e.key === 'Enter' && open && active >= 0 && results[active]) {
      e.preventDefault(); select(results[active]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  if (value && !editing) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-primary/30 bg-ocean-light px-3.5 py-3">
        <MapPin className="h-4 w-4 text-primary flex-shrink-0" aria-hidden="true" />
        <span className="flex-1 text-sm font-medium text-foreground" style={{ fontFamily: 'Jost, sans-serif' }}>
          {communeLabel(value)}
        </span>
        <button type="button"
          onClick={() => { setEditing(true); requestAnimationFrame(() => inputRef.current?.focus()); }}
          className="text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded px-1"
          style={{ fontFamily: 'Jost, sans-serif' }}>
          {t('communePicker.change')}
        </button>
        <button type="button" onClick={() => onChange(null)} aria-label={t('communePicker.clear')}
          className="h-8 w-8 -mr-1 flex items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-background/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  const showList = open && query.trim().length >= 2 && !searching && searched;

  return (
    <div className="space-y-2">
      <div className="relative">
        <label htmlFor={`${listId}-input`} className="sr-only">{t('communePicker.label')}</label>
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" aria-hidden="true" />
        <input
          ref={inputRef}
          id={`${listId}-input`}
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && active >= 0 ? `${listId}-opt-${active}` : undefined}
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          onFocus={() => results.length && setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder={t('communePicker.placeholder')}
          autoComplete="address-level2"
          className="w-full pl-9 pr-9 py-3 rounded-xl border border-border bg-background text-base sm:text-sm outline-none focus:ring-2 focus:ring-primary/20 transition-all"
          style={{ fontFamily: 'Jost, sans-serif' }}
        />
        {searching && <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground animate-spin" aria-hidden="true" />}

        {showList && (
          <ul id={listId} role="listbox" aria-label={t('communePicker.label')}
            className="absolute z-30 top-full mt-1 w-full bg-card rounded-xl shadow-lg border border-border/50 py-1 max-h-64 overflow-y-auto">
            {results.length === 0 ? (
              <li className="px-3 py-3 text-sm text-muted-foreground" style={{ fontFamily: 'Jost, sans-serif' }}>
                {t('communePicker.notFound')}
              </li>
            ) : results.map((c, i) => (
              <li key={c.code} id={`${listId}-opt-${i}`} role="option" aria-selected={i === active}
                onMouseDown={e => e.preventDefault()}
                onClick={() => select(c)}
                onMouseEnter={() => setActive(i)}
                className={cn('px-3 py-2.5 text-sm flex items-center gap-2 cursor-pointer', i === active && 'bg-secondary')}
                style={{ fontFamily: 'Jost, sans-serif' }}>
                <MapPin className="h-4 w-4 text-primary flex-shrink-0" aria-hidden="true" />
                <span className="flex-1">{c.name}</span>
                <span className="text-xs text-muted-foreground">{c.postcodes[0] ?? c.departmentCode}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button type="button" onClick={useMyLocation} disabled={geo === 'locating'}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded px-1 py-1 -ml-1"
          style={{ fontFamily: 'Jost, sans-serif' }}>
          {geo === 'locating'
            ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            : <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />}
          {geo === 'locating' ? t('communePicker.locating') : t('communePicker.useMyLocation')}
        </button>
        {value && (
          <button type="button" onClick={() => { setEditing(false); setQuery(''); }}
            className="text-xs text-muted-foreground hover:text-foreground px-1 py-1"
            style={{ fontFamily: 'Jost, sans-serif' }}>
            {t('communePicker.cancel')}
          </button>
        )}
      </div>

      <p role="status" aria-live="polite" className="text-[11px] text-muted-foreground leading-relaxed" style={{ fontFamily: 'Jost, sans-serif' }}>
        {geo === 'denied' && <span className="text-destructive">{t('communePicker.locationDenied')} </span>}
        {geo === 'unavailable' && <span className="text-destructive">{t('communePicker.locationUnavailable')} </span>}
        {t('communePicker.privacyNote')}
      </p>
    </div>
  );
}
