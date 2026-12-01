import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import i18n from '@/lib/i18n';
import GroupChat from './GroupChat';
import { sharedSupabaseMock as sb } from '@/test/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('@/test/supabaseMock')).sharedSupabaseMock.client,
}));
const auth = { user: { id: 'me' }, isAdmin: false, loading: false };
vi.mock('@/lib/auth-context', () => ({ useAuth: () => auth }));
const toast = { success: vi.fn(), error: vi.fn(), info: vi.fn() };
vi.mock('sonner', () => ({ toast: { success: (m: string) => toast.success(m), error: (m: string) => toast.error(m), info: (m: string) => toast.info(m) } }));
Element.prototype.scrollIntoView = vi.fn();

const show = () => render(
  <MemoryRouter initialEntries={['/groups/g1']}>
    <Routes><Route path="/groups/:groupId" element={<GroupChat />} /></Routes>
  </MemoryRouter>,
);
const inserts = (table: string) => sb.calls.filter(c => c.name === table && c.op === 'insert').map(c => c.args[0]);

beforeEach(async () => {
  await i18n.changeLanguage('fr');
  sb.reset();
  vi.clearAllMocks();
  sb.responses['activities:select'] = { data: null, error: null };
  sb.responses['chat_group_messages:select'] = { data: [], error: null };
});

describe('a group opened by someone who is not in it', () => {
  it('explains that it is by invitation and never joins by itself', async () => {
    sb.responses['chat_groups:select'] = { data: null, error: null };
    sb.responses['chat_group_members:select'] = { data: null, error: null };
    show();
    expect(await screen.findByText('Groupe sur invitation')).toBeInTheDocument();
    expect(inserts('chat_group_members')).toEqual([]);
    expect(sb.calls.some(c => c.name === 'chat_group_messages')).toBe(false);
  });

  it('points to the activity when the group belongs to one', async () => {
    sb.responses['activities:select'] = { data: { id: 'a1' }, error: null };
    sb.responses['chat_group_members:select'] = { data: null, error: null };
    show();
    expect(await screen.findByRole('button', { name: 'Voir les activités' })).toBeInTheDocument();
  });
});

describe('adding people', () => {
  const inGroup = (createdBy: string) => {
    sb.responses['chat_groups:select'] = { data: { name: 'Surf', emoji: '🏄', created_by: createdBy }, error: null };
    sb.responses['chat_group_members:select'] = { data: { id: 'm1' }, error: null };
  };

  it('is offered to the creator, with the people who could not be added announced', async () => {
    inGroup('me');
    sb.responses['profiles:select'] = { data: [{ user_id: 'u1', name: 'Léa', photo_url: null }, { user_id: 'u2', name: 'Léon', photo_url: null }], error: null };
    sb.responses['chat_group_members:insert'] = { data: [{ user_id: 'u1' }], error: null };
    show();
    const open = await screen.findByRole('button', { name: 'Ajouter des membres' });
    sb.responses['chat_group_members:select'] = { data: [{ user_id: 'me' }], error: null };
    fireEvent.click(open);
    fireEvent.change(screen.getByPlaceholderText(/Rechercher des membres/), { target: { value: 'lé' } });
    fireEvent.click(await screen.findByRole('button', { name: /Léa/ }));
    fireEvent.change(screen.getByPlaceholderText(/Rechercher des membres/), { target: { value: 'lé' } });
    fireEvent.click(await screen.findByRole('button', { name: /Léon/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }));
    await waitFor(() => expect(inserts('chat_group_members')).toEqual([[{ group_id: 'g1', user_id: 'u1' }, { group_id: 'g1', user_id: 'u2' }]]));
    await waitFor(() => expect(toast.info).toHaveBeenCalled());
    expect(inserts('chat_group_messages')).toEqual([expect.objectContaining({ is_system: true, content: expect.stringContaining('Léa') })]);
    expect(inserts('chat_group_messages')[0]).not.toMatchObject({ content: expect.stringContaining('Léon') });
  });

  it('does not propose people who are already in the group', async () => {
    inGroup('me');
    sb.responses['profiles:select'] = { data: [{ user_id: 'u1', name: 'Léa', photo_url: null }, { user_id: 'u2', name: 'Léon', photo_url: null }], error: null };
    show();
    const open = await screen.findByRole('button', { name: 'Ajouter des membres' });
    sb.responses['chat_group_members:select'] = { data: [{ user_id: 'me' }, { user_id: 'u1' }], error: null };
    fireEvent.click(open);
    fireEvent.change(screen.getByPlaceholderText(/Rechercher des membres/), { target: { value: 'lé' } });
    expect(await screen.findByRole('button', { name: /Léon/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Léa/ })).not.toBeInTheDocument();
  });

  it('is not offered to other members', async () => {
    inGroup('someone-else');
    show();
    expect(await screen.findByText('Surf')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ajouter des membres' })).not.toBeInTheDocument();
  });

  it('is not offered in the group of an activity, joined through the activity', async () => {
    inGroup('me');
    sb.responses['activities:select'] = { data: { id: 'a1' }, error: null };
    show();
    expect(await screen.findByText('Surf')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ajouter des membres' })).not.toBeInTheDocument();
  });
});
