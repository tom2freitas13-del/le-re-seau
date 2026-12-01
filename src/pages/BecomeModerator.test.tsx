import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '@/lib/i18n';
import BecomeModerator from './BecomeModerator';
import ModeratorApplications from '@/components/ModeratorApplications';
import { sharedSupabaseMock as sb } from '@/test/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('@/test/supabaseMock')).sharedSupabaseMock.client,
}));
const auth: Record<string, unknown> = {};
vi.mock('@/lib/auth-context', () => ({ useAuth: () => auth }));
vi.mock('@/components/BottomNav', () => ({ default: () => null }));

const rpc = (name: string) => sb.calls.filter(c => c.kind === 'rpc' && c.name === name).map(c => c.args[0]);
const open = () => render(<MemoryRouter><BecomeModerator /></MemoryRouter>);
const APPLICATION = { id: 'a1', status: 'pending', zone_name: 'Île de Ré', motivation: 'x', answer: null, created_at: '2026-12-01', decided_at: null };

beforeEach(async () => {
  await i18n.changeLanguage('fr');
  sb.reset();
  Object.assign(auth, { user: { id: 'me' }, loading: false, isModerator: false, isAdmin: false });
  sb.responses['profiles:select'] = { data: { age: 30 }, error: null };
});

describe('becoming a moderator', () => {
  it('needs a motivation and the charter', async () => {
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Envoyer ma candidature' }));
    expect(await screen.findByText('Écris au moins 30 caractères.')).toBeInTheDocument();
    expect(screen.getByText('Accepte la charte pour candidater.')).toBeInTheDocument();
    expect(rpc('apply_as_moderator')).toEqual([]);

    fireEvent.change(screen.getByLabelText('Pourquoi toi ?'), { target: { value: 'Je connais tout le monde au village depuis dix ans.' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer ma candidature' }));
    await waitFor(() => expect(rpc('apply_as_moderator')).toEqual([{ motivation: 'Je connais tout le monde au village depuis dix ans.' }]));
  });

  it.each([16, null])('is closed to a member aged %s', async age => {
    sb.responses['profiles:select'] = { data: { age }, error: null };
    open();
    expect(await screen.findByText('Il faut avoir au moins 18 ans pour devenir modérateur.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('shows a pending application, which can be withdrawn', async () => {
    sb.responses['rpc:my_moderator_application'] = { data: [APPLICATION], error: null };
    open();
    expect(await screen.findByText(/zone : Île de Ré/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retirer ma candidature' }));
    await waitFor(() => expect(rpc('withdraw_moderator_application')).toHaveLength(1));
  });

  it('shows the answer to a declined application and allows another', async () => {
    sb.responses['rpc:my_moderator_application'] = { data: [{ ...APPLICATION, status: 'declined', answer: 'Reviens dans un mois.' }], error: null };
    open();
    expect(await screen.findByText(/Reviens dans un mois/)).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toBeInTheDocument();
  });

  it('the charter is public; applying needs an account', async () => {
    auth.user = null;
    open();
    expect(screen.getByText(/appeler le 17 ou le 112/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Se connecter pour candidater' })).toHaveAttribute('href', '/auth');
  });

  it('moderators are sent to the moderation screen', async () => {
    auth.isModerator = true;
    open();
    expect(await screen.findByRole('link', { name: 'Ouvrir la modération' })).toHaveAttribute('href', '/admin');
  });
});

describe('applications for admins', () => {
  const PENDING = { id: 'a1', user_id: 'u1', user_name: 'Anna', age: 35, commune_name: 'Nantes', department_code: '44', zone_id: null, zone_name: null, motivation: 'Je suis motivée.', created_at: '2026-12-01', member_since: '2026-06-01', decisions: 2 };

  it('asks for a zone when there is none, and shows past sanctions', async () => {
    sb.responses['rpc:admin_moderator_applications'] = { data: [PENDING], error: null };
    render(<ModeratorApplications zones={[{ id: 'z1', name: 'Nantes' }]} />);
    expect(await screen.findByText('2 décisions de modération reçues.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Nommer' }));
    expect(rpc('answer_moderator_application')).toEqual([]);
    fireEvent.change(screen.getByLabelText('Zone à modérer'), { target: { value: 'z1' } });
    fireEvent.change(screen.getByLabelText(/Mot pour la personne/), { target: { value: 'Bienvenue !' } });
    fireEvent.click(screen.getByRole('button', { name: 'Nommer' }));
    await waitFor(() => expect(rpc('answer_moderator_application')).toEqual([{ application: 'a1', accept: true, answer: 'Bienvenue !', zid: 'z1' }]));
  });

  it('can be declined without a zone', async () => {
    sb.responses['rpc:admin_moderator_applications'] = { data: [PENDING], error: null };
    render(<ModeratorApplications zones={[]} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Refuser' }));
    await waitFor(() => expect(rpc('answer_moderator_application')).toEqual([{ application: 'a1', accept: false, answer: '', zid: undefined }]));
  });
});
