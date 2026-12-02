import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import i18n from '@/lib/i18n';
import SecondStepScreen from './SecondStepScreen';
import TwoFactorSettings from './TwoFactorSettings';
import { secondStepPending } from '@/lib/mfa';
import { sharedSupabaseMock as sb } from '@/test/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('@/test/supabaseMock')).sharedSupabaseMock.client,
}));
const auth: Record<string, unknown> = {};
vi.mock('@/lib/auth-context', () => ({ useAuth: () => auth }));

const authCalls = (name: string) => sb.calls.filter(c => c.kind === 'auth' && c.name === name).map(c => c.args[0]);
const FACTOR = { id: 'f1', factor_type: 'totp', status: 'verified' };

beforeEach(async () => {
  await i18n.changeLanguage('fr');
  sb.reset();
  Object.assign(auth, { user: { id: 'me' }, signOut: vi.fn(), refreshSecondStep: vi.fn() });
});

describe('when the second step is needed', () => {
  it('only when an app is set up and the session has not passed it', () => {
    expect(secondStepPending({ currentLevel: 'aal1', nextLevel: 'aal2' })).toBe(true);
    expect(secondStepPending({ currentLevel: 'aal2', nextLevel: 'aal2' })).toBe(false);
    expect(secondStepPending({ currentLevel: 'aal1', nextLevel: 'aal1' })).toBe(false);
    expect(secondStepPending(null)).toBe(false);
  });
});

describe('the second step at sign-in', () => {
  beforeEach(() => {
    sb.responses['auth:mfa.listFactors'] = { data: { all: [FACTOR], totp: [FACTOR] }, error: null };
  });

  it('checks the code of the app', async () => {
    render(<SecondStepScreen />);
    fireEvent.change(screen.getByLabelText('Code à 6 chiffres'), { target: { value: '12 34 56' } });
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }));
    await waitFor(() => expect(authCalls('mfa.challengeAndVerify')).toEqual([{ factorId: 'f1', code: '123456' }]));
    await waitFor(() => expect(auth.refreshSecondStep).toHaveBeenCalled());
  });

  it('says when the code is wrong', async () => {
    sb.responses['auth:mfa.challengeAndVerify'] = { data: null, error: { message: 'Invalid TOTP code entered' } };
    render(<SecondStepScreen />);
    fireEvent.change(screen.getByLabelText('Code à 6 chiffres'), { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Valider' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Code incorrect ou expiré');
    expect(auth.refreshSecondStep).not.toHaveBeenCalled();
  });

  it('lets the member sign out instead', () => {
    render(<SecondStepScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Se déconnecter' }));
    expect(auth.signOut).toHaveBeenCalled();
  });
});

describe('setting up the app', () => {
  it('shows the QR code, then checks a first code', async () => {
    const leftover = { id: 'old', factor_type: 'totp', status: 'unverified' };
    sb.responses['auth:mfa.listFactors'] = { data: { all: [leftover], totp: [] }, error: null };
    sb.responses['auth:mfa.enroll'] = { data: { id: 'f2', totp: { qr_code: 'data:image/svg+xml;utf-8,<svg/>', secret: 'ABCDEF', uri: 'otpauth://x' } }, error: null };
    render(<TwoFactorSettings />);
    fireEvent.click(await screen.findByRole('button', { name: 'Activer la double authentification' }));

    expect(await screen.findByAltText(/QR code/)).toHaveAttribute('src', 'data:image/svg+xml;utf-8,<svg/>');
    expect(screen.getByText('ABCDEF')).toBeInTheDocument();
    // An unfinished setup left earlier is removed first.
    expect(authCalls('mfa.unenroll')).toEqual([{ factorId: 'old' }]);
    expect(authCalls('mfa.enroll')).toEqual([{ factorType: 'totp' }]);

    sb.responses['auth:mfa.listFactors'] = { data: { all: [FACTOR], totp: [FACTOR] }, error: null };
    fireEvent.change(screen.getByLabelText('Code à 6 chiffres'), { target: { value: '654321' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmer' }));
    await waitFor(() => expect(authCalls('mfa.challengeAndVerify')).toEqual([{ factorId: 'f2', code: '654321' }]));
    expect(await screen.findByText('La double authentification est activée.')).toBeInTheDocument();
  });

  it('can be turned off, after confirmation', async () => {
    sb.responses['auth:mfa.listFactors'] = { data: { all: [FACTOR], totp: [FACTOR] }, error: null };
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<TwoFactorSettings />);
    fireEvent.click(await screen.findByRole('button', { name: 'Désactiver' }));
    await waitFor(() => expect(authCalls('mfa.unenroll')).toEqual([{ factorId: 'f1' }]));
  });
});
