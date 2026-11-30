import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '@/lib/i18n';
import Index from './Index';
import { sharedSupabaseMock as sb } from '@/test/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('@/test/supabaseMock')).sharedSupabaseMock.client,
}));
const auth: { user: { id: string } | null; loading: boolean; zone: { id: string; name: string } | null } = { user: null, loading: false, zone: null };
vi.mock('@/lib/auth-context', () => ({ useAuth: () => auth }));
vi.mock('@/lib/presence-context', () => ({ usePresence: () => ({ onlineCount: 0 }) }));
vi.mock('@/components/HomeFeed', () => ({ default: () => <div data-testid="HomeFeed" /> }));
vi.mock('@/components/TodayOnIsland', () => ({ default: () => <div data-testid="TodayOnIsland" /> }));
vi.mock('@/components/ReferralBanner', () => ({ default: () => null }));
vi.mock('@/components/BottomNav', () => ({ default: () => null }));

const show = () => render(<MemoryRouter><Index /></MemoryRouter>);

beforeEach(async () => {
  await i18n.changeLanguage('fr');
  sb.reset();
  sb.responses['site_stats:select'] = { data: { total_members: 202, available_today: 3, total_discussions: 40 }, error: null };
  Object.assign(auth, { user: null, loading: false, zone: null });
});

describe('home page', () => {
  it('opens on the commune check for visitors, and states where the project comes from', async () => {
    show();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent("Les gens d'à côté, en vrai.");
    expect(screen.getByRole('combobox')).toBeInTheDocument();
    expect(screen.getByText(/Né sur l'île de Ré, bientôt partout en France/)).toBeInTheDocument();
    expect(await screen.findByText('202 membres')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Se connecter' })).toHaveAttribute('href', '/auth');
  });

  const zoneStatus = (zone_status: string | null) => {
    sb.responses['rpc:my_zone_status'] = { data: [{ commune_name: 'Rodez', department_code: '12', zone_name: 'Rodez', zone_status, shown_zone_name: 'Île de Ré', waiting_count: 1 }], error: null };
  };

  it('shows members their own community instead of the visitor pitch', async () => {
    Object.assign(auth, { user: { id: 'me' }, zone: { id: 'z', name: 'Rodez' } });
    zoneStatus('open');
    show();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Le Ré-seau');
    expect(await screen.findByText('Ta communauté : Rodez')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.getByTestId('TodayOnIsland')).toBeInTheDocument();
  });

  it('never calls the zone shown meanwhile "your community" to a member on the waitlist', async () => {
    Object.assign(auth, { user: { id: 'me' }, zone: { id: 'z', name: 'Île de Ré' } });
    zoneStatus('waitlist');
    show();
    expect(await screen.findByText('Rodez : bientôt ouvert')).toBeInTheDocument();
    expect(screen.queryByText(/Ta communauté :/)).not.toBeInTheDocument();
    expect(sb.calls.filter(c => c.name === 'my_zone_status')).toHaveLength(1);
  });

  it('shows neither pitch while the session is loading', () => {
    Object.assign(auth, { loading: true });
    show();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByText(/Ta communauté/)).not.toBeInTheDocument();
  });

  it('sets the page title, description and canonical', () => {
    show();
    expect(document.title).toBe('Le Ré-seau – Sorties, entraide et voisins près de chez toi');
    expect(document.querySelector('link[rel="canonical"]')).toHaveAttribute('href', 'https://re-seau.fr/');
  });

  it('describes every photo of the island', () => {
    show();
    const alts = screen.getAllByRole('img').map(i => i.getAttribute('alt'));
    expect(alts.length).toBeGreaterThanOrEqual(4);
    for (const alt of alts) expect(alt).not.toMatch(/^(Lieu|Place) \d/);
  });
});
