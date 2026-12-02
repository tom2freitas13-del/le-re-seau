import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '@/lib/i18n';
import StayCard from './StayCard';
import StayCompanions from './StayCompanions';
import { sharedSupabaseMock as sb } from '@/test/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('@/test/supabaseMock')).sharedSupabaseMock.client,
}));
const auth: Record<string, unknown> = {};
vi.mock('@/lib/auth-context', () => ({ useAuth: () => auth }));
vi.mock('@/components/MiniProfileModal', () => ({ default: ({ userId }: { userId: string }) => <p>Profil de {userId}</p> }));

const writes = (op: string) => sb.calls.filter(c => c.name === 'member_stays' && c.op === op).map(c => c.args[0]);

beforeEach(async () => {
  await i18n.changeLanguage('fr');
  sb.reset();
  Object.assign(auth, { user: { id: 'me' } });
});

describe('my next stay', () => {
  it('saves the dates', async () => {
    render(<StayCard />);
    fireEvent.change(await screen.findByLabelText('Arrivée'), { target: { value: '2027-07-10' } });
    fireEvent.change(screen.getByLabelText('Départ'), { target: { value: '2027-07-24' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer mon séjour' }));
    await waitFor(() => expect(writes('upsert')).toEqual([{ user_id: 'me', stay_from: '2027-07-10', stay_to: '2027-07-24' }]));
  });

  it('refuses a departure before the arrival', async () => {
    render(<StayCard />);
    fireEvent.change(await screen.findByLabelText('Arrivée'), { target: { value: '2027-07-10' } });
    fireEvent.change(screen.getByLabelText('Départ'), { target: { value: '2027-07-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer mon séjour' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Le départ doit suivre');
    expect(writes('upsert')).toEqual([]);
  });

  it('shows a saved stay, which can be removed', async () => {
    sb.responses['member_stays:select'] = { data: { stay_from: '2027-07-10', stay_to: '2027-07-24' }, error: null };
    render(<StayCard />);
    expect(await screen.findByLabelText('Arrivée')).toHaveValue('2027-07-10');
    fireEvent.click(screen.getByRole('button', { name: 'Retirer' }));
    await waitFor(() => expect(writes('delete')).toHaveLength(1));
    expect(screen.getByLabelText('Arrivée')).toHaveValue('');
  });
});

describe('who is around at the same time', () => {
  it('lists them, without their dates', async () => {
    sb.responses['rpc:stay_companions'] = { data: [{ user_id: 'u1', name: 'Léa', photo_url: null, age: 31 }], error: null };
    render(<MemoryRouter><StayCompanions /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'Là en même temps que toi' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Léa/ }));
    expect(screen.getByText('Profil de u1')).toBeInTheDocument();
  });

  it('says nothing when nobody is', async () => {
    const { container } = render(<MemoryRouter><StayCompanions /></MemoryRouter>);
    await waitFor(() => expect(sb.calls.some(c => c.name === 'stay_companions')).toBe(true));
    expect(container).toBeEmptyDOMElement();
  });
});
