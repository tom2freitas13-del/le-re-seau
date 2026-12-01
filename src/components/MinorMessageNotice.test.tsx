import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, renderHook, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '@/lib/i18n';
import MinorMessageNotice from './MinorMessageNotice';
import { useMessagingBlocked } from '@/lib/useMessagingBlocked';
import { sharedSupabaseMock as sb } from '@/test/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('@/test/supabaseMock')).sharedSupabaseMock.client,
}));
const auth = { user: { id: 'me' } };
vi.mock('@/lib/auth-context', () => ({ useAuth: () => auth }));

const PARTNER = '11111111-2222-4333-8444-555555555555';
const asked = () => sb.calls.filter(c => c.name === 'can_message').map(c => c.args[0]);

beforeEach(async () => {
  await i18n.changeLanguage('fr');
  sb.reset();
});

describe('useMessagingBlocked', () => {
  it('is blocked when the database refuses', async () => {
    sb.responses['rpc:can_message'] = { data: false, error: null };
    const { result } = renderHook(() => useMessagingBlocked(PARTNER, false));
    await waitFor(() => expect(result.current).toBe(true));
    expect(asked()).toEqual([{ receiver: PARTNER }]);
  });

  it.each([
    ['allowed', { data: true, error: null }],
    ['unknown (the database still has the last word)', { data: null, error: { message: 'down' } }],
  ])('is not blocked when %s', async (_label, response) => {
    sb.responses['rpc:can_message'] = response;
    const { result } = renderHook(() => useMessagingBlocked(PARTNER, false));
    await waitFor(() => expect(asked()).toHaveLength(1));
    expect(result.current).toBe(false);
  });

  it('opens as soon as the other person has written, without asking', async () => {
    sb.responses['rpc:can_message'] = { data: false, error: null };
    const { result, rerender } = renderHook(({ received }) => useMessagingBlocked(PARTNER, received), { initialProps: { received: false } });
    await waitFor(() => expect(result.current).toBe(true));
    rerender({ received: true });
    expect(result.current).toBe(false);
    expect(asked()).toHaveLength(1);
  });

  it('never asks about an invalid id', () => {
    renderHook(() => useMessagingBlocked('not-a-uuid', false));
    expect(asked()).toEqual([]);
  });
});

describe('MinorMessageNotice', () => {
  it('explains the rule and where to declare an age', () => {
    render(<MemoryRouter><MinorMessageNotice name="Léa" /></MemoryRouter>);
    expect(screen.getByText(/Léa a moins de 18 ans/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /profil/ })).toHaveAttribute('href', '/profile');
  });
});
