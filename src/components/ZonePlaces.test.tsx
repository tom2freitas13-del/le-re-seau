import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import i18n from '@/lib/i18n';
import ZonePlaces from './ZonePlaces';
import { sharedSupabaseMock as sb } from '@/test/supabaseMock';
import type { FoundPlace } from '@/lib/ignPlaces';

vi.mock('@/integrations/supabase/client', async () => ({
  supabase: (await import('@/test/supabaseMock')).sharedSupabaseMock.client,
}));
const search = vi.fn();
vi.mock('@/lib/ignPlaces', async orig => ({ ...(await orig<typeof import('@/lib/ignPlaces')>()), searchPlaces: (...a: unknown[]) => search(...a) }));

const place = (over: Partial<FoundPlace>): FoundPlace => ({
  source_id: 'S1', name: 'Musée Fenaille', category: 'culture', description: 'Musée à Rodez.', description_en: 'Museum in Rodez.', address: 'Rodez',
  latitude: 44.35, longitude: 2.57, commune_code: '12202', notable: true, ...over,
});
const COMMUNES = [{ code: '12202', name: 'Rodez' }, { code: '12176', name: 'Onet-le-Château' }];
const rpc = (name: string) => sb.calls.filter(c => c.kind === 'rpc' && c.name === name).map(c => c.args[0] as Record<string, unknown>);
const open = async (communes = COMMUNES) => {
  render(<ZonePlaces zoneId="z" communes={communes} />);
  await screen.findByText(/dans cette zone/);
};

beforeEach(async () => {
  await i18n.changeLanguage('fr');
  sb.reset();
  search.mockReset();
  sb.responses['points_of_interest:select'] = { data: [{ id: 'm', name: 'À la main', category: 'plage', source: 'manual' }, { id: 'o', name: 'Importé', category: 'parc', source: 'ign' }], error: null };
});

describe('ZonePlaces', () => {
  it('searches the whole zone, suggests the best known and imports the chosen ones', async () => {
    search.mockResolvedValue([place({}), place({ source_id: 'S2', name: 'Square', category: 'parc', notable: false })]);
    sb.responses['rpc:admin_import_places'] = { data: [{ added: 2, skipped: 0 }], error: null };
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Chercher les lieux' }));
    expect(await screen.findByRole('checkbox', { name: /Musée Fenaille/ })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: /Square/ })).not.toBeChecked();
    expect(search.mock.calls[0][0]).toEqual(COMMUNES);
    fireEvent.click(screen.getByRole('checkbox', { name: /Square/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Importer 2 lieux' }));
    await waitFor(() => expect(rpc('admin_import_places')).toHaveLength(1));
    const sent = rpc('admin_import_places')[0] as { zid: string; places: Record<string, unknown>[] };
    expect(sent.places.map(p => p.name)).toEqual(['Musée Fenaille', 'Square']);
    expect(sent.places[0]).not.toHaveProperty('notable');
  });

  it('can search a single commune and fewer kinds', async () => {
    search.mockResolvedValue([]);
    await open();
    fireEvent.change(screen.getByLabelText('Où chercher'), { target: { value: '12176' } });
    for (const name of [/Plage/, /Surf/, /Nautisme/, /Nature/, /Parc/, /Patrimoine/, /Sport/]) fireEvent.click(screen.getByRole('checkbox', { name }));
    fireEvent.click(screen.getByRole('button', { name: 'Chercher les lieux' }));
    expect(await screen.findByText('Aucun lieu trouvé.')).toBeInTheDocument();
    expect(search.mock.calls[0].slice(0, 2)).toEqual([[COMMUNES[1]], ['culture']]);
  });

  it('a large zone is searched one commune at a time', async () => {
    await open(Array.from({ length: 41 }, (_, i) => ({ code: `120${10 + i}`, name: `C${i}` })));
    expect(screen.queryByRole('option', { name: 'Toute la zone' })).not.toBeInTheDocument();
  });

  it('says when the IGN does not answer, never that there is nothing', async () => {
    search.mockRejectedValue(new Error('504'));
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Chercher les lieux' }));
    expect(await screen.findByText(/n'a pas répondu/)).toBeInTheDocument();
    expect(screen.queryByText('Aucun lieu trouvé.')).not.toBeInTheDocument();
  });

  it('only imported places can be removed, after a confirmation', async () => {
    await open();
    expect(screen.queryByRole('button', { name: 'Retirer À la main' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Importé' }));
    expect(screen.getByText(/Les avis laissés sur ce lieu seront supprimés/)).toBeInTheDocument();
    expect(rpc('admin_delete_place')).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    await waitFor(() => expect(rpc('admin_delete_place')).toEqual([{ place: 'o' }]));
  });

  it('asks for communes first', async () => {
    await open([]);
    expect(screen.getByText('Ajoute d\'abord des communes à la zone.')).toBeInTheDocument();
  });
});
