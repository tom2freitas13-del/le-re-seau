import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import i18n from '@/lib/i18n';
import ConfirmEmailPanel from './ConfirmEmailPanel';
import QuickProfileStep from './QuickProfileStep';
import { sharedSupabaseMock as sb } from '@/test/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('@/test/supabaseMock')).sharedSupabaseMock.client,
}));
const auth: Record<string, unknown> = {};
vi.mock('@/lib/auth-context', () => ({ useAuth: () => auth }));

const authCalls = (name: string) => sb.calls.filter(c => c.kind === 'auth' && c.name === name).map(c => c.args[0]);
const updates = () => sb.calls.filter(c => c.name === 'profiles' && c.op === 'update').map(c => c.args[0]);

beforeEach(async () => {
  await i18n.changeLanguage('fr');
  sb.reset();
  Object.assign(auth, { user: { id: 'me', user_metadata: { full_name: 'Camille Martin' } } });
});
afterEach(() => vi.useRealTimers());

describe('waiting for the confirmation email', () => {
  it('says where it was sent, and sends it again on demand', async () => {
    render(<ConfirmEmailPanel email="camille@example.com" onBack={() => {}} />);
    expect(screen.getByText(/camille@example\.com/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: "Renvoyer l'email" }));
    await waitFor(() => expect(authCalls('resend')).toEqual([
      { type: 'signup', email: 'camille@example.com', options: { emailRedirectTo: `${window.location.origin}/welcome` } },
    ]));
    expect(await screen.findByText(/Email renvoyé/)).toBeInTheDocument();
  });

  it('waits a minute between two sends', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<ConfirmEmailPanel email="camille@example.com" onBack={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: "Renvoyer l'email" }));
    await waitFor(() => expect(screen.getByRole('button', { name: /Renvoyer dans \d+ s/ })).toBeDisabled());
    await act(async () => { vi.advanceTimersByTime(61_000); });
    expect(screen.getByRole('button', { name: "Renvoyer l'email" })).toBeEnabled();
  });

  it('explains a refusal', async () => {
    sb.responses['auth:resend'] = { data: null, error: { message: 'For security purposes, you can only request this after 42 seconds.', status: 429 } };
    render(<ConfirmEmailPanel email="camille@example.com" onBack={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: "Renvoyer l'email" }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('leads back to signing in', () => {
    const onBack = vi.fn();
    render(<ConfirmEmailPanel email="camille@example.com" onBack={onBack} />);
    fireEvent.click(screen.getByRole('button', { name: "J'ai confirmé, me connecter" }));
    expect(onBack).toHaveBeenCalled();
  });
});

describe('the quick profile after signing up', () => {
  beforeEach(() => {
    sb.responses['profiles:select'] = { data: { name: null, interests: [], age: 30 }, error: null };
  });

  it('offers the first name known from Google', async () => {
    render(<QuickProfileStep onDone={() => {}} />);
    expect(await screen.findByLabelText('Ton prénom')).toHaveValue('Camille');
  });

  it('saves the name and what the member likes, then moves on', async () => {
    const onDone = vi.fn();
    render(<QuickProfileStep onDone={onDone} />);
    fireEvent.change(await screen.findByLabelText('Ton prénom'), { target: { value: '  Cam ' } });
    const chip = screen.getAllByRole('button', { pressed: false })[0];
    fireEvent.click(chip);
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: "C'est parti" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(updates()).toEqual([{ name: 'Cam', interests: [expect.any(String)] }]);
  });

  it('needs a first name', async () => {
    render(<QuickProfileStep onDone={() => {}} />);
    fireEvent.change(await screen.findByLabelText('Ton prénom'), { target: { value: ' ' } });
    fireEvent.click(screen.getByRole('button', { name: "C'est parti" }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Indique ton prénom');
    expect(updates()).toEqual([]);
  });
});
