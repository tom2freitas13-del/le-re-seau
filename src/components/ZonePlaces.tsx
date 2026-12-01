import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Loader2, Search, Trash2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { placeStyle, PlaceCategory } from '@/lib/places';
import { FoundPlace, IGN_CATEGORIES, MAX_COMMUNES, searchPlaces } from '@/lib/ignPlaces';
import ConfirmDialog from '@/components/ConfirmDialog';
import PlaceCredit from '@/components/PlaceCredit';

const font = { fontFamily: 'Jost, sans-serif' } as const;
const ALL = 'all';
const MAX_IMPORT = 100;

interface Commune { code: string; name: string }
interface Place { id: string; name: string; category: string; source: 'manual' | 'ign' }

/** Admin screen: places of a zone, and how to add some from the national map (IGN). */
export default function ZonePlaces({ zoneId, communes }: { zoneId: string; communes: Commune[] }) {
  const { t } = useTranslation();
  const id = useId();
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [where, setWhere] = useState('');
  const [categories, setCategories] = useState<PlaceCategory[]>(IGN_CATEGORIES);
  const [state, setState] = useState<'idle' | 'searching' | 'failed'>('idle');
  const [found, setFound] = useState<FoundPlace[] | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);
  const [removing, setRemoving] = useState<Place | null>(null);
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from('points_of_interest').select('id, name, category, source').eq('zone_id', zoneId).order('name');
    setPlaces((data ?? []) as Place[]);
  }, [zoneId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => () => controller.current?.abort(), []);

  const canSearchAll = communes.length > 0 && communes.length <= MAX_COMMUNES;
  const selection = where || (canSearchAll ? ALL : communes[0]?.code ?? '');

  const search = async () => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    setState('searching');
    setFound(null);
    try {
      const target = selection === ALL ? communes : communes.filter(c => c.code === selection);
      const results = await searchPlaces(target, categories, current.signal);
      if (current.signal.aborted) return;
      setFound(results);
      setChosen(new Set(results.filter(p => p.notable).slice(0, MAX_IMPORT).map(p => p.source_id)));
      setState('idle');
    } catch {
      if (!current.signal.aborted) setState('failed');
    }
  };

  const toggle = (sourceId: string) => setChosen(prev => {
    const next = new Set(prev);
    if (!next.delete(sourceId)) next.add(sourceId);
    return next;
  });

  const importChosen = async () => {
    if (!found) return;
    const selected = found.filter(p => chosen.has(p.source_id)).slice(0, MAX_IMPORT).map(p => ({
      source_id: p.source_id, name: p.name, category: p.category, description: p.description, description_en: p.description_en,
      address: p.address, latitude: p.latitude, longitude: p.longitude, commune_code: p.commune_code,
    }));
    setImporting(true);
    const { data, error } = await supabase.rpc('admin_import_places', { zid: zoneId, places: selected });
    setImporting(false);
    if (error || !data?.[0]) { toast.error(t('places.importError')); return; }
    toast.success(t('places.imported', { count: data[0].added, skipped: data[0].skipped }));
    setFound(null);
    load();
  };

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    const { error } = await supabase.rpc('admin_delete_place', { place: removing.id });
    setBusy(false);
    setRemoving(null);
    if (error) { toast.error(t('places.removeError')); return; }
    load();
  };

  if (!places) return <div className="h-24 animate-pulse rounded-2xl bg-muted" />;
  const importedPlaces = places.filter(p => p.source === 'ign');

  return (
    <section className="card-premium space-y-4 p-5" aria-labelledby={`${id}-title`} style={font}>
      <div>
        <h4 id={`${id}-title`} className="text-sm font-semibold">{t('places.title', { count: places.length })}</h4>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t('places.hint')}</p>
      </div>

      {importedPlaces.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-medium text-primary">{t('places.importedList', { count: importedPlaces.length })}</summary>
          <ul className="mt-2 divide-y divide-border/60">
            {importedPlaces.map(p => (
              <li key={p.id} className="flex items-center gap-2 py-1.5 text-sm">
                <span aria-hidden="true">{placeStyle(p.category).emoji}</span>
                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                <button onClick={() => setRemoving(p)} aria-label={t('places.remove', { name: p.name })}
                  className="flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-destructive">
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {communes.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('places.needCommunes')}</p>
      ) : (
        <div className="space-y-3 border-t border-border/60 pt-4">
          <div>
            <label htmlFor={`${id}-where`} className="mb-1.5 block text-sm font-medium">{t('places.where')}</label>
            <select id={`${id}-where`} value={selection} onChange={e => setWhere(e.target.value)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-base outline-none focus:ring-2 focus:ring-primary/40 sm:text-sm">
              {canSearchAll && <option value={ALL}>{t('places.wholeZone')}</option>}
              {communes.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </div>
          <fieldset>
            <legend className="mb-1 text-sm font-medium">{t('places.what')}</legend>
            <div className="grid grid-cols-2 gap-x-4 sm:grid-cols-3">
              {IGN_CATEGORIES.map(c => (
                <label key={c} className="flex min-h-10 items-center gap-2 text-sm">
                  <input type="checkbox" checked={categories.includes(c)} className="h-5 w-5 accent-[hsl(var(--primary))]"
                    onChange={() => setCategories(prev => (prev.includes(c) ? prev.filter(x => x !== c) : [...prev, c]))} />
                  <span><span aria-hidden="true">{placeStyle(c).emoji}</span> {t(`activityCategories.${c}`)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <button onClick={search} disabled={state === 'searching' || categories.length === 0}
            className="btn-ocean flex w-full items-center justify-center gap-2 py-3 text-sm disabled:opacity-50">
            {state === 'searching' ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />}
            {t(state === 'searching' ? 'places.searching' : 'places.search')}
          </button>
          <div role="status" aria-live="polite" className="text-sm">
            {state === 'failed' && <p className="text-destructive">{t('places.searchError')}</p>}
            {found && found.length === 0 && <p>{t('places.nothing')}</p>}
          </div>
        </div>
      )}

      {found && found.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 text-sm">
            <p>{t('places.found', { count: found.length })}</p>
            <button onClick={() => setChosen(new Set(chosen.size === 0 ? found.slice(0, MAX_IMPORT).map(p => p.source_id) : []))} className="min-h-10 font-medium text-primary hover:underline">
              {t(chosen.size === 0 ? 'places.checkAll' : 'places.uncheckAll')}
            </button>
          </div>
          <ul className="max-h-96 divide-y divide-border/60 overflow-y-auto rounded-xl border border-border/60">
            {found.map(p => (
              <li key={p.source_id}>
                <label className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-secondary/60">
                  <input type="checkbox" checked={chosen.has(p.source_id)} onChange={() => toggle(p.source_id)} className="h-5 w-5 flex-shrink-0 accent-[hsl(var(--primary))]" />
                  <span aria-hidden="true">{placeStyle(p.category).emoji}</span>
                  <span className="min-w-0 flex-1"><span className="font-medium">{p.name}</span><br /><span className="text-xs text-muted-foreground">{p.description}</span></span>
                </label>
              </li>
            ))}
          </ul>
          <button onClick={importChosen} disabled={importing || chosen.size === 0 || chosen.size > MAX_IMPORT} className="btn-ocean w-full py-3 text-sm disabled:opacity-50">
            {t('places.import', { count: chosen.size })}
          </button>
          {chosen.size > MAX_IMPORT && <p className="text-xs text-destructive">{t('places.tooMany', { max: MAX_IMPORT })}</p>}
          <PlaceCredit />
        </div>
      )}

      {removing && (
        <ConfirmDialog message={t('places.removeConfirm', { name: removing.name })} confirming={busy} onCancel={() => setRemoving(null)} onConfirm={remove} />
      )}
    </section>
  );
}
