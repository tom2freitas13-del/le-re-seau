import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import i18n from '@/lib/i18n';
import LocalAgenda from './LocalAgenda';
import { sharedSupabaseMock as sb } from '@/test/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('@/test/supabaseMock')).sharedSupabaseMock.client,
}));
const auth: Record<string, unknown> = {};
vi.mock('@/lib/auth-context', () => ({ useAuth: () => auth }));

const EVENT = {
  id: 'e1', title: 'Fête du sel', description: 'Marais salants en fête.', starts_on: '2027-07-14', ends_on: '2027-07-15',
  time_text: '10h-18h', place: 'Loix', url: 'https://example.org/fete',
};
const calls = (op: string) => sb.calls.filter(c => c.name === 'local_events' && c.op === op).map(c => c.args);

beforeEach(async () => {
  await i18n.changeLanguage('fr');
  sb.reset();
  Object.assign(auth, { user: { id: 'me' }, zone: { id: 'z1', name: 'Île de Ré' }, canModerate: () => false });
  sb.responses['local_events:select'] = { data: [EVENT], error: null };
});

describe('the local agenda', () => {
  it('shows the coming events of the zone', async () => {
    render(<LocalAgenda />);
    expect(await screen.findByRole('heading', { name: 'Fête du sel' })).toBeInTheDocument();
    expect(screen.getByText(/10h-18h/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Plus d'infos/ })).toHaveAttribute('href', 'https://example.org/fete');
    expect(calls('eq')).toContainEqual(['zone_id', 'z1']);
    expect(screen.queryByRole('button', { name: 'Ajouter un événement' })).not.toBeInTheDocument();
  });

  it('shows nothing to members when there is nothing coming', async () => {
    sb.responses['local_events:select'] = { data: [], error: null };
    const { container } = render(<LocalAgenda />);
    await waitFor(() => expect(calls('select')).toHaveLength(1));
    expect(container).toBeEmptyDOMElement();
  });

  it('lets the staff of the zone add an event', async () => {
    auth.canModerate = (id: string) => id === 'z1';
    sb.responses['local_events:select'] = { data: [], error: null };
    render(<LocalAgenda />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ajouter un événement' }));
    fireEvent.change(screen.getByLabelText('Titre'), { target: { value: 'Marché nocturne' } });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2027-08-01' } });
    fireEvent.change(screen.getByLabelText(/Lien/), { target: { value: 'example.org' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publier' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('https://');

    fireEvent.change(screen.getByLabelText(/Lien/), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Publier' }));
    await waitFor(() => expect(calls('insert')).toEqual([[{
      zone_id: 'z1', created_by: 'me', title: 'Marché nocturne', starts_on: '2027-08-01',
      ends_on: null, time_text: null, place: null, description: null, url: null,
    }]]));
  });

  it('lets the staff remove an event', async () => {
    auth.canModerate = () => true;
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    render(<LocalAgenda />);
    fireEvent.click(await screen.findByRole('button', { name: 'Retirer « Fête du sel »' }));
    await waitFor(() => expect(calls('delete')).toHaveLength(1));
  });
});
