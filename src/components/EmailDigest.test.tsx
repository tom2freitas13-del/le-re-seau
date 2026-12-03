import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '@/lib/i18n';
import EmailDigestToggle from './EmailDigestToggle';
import Unsubscribe from '@/pages/Unsubscribe';
import { sharedSupabaseMock as sb } from '@/test/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('@/test/supabaseMock')).sharedSupabaseMock.client,
}));
const auth: Record<string, unknown> = {};
vi.mock('@/lib/auth-context', () => ({ useAuth: () => auth }));
vi.mock('@/components/BottomNav', () => ({ default: () => null }));

const writes = (op: string) => sb.calls.filter(c => c.name === 'email_digest_subscriptions' && c.op === op).map(c => c.args[0]);
const TOKEN = '0d6f5c1e-8b4a-4c2e-9f61-2a7b3c4d5e6f';

beforeEach(async () => {
  await i18n.changeLanguage('fr');
  sb.reset();
  Object.assign(auth, { user: { id: 'me', email: 'camille@example.com' }, loading: false });
});

describe('the weekly summary by email', () => {
  it('is off until the member turns it on', async () => {
    sb.responses['email_digest_subscriptions:select'] = { data: null, error: null };
    render(<EmailDigestToggle />);
    const toggle = await screen.findByRole('switch', { name: 'Résumé de la semaine par email' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(toggle);
    await waitFor(() => expect(writes('insert')).toEqual([{ user_id: 'me' }]));
    expect(toggle).toHaveAttribute('aria-checked', 'true');
  });

  it('can be turned off', async () => {
    sb.responses['email_digest_subscriptions:select'] = { data: { user_id: 'me' }, error: null };
    render(<EmailDigestToggle />);
    const toggle = await screen.findByRole('switch', { name: 'Résumé de la semaine par email' });
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'));
    fireEvent.click(toggle);
    await waitFor(() => expect(writes('delete')).toHaveLength(1));
    expect(toggle).toHaveAttribute('aria-checked', 'false');
  });
});

describe('the link of the email', () => {
  const open = (search: string) => render(<MemoryRouter initialEntries={[`/unsubscribe${search}`]}><Unsubscribe /></MemoryRouter>);

  it('stops the summary without signing in', async () => {
    auth.user = null;
    sb.responses['rpc:unsubscribe_email_digest'] = { data: true, error: null };
    open(`?token=${TOKEN}`);
    expect(await screen.findByRole('heading', { name: 'Tu ne recevras plus le résumé' })).toBeInTheDocument();
    expect(sb.calls.find(c => c.name === 'unsubscribe_email_digest')?.args[0]).toEqual({ unsubscribe_token: TOKEN });
  });

  it('says when the link no longer works', async () => {
    sb.responses['rpc:unsubscribe_email_digest'] = { data: false, error: null };
    open(`?token=${TOKEN}`);
    expect(await screen.findByRole('heading', { name: 'Ce lien ne fonctionne plus' })).toBeInTheDocument();
  });

  it('asks nothing of the server for a malformed link', async () => {
    open('?token=abc');
    expect(await screen.findByRole('heading', { name: 'Ce lien ne fonctionne plus' })).toBeInTheDocument();
    expect(sb.calls.some(c => c.name === 'unsubscribe_email_digest')).toBe(false);
  });
});
