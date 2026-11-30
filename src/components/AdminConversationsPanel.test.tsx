import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import i18n from '@/lib/i18n';
import AdminConversationsPanel from './AdminConversationsPanel';
import { sharedSupabaseMock as sb } from '@/test/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('@/test/supabaseMock')).sharedSupabaseMock.client,
}));

const pair = (i: number) => ({
  user_a: `a${i}`, user_b: `b${i}`, name_a: `Alice${i}`, name_b: `Bob${i}`,
  last_at: `2026-11-${String(28 - (i % 28)).padStart(2, '0')}T10:00:00Z`, message_count: i + 1,
});

const rpcCalls = (name: string) => sb.calls.filter(c => c.kind === 'rpc' && c.name === name).map(c => c.args[0] as Record<string, unknown>);

beforeEach(async () => {
  await i18n.changeLanguage('fr');
  sb.reset();
  sb.responses['rpc:owner_conversation_index'] = { data: [pair(1), pair(2)], error: null };
});

describe('AdminConversationsPanel', () => {
  it('lists private conversations computed server-side', async () => {
    render(<AdminConversationsPanel />);
    expect(await screen.findByText(/Alice1 /)).toBeInTheDocument();
    expect(screen.getByText('2 messages')).toBeInTheDocument();
    expect(rpcCalls('owner_conversation_index')[0]).toEqual({ search: null, max_rows: 50, before: null });
    expect(screen.queryByRole('button', { name: 'Charger plus' })).not.toBeInTheDocument();
  });

  it('sends the search to the server', async () => {
    render(<AdminConversationsPanel />);
    await screen.findByText(/Alice1 /);
    sb.responses['rpc:owner_conversation_index'] = { data: [pair(7)], error: null };
    fireEvent.change(screen.getByPlaceholderText('Rechercher par nom…'), { target: { value: 'ali' } });
    expect(await screen.findByText(/Alice7 /)).toBeInTheDocument();
    expect(rpcCalls('owner_conversation_index').at(-1)).toEqual({ search: 'ali', max_rows: 50, before: null });
  });

  it('loads the next page from the date of the last conversation shown', async () => {
    const full = Array.from({ length: 50 }, (_, i) => pair(i));
    sb.responses['rpc:owner_conversation_index'] = { data: full, error: null };
    render(<AdminConversationsPanel />);
    const more = await screen.findByRole('button', { name: 'Charger plus' });
    sb.responses['rpc:owner_conversation_index'] = { data: [pair(99)], error: null };
    fireEvent.click(more);
    expect(await screen.findByText(/Alice99 /)).toBeInTheDocument();
    expect(rpcCalls('owner_conversation_index').at(-1)?.before).toBe(full[49].last_at);
    expect(screen.queryByRole('button', { name: 'Charger plus' })).not.toBeInTheDocument();
  });

  it('shows an error instead of an empty list when loading fails', async () => {
    sb.responses['rpc:owner_conversation_index'] = { data: null, error: { message: 'denied' } };
    render(<AdminConversationsPanel />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger les conversations.');
  });

  it('logs every conversation the owner opens', async () => {
    sb.responses['messages:select'] = { data: [{ id: 'm1', sender_id: 'a1', content: 'coucou', attachment_url: null, attachment_type: null, created_at: '2026-11-28T10:00:00Z' }], error: null };
    render(<AdminConversationsPanel />);
    fireEvent.click(await screen.findByText(/Alice1 /));
    expect(await screen.findByText('coucou')).toBeInTheDocument();
    expect(screen.getByText('Alice1 ↔ Bob1')).toBeInTheDocument();
    const names = sb.calls.map(c => c.name);
    expect(names.indexOf('log_moderation_access')).toBeLessThan(names.indexOf('messages'));
    await waitFor(() => expect(rpcCalls('log_moderation_access')).toEqual([
      { p_scope: 'private_conversation', p_subject_a: 'a1', p_subject_b: 'b1', p_group_id: null, p_salon: null },
    ]));
  });

  it('shows nothing when the access cannot be logged', async () => {
    sb.responses['rpc:log_moderation_access'] = { data: null, error: { message: 'down' } };
    render(<AdminConversationsPanel />);
    fireEvent.click(await screen.findByText(/Alice1 /));
    expect(await screen.findByRole('alert')).toHaveTextContent('Accès non journalisé');
    expect(sb.calls.some(c => c.name === 'messages')).toBe(false);
  });
});
