// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';

type Commune = { code: string; name: string; department_code: string; latitude: number; longitude: number; member_count: number; place_count: number };
type Zone = { id: string; slug: string; name: string; status: string; member_count: number; communes: Commune[] };

// Public pages (one per zone and per commune): readable without an account,
// aggregates only.
describe('public zone pages', () => {
  let db: PGlite;
  const zones = async (slug: string | null = null, uid: string | null = null) =>
    (await asUser(db, uid, () => db.query<Zone>(`select * from public.public_zones($1)`, [slug]))).rows;
  const commune = async (code: string) => (await zones('ile-de-re'))[0].communes.find(c => c.code === code)!;
  const members = async (n: number, code: string, name: string) => {
    for (let i = 0; i < n; i++) {
      await createUser(db, `${name}${code}${i}`, { age: 30, commune_code: code, commune_name: name, department_code: '17', latitude: 46.2, longitude: -1.4 });
    }
  };

  beforeAll(async () => { db = await freshDatabase(); }, 120_000);

  it('gives a zone with its communes to anyone', async () => {
    const [zone] = await zones('ile-de-re');
    expect(zone).toMatchObject({ slug: 'ile-de-re', name: 'Île de Ré', status: 'open' });
    expect(zone.communes).toHaveLength(10);
    expect(zone.communes.map(c => c.name)).toEqual([...zone.communes.map(c => c.name)].sort((a, b) => a.localeCompare(b, 'fr')));
    expect(await zones('inconnue')).toEqual([]);
  });

  it('counts the places of the commune', async () => {
    expect((await commune('17161')).place_count).toBeGreaterThan(0);
  });

  it('never publishes a member count under five', async () => {
    await members(4, '17207', 'Loix');
    expect((await commune('17207')).member_count).toBe(0);
    await createUser(db, 'Fifth', { age: 30, commune_code: '17207', commune_name: 'Loix', department_code: '17', latitude: 46.2, longitude: -1.4 });
    expect((await commune('17207')).member_count).toBe(5);
  });

  it('does not count banned members', async () => {
    await db.exec(`update public.profiles set is_banned = true where name = 'Fifth'`);
    expect((await commune('17207')).member_count).toBe(0);
  });

  it('lists every zone without a slug, waitlisted ones included', async () => {
    await db.exec(`insert into public.zones (slug, name, status, latitude, longitude) values ('rodez', 'Rodez', 'waitlist', 44.3, 2.5)`);
    expect((await zones()).map(z => [z.slug, z.status, z.communes.length])).toEqual([['ile-de-re', 'open', 10], ['rodez', 'waitlist', 0]]);
  });

  it('refuses a zone address already used by a page of the app', async () => {
    const app = readFileSync(join(__dirname, '..', '..', 'src', 'App.tsx'), 'utf8');
    const taken = new Set([...app.matchAll(/path="\/([a-z-]+)/g)].map(m => m[1]));
    expect(taken.size).toBeGreaterThan(15);
    for (const slug of [...taken, 'assets', 'images', 'index', 'sitemap', 'robots']) {
      await expect(db.query(`insert into public.zones (slug, name, latitude, longitude) values ($1, 'X', 45, 4)`, [slug]), slug).rejects.toThrow(/zones_slug_not_reserved/);
    }
  });
});
