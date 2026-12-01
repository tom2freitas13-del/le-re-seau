import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import i18n from '@/lib/i18n';
import AdminZonesPanel from './AdminZonesPanel';
import type { Commune } from '@/lib/communes';

import { sharedSupabaseMock as sb } from '@/test/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('@/test/supabaseMock')).sharedSupabaseMock.client,
}));
const calls = sb.calls;

const refreshZone = vi.fn();
vi.mock('@/lib/auth-context', () => ({ useAuth: () => ({ refreshZone, user: { id: 'admin-id' } }) }));

const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
vi.mock('sonner', () => ({ toast: { success: (...a: unknown[]) => toast.success(...a), error: (...a: unknown[]) => toast.error(...a), info: (...a: unknown[]) => toast.info(...a) } }));

const LOIX: Commune = { code: '17207', name: 'Loix', departmentCode: '17', latitude: 46.2202, longitude: -1.4468, postcodes: ['17111'] };
vi.mock('@/lib/communes', async (orig) => ({
  ...(await orig<typeof import('@/lib/communes')>()),
  searchCommunes: () => Promise.resolve([LOIX]),
  searchIntercommunalities: () => Promise.resolve([]),
  searchDepartments: () => Promise.resolve([{ code: '17', name: 'Charente-Maritime' }]),
  departmentCommunes: () => Promise.resolve([LOIX, { ...LOIX, code: '17300', name: 'La Rochelle' }]),
}));

const RE = { id: 'z-re', slug: 'ile-de-re', name: 'Île de Ré', status: 'open', is_default: true, latitude: 46.2, longitude: -1.4, default_zoom: 12, commune_count: 10, member_count: 42 };
const LYON = { id: 'z-lyon', slug: 'lyon', name: 'Lyon', status: 'waitlist', is_default: false, latitude: 45.76, longitude: 4.84, default_zoom: 11, commune_count: 0, member_count: 3 };

