import { useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, Loader2, Map, MapPin, Search } from 'lucide-react';
import CommunePicker from '@/components/CommunePicker';
import { Commune, departmentCommunes, intercommunalityCommunes, searchDepartments, searchIntercommunalities } from '@/lib/communes';
import { cn } from '@/lib/utils';

interface CommuneSourcePickerProps {
  /** Appelé avec les communes choisies (une seule, ou toutes celles d'une intercommunalité). */
  onPick: (communes: Commune[], sourceLabel: string) => void;
}

type Mode = 'epci' | 'department' | 'commune';

interface Source { code: string; label: string; population: number | null }

const SEARCH: Record<'epci' | 'department', {
  search: (query: string, signal: AbortSignal) => Promise<Source[]>;
  communes: (code: string) => Promise<Commune[]>;
}> = {
  epci: {
    search: async (q, signal) => (await searchIntercommunalities(q, signal)).map(e => ({ code: e.code, label: e.name, population: e.population })),
    communes: intercommunalityCommunes,
  },
  department: {
    search: async (q, signal) => (await searchDepartments(q, signal)).map(d => ({ code: d.code, label: `${d.name} (${d.code})`, population: null })),
    communes: departmentCommunes,
  },
};

/**
 * Choix des communes à rattacher à une zone (écran admin) : une
 * intercommunalité entière (« CC de l'Ile de Ré », « Métropole de Lyon »…),
 * un département, ou une commune isolée. Données : API Géo officielle.
 */
export default function CommuneSourcePicker({ onPick }: CommuneSourcePickerProps) {
  const { t } = useTranslation();
  const id = useId();
  const [mode, setMode] = useState<Mode>('epci');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Source[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [loadingCode, setLoadingCode] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (mode === 'commune') return;
    const q = query.trim();
    if (q.length < 2) { setResults(null); setSearching(false); return; }
    const controller = new AbortController();
    setSearching(true);
    const handle = setTimeout(async () => {
      const found = await SEARCH[mode].search(q, controller.signal);
      if (controller.signal.aborted) return;
      setResults(found);
      setSearching(false);
    }, 250);
    return () => { clearTimeout(handle); controller.abort(); };
  }, [query, mode]);

  const changeMode = (next: Mode) => {
    setMode(next);
    setQuery('');
    setResults(null);
    setFailed(false);
  };

  const pick = async (source: Source) => {
    if (mode === 'commune') return;
    setLoadingCode(source.code);
    setFailed(false);
    const communes = await SEARCH[mode].communes(source.code);
    setLoadingCode(null);
    if (communes.length === 0) { setFailed(true); return; }
    onPick(communes, source.label);
    setQuery('');
    setResults(null);
  };

  return (
    <div className="space-y-3">
      <div role="radiogroup" aria-label={t('admin.zones.sourceLabel')} className="inline-flex flex-wrap rounded-3xl bg-secondary p-1">
        {([
          { value: 'epci', label: t('admin.zones.sourceEpci'), Icon: Building2 },
          { value: 'department', label: t('admin.zones.sourceDepartment'), Icon: Map },
          { value: 'commune', label: t('admin.zones.sourceCommune'), Icon: MapPin },
        ] as const).map(({ value, label, Icon }) => (
          <button key={value} type="button" role="radio" aria-checked={mode === value} onClick={() => changeMode(value)}
            className={cn('inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
              mode === value ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')}
            style={{ fontFamily: 'Jost, sans-serif' }}>
            <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {label}
          </button>
        ))}
      </div>

      {mode === 'commune' ? (
        <CommunePicker value={null} onChange={c => { if (c) onPick([c], c.name); }} />
      ) : (
        <div className="space-y-2">
          <div className="relative">
            <label htmlFor={`${id}-epci`} className="sr-only">{t(mode === 'department' ? 'admin.zones.departmentSearchLabel' : 'admin.zones.epciSearchLabel')}</label>
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" aria-hidden="true" />
            <input id={`${id}-epci`} value={query} onChange={e => setQuery(e.target.value)}
              placeholder={t(mode === 'department' ? 'admin.zones.departmentSearchPlaceholder' : 'admin.zones.epciSearchPlaceholder')}
              className="w-full pl-9 pr-9 py-3 rounded-xl border border-border bg-background text-base sm:text-sm outline-none focus:ring-2 focus:ring-primary/20"
              style={{ fontFamily: 'Jost, sans-serif' }} />
            {searching && <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground animate-spin" aria-hidden="true" />}
          </div>

          {results && !searching && (
            results.length === 0 ? (
              <p className="text-sm text-muted-foreground px-1" style={{ fontFamily: 'Jost, sans-serif' }}>{t(mode === 'department' ? 'admin.zones.departmentNotFound' : 'admin.zones.epciNotFound')}</p>
            ) : (
              <ul className="rounded-xl border border-border/60 divide-y divide-border/60 overflow-hidden">
                {results.map(e => (
                  <li key={e.code}>
                    <button type="button" onClick={() => pick(e)} disabled={loadingCode !== null}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 text-left text-sm hover:bg-secondary disabled:opacity-60 focus-visible:outline-none focus-visible:bg-secondary"
                      style={{ fontFamily: 'Jost, sans-serif' }}>
                      <Building2 className="h-4 w-4 text-primary flex-shrink-0" aria-hidden="true" />
                      <span className="flex-1">{e.label}</span>
                      {loadingCode === e.code
                        ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden="true" />
                        : e.population != null && (
                          <span className="text-xs text-muted-foreground">{t('admin.zones.population', { count: e.population, formatted: e.population.toLocaleString('fr-FR') })}</span>
                        )}
                    </button>
                  </li>
                ))}
              </ul>
            )
          )}
          {failed && <p role="alert" className="text-sm text-destructive px-1" style={{ fontFamily: 'Jost, sans-serif' }}>{t('admin.zones.epciLoadError')}</p>}
        </div>
      )}
    </div>
  );
}
