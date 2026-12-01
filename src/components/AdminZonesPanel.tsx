import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ArrowLeft, ChevronRight, Loader2, MapPinned, Plus, Trash2, X, Users } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { useAuth } from '@/lib/auth-context';
import { Commune, communeLabel } from '@/lib/communes';
import { OPENING_THRESHOLD, slugify, SLUG_PATTERN, toZoneCommunePayload, ZOOM_OPTIONS } from '@/lib/zones';
import CommuneSourcePicker from '@/components/CommuneSourcePicker';
import ConfirmDialog from '@/components/ConfirmDialog';
import ZonePlaces from '@/components/ZonePlaces';
import ModeratorApplications from '@/components/ModeratorApplications';
import { SALONS } from '@/lib/salons';
import { cn } from '@/lib/utils';

type ZoneOverview = Database['public']['Functions']['admin_zone_overview']['Returns'][number];
type ZoneDemand = Database['public']['Functions']['admin_zone_demand']['Returns'][number];
type DepartmentDemand = Database['public']['Functions']['admin_department_demand']['Returns'][number];
type ZoneStats = Database['public']['Functions']['admin_zone_stats']['Returns'][number];
type ZoneCommune = Database['public']['Tables']['zone_communes']['Row'];

// A department has hundreds of communes.
const MAX_COMMUNES_SHOWN = 40;

const font = { fontFamily: 'Jost, sans-serif' } as const;
const inputClass = 'w-full px-4 py-3 rounded-xl border border-border bg-background text-base sm:text-sm outline-none focus:ring-2 focus:ring-primary/20';

function StatusPill({ status }: { status: 'open' | 'waitlist' }) {
  const { t } = useTranslation();
  return (
    <span className={cn('pill text-[11px]', status === 'open' ? 'bg-pine-light text-pine' : 'bg-sand-light text-gold')}>
      {status === 'open' ? t('admin.zones.statusOpen') : t('admin.zones.statusWaitlist')}
    </span>
  );
}

/** How close a waiting list is to the recommended number of members. */
function WaitlistProgress({ count }: { count: number }) {
  const { t } = useTranslation();
  const ready = count >= OPENING_THRESHOLD;
  return (
    <div className="mt-2 max-w-xs">
      <div className="h-1.5 overflow-hidden rounded-full bg-secondary" aria-hidden="true">
        <div className={cn('h-full rounded-full', ready ? 'bg-pine' : 'bg-gold')} style={{ width: `${Math.min(100, (count / OPENING_THRESHOLD) * 100)}%` }} />
      </div>
      <p className={cn('mt-1 text-[11px]', ready ? 'font-medium text-pine' : 'text-muted-foreground')} style={font}>
        {ready ? t('admin.zones.readyToOpen') : t('admin.zones.waitlistProgress', { count, threshold: OPENING_THRESHOLD })}
      </p>
    </div>
  );
}

/**
 * Écran Admin → Zones : créer une communauté locale, choisir ses communes
 * (une par une ou par intercommunalité), l'ouvrir ou la mettre en liste
 * d'attente, et voir où se trouvent les membres sans zone ouverte.
 * Les règles (admin uniquement, zone par défaut protégée…) sont appliquées
 * côté base (migrations geo_zones, zone_admin) ; cet écran n'est qu'une interface.
 */
