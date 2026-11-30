// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';

const nantes = { commune_code: '44109', commune_name: 'Nantes', department_code: '44', latitude: 47.2184, longitude: -1.5536 };

describe('my_zone_status', () => {
  let db: PGlite;
  const status = async (uid: string) =>
    (await asUser(db, uid, () => db.query<Record<string, unknown>>(`select * from public.my_zone_status()`))).rows;

  beforeAll(async () => { db = await freshDatabase(); }, 120_000);

  it('member of an open zone: nothing to wait for', async () => {
    const u = await createUser(db, 'Re', { city: 'Loix' });
    expect(await status(u)).toEqual([expect.objectContaining({ zone_status: 'open', shown_zone_name: 'Île de Ré', waiting_count: 0 })]);
  });

  it('no commune yet', async () => {
    const u = await createUser(db, 'None');
    expect(await status(u)).toEqual([expect.objectContaining({ commune_name: null, zone_status: null, waiting_count: 0 })]);
  });

  it('commune without a zone: counts the members of the same department', async () => {
    const u = await createUser(db, 'Nantais', nantes);
    await createUser(db, 'Nantaise', nantes);
    await createUser(db, 'Parisien', { commune_code: '75056', commune_name: 'Paris', department_code: '75', latitude: 48.85, longitude: 2.35 });
    expect(await status(u)).toEqual([expect.objectContaining({ commune_name: 'Nantes', zone_name: null, zone_status: null, waiting_count: 2 })]);
  });

  it('waitlisted zone: counts its members, then stops once opened', async () => {
    const { rows } = await db.query<{ id: string }>(`insert into public.zones (slug, name, latitude, longitude) values ('nantes', 'Nantes', 47, -1.5) returning id`);
    await db.query(`insert into public.zone_communes values ('44109', $1, 'Nantes', '44', 47.2184, -1.5536)`, [rows[0].id]);
    const u = await createUser(db, 'Nantais2', { commune_code: '44109' });
    expect(await status(u)).toEqual([expect.objectContaining({ zone_name: 'Nantes', zone_status: 'waitlist', shown_zone_name: 'Île de Ré', waiting_count: 3 })]);
    await db.query(`update public.zones set status = 'open' where id = $1`, [rows[0].id]);
    expect(await status(u)).toEqual([expect.objectContaining({ zone_status: 'open', shown_zone_name: 'Nantes', waiting_count: 0 })]);
  });

  it('is not available to visitors', async () => {
    await expect(asUser(db, null, () => db.query(`select * from public.my_zone_status()`))).rejects.toThrow(/permission denied/);
  });
});
