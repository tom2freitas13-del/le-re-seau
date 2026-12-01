import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '@/lib/i18n';
import AgeGate from './AgeGate';
import { isAgeGateExempt } from '@/lib/ageGate';
import { sharedSupabaseMock as sb } from '@/test/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('@/test/supabaseMock')).sharedSupabaseMock.client,
}));
const auth = { user: { id: 'me' }, ageSaved: vi.fn(), signOut: vi.fn() };
vi.mock('@/lib/auth-context', () => ({ useAuth: () => auth }));
const toastError = vi.fn();
vi.mock('sonner', () => ({ toast: { error: (...a: unknown[]) => toastError(...a) } }));

const show = () => render(<MemoryRouter><AgeGate /></MemoryRouter>);
const type = (value: string) => fireEvent.change(screen.getByLabelText('Ton âge'), { target: { value } });
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
const updates = () => sb.calls.filter(c => c.name === 'profiles' && c.op === 'update').map(c => c.args[0]);

beforeEach(async () => {
  await i18n.changeLanguage('fr');
  sb.reset();
  vi.clearAllMocks();
});

describe('AgeGate', () => {
  it('saves the age and lets the member in', async () => {
    show();
    type('19');
    submit();
    await waitFor(() => expect(auth.ageSaved).toHaveBeenCalledWith(19));
    expect(updates()).toEqual([{ age: 19 }]);
  });

  it.each([['14', /15 ans/], ['130', /maximum/]])('refuses %s and says why', async (value, message) => {
    show();
    type(value);
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(updates()).toEqual([]);
  });

  it('asks for a number, nothing else', async () => {
    show();
    type('abc');
    expect(screen.getByLabelText('Ton âge')).toHaveValue('');
    submit();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(updates()).toEqual([]);
  });

  it('stays in place when saving fails', async () => {
    sb.responses['profiles:update'] = { data: null, error: { message: 'down' } };
    show();
    type('19');
    submit();
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(auth.ageSaved).not.toHaveBeenCalled();
  });

  it('never traps anyone: sign out, delete the account, read the privacy policy', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Se déconnecter' }));
    expect(auth.signOut).toHaveBeenCalled();
    expect(screen.getByRole('link', { name: /Supprimer mon compte/ })).toHaveAttribute('href', '/settings');
    expect(screen.getByRole('link', { name: /confidentialité/ })).toHaveAttribute('href', '/privacy');
  });
});

describe('isAgeGateExempt', () => {
  it.each([
    ['/settings', true], ['/privacy', true], ['/terms', true], ['/legal-notice', true], ['/community-rules', true],
    ['/about', true], ['/auth', true], ['/reset-password', true], ['/ile-de-re/loix', true],
    ['/', false], ['/welcome', false], ['/social', false], ['/chat/x', false], ['/profile', false],
  ])('%s: %s', (path, exempt) => {
    expect(isAgeGateExempt(path)).toBe(exempt);
  });
});
