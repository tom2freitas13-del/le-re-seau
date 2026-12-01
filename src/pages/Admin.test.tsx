import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '@/lib/i18n';
import Admin from './Admin';
import { sharedSupabaseMock as sb } from '@/test/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('@/test/supabaseMock')).sharedSupabaseMock.client,
}));

const auth = { user: { id: 'me' }, isAdmin: false, isOwner: false, isModerator: true, loading: false, rolesLoading: false };
vi.mock('@/lib/auth-context', () => ({ useAuth: () => auth }));

const navigate = vi.fn();
vi.mock('react-router-dom', async (orig) => ({ ...(await orig<typeof import('react-router-dom')>()), useNavigate: () => navigate }));

const REPORT = {
  id: 'r1', reporter_id: 'u-reporter', target_type: 'salon_message', target_id: 'm1', target_user_id: 'u-target',
  reason: 'spam', details: null, status: 'pending', created_at: '2026-11-20T10:00:00Z',
};

const renderAdmin = () => render(<MemoryRouter><Admin /></MemoryRouter>);

beforeEach(async () => {
  await i18n.changeLanguage('fr');
  sb.reset();
  navigate.mockReset();
  sb.responses['reports:select'] = { data: [REPORT], error: null };
  sb.responses['profiles:select'] = { data: [{ user_id: 'u-target', name: 'Cible', is_banned: false }, { user_id: 'u-reporter', name: 'Témoin', is_banned: false }], error: null };
  sb.responses['salon_messages:select'] = { data: [{ id: 'm1', content: 'Achetez maintenant !!!' }], error: null };
});

describe('Admin page for a zone moderator', () => {
  beforeEach(() => Object.assign(auth, { isAdmin: false, isOwner: false, isModerator: true }));

  it('shows the reports of their zone with the reported content', async () => {
    renderAdmin();
    expect(await screen.findByText('Achetez maintenant !!!')).toBeInTheDocument();
    expect(screen.getByText('Signalements de ta zone')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Marquer traité/ })).toBeInTheDocument();
  });

  it('cannot ban and does not see the admin-only sections', async () => {
    renderAdmin();
    await screen.findByText('Achetez maintenant !!!');
    expect(screen.queryByRole('button', { name: /Bannir/ })).not.toBeInTheDocument();
    for (const label of [/Comptes pro/, /Stats/, /Zones/, /Conversations/]) {
      expect(screen.queryByRole('button', { name: label })).not.toBeInTheDocument();
    }
  });
});

describe('measures', () => {
  const rpc = (name: string) => sb.calls.filter(c => c.kind === 'rpc' && c.name === name).map(c => c.args[0]);
  const fill = () => {
    fireEvent.change(screen.getByLabelText('Règle concernée'), { target: { value: 'spam' } });
    fireEvent.change(screen.getByLabelText('Ce qui s\'est passé'), { target: { value: 'Publicité répétée.' } });
  };

  it('a moderator warns, and the report is handled with it', async () => {
    Object.assign(auth, { isAdmin: false, isOwner: false, isModerator: true });
    renderAdmin();
    await screen.findByText('Achetez maintenant !!!');
    fireEvent.click(screen.getByRole('button', { name: 'Avertir' }));
    fill();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Avertir' }));
    await vi.waitFor(() => expect(rpc('moderate_warn')).toEqual([{ target: 'u-target', ground: 'spam', explanation: 'Publicité répétée.', report: 'r1' }]));
  });

  it('an admin suspends with a reason, never by editing the profile', async () => {
    Object.assign(auth, { isAdmin: true, isOwner: false, isModerator: false });
    renderAdmin();
    await screen.findByText('Achetez maintenant !!!');
    fireEvent.click(screen.getByRole('button', { name: /Bannir/ }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Suspendre Cible');
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Suspendre' }));
    await vi.waitFor(() => expect(rpc('moderate_suspend')).toEqual([{ target: 'u-target', ground: 'spam', explanation: 'Publicité répétée.', report: 'r1' }]));
    expect(sb.calls.some(c => c.name === 'profiles' && c.op === 'update')).toBe(false);
  });

  it('removes the reported content with a reason', async () => {
    Object.assign(auth, { isAdmin: false, isOwner: false, isModerator: true });
    renderAdmin();
    await screen.findByText('Achetez maintenant !!!');
    fireEvent.click(screen.getByRole('button', { name: 'Retirer ce contenu' }));
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Retirer' }));
    await vi.waitFor(() => expect(rpc('moderate_remove')).toEqual([{ ttype: 'salon_message', tid: 'm1', ground: 'spam', explanation: 'Publicité répétée.', report: 'r1' }]));
  });
});

describe('Admin page access', () => {
  // Opening /admin directly (link of a report notification): the session is
  // known before the roles.
  it('does not send an admin away while their roles are still loading', async () => {
    Object.assign(auth, { isAdmin: false, isOwner: false, isModerator: false, rolesLoading: true });
    const { rerender } = renderAdmin();
    expect(navigate).not.toHaveBeenCalled();
    Object.assign(auth, { isAdmin: true, rolesLoading: false });
    rerender(<MemoryRouter><Admin /></MemoryRouter>);
    expect(await screen.findByText('Achetez maintenant !!!')).toBeInTheDocument();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('sends members who are neither admin nor moderator back home', async () => {
    Object.assign(auth, { isAdmin: false, isOwner: false, isModerator: false });
    renderAdmin();
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith('/'));
  });

  it('admins keep every section and the ban action', async () => {
    Object.assign(auth, { isAdmin: true, isOwner: false, isModerator: false });
    renderAdmin();
    await screen.findByText('Achetez maintenant !!!');
    expect(screen.getByRole('button', { name: /Bannir/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Zones/ })).toBeInTheDocument();
  });
});