export default function AdminZonesPanel() {
  const { t } = useTranslation();
  const { refreshZone } = useAuth();
  const [zones, setZones] = useState<ZoneOverview[] | null>(null);
  const [demand, setDemand] = useState<ZoneDemand[] | null>(null);
  const [departments, setDepartments] = useState<DepartmentDemand[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [view, setView] = useState<{ kind: 'list' } | { kind: 'new' } | { kind: 'edit'; id: string }>({ kind: 'list' });

  const load = useCallback(async () => {
    const [z, d, dep] = await Promise.all([
      supabase.rpc('admin_zone_overview'),
      supabase.rpc('admin_zone_demand', { max_rows: 30 }),
      supabase.rpc('admin_department_demand'),
    ]);
    if (z.error || d.error) { setLoadError(true); return; }
    setLoadError(false);
    setZones(z.data ?? []);
    setDemand(d.data ?? []);
    setDepartments(dep.data ?? []);
  }, []);

  useEffect(() => { load(); }, [load]);

  // La zone de l'admin lui-même peut avoir changé (ouverture, communes…).
  const changed = useCallback(() => { load(); refreshZone(); }, [load, refreshZone]);

  if (view.kind === 'new') {
    return (
      <ZoneCreateForm
        onCancel={() => setView({ kind: 'list' })}
        onCreated={id => { changed(); setView({ kind: 'edit', id }); }}
      />
    );
  }

  const editing = view.kind === 'edit' ? zones?.find(z => z.id === view.id) : undefined;
  if (view.kind === 'edit' && editing && zones) {
    return (
      <ZoneEditor
        key={editing.id}
        zone={editing}
        zones={zones}
        onChanged={changed}
        onBack={() => setView({ kind: 'list' })}
        onDeleted={() => { changed(); setView({ kind: 'list' }); }}
      />
    );
  }

  if (loadError) {
    return (
      <div className="text-center py-12 space-y-3">
        <p className="text-sm text-muted-foreground" style={font}>{t('admin.zones.loadError')}</p>
        <button onClick={load} className="text-sm font-medium text-primary hover:underline" style={font}>{t('admin.zones.retry')}</button>
      </div>
    );
  }

  if (!zones || !demand) {
    return <div className="space-y-3">{[1, 2, 3].map(i => <div key={i} className="h-20 rounded-2xl bg-muted animate-pulse" />)}</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-muted-foreground" style={{ ...font, lineHeight: 1.5 }}>{t('admin.zones.subtitle')}</p>
        <button onClick={() => setView({ kind: 'new' })}
          className="btn-ocean flex items-center gap-1.5 py-2 px-3.5 text-sm flex-shrink-0">
          <Plus className="h-4 w-4" aria-hidden="true" /> {t('admin.zones.newZone')}
        </button>
      </div>

      <ul className="space-y-2">
        {zones.map(z => (
          <li key={z.id}>
            <button onClick={() => setView({ kind: 'edit', id: z.id })}
              className="card-premium p-4 w-full text-left flex items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
              <div className="h-10 w-10 rounded-2xl bg-ocean-light flex items-center justify-center flex-shrink-0">
                <MapPinned className="h-5 w-5 text-primary" strokeWidth={1.5} aria-hidden="true" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium text-sm" style={font}>{z.name}</span>
                  <StatusPill status={z.status} />
                  {z.is_default && <span className="pill bg-ocean-light text-primary text-[11px]">{t('admin.zones.defaultBadge')}</span>}
                </div>
                <p className="text-xs text-muted-foreground mt-0.5" style={font}>
                  {t('admin.zones.communesCount', { count: z.commune_count })} · {t('admin.zones.membersCount', { count: z.member_count })}
                </p>
                {z.status === 'waitlist' && <WaitlistProgress count={z.member_count} />}
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground flex-shrink-0" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>

      <ModeratorApplications zones={zones} />

      <section aria-labelledby="zone-demand-title" className="card-premium p-5">
        <h3 id="zone-demand-title" className="font-display text-lg font-semibold flex items-center gap-2">
          <Users className="h-4 w-4 text-primary" aria-hidden="true" /> {t('admin.zones.demandTitle')}
        </h3>
        <p className="text-xs text-muted-foreground mt-1 mb-3" style={{ ...font, lineHeight: 1.5 }}>{t('admin.zones.demandHint')}</p>
        {departments.length > 0 && (
          <div className="mb-4">
            <h4 className="mb-2 text-sm font-medium" style={font}>{t('admin.zones.demandByDepartment')}</h4>
            <ul className="flex flex-wrap gap-1.5">
              {departments.map(d => (
                <li key={d.department_code} className="pill bg-secondary text-foreground" style={font}>
                  {t('admin.zones.departmentCount', { department: d.department_code, count: d.member_count })}
                </li>
              ))}
            </ul>
          </div>
        )}
        {demand.length === 0 ? (
          <p className="text-sm text-muted-foreground" style={font}>{t('admin.zones.demandEmpty')}</p>
        ) : (
          <ol className="divide-y divide-border/60">
            {demand.map(d => (
              <li key={d.commune_code} className="flex items-center gap-2 py-2 text-sm" style={font}>
                <span className="flex-1 min-w-0 truncate">
                  {communeLabel({ name: d.commune_name, departmentCode: d.department_code })}
                  {d.waitlist_zone && <span className="text-xs text-muted-foreground"> · {t('admin.zones.demandWaitlist', { zone: d.waitlist_zone })}</span>}
                </span>
                <span className="text-xs font-medium text-muted-foreground flex-shrink-0">{t('admin.zones.membersCount', { count: d.member_count })}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Création d'une zone (créée en liste d'attente)
// ─────────────────────────────────────────────────────────────
function ZoneCreateForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: (id: string) => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [picked, setPicked] = useState<{ communes: Commune[]; label: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const effectiveSlug = slugTouched ? slug : slugify(name);
  const nameError = submitted && !name.trim() ? t('admin.zones.nameRequired') : null;
  const slugError = submitted && !SLUG_PATTERN.test(effectiveSlug) ? t('admin.zones.slugInvalid') : null;
  const communesError = submitted && !picked ? t('admin.zones.needCommunes') : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    if (!name.trim() || !SLUG_PATTERN.test(effectiveSlug) || !picked) return;
    setSaving(true);
    const n = picked.communes.length;
    const { data, error } = await supabase.from('zones').insert({
      slug: effectiveSlug,
      name: name.trim(),
      status: 'waitlist',
      latitude: picked.communes.reduce((s, c) => s + c.latitude, 0) / n,
      longitude: picked.communes.reduce((s, c) => s + c.longitude, 0) / n,
      default_zoom: n > 1 ? 11 : 12,
    }).select('id').single();
    if (error || !data) {
      setSaving(false);
      toast.error(error?.code === '23505' ? t('admin.zones.slugTaken') : t('admin.zones.createError'));
      return;
    }
    const { data: result, error: addError } = await supabase.rpc('admin_add_zone_communes', {
      zid: data.id, communes: toZoneCommunePayload(picked.communes),
    });
    setSaving(false);
    if (addError) toast.error(t('admin.zones.addError'));
    else if (result?.[0]?.skipped) toast.info(t('admin.zones.createdWithSkipped', { count: result[0].skipped }));
    else toast.success(t('admin.zones.created', { name: name.trim() }));
    onCreated(data.id);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onCancel} aria-label={t('admin.zones.back')}
          className="h-9 w-9 -ml-2 flex items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-secondary">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h3 className="font-display text-xl font-semibold">{t('admin.zones.createTitle')}</h3>
      </div>

      <div className="card-premium p-5 space-y-4">
        <div>
          <label htmlFor="zone-name" className="text-sm font-medium block mb-1.5" style={font}>{t('admin.zones.nameLabel')}</label>
          <input id="zone-name" value={name} onChange={e => setName(e.target.value)} maxLength={80}
            placeholder={t('admin.zones.namePlaceholder')} aria-invalid={!!nameError} aria-describedby={nameError ? 'zone-name-error' : undefined}
            className={inputClass} style={font} />
          {nameError && <p id="zone-name-error" className="text-xs text-destructive mt-1" style={font}>{nameError}</p>}
        </div>
        <div>
          <label htmlFor="zone-slug" className="text-sm font-medium block mb-1.5" style={font}>{t('admin.zones.slugLabel')}</label>
          <input id="zone-slug" value={effectiveSlug} onChange={e => { setSlugTouched(true); setSlug(e.target.value.toLowerCase()); }}
            maxLength={60} aria-invalid={!!slugError} aria-describedby="zone-slug-hint"
            className={cn(inputClass, 'font-mono')} />
          <p id="zone-slug-hint" className={cn('text-xs mt-1', slugError ? 'text-destructive' : 'text-muted-foreground')} style={font}>
            {slugError ?? t('admin.zones.slugHint')}
          </p>
        </div>
      </div>

      <div className="card-premium p-5 space-y-3">
        <h4 className="text-sm font-medium" style={font}>{t('admin.zones.startLabel')}</h4>
        {picked ? (
          <div className="flex items-center gap-2 rounded-xl border border-primary/30 bg-ocean-light px-3.5 py-3">
            <span className="flex-1 text-sm" style={font}>{t('admin.zones.pickedSummary', { label: picked.label, count: picked.communes.length })}</span>
            <button type="button" onClick={() => setPicked(null)} aria-label={t('admin.zones.clearPicked')}
              className="h-8 w-8 flex items-center justify-center rounded-full text-muted-foreground hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <CommuneSourcePicker onPick={(communes, label) => setPicked({ communes, label })} />
        )}
        {communesError && <p className="text-xs text-destructive" style={font}>{communesError}</p>}
        <p className="text-xs text-muted-foreground" style={{ ...font, lineHeight: 1.5 }}>{t('admin.zones.createHint')}</p>
      </div>

      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className="flex-1 rounded-xl py-3 text-sm font-medium border border-border hover:bg-secondary" style={font}>
          {t('common.cancel')}
        </button>
        <button type="submit" disabled={saving} className="flex-1 btn-ocean py-3 text-sm flex items-center justify-center gap-2 disabled:opacity-60">
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {saving ? t('admin.zones.creating') : t('admin.zones.create')}
        </button>
      </div>
    </form>
  );
}

// ─────────────────────────────────────────────────────────────
// Fiche d'une zone : réglages, communes, suppression
// ─────────────────────────────────────────────────────────────
function ZoneEditor({ zone, zones, onChanged, onBack, onDeleted }: {
  zone: ZoneOverview;
  zones: ZoneOverview[];
  onChanged: () => void;
  onBack: () => void;
  onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(zone.name);
  const [status, setStatus] = useState<'open' | 'waitlist'>(zone.status);
  const [zoom, setZoom] = useState<number>(zone.default_zoom);
  const [saving, setSaving] = useState(false);
  const [confirmStatus, setConfirmStatus] = useState(false);
  const [communes, setCommunes] = useState<ZoneCommune[] | null>(null);
  const [pending, setPending] = useState<{ communes: Commune[]; label: string; here: Set<string>; elsewhere: Map<string, string> } | null>(null);
  const [moveExisting, setMoveExisting] = useState(false);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<ZoneCommune | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [allCommunes, setAllCommunes] = useState(false);

  const zoneNames = useMemo(() => new Map(zones.map(z => [z.id, z.name])), [zones]);
  const defaultZoneName = zones.find(z => z.is_default)?.name ?? '';
  const dirty = name.trim() !== zone.name || status !== zone.status || zoom !== zone.default_zoom;

  const loadCommunes = useCallback(async () => {
    const { data } = await supabase.from('zone_communes').select('*').eq('zone_id', zone.id).order('name');
    setCommunes(data ?? []);
  }, [zone.id]);

  useEffect(() => { loadCommunes(); }, [loadCommunes]);

  const save = async () => {
    setConfirmStatus(false);
    setSaving(true);
    const { error } = await supabase.from('zones').update({ name: name.trim(), status, default_zoom: zoom }).eq('id', zone.id);
    setSaving(false);
    if (error) { toast.error(t('admin.zones.saveError')); return; }
    toast.success(t('admin.zones.saved'));
    onChanged();
  };

  const requestSave = () => {
    if (!name.trim()) { toast.error(t('admin.zones.nameRequired')); return; }
    if (status === 'open' && zone.status !== 'open' && (communes?.length ?? 0) === 0) {
      toast.error(t('admin.zones.openNeedsCommunes'));
      return;
    }
    // Ouvrir / fermer une zone change ce que voient ses membres : on confirme.
    if (status !== zone.status) setConfirmStatus(true);
    else save();
  };

  const preview = async (picked: Commune[], label: string) => {
    const codes = picked.map(c => c.code);
    const here = new Set<string>();
    const elsewhere = new Map<string, string>();
    for (let i = 0; i < codes.length; i += 100) {
      const { data } = await supabase.from('zone_communes').select('commune_code, zone_id').in('commune_code', codes.slice(i, i + 100));
      for (const row of data ?? []) {
        if (row.zone_id === zone.id) here.add(row.commune_code);
        else elsewhere.set(row.commune_code, zoneNames.get(row.zone_id) ?? '?');
      }
    }
    setMoveExisting(false);
    setPending({ communes: picked, label, here, elsewhere });
  };

  const toAdd = pending ? pending.communes.filter(c => !pending.here.has(c.code) && (moveExisting || !pending.elsewhere.has(c.code))) : [];

  const add = async () => {
    if (!pending || toAdd.length === 0) return;
    setAdding(true);
    const { data, error } = await supabase.rpc('admin_add_zone_communes', {
      zid: zone.id, communes: toZoneCommunePayload(toAdd), move_existing: moveExisting,
    });
    setAdding(false);
    if (error || !data?.[0]) { toast.error(t('admin.zones.addError')); return; }
    toast.success(t('admin.zones.addResult', data[0]));
    setPending(null);
    loadCommunes();
    onChanged();
  };

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    const { error } = await supabase.from('zone_communes').delete().eq('commune_code', removing.commune_code);
    setBusy(false);
    const removedName = removing.name;
    setRemoving(null);
    if (error) { toast.error(t('admin.zones.removeError')); return; }
    toast.success(t('admin.zones.removed', { name: removedName }));
    loadCommunes();
    onChanged();
  };

  const deleteZone = async () => {
    setBusy(true);
    const { error } = await supabase.from('zones').delete().eq('id', zone.id);
    setBusy(false);
    setConfirmDelete(false);
    if (error) {
      toast.error(error.code === '23503' ? t('admin.zones.deleteHasContent') : t('admin.zones.deleteError'));
      return;
    }
    toast.success(t('admin.zones.deleted', { name: zone.name }));
    onDeleted();
  };

  const elsewhereZones = pending ? Array.from(new Set(pending.elsewhere.values())).join(', ') : '';

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-3">
        <button onClick={onBack} aria-label={t('admin.zones.back')}
          className="h-9 w-9 -ml-2 flex items-center justify-center rounded-full text-muted-foreground hover:text-foreground hover:bg-secondary">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div className="flex-1 min-w-0">
          <h3 className="font-display text-xl font-semibold truncate">{zone.name}</h3>
          <a href={`/${zone.slug}`} target="_blank" rel="noreferrer" className="text-xs text-primary font-mono underline underline-offset-2">
            /{zone.slug}<span className="sr-only"> {t('admin.zones.publicPage')}</span>
          </a>
        </div>
        <StatusPill status={zone.status} />
      </div>

      {/* Réglages */}
      <section className="card-premium p-5 space-y-4" aria-labelledby="zone-settings">
        <h4 id="zone-settings" className="text-sm font-semibold" style={font}>{t('admin.zones.settingsTitle')}</h4>
        <div>
          <label htmlFor="zone-edit-name" className="text-sm font-medium block mb-1.5" style={font}>{t('admin.zones.nameLabel')}</label>
          <input id="zone-edit-name" value={name} onChange={e => setName(e.target.value)} maxLength={80} className={inputClass} style={font} />
        </div>
        <fieldset>
          <legend className="text-sm font-medium mb-1.5" style={font}>{t('admin.zones.statusLabel')}</legend>
          <div className="flex gap-2">
            {(['waitlist', 'open'] as const).map(s => (
              <button key={s} type="button" aria-pressed={status === s} disabled={zone.is_default}
                onClick={() => setStatus(s)}
                className={cn('flex-1 rounded-full px-4 py-2 text-sm font-medium border transition-all disabled:opacity-60',
                  status === s ? 'border-primary bg-primary text-white shadow-md shadow-primary/20' : 'border-border bg-background hover:bg-secondary')}
                style={font}>
                {s === 'open' ? t('admin.zones.statusOpen') : t('admin.zones.statusWaitlist')}
              </button>
            ))}
          </div>
          {zone.is_default && <p className="text-xs text-muted-foreground mt-1.5" style={font}>{t('admin.zones.defaultLocked')}</p>}
        </fieldset>
        <div>
          <label htmlFor="zone-zoom" className="text-sm font-medium block mb-1.5" style={font}>{t('admin.zones.zoomLabel')}</label>
          <select id="zone-zoom" value={zoom} onChange={e => setZoom(Number(e.target.value))} className={inputClass} style={font}>
            {ZOOM_OPTIONS.map(z => <option key={z} value={z}>{t(`admin.zones.zoom${z}`)}</option>)}
          </select>
        </div>
        <button onClick={requestSave} disabled={!dirty || saving}
          className="btn-ocean w-full py-3 text-sm flex items-center justify-center gap-2 disabled:opacity-50">
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          {saving ? t('admin.zones.saving') : t('admin.zones.save')}
        </button>
      </section>

      <ZoneFollowUp zoneId={zone.id} status={zone.status} />
      <ZoneSalons zoneId={zone.id} onSaved={onChanged} />

      {/* Communes */}
      <section className="card-premium p-5 space-y-3" aria-labelledby="zone-communes">
        <h4 id="zone-communes" className="text-sm font-semibold" style={font}>
          {t('admin.zones.communesTitle', { count: communes?.length ?? 0 })} · {t('admin.zones.membersCount', { count: zone.member_count })}
        </h4>
        {communes === null ? (
          <div className="h-16 rounded-xl bg-muted animate-pulse" />
        ) : communes.length === 0 ? (
          <p className="text-sm text-muted-foreground" style={font}>{t('admin.zones.communesEmpty')}</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {(allCommunes ? communes : communes.slice(0, MAX_COMMUNES_SHOWN)).map(c => (
              <li key={c.commune_code} className="pill bg-secondary text-foreground flex items-center gap-1 pr-1">
                <span>{communeLabel({ name: c.name, departmentCode: c.department_code })}</span>
                <button onClick={() => setRemoving(c)} aria-label={t('admin.zones.removeCommune', { name: c.name })}
                  className="h-6 w-6 flex items-center justify-center rounded-full text-muted-foreground hover:text-destructive hover:bg-background">
                  <X className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {communes && communes.length > MAX_COMMUNES_SHOWN && !allCommunes && (
          <button onClick={() => setAllCommunes(true)} className="text-sm font-medium text-primary hover:underline" style={font}>
            {t('admin.zones.showAllCommunes', { count: communes.length })}
          </button>
        )}

        <div className="pt-3 border-t border-border/60 space-y-3">
          <h5 className="text-sm font-medium" style={font}>{t('admin.zones.addTitle')}</h5>
          {pending ? (
            <div className="rounded-xl border border-primary/30 bg-ocean-light/50 p-4 space-y-3" style={font}>
              <p className="text-sm font-medium">{t('admin.zones.pickedSummary', { label: pending.label, count: pending.communes.length })}</p>
              {pending.here.size > 0 && <p className="text-xs text-muted-foreground">{t('admin.zones.previewAlreadyHere', { count: pending.here.size })}</p>}
              {pending.elsewhere.size > 0 && (
                <label className="flex items-start gap-2 text-xs">
                  <input type="checkbox" checked={moveExisting} onChange={e => setMoveExisting(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]" />
                  <span>
                    {t('admin.zones.previewElsewhere', { count: pending.elsewhere.size, zones: elsewhereZones })}
                    <br /><span className="font-medium">{t('admin.zones.moveLabel')}</span>
                  </span>
                </label>
              )}
              <div className="flex gap-2">
                <button onClick={() => setPending(null)} className="flex-1 rounded-xl py-2.5 text-sm font-medium border border-border bg-background hover:bg-secondary">
                  {t('common.cancel')}
                </button>
                <button onClick={add} disabled={adding || toAdd.length === 0}
                  className="flex-1 btn-ocean py-2.5 text-sm flex items-center justify-center gap-2 disabled:opacity-50">
                  {adding && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  {toAdd.length === 0 ? t('admin.zones.nothingToAdd') : t('admin.zones.add', { count: toAdd.length })}
                </button>
              </div>
            </div>
          ) : (
            <CommuneSourcePicker onPick={preview} />
          )}
        </div>
      </section>

      <ZonePlaces zoneId={zone.id} communes={(communes ?? []).map(c => ({ code: c.commune_code, name: c.name }))} />

      <ZoneModerators zoneId={zone.id} />

      {/* Suppression */}
      {!zone.is_default && (
        <section className="rounded-2xl border border-destructive/30 p-5 space-y-2" aria-labelledby="zone-danger">
          <h4 id="zone-danger" className="text-sm font-semibold text-destructive" style={font}>{t('admin.zones.dangerTitle')}</h4>
          <p className="text-xs text-muted-foreground" style={{ ...font, lineHeight: 1.5 }}>{t('admin.zones.deleteHint')}</p>
          <button onClick={() => setConfirmDelete(true)}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-destructive hover:underline" style={font}>
            <Trash2 className="h-4 w-4" aria-hidden="true" /> {t('admin.zones.delete')}
          </button>
        </section>
      )}

      {confirmStatus && (
        <ConfirmDialog
          message={status === 'open'
            ? [
                t('admin.zones.openConfirm', { name: name.trim(), count: zone.member_count, defaultZone: defaultZoneName }),
                zone.member_count < OPENING_THRESHOLD ? t('admin.zones.openBelowThreshold', { threshold: OPENING_THRESHOLD }) : null,
              ].filter(Boolean).join(' ')
            : t('admin.zones.closeConfirm', { name: name.trim(), defaultZone: defaultZoneName })}
          confirmLabel={status === 'open' ? t('admin.zones.openConfirmLabel') : t('admin.zones.closeConfirmLabel')}
          confirming={saving}
          onCancel={() => setConfirmStatus(false)}
          onConfirm={save}
        />
      )}
      {removing && (
        <ConfirmDialog
          message={t('admin.zones.removeConfirm', { name: removing.name })}
          confirmLabel={t('admin.zones.removeConfirmLabel')}
          confirming={busy}
          onCancel={() => setRemoving(null)}
          onConfirm={remove}
        />
      )}
      {confirmDelete && (
        <ConfirmDialog
          message={t('admin.zones.deleteConfirm', { name: zone.name })}
          confirmLabel={t('admin.zones.delete')}
          confirming={busy}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={deleteZone}
        />
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// Salons proposés dans une zone
// ─────────────────────────────────────────────────────────────
function ZoneSalons({ zoneId, onSaved }: { zoneId: string; onSaved: () => void }) {
  const { t } = useTranslation();
  const [saved, setSaved] = useState<string[] | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    supabase.from('zones').select('salons').eq('id', zoneId).single().then(({ data }) => {
      if (cancelled || !data?.salons) return;
      setSaved(data.salons);
      setChosen(data.salons);
    });
    return () => { cancelled = true; };
  }, [zoneId]);

  if (!saved) return null;

  const toggle = (id: string) => setChosen(prev => (prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id]));
  const dirty = chosen.join() !== saved.join();

  const save = async () => {
    setSaving(true);
    const { error } = await supabase.from('zones').update({ salons: chosen }).eq('id', zoneId);
    setSaving(false);
    if (error) { toast.error(t('admin.zones.saveError')); return; }
    setSaved(chosen);
    toast.success(t('admin.zones.saved'));
    onSaved();
  };

  return (
    <section className="card-premium p-5 space-y-3" aria-labelledby="zone-salons">
      <div>
        <h4 id="zone-salons" className="text-sm font-semibold" style={font}>{t('admin.zones.salonsTitle')}</h4>
        <p className="text-xs text-muted-foreground mt-1" style={{ ...font, lineHeight: 1.5 }}>{t('admin.zones.salonsHint')}</p>
      </div>
      <div className="grid grid-cols-2 gap-x-4 sm:grid-cols-3">
        {SALONS.map(s => (
          <label key={s.id} className="flex min-h-10 items-center gap-2 text-sm" style={font}>
            <input type="checkbox" checked={chosen.includes(s.id)} disabled={s.id === 'general'} onChange={() => toggle(s.id)}
              className="h-5 w-5 accent-[hsl(var(--primary))]" />
            <span><span aria-hidden="true">{s.emoji}</span> {t(`salons.${s.id}.label`)}</span>
          </label>
        ))}
      </div>
      <button onClick={save} disabled={!dirty || saving} className="btn-ocean w-full py-3 text-sm disabled:opacity-50">
        {saving ? t('admin.zones.saving') : t('admin.zones.save')}
      </button>
    </section>
  );
}

// ─────────────────────────────────────────────────────────────
// Suivi d'une zone : agrégats seulement
// ─────────────────────────────────────────────────────────────
function ZoneFollowUp({ zoneId, status }: { zoneId: string; status: 'open' | 'waitlist' }) {
  const { t } = useTranslation();
  const [stats, setStats] = useState<ZoneStats | null>(null);

  useEffect(() => {
    let cancelled = false;
    supabase.rpc('admin_zone_stats', { zid: zoneId }).then(({ data }) => { if (!cancelled) setStats(data?.[0] ?? null); });
    return () => { cancelled = true; };
  }, [zoneId]);

  if (!stats) return null;
  const figures: [string, string | number][] = status === 'open'
    ? [
        ['statMembers', stats.members], ['statNew', stats.new_30d], ['statActiveWeek', stats.active_7d],
        ['statRetention', stats.older_members > 0 ? `${Math.round((stats.older_active_30d / stats.older_members) * 100)} %` : '–'],
        ['statActivities', stats.activities_30d], ['statUpcoming', stats.upcoming_activities], ['statPosts', stats.posts_30d],
      ]
    : [['statWaiting', stats.members], ['statNew', stats.new_30d]];

  return (
    <section className="card-premium p-5 space-y-3" aria-labelledby="zone-followup">
      <h4 id="zone-followup" className="text-sm font-semibold" style={font}>{t('admin.zones.followUpTitle')}</h4>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4" style={font}>
        {figures.map(([key, value]) => (
          <div key={key} className="flex flex-col-reverse justify-end">
            <dt className="text-xs text-muted-foreground">{t(`admin.zones.${key}`)}</dt>
            <dd className="font-display text-2xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// ─────────────────────────────────────────────────────────────
// Modérateurs d'une zone (nommés par un admin, migration zone_moderators)
// ─────────────────────────────────────────────────────────────
type ZoneModerator = Database['public']['Functions']['admin_zone_moderators']['Returns'][number];
type MemberHit = { user_id: string; name: string | null; commune_name: string | null };

function ZoneModerators({ zoneId }: { zoneId: string }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [moderators, setModerators] = useState<ZoneModerator[] | null>(null);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<MemberHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [removing, setRemoving] = useState<ZoneModerator | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('admin_zone_moderators', { zid: zoneId });
    setModerators(data ?? []);
  }, [zoneId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) { setHits(null); setSearching(false); return; }
    let cancelled = false;
    setSearching(true);
    const handle = setTimeout(async () => {
      const { data } = await supabase.from('profiles')
        .select('user_id, name, commune_name')
        .ilike('name', `${q.replace(/[%_]/g, '')}%`)
        .not('name', 'is', null)
        .limit(8);
      if (cancelled) return;
      setHits(data ?? []);
      setSearching(false);
    }, 250);
    return () => { cancelled = true; clearTimeout(handle); };
  }, [query]);

  const add = async (member: MemberHit) => {
    if (!user) return;
    setAdding(member.user_id);
    const { error } = await supabase.from('zone_moderators').insert({ zone_id: zoneId, user_id: member.user_id, created_by: user.id });
    setAdding(null);
    if (error) { toast.error(t('admin.zones.moderatorAddError')); return; }
    toast.success(t('admin.zones.moderatorAdded', { name: member.name ?? t('admin.defaultUser') }));
    setQuery('');
    load();
  };

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    const { error } = await supabase.from('zone_moderators').delete().eq('zone_id', zoneId).eq('user_id', removing.user_id);
    setBusy(false);
    const name = removing.name ?? t('admin.defaultUser');
    setRemoving(null);
    if (error) { toast.error(t('admin.zones.moderatorRemoveError')); return; }
    toast.success(t('admin.zones.moderatorRemoved', { name }));
    load();
  };

  const moderatorIds = new Set((moderators ?? []).map(m => m.user_id));
  const candidates = (hits ?? []).filter(h => !moderatorIds.has(h.user_id));

  return (
    <section className="card-premium p-5 space-y-3" aria-labelledby="zone-moderators">
      <div>
        <h4 id="zone-moderators" className="text-sm font-semibold" style={font}>{t('admin.zones.moderatorsTitle')}</h4>
        <p className="text-xs text-muted-foreground mt-1" style={{ ...font, lineHeight: 1.5 }}>{t('admin.zones.moderatorsHint')}</p>
      </div>

      {moderators === null ? (
        <div className="h-10 rounded-xl bg-muted animate-pulse" />
      ) : moderators.length === 0 ? (
        <p className="text-sm text-muted-foreground" style={font}>{t('admin.zones.moderatorsEmpty')}</p>
      ) : (
        <ul className="divide-y divide-border/60">
          {moderators.map(m => (
            <li key={m.user_id} className="flex items-center gap-2 py-2 text-sm" style={font}>
              <span className="flex-1 min-w-0 truncate">
                {m.name ?? t('admin.defaultUser')}
                {m.is_banned && <span className="ml-2 pill bg-destructive/10 text-destructive text-[10px]">{t('admin.banned')}</span>}
              </span>
              <button onClick={() => setRemoving(m)} aria-label={t('admin.zones.moderatorRemove', { name: m.name ?? t('admin.defaultUser') })}
                className="h-8 w-8 flex items-center justify-center rounded-full text-muted-foreground hover:text-destructive hover:bg-secondary">
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="pt-3 border-t border-border/60 space-y-2">
        <label htmlFor={`mod-search-${zoneId}`} className="text-sm font-medium block" style={font}>{t('admin.zones.moderatorSearchLabel')}</label>
        <div className="relative">
          <input id={`mod-search-${zoneId}`} value={query} onChange={e => setQuery(e.target.value)}
            placeholder={t('admin.zones.moderatorSearchPlaceholder')} className={inputClass} style={font} />
          {searching && <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground animate-spin" aria-hidden="true" />}
        </div>
        {hits && !searching && (
          candidates.length === 0 ? (
            <p className="text-sm text-muted-foreground px-1" style={font}>{t('admin.zones.noMemberFound')}</p>
          ) : (
            <ul className="rounded-xl border border-border/60 divide-y divide-border/60 overflow-hidden">
              {candidates.map(h => (
                <li key={h.user_id}>
                  <button type="button" onClick={() => add(h)} disabled={adding !== null}
                    className="w-full flex items-center gap-2 px-3 py-2.5 text-left text-sm hover:bg-secondary disabled:opacity-60 focus-visible:outline-none focus-visible:bg-secondary"
                    style={font}>
                    <span className="flex-1 min-w-0 truncate">{h.name}</span>
                    {h.commune_name && <span className="text-xs text-muted-foreground flex-shrink-0">{h.commune_name}</span>}
                    {adding === h.user_id
                      ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden="true" />
                      : <Plus className="h-4 w-4 text-primary flex-shrink-0" aria-hidden="true" />}
                  </button>
                </li>
              ))}
            </ul>
          )
        )}
      </div>

      {removing && (
        <ConfirmDialog
          message={t('admin.zones.moderatorRemoveConfirm', { name: removing.name ?? t('admin.defaultUser') })}
          confirmLabel={t('admin.zones.moderatorRemoveLabel')}
          confirming={busy}
          onCancel={() => setRemoving(null)}
          onConfirm={remove}
        />
      )}
    </section>
  );
}
