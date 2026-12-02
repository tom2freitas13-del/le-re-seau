import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import i18n from '@/lib/i18n';
import ZonePage from './ZonePage';
import CityPage from './CityPage';
import { sharedSupabaseMock as sb } from '@/test/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('@/test/supabaseMock')).sharedSupabaseMock.client,
}));
vi.mock('@/lib/auth-context', () => ({ useAuth: () => ({ user: null }) }));

const commune = (code: string, name: string, member_count = 0) => ({ code, name, department_code: '12', latitude: 44, longitude: 2, member_count, place_count: 0 });
const ZONE = { id: 'z', slug: 'rodez', name: 'Rodez', status: 'open', member_count: 60, communes: [commune('1', 'Rodez', 20), commune('2', 'Onet')] };

const open = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/:zoneSlug" element={<ZonePage />} />
      <Route path="/:zoneSlug/:communeSlug" element={<CityPage />} />
    </Routes>
  </MemoryRouter>,
);
const robots = () => document.querySelector('meta[name="robots"]')?.getAttribute('content') ?? null;

beforeEach(async () => {
  await i18n.changeLanguage('fr');
  sb.reset();
  document.head.innerHTML = '<title>Base</title>';
  sb.responses['rpc:public_zones'] = { data: [ZONE], error: null };
});

describe('zone page', () => {
  it('presents an open zone', async () => {
    open('/rodez');
    expect(await screen.findByRole('heading', { level: 1, name: 'Rodez' })).toBeInTheDocument();
    expect(screen.getByText('60 membres y vivent ou y passent du temps')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Onet' })).toHaveAttribute('href', '/rodez/onet');
    expect(robots()).toBeNull();
  });

  it('invites to the waiting list of a zone that is not open, out of search engines', async () => {
    sb.responses['rpc:public_zones'] = { data: [{ ...ZONE, status: 'waitlist', member_count: 12 }], error: null };
    open('/rodez');
    expect(await screen.findByText('12 personnes attendent déjà')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'M\'inscrire sur la liste d\'attente' })).toHaveAttribute('href', '/auth?mode=signup');
    // Set by an effect, which may run after the text shows up.
    await waitFor(() => expect(robots()).toBe('noindex'));
  });

  it('is a 404 for an unknown address', async () => {
    sb.responses['rpc:public_zones'] = { data: [], error: null };
    open('/nimporte-quoi');
    expect(await screen.findByRole('heading', { name: '404' })).toBeInTheDocument();
    await waitFor(() => expect(robots()).toBe('noindex'));
  });

  it('a failure is never shown as a 404, and can be retried', async () => {
    sb.responses['rpc:public_zones'] = { data: null, error: { message: 'down' } };
    open('/rodez');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('404')).not.toBeInTheDocument();
    sb.responses['rpc:public_zones'] = { data: [ZONE], error: null };
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Rodez' })).toBeInTheDocument();
  });
});

describe('commune page', () => {
  it('shows a commune, and only its places in its zone', async () => {
    open('/rodez/rodez');
    expect(await screen.findByText('20 membres du Ré-seau vivent ou passent du temps à Rodez')).toBeInTheDocument();
    expect(sb.calls.some(c => c.name === 'points_of_interest' && c.op === 'eq' && c.args[0] === 'zone_id' && c.args[1] === 'z')).toBe(true);
    expect(sb.calls.some(c => c.name === 'points_of_interest' && c.op === 'eq' && c.args[0] === 'commune_code' && c.args[1] === '1')).toBe(true);
    expect(robots()).toBeNull();
  });

  it('keeps a commune with nothing to say out of search engines', async () => {
    open('/rodez/onet');
    expect(await screen.findByRole('heading', { level: 1, name: 'Onet' })).toBeInTheDocument();
    expect(robots()).toBe('noindex');
  });

  it('is a 404 for a commune of another zone', async () => {
    open('/rodez/lyon');
    expect(await screen.findByRole('heading', { name: '404' })).toBeInTheDocument();
  });
});
