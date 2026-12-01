import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import i18n from '@/lib/i18n';
import AdminConversationsPanel from './AdminConversationsPanel';
import { sharedSupabaseMock as sb } from '@/test/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('@/test/supabaseMock')).sharedSupabaseMock.client,
}));

const PRIVATE = {
  report_id: 'r1', scope: 'private_conversation', reporter_id: 'a1', reporter_name: 'Alice', reported_id: 'b1', reported_name: 'Bob',
  group_id: null, group_name: null, reason: 'harcelement', details: 'Il insiste', reported_at: '2026-11-28T10:00:00Z',
};
const GROUP = {
  report_id: 'r2', scope: 'group_conversation', reporter_id: 'a1', reporter_name: 'Alice', reported_id: 'c1', reported_name: 'Chloé',
  group_id: 'g1', group_name: 'Surf', reason: 'spam', details: null, reported_at: '2026-11-29T10:00:00Z',
};

const rpcCalls = (name: string) => sb.calls.filter(c => c.kind === 'rpc' && c.name === name).map(c => c.args[0] as Record<string, unknown>);

beforeEach(async () => {
  await i18n.changeLanguage('fr');
  sb.reset();
  sb.responses['rpc:owner_reported_conversations'] = { data: [PRIVATE, GROUP], error: null };
});

describe('AdminConversationsPanel', () => {
  it('lists only reported conversations, with the report that opens them', async () => {
    render(<AdminConversationsPanel />);
    expect(await screen.findByText(/Alice/, { selector: 'h3' })).toHaveTextContent('Alice ↔ Bob');
    expect(screen.getByText('Surf')).toBeInTheDocument();
    expect(screen.getByText(/Harcèlement/)).toBeInTheDocument();
    expect(screen.getByText('« Il insiste »')).toBeInTheDocument();
    expect(sb.calls.some(c => ['messages', 'chat_group_messages', 'chat_groups'].includes(c.name))).toBe(false);
  });

  it('says so when no private conversation is concerned by a report', async () => {
    sb.responses['rpc:owner_reported_conversations'] = { data: [], error: null };
    render(<AdminConversationsPanel />);
    expect(await screen.findByText(/Aucun signalement en cours/)).toBeInTheDocument();
  });

  it('shows an error instead of an empty list when loading fails', async () => {
    sb.responses['rpc:owner_reported_conversations'] = { data: null, error: { message: 'denied' } };
    render(<AdminConversationsPanel />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de charger les conversations.');
  });

  it('logs the opening before reading a private conversation', async () => {
    sb.responses['messages:select'] = { data: [{ id: 'm1', sender_id: 'a1', content: 'coucou', attachment_url: null, attachment_type: null, created_at: '2026-11-28T10:00:00Z' }], error: null };
    render(<AdminConversationsPanel />);
    fireEvent.click(await screen.findByText(/Alice/, { selector: 'h3' }));
    expect(await screen.findByText('coucou')).toBeInTheDocument();
    const names = sb.calls.map(c => c.name);
    expect(names.indexOf('log_moderation_access')).toBeLessThan(names.indexOf('messages'));
    await waitFor(() => expect(rpcCalls('log_moderation_access')).toEqual([
      { p_scope: 'private_conversation', p_subject_a: 'a1', p_subject_b: 'b1', p_group_id: null, p_salon: null },
    ]));
  });

  it('logs the opening of a reported group', async () => {
    render(<AdminConversationsPanel />);
    fireEvent.click(await screen.findByText('Surf'));
    await waitFor(() => expect(rpcCalls('log_moderation_access')).toEqual([
      { p_scope: 'group_conversation', p_subject_a: null, p_subject_b: null, p_group_id: 'g1', p_salon: null },
    ]));
  });

  it('shows nothing when the opening is refused or cannot be logged', async () => {
    sb.responses['rpc:log_moderation_access'] = { data: null, error: { message: 'refused' } };
    render(<AdminConversationsPanel />);
    fireEvent.click(await screen.findByText(/Alice/, { selector: 'h3' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Conversation non ouverte');
    expect(sb.calls.some(c => c.name === 'messages')).toBe(false);
  });

  it('refreshes the list when going back, the report may have been handled meanwhile', async () => {
    render(<AdminConversationsPanel />);
    fireEvent.click(await screen.findByText('Surf'));
    sb.responses['rpc:owner_reported_conversations'] = { data: [], error: null };
    fireEvent.click(await screen.findByRole('button', { name: 'Retour' }));
    expect(await screen.findByText(/Aucun signalement en cours/)).toBeInTheDocument();
  });
});
