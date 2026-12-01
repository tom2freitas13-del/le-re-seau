import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import i18n from '@/lib/i18n';
import ZoneCheck from './ZoneCheck';
import { readPendingCommune } from '@/lib/pendingCommune';
import { sharedSupabaseMock as sb } from '@/test/supabaseMock';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('@/test/supabaseMock')).sharedSupabaseMock.client,
}));

const NANTES = { code: '44109', name: 'Nantes', departmentCode: '44', latitude: 47.2, longitude: -1.5, postcodes: ['44000'] };
vi.mock('@/lib/communes', async (orig) => ({
  ...(await orig<typeof import('@/lib/communes')>()),
  searchCommunes: () => Promise.resolve([NANTES]),
}));

const pick = async () => {
  render(<MemoryRouter><ZoneCheck /></MemoryRouter>);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'nan' } });
  fireEvent.click(await screen.findByRole('option', { name: /Nantes/ }));
};
const zone = (status: string | null, name = 'Nantes Métropole') => {
  sb.responses['zone_communes:select'] = { data: status ? { zone_id: 'z1' } : null, error: null };
  sb.responses['zones:select'] = { data: status ? { name, status } : null, error: null };
};

beforeEach(async () => {
  await i18n.changeLanguage('fr');
  sb.reset();
  localStorage.removeItem('pending_commune');
});

describe('ZoneCheck', () => {
  it('tells a visitor their community is open', async () => {
    zone('open');
    await pick();
    expect(await screen.findByText('Oui ! La communauté « Nantes Métropole » est ouverte.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Rejoindre la communauté' })).toHaveAttribute('href', '/auth?mode=signup');
    expect(sb.calls.find(c => c.name === 'zone_communes' && c.op === 'eq')?.args).toEqual(['commune_code', '44109']);
  });

  it.each([['a waitlisted zone', 'waitlist'], ['no zone yet', null]])('offers the waitlist for %s', async (_label, status) => {
    zone(status);
    await pick();
    expect(await screen.findByText(/Pas encore ouvert à Nantes/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: "M'inscrire sur la liste d'attente" })).toHaveAttribute('href', '/auth?mode=signup');
  });

  it('does not pretend to know when the check fails', async () => {
    sb.responses['zone_communes:select'] = { data: null, error: { message: 'down' } };
    await pick();
    expect(await screen.findByText(/Impossible de vérifier/)).toBeInTheDocument();
    expect(screen.queryByText(/Pas encore ouvert/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Créer mon profil' })).toBeInTheDocument();
  });

  it('remembers the commune for the sign-up, and forgets it when cleared', async () => {
    zone('open');
    await pick();
    await screen.findByText(/est ouverte/);
    expect(readPendingCommune()).toMatchObject({ code: '44109', name: 'Nantes' });
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la commune' }));
    expect(readPendingCommune()).toBeNull();
    expect(screen.queryByText(/est ouverte/)).not.toBeInTheDocument();
  });
});
