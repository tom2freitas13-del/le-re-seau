import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import i18n from '@/lib/i18n';
import AdminZonesPanel from './AdminZonesPanel';
import type { Commune } from '@/lib/communes';

// ── Faux client Supabase : enregistre les appels, renvoie des réponses par clé ──
type Call = { kind: 'rpc' | 'from'; name: string; op: string; args: unknown[] };
const calls: Call[] = [];
let responses: Record<string, { data: unknown; error: unknown }> = {};

function from(table: string) {
  let op = 'select';
  const chain: Record<string, unknown> = {};
  const record = (method: string) => (...args: unknown[]) => {
    if (['insert', 'update', 'delete'].includes(method)) op = method;
    calls.push({ kind: 'from', name: table, op: method, args });
    return chain;
  };
  for (const m of ['select', 'insert', 'update', 'delete', 'eq', 'in', 'order', 'single']) chain[m] = record(m);
  chain.then = (resolve: (v: unknown) => void) => resolve(responses[`${table}:${op}`] ?? { data: [], error: null });
  return chain;
}

vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => from(table),
    rpc: (name: string, args?: unknown) => {
      calls.push({ kind: 'rpc', name, op: 'rpc', args: [args] });
      return Promise.resolve(responses[`rpc:${name}`] ?? { data: [], error: null });
    },
  },
}));

const refreshZone = vi.fn();
vi.mock('@/lib/auth-context', () => ({ useAuth: () => ({ refreshZone }) }));

const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
vi.mock('sonner', () => ({ toast: { success: (...a: unknown[]) => toast.success(...a), error: (...a: unknown[]) => toast.error(...a), info: (...a: unknown[]) => toast.info(...a) } }));

const LOIX: Commune = { code: '17207', name: 'Loix', departmentCode: '17', latitude: 46.2202, longitude: -1.4468, postcodes: ['17111'] };
vi.mock('@/lib/communes', async (orig) => ({
  ...(await orig<typeof import('@/lib/communes')>()),
  searchCommunes: () => Promise.resolve([LOIX]),
  searchIntercommunalities: () => Promise.resolve([]),
}));

const RE = { id: 'z-re', slug: 'ile-de-re', name: 'Île de Ré', status: 'open', is_default: true, latitude: 46.2, longitude: -1.4, default_zoom: 12, commune_count: 10, member_count: 42 };
const LYON = { id: 'z-lyon', slug: 'lyon', name: 'Lyon', status: 'waitlist', is_default: false, latitude: 45.76, longitude: 4.84, default_zoom: 11, commune_count: 0, member_count: 3 };

beforeEach(async () => {
  await i18n.changeLanguage('fr');
  calls.length = 0;
  vi.clearAllMocks();
  responses = {
    'rpc:admin_zone_overview': { data: [RE, LYON], error: null },
    'rpc:admin_zone_demand': { data: [{ commune_code: '44109', commune_name: 'Nantes', department_code: '44', waitlist_zone: null, member_count: 5 }], error: null },
  };
});

