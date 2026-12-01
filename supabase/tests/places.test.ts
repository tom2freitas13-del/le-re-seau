// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';
import { PLACE_CATEGORIES } from '../../src/lib/places';

describe('places of a zone', () => {
  let db: PGlite;
  let admin: string;
  let member: string;
  let rodez: string;

  const rows = async <T = Record<string, unknown>>(uid: string | null, sql: string, params: unknown[] = []) =>
    (await asUser(db, uid, () => db.query<T>(sql, params))).rows;
  const raw = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
  const place = (over: Record<string, unknown> = {}) => ({
    source_id: 'node/1', name: 'Musée Fenaille', category: 'culture', description: 'Musée à Rodez.', description_en: 'Museum in Rodez.',
    address: 'Place Eugène Raynaldy, Rodez', latitude: 44.3505, longitude: 2.5727, commune_code: '12202', ...over,
  });
  const importPlaces = async (uid: string, places: unknown[], zid = rodez) =>
    (await rows<{ added: number; skipped: number }>(uid, `select * from public.admin_import_places($1, $2::jsonb)`, [zid, JSON.stringify(places)]))[0];
  const imported = () => raw<{ name: string; source: string }>(`select name, source from public.points_of_interest where source = 'ign' order by name`);

  beforeAll(async () => {
    db = await freshDatabase();
    admin = await createUser(db, 'Admin', { is_admin: true, age: 30 });
    member = await createUser(db, 'Member', { age: 30 });
    rodez = (await raw<{ id: string }>(`insert into public.zones (slug, name, status, latitude, longitude) values ('rodez', 'Rodez', 'open', 44.3, 2.5) returning id`))[0].id;
    await db.query(`insert into public.zone_communes (commune_code, zone_id, name, department_code, latitude, longitude) values ('12202', $1, 'Rodez', '12', 44.35, 2.57)`, [rodez]);
  }, 120_000);

  beforeEach(async () => { await db.exec(`delete from public.points_of_interest where source = 'ign'`); });

  it('existing places of Île de Ré all know their commune', async () => {
    const rest = await raw<{ name: string; address: string }>(`select name, address from public.points_of_interest where commune_code is null`);
    const total = (await raw(`select 1 from public.points_of_interest`)).length;
    expect(total).toBeGreaterThan(20);
    expect(rest.length).toBeLessThan(total / 5);
    expect(await raw(`select 1 from public.points_of_interest p left join public.zone_communes c on c.commune_code = p.commune_code where p.commune_code is not null and (c.commune_code is null or c.zone_id <> p.zone_id)`)).toEqual([]);
  });

  it('an admin imports places, once', async () => {
    expect(await importPlaces(admin, [place()])).toEqual({ added: 1, skipped: 0 });
    expect(await importPlaces(admin, [place()])).toEqual({ added: 0, skipped: 1 });
    expect(await imported()).toEqual([{ name: 'Musée Fenaille', source: 'ign' }]);
  });

  it('skips a place already listed by hand next to it, not one far away', async () => {
    await db.query(`insert into public.points_of_interest (name, category, description, address, latitude, longitude, zone_id) values ('musée fenaille', 'culture', 'd', 'Rodez', 44.3506, 2.5728, $1)`, [rodez]);
    expect(await importPlaces(admin, [place()])).toEqual({ added: 0, skipped: 1 });
    expect(await importPlaces(admin, [place({ latitude: 44.4 })])).toEqual({ added: 1, skipped: 0 });
    await db.exec(`delete from public.points_of_interest where name = 'musée fenaille'`);
  });

  it('only takes places of the communes of that zone, and known categories', async () => {
    expect(await importPlaces(admin, [place({ commune_code: '17207' })])).toEqual({ added: 0, skipped: 1 });
    await expect(importPlaces(admin, [place({ category: 'casino' })])).rejects.toThrow();
  });

  it('takes no link nor image from outside', async () => {
    await importPlaces(admin, [place({ website_url: 'javascript:alert(1)', image_url: 'https://x/y.jpg' })]);
    expect(await raw(`select website_url, image_url from public.points_of_interest where source = 'ign'`)).toEqual([{ website_url: null, image_url: null }]);
  });

  it('is limited in size', async () => {
    const many = Array.from({ length: 101 }, (_, i) => place({ source_id: `node/${i}`, name: `P${i}` }));
    await expect(importPlaces(admin, many)).rejects.toThrow(/100/);
    for (let b = 0; b < 3; b++) await importPlaces(admin, Array.from({ length: 100 }, (_, i) => place({ source_id: `way/${b}-${i}`, name: `Q${b}-${i}` })));
    await expect(importPlaces(admin, [place({ source_id: 'node/x', name: 'Trop' })])).rejects.toThrow(/300/);
  });

  it('is for admins only', async () => {
    await expect(importPlaces(member, [place()])).rejects.toThrow(/administrateurs/);
    await expect(asUser(db, null, () => db.query(`select * from public.admin_import_places($1, '[]'::jsonb)`, [rodez]))).rejects.toThrow(/permission denied/);
    await importPlaces(admin, [place()]);
    const [{ id }] = await raw<{ id: string }>(`select id from public.points_of_interest where source = 'ign'`);
    await expect(rows(member, `select public.admin_delete_place($1)`, [id])).rejects.toThrow(/administrateurs/);
    await rows(admin, `select public.admin_delete_place($1)`, [id]);
    expect(await imported()).toEqual([]);
  });

  it('only imported places can be removed from the app', async () => {
    const [{ id }] = await raw<{ id: string }>(`select id from public.points_of_interest where source = 'manual' limit 1`);
    await expect(rows(admin, `select public.admin_delete_place($1)`, [id])).rejects.toThrow(/importé/);
  });

  it('a commune counts its own places, whatever the address says', async () => {
    await importPlaces(admin, [place({ address: 'Loix' })]);
    const [z] = await rows<{ communes: { code: string; place_count: number }[] }>(null, `select communes from public.public_zones('rodez')`);
    expect(z.communes.find(c => c.code === '12202')!.place_count).toBe(1);
  });

  it('the database accepts every category of the app', async () => {
    const r = await importPlaces(admin, PLACE_CATEGORIES.map((c, i) => place({ source_id: `node/${i}`, name: c.value, category: c.value })));
    expect(r.added).toBe(PLACE_CATEGORIES.length);
  });
});
