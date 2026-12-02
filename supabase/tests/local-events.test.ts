// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';

// Local agenda: markets, festivals, concerts… added by the staff of a zone,
// read by its members.
describe('local agenda', () => {
  let db: PGlite;
  let admin: string;
  let mod: string;
  let otherMod: string;
  let member: string;
  let re: string;
  let rodez: string;

  const add = (uid: string, zone: string, extra: Record<string, unknown> = {}) => {
    const row = { zone_id: zone, title: 'Marché de Saint-Martin', starts_on: '2027-07-14', place: 'Port', created_by: uid, ...extra };
    const cols = Object.keys(row);
    return asUser(db, uid, () => db.query<{ id: string }>(
      `insert into public.local_events (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning id`, Object.values(row)));
  };
  const titles = async (uid: string | null) =>
    (await asUser(db, uid, () => db.query<{ title: string }>(`select title from public.local_events order by title`))).rows.map(r => r.title);

  beforeAll(async () => {
    db = await freshDatabase();
    admin = await createUser(db, 'Admin', { is_admin: true, age: 40 });
    mod = await createUser(db, 'Mod', { age: 35 });
    otherMod = await createUser(db, 'OtherMod', { age: 35 });
    member = await createUser(db, 'Member', { age: 30 });
    re = (await db.query<{ id: string }>(`select id from public.zones where is_default`)).rows[0].id;
    rodez = (await db.query<{ id: string }>(`insert into public.zones (slug, name, status, latitude, longitude) values ('rodez', 'Rodez', 'open', 44.35, 2.57) returning id`)).rows[0].id;
    await db.query(`insert into public.zone_moderators (zone_id, user_id, created_by) values ($1, $2, $4), ($3, $5, $4)`, [re, mod, rodez, admin, otherMod]);
  }, 120_000);

  beforeEach(async () => { await db.exec(`delete from public.local_events`); });

  it('the staff of a zone add events, its members read them', async () => {
    await add(admin, re);
    await add(mod, re, { title: 'Fête du sel', url: 'https://example.org/fete' });
    expect(await titles(member)).toEqual(['Fête du sel', 'Marché de Saint-Martin']);
  });

  it('nobody else adds any', async () => {
    await expect(add(member, re)).rejects.toThrow(/row-level security/);
    await expect(add(otherMod, re)).rejects.toThrow(/row-level security/);
    await expect(add(mod, re, { created_by: admin })).rejects.toThrow(/row-level security/);
  });

  it('the staff of the zone remove them', async () => {
    const { rows } = await add(mod, re);
    await asUser(db, member, () => db.query(`delete from public.local_events where id = $1`, [rows[0].id]));
    await asUser(db, otherMod, () => db.query(`delete from public.local_events where id = $1`, [rows[0].id]));
    expect(await titles(member)).toHaveLength(1);
    await asUser(db, mod, () => db.query(`delete from public.local_events where id = $1`, [rows[0].id]));
    expect(await titles(member)).toEqual([]);
  });

  it('accepts only web links, and dates in order', async () => {
    await expect(add(admin, re, { url: 'javascript:alert(1)' })).rejects.toThrow(/local_events_url/);
    await expect(add(admin, re, { ends_on: '2027-07-01' })).rejects.toThrow(/local_events_dates/);
    await expect(add(admin, re, { title: '' })).rejects.toThrow(/local_events_title/);
  });

  it('stays closed to visitors', async () => {
    await add(admin, re);
    await expect(titles(null)).rejects.toThrow(/permission denied/);
  });
});