describe('AdminZonesPanel', () => {
  it('lists zones with their status, counts and the demand outside zones', async () => {
    render(<AdminZonesPanel />);
    expect(await screen.findByText('Île de Ré')).toBeInTheDocument();
    expect(screen.getByText('Par défaut')).toBeInTheDocument();
    expect(screen.getByText('Ouverte')).toBeInTheDocument();
    expect(screen.getByText("Liste d'attente")).toBeInTheDocument();
    expect(screen.getByText('10 communes · 42 membres')).toBeInTheDocument();
    expect(screen.getByText('Nantes (44)')).toBeInTheDocument();
    expect(screen.getByText('5 membres')).toBeInTheDocument();
  });

  it('shows a retry action when loading fails', async () => {
    responses['rpc:admin_zone_overview'] = { data: null, error: { message: 'boom' } };
    render(<AdminZonesPanel />);
    expect(await screen.findByText('Impossible de charger les zones.')).toBeInTheDocument();
    responses['rpc:admin_zone_overview'] = { data: [RE], error: null };
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('Île de Ré')).toBeInTheDocument();
  });

  it('creates a waitlisted zone with a generated identifier and its starting communes', async () => {
    responses['zones:insert'] = { data: { id: 'z-new' }, error: null };
    responses['rpc:admin_add_zone_communes'] = { data: [{ added: 1, moved: 0, skipped: 0 }], error: null };
    render(<AdminZonesPanel />);
    fireEvent.click(await screen.findByRole('button', { name: /Nouvelle zone/ }));

    // Validation : nom et communes requis.
    fireEvent.click(screen.getByRole('button', { name: 'Créer la zone' }));
    expect(screen.getByText('Donne un nom à la zone.')).toBeInTheDocument();
    expect(screen.getByText('Choisis une intercommunalité ou une commune.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Pays de Loix' } });
    expect(screen.getByLabelText('Identifiant (adresse web)')).toHaveValue('pays-de-loix');

    fireEvent.click(screen.getByRole('radio', { name: /Commune/ }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'lo' } });
    fireEvent.click(await screen.findByRole('option', { name: /Loix/ }));
    expect(screen.getByText('Loix · 1 commune')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Créer la zone' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());

    const insert = calls.find(c => c.name === 'zones' && c.op === 'insert');
    expect(insert?.args[0]).toMatchObject({ slug: 'pays-de-loix', name: 'Pays de Loix', status: 'waitlist', latitude: 46.2202, longitude: -1.4468 });
    const add = calls.find(c => c.name === 'admin_add_zone_communes');
    expect(add?.args[0]).toEqual({ zid: 'z-new', communes: [{ code: '17207', name: 'Loix', department_code: '17', latitude: 46.2202, longitude: -1.4468 }] });
  });

  it('reports an identifier already in use', async () => {
    responses['zones:insert'] = { data: null, error: { code: '23505' } };
    render(<AdminZonesPanel />);
    fireEvent.click(await screen.findByRole('button', { name: /Nouvelle zone/ }));
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Lyon' } });
    fireEvent.click(screen.getByRole('radio', { name: /Commune/ }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'lo' } });
    fireEvent.click(await screen.findByRole('option', { name: /Loix/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Créer la zone' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Cet identifiant est déjà utilisé par une autre zone.'));
    expect(calls.some(c => c.name === 'admin_add_zone_communes')).toBe(false);
  });

  it('refuses to open a zone without communes', async () => {
    responses['zone_communes:select'] = { data: [], error: null };
    render(<AdminZonesPanel />);
    fireEvent.click(await screen.findByText('Lyon'));
    fireEvent.click(await screen.findByRole('button', { name: 'Ouverte', pressed: false }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(toast.error).toHaveBeenCalledWith("Ajoute au moins une commune avant d'ouvrir la zone.");
    expect(calls.some(c => c.name === 'zones' && c.op === 'update')).toBe(false);
  });

  it('asks for confirmation before opening a zone, then saves it', async () => {
    responses['zone_communes:select'] = { data: [{ commune_code: '69123', zone_id: 'z-lyon', name: 'Lyon', department_code: '69', latitude: 45.76, longitude: 4.84 }], error: null };
    responses['zones:update'] = { data: null, error: null };
    render(<AdminZonesPanel />);
    fireEvent.click(await screen.findByText('Lyon'));
    expect(await screen.findByText('Lyon (69)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ouverte', pressed: false }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(screen.getByText(/Ses 3 membres verront désormais les contenus de cette zone/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Zone enregistrée.'));
    expect(calls.find(c => c.name === 'zones' && c.op === 'update')?.args[0]).toEqual({ name: 'Lyon', status: 'open', default_zoom: 11 });
    expect(refreshZone).toHaveBeenCalled();
  });

  it('locks the status of the default zone and hides its deletion', async () => {
    responses['zone_communes:select'] = { data: [], error: null };
    render(<AdminZonesPanel />);
    fireEvent.click(await screen.findByText('Île de Ré'));
    expect(await screen.findByText('La zone par défaut reste toujours ouverte.')).toBeInTheDocument();
    for (const b of screen.getAllByRole('button', { name: /Ouverte|Liste d'attente/ })) expect(b).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Supprimer la zone/ })).not.toBeInTheDocument();
  });
});
