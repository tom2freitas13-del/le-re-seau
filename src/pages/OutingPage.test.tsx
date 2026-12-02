import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import i18n from '@/lib/i18n';
import OutingPage from './OutingPage';
import { sharedSupabaseMock as sb } from '@/test/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('@/test/supabaseMock')).sharedSupabaseMock.client,
}));
const auth: Record<string, unknown> = {};
vi.mock('@/lib/auth-context', () => ({ useAuth: () => auth }));
vi.mock('@/pages/Activities', () => ({ default: () => <p>Toutes les sorties</p> }));
vi.mock('@/components/BottomNav', () => ({ default: () => null }));

const OUTING = {
  title: 'Balade à vélo', category: 'velo', activity_date: '2027-07-14', activity_time: '10h', min_age: null,
  zone_name: 'Île de Ré', zone_slug: 'ile-de-re', participant_count: 3, max_participants: 8,
};
const open = () => render(
  <MemoryRouter initialEntries={['/activities/a1']}>
    <Routes><Route path="/activities/:id" element={<OutingPage />} /></Routes>
  </MemoryRouter>,
);

beforeEach(async () => {
  await i18n.changeLanguage('fr');
  sb.reset();
  sessionStorage.clear();
  Object.assign(auth, { user: null, loading: false });
  sb.responses['rpc:public_outing'] = { data: [OUTING], error: null };
});

describe('a shared outing link', () => {
  it('shows members the outing among the others', async () => {
    auth.user = { id: 'me' };
    open();
    expect(await screen.findByText('Toutes les sorties')).toBeInTheDocument();
  });

  it('shows visitors what, when and how many, then how to join', async () => {
    open();
    expect(await screen.findByRole('heading', { level: 1, name: 'Balade à vélo' })).toBeInTheDocument();
    expect(sb.calls.find(c => c.name === 'public_outing')?.args[0]).toEqual({ outing_id: 'a1' });
    expect(screen.getByText(/14 juillet 2027/)).toBeInTheDocument();
    expect(screen.getByText(/10h/)).toBeInTheDocument();
    expect(screen.getByText('3 inscrits sur 8 places')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Créer mon compte pour y aller' })).toHaveAttribute('href', '/auth?mode=signup');
    // After signing up, straight back to this outing.
    expect(sessionStorage.getItem('post_auth_redirect')).toBe('/activities/a1');
  });

  it('says when the outing can no longer be seen', async () => {
    sb.responses['rpc:public_outing'] = { data: [], error: null };
    open();
    expect(await screen.findByRole('heading', { level: 1, name: "Cette sortie n'est plus visible" })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Découvrir Le Ré-seau' })).toHaveAttribute('href', '/');
    expect(sessionStorage.getItem('post_auth_redirect')).toBeNull();
  });
});
