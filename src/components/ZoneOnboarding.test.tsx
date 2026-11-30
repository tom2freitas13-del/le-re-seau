import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '@/lib/i18n';
import ZoneWaitlistBanner from './ZoneWaitlistBanner';
import CommuneStep from './CommuneStep';
import { useZoneStatus } from '@/lib/useZoneStatus';
import { readPendingCommune, savePendingCommune } from '@/lib/pendingCommune';
import { sharedSupabaseMock as sb } from '@/test/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('@/test/supabaseMock')).sharedSupabaseMock.client,
}));
const auth = { user: { id: 'me' }, zone: { id: 'z-re' }, refreshZone: vi.fn() };
vi.mock('@/lib/auth-context', () => ({ useAuth: () => auth }));
const toastError = vi.fn();
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: (...a: unknown[]) => toastError(...a) } }));

const NANTES = { code: '44109', name: 'Nantes', departmentCode: '44', latitude: 47.2, longitude: -1.5, postcodes: ['44000'] };
vi.mock('@/lib/communes', async (orig) => ({
  ...(await orig<typeof import('@/lib/communes')>()),
  searchCommunes: () => Promise.resolve([NANTES]),
}));

const status = (s: Record<string, unknown>) => {
  sb.responses['rpc:my_zone_status'] = { data: [{ commune_name: 'Nantes', department_code: '44', zone_name: null, zone_status: null, shown_zone_name: 'Île de Ré', waiting_count: 1, ...s }], error: null };
};

beforeEach(async () => {
  await i18n.changeLanguage('fr');
  sb.reset();
  localStorage.removeItem('pending_commune');
  vi.clearAllMocks();
});

describe('ZoneWaitlistBanner', () => {
  const Banner = () => <ZoneWaitlistBanner {...useZoneStatus()} />;
  const show = () => render(<MemoryRouter><Banner /></MemoryRouter>);

  it('tells a member without an open zone what they see meanwhile', async () => {
    status({});
    show();
    expect(await screen.findByText('Nantes : bientôt ouvert')).toBeInTheDocument();
    expect(screen.getByText(/tu vois les contenus de « Île de Ré »/)).toBeInTheDocument();
    expect(screen.getByText('Tu es la première personne inscrite dans le 44.')).toBeInTheDocument();
  });

  it('shows how many people wait for a waitlisted zone', async () => {
    status({ zone_name: 'Nantes Métropole', zone_status: 'waitlist', waiting_count: 12 });
    show();
    expect(await screen.findByText("12 personnes l'attendent déjà.")).toBeInTheDocument();
  });

  it.each([
    ['in an open zone', { zone_status: 'open', zone_name: 'Île de Ré' }],
    ['without a commune', { commune_name: null }],
  ])('stays hidden for a member %s', async (_label, s) => {
    status(s);
    const { container } = show();
    await waitFor(() => expect(sb.calls.some(c => c.name === 'my_zone_status')).toBe(true));
    expect(container).toBeEmptyDOMElement();
  });
});

describe('CommuneStep', () => {
  const pick = async () => {
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'nan' } });
    fireEvent.click(await screen.findByRole('option', { name: /Nantes/ }));
  };

  it('saves the commune right away and explains the waitlist', async () => {
    sb.responses['profiles:select'] = { data: null, error: null };
    status({});
    render(<CommuneStep />);
    await pick();
    expect(await screen.findByText(/tu es sur la liste d'attente/)).toBeInTheDocument();
    expect(sb.calls.find(c => c.name === 'profiles' && c.op === 'update')?.args[0]).toMatchObject({ commune_code: '44109', city: 'Nantes', latitude: 47.2 });
    expect(auth.refreshZone).toHaveBeenCalled();
  });

  it('goes back to the previous choice when saving fails', async () => {
    sb.responses['profiles:select'] = { data: null, error: null };
    sb.responses['profiles:update'] = { data: null, error: { message: 'down' } };
    status({ commune_name: null });
    render(<CommuneStep />);
    await pick();
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(screen.queryByText('Nantes (44)')).not.toBeInTheDocument();
  });

  const updates = () => sb.calls.filter(c => c.name === 'profiles' && c.op === 'update');

  it('takes over the commune checked on the home page', async () => {
    savePendingCommune(NANTES);
    sb.responses['profiles:select'] = { data: { commune_code: null }, error: null };
    status({});
    render(<CommuneStep />);
    expect(await screen.findByText('Nantes (44)')).toBeInTheDocument();
    expect(updates()[0].args[0]).toMatchObject({ commune_code: '44109' });
    await waitFor(() => expect(readPendingCommune()).toBeNull());
  });

  it('never replaces a commune already chosen', async () => {
    savePendingCommune(NANTES);
    sb.responses['profiles:select'] = { data: { commune_code: '17207', commune_name: 'Loix', department_code: '17', latitude: 46.2, longitude: -1.4 }, error: null };
    status({ zone_status: 'open' });
    render(<CommuneStep />);
    expect(await screen.findByText('Loix (17)')).toBeInTheDocument();
    expect(updates()).toHaveLength(0);
    expect(readPendingCommune()).toBeNull();
  });

  it('saves nothing when the profile could not be read', async () => {
    savePendingCommune(NANTES);
    sb.responses['profiles:select'] = { data: null, error: { message: 'down' } };
    status({});
    render(<CommuneStep />);
    await waitFor(() => expect(sb.calls.some(c => c.name === 'profiles')).toBe(true));
    expect(updates()).toHaveLength(0);
    expect(readPendingCommune()).not.toBeNull();
  });
});