beforeEach(async () => {
  await i18n.changeLanguage('fr');
  sb.reset();
  vi.clearAllMocks();
  Object.assign(sb.responses, {
    'rpc:admin_zone_overview': { data: [RE, LYON], error: null },
    'rpc:admin_zone_demand': { data: [{ commune_code: '44109', commune_name: 'Nantes', department_code: '44', waitlist_zone: null, member_count: 5 }], error: null },
  });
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

  it('tells how far a waiting list is from opening, and where people wait', async () => {
    sb.responses['rpc:admin_zone_overview'] = { data: [RE, LYON, { ...LYON, id: 'z-rodez', name: 'Rodez', member_count: 50 }], error: null };
    sb.responses['rpc:admin_department_demand'] = { data: [{ department_code: '44', member_count: 7, commune_count: 3 }], error: null };
    render(<AdminZonesPanel />);
    expect(await screen.findByText('3 inscrits sur 50 conseillés')).toBeInTheDocument();
    expect(screen.getByText("Assez d'inscrits pour ouvrir")).toBeInTheDocument();
    expect(screen.getByText('44 : 7 inscrits')).toBeInTheDocument();
  });

  it('creates a zone from a whole department', async () => {
    sb.responses['zones:insert'] = { data: { id: 'z-17' }, error: null };
    sb.responses['rpc:admin_add_zone_communes'] = { data: [{ added: 2, moved: 0, skipped: 0 }], error: null };
    render(<AdminZonesPanel />);
    fireEvent.click(await screen.findByRole('button', { name: /Nouvelle zone/ }));
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Charente-Maritime' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Département' }));
    fireEvent.change(screen.getByLabelText('Chercher un département'), { target: { value: '17' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Charente-Maritime (17)' }));
    await screen.findByText(/Charente-Maritime .*2 communes/);
    fireEvent.click(screen.getByRole('button', { name: /Créer/ }));
    await waitFor(() => expect(calls.some(c => c.name === 'admin_add_zone_communes')).toBe(true));
    const sent = calls.find(c => c.name === 'admin_add_zone_communes')!.args[0] as { communes: { code: string }[] };
    expect(sent.communes.map(c => c.code)).toEqual(['17207', '17300']);
  });

  it('follows an open zone, and warns before opening one with too few members', async () => {
    sb.responses['rpc:admin_zone_stats'] = { data: [{ members: 42, new_30d: 4, active_7d: 20, active_30d: 30, older_members: 40, older_active_30d: 10, activities_30d: 6, upcoming_activities: 2, posts_30d: 15 }], error: null };
    sb.responses['zone_communes:select'] = { data: [{ commune_code: '69123', zone_id: 'z-lyon', name: 'Lyon', department_code: '69' }], error: null };
    render(<AdminZonesPanel />);
    fireEvent.click(await screen.findByText('Île de Ré'));
    expect(await screen.findByText('25 %')).toBeInTheDocument();
    expect(screen.getByText('sorties à venir')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retour aux zones' }));
    fireEvent.click(await screen.findByText('Lyon'));
    expect(await screen.findByText('en attente')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Ouverte' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText(/moins de 50 inscrits/)).toBeInTheDocument();
  });

  it('chooses the rooms of a zone; the general one always stays', async () => {
    sb.responses['zones:select'] = { data: { salons: ['general', 'surf'] }, error: null };
    sb.responses['zones:update'] = { data: null, error: null };
    render(<AdminZonesPanel />);
    fireEvent.click(await screen.findByText('Lyon'));
    const section = (await screen.findByText('Salons de discussion')).closest('section')!;
    expect(within(section).getByRole('checkbox', { name: /Général/ })).toBeDisabled();
    expect(within(section).getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
    fireEvent.click(within(section).getByRole('checkbox', { name: /Surf/ }));
    fireEvent.click(within(section).getByRole('checkbox', { name: /Sorties/ }));
    fireEvent.click(within(section).getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(calls.find(c => c.name === 'zones' && c.op === 'update')?.args[0]).toEqual({ salons: ['general', 'sorties'] }));
  });

  it('shows a retry action when loading fails', async () => {
    sb.responses['rpc:admin_zone_overview'] = { data: null, error: { message: 'boom' } };
    render(<AdminZonesPanel />);
    expect(await screen.findByText('Impossible de charger les zones.')).toBeInTheDocument();
    sb.responses['rpc:admin_zone_overview'] = { data: [RE], error: null };
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText('Île de Ré')).toBeInTheDocument();
  });

  it('creates a waitlisted zone with a generated identifier and its starting communes', async () => {
    sb.responses['zones:insert'] = { data: { id: 'z-new' }, error: null };
    sb.responses['rpc:admin_add_zone_communes'] = { data: [{ added: 1, moved: 0, skipped: 0 }], error: null };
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
    sb.responses['zones:insert'] = { data: null, error: { code: '23505' } };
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
    sb.responses['zone_communes:select'] = { data: [], error: null };
    render(<AdminZonesPanel />);
    fireEvent.click(await screen.findByText('Lyon'));
    fireEvent.click(await screen.findByRole('button', { name: 'Ouverte', pressed: false }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(toast.error).toHaveBeenCalledWith("Ajoute au moins une commune avant d'ouvrir la zone.");
    expect(calls.some(c => c.name === 'zones' && c.op === 'update')).toBe(false);
  });

  it('asks for confirmation before opening a zone, then saves it', async () => {
    sb.responses['zone_communes:select'] = { data: [{ commune_code: '69123', zone_id: 'z-lyon', name: 'Lyon', department_code: '69', latitude: 45.76, longitude: 4.84 }], error: null };
    sb.responses['zones:update'] = { data: null, error: null };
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

  it('appoints a zone moderator found by name, then removes them after confirmation', async () => {
    sb.responses['zone_communes:select'] = { data: [], error: null };
    sb.responses['rpc:admin_zone_moderators'] = { data: [], error: null };
    sb.responses['profiles:select'] = { data: [{ user_id: 'u-julie', name: 'Julie', commune_name: 'Lyon' }], error: null };
    sb.responses['zone_moderators:insert'] = { data: null, error: null };
    render(<AdminZonesPanel />);
    fireEvent.click(await screen.findByText('Lyon'));
    expect(await screen.findByText('Aucun modérateur : seuls les admins modèrent cette zone.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Nommer un modérateur'), { target: { value: 'Ju' } });
    sb.responses['rpc:admin_zone_moderators'] = { data: [{ user_id: 'u-julie', name: 'Julie', photo_url: null, is_banned: false, created_at: '' }], error: null };
    fireEvent.click(await screen.findByRole('button', { name: /Julie/ }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Julie modère maintenant cette zone.'));
    expect(calls.find(c => c.name === 'zone_moderators' && c.op === 'insert')?.args[0])
      .toEqual({ zone_id: 'z-lyon', user_id: 'u-julie', created_by: 'admin-id' });

    fireEvent.click(await screen.findByRole('button', { name: 'Retirer Julie' }));
    expect(screen.getByText('Retirer à Julie ses droits de modération sur cette zone ?')).toBeInTheDocument();
    sb.responses['zone_moderators:delete'] = { data: null, error: null };
    fireEvent.click(screen.getByRole('button', { name: 'Retirer' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Julie ne modère plus cette zone.'));
    const del = calls.filter(c => c.name === 'zone_moderators');
    expect(del.some(c => c.op === 'delete')).toBe(true);
    expect(del.filter(c => c.op === 'eq').map(c => c.args)).toEqual(expect.arrayContaining([['zone_id', 'z-lyon'], ['user_id', 'u-julie']]));
  });

  it('locks the status of the default zone and hides its deletion', async () => {
    sb.responses['zone_communes:select'] = { data: [], error: null };
    render(<AdminZonesPanel />);
    fireEvent.click(await screen.findByText('Île de Ré'));
    expect(await screen.findByText('La zone par défaut reste toujours ouverte.')).toBeInTheDocument();
    for (const b of screen.getAllByRole('button', { name: /Ouverte|Liste d'attente/ })) expect(b).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Supprimer la zone/ })).not.toBeInTheDocument();
  });
});
