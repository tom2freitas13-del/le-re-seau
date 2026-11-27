import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import '@/lib/i18n';
import i18n from '@/lib/i18n';
import CommunePicker from './CommunePicker';
import type { Commune } from '@/lib/communes';

const LA_FLOTTE: Commune = { code: '17161', name: 'La Flotte', departmentCode: '17', latitude: 46.1829, longitude: -1.3194, postcodes: ['17630'] };
const LOIX: Commune = { code: '17207', name: 'Loix', departmentCode: '17', latitude: 46.2202, longitude: -1.4468, postcodes: ['17111'] };

const searchMock = vi.fn();
const communeAtMock = vi.fn();
vi.mock('@/lib/communes', async (orig) => ({
  ...(await orig<typeof import('@/lib/communes')>()),
  searchCommunes: (...args: unknown[]) => searchMock(...args),
  communeAt: (...args: unknown[]) => communeAtMock(...args),
}));

beforeEach(async () => {
  await i18n.changeLanguage('fr');
  searchMock.mockReset().mockResolvedValue([LA_FLOTTE, LOIX]);
  communeAtMock.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

async function typeAndWait(text: string) {
  fireEvent.change(screen.getByRole('combobox'), { target: { value: text } });
  await waitFor(() => expect(screen.getByRole('listbox')).toBeInTheDocument());
}

describe('CommunePicker', () => {
  it('suggests communes and selects one on click', async () => {
    const onChange = vi.fn();
    render(<CommunePicker value={null} onChange={onChange} />);
    await typeAndWait('la fl');
    expect(searchMock).toHaveBeenCalledWith('la fl', expect.anything());
    fireEvent.click(screen.getByRole('option', { name: /La Flotte/ }));
    expect(onChange).toHaveBeenCalledWith(LA_FLOTTE);
  });

  it('supports keyboard navigation (arrows + Enter)', async () => {
    const onChange = vi.fn();
    render(<CommunePicker value={null} onChange={onChange} />);
    await typeAndWait('lo');
    const input = screen.getByRole('combobox');
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(input).toHaveAttribute('aria-activedescendant', screen.getAllByRole('option')[1].id);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onChange).toHaveBeenCalledWith(LOIX);
  });

  it('says so when nothing matches', async () => {
    searchMock.mockResolvedValue([]);
    render(<CommunePicker value={null} onChange={vi.fn()} />);
    await typeAndWait('zzzz');
    expect(screen.getByText('Aucune commune trouvée.')).toBeInTheDocument();
  });

  it('shows the chosen commune with its department, and lets you remove it', () => {
    const onChange = vi.fn();
    render(<CommunePicker value={LA_FLOTTE} onChange={onChange} />);
    expect(screen.getByText('La Flotte (17)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la commune' }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('detects the commune from the device position', async () => {
    communeAtMock.mockResolvedValue(LOIX);
    vi.stubGlobal('navigator', {
      ...navigator,
      geolocation: { getCurrentPosition: (ok: PositionCallback) => ok({ coords: { latitude: 46.22, longitude: -1.44 } } as GeolocationPosition) },
    });
    const onChange = vi.fn();
    render(<CommunePicker value={null} onChange={onChange} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: /Utiliser ma position/ })); });
    expect(communeAtMock).toHaveBeenCalledWith(46.22, -1.44);
    expect(onChange).toHaveBeenCalledWith(LOIX);
  });

  it('explains what to do when location access is denied', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      geolocation: { getCurrentPosition: (_ok: PositionCallback, err: PositionErrorCallback) => err({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError) },
    });
    render(<CommunePicker value={null} onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Utiliser ma position/ }));
    expect(await screen.findByText(/Accès à la position refusé/)).toBeInTheDocument();
  });
});
