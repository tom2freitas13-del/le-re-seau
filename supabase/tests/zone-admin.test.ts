// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';

const commune = (code: string, name: string, dep: string, lat: number, lng: number) =>
  ({ code, name, department_code: dep, latitude: lat, longitude: lng });

const LYON = commune('69123', 'Lyon', '69', 45.758, 4.8351);
const VILLEURBANNE = commune('69266', 'Villeurbanne', '69', 45.7707, 4.8889);
const BRON = commune('69029', 'Bron', '69', 45.7386, 4.9128);

describe('zone administration', () => {
  let db: PGlite;
  let admin: string;
  let member: string;
  let zone: string;

  const asAdmin = <T>(fn: () => Promise<T>) => asUser(db, admin, fn);

  beforeAll(async () => {
    db = await freshDatabase();
    admin = await createUser(db, 'Admin', { is_admin: true });
    member = await createUser(db, 'Member');
    zone = (await asAdmin(() => db.query<{ id: string }>(
      `insert into public.zones (slug, name, status, latitude, longitude) values ('lyon', 'Lyon', 'waitlist', 0, 0) returning id`))).rows[0].id;
  }, 120_000);

  it('adds communes in bulk, skips duplicates, and recentres the zone', async () => {
    const { rows } = await asAdmin(() => db.query(
      `select * from public.admin_add_zone_communes($1, $2::jsonb)`, [zone, JSON.stringify([LYON, VILLEURBANNE, LYON])]));
    expect(rows[0]).toEqual({ added: 2, moved: 0, skipped: 1 });
    const { rows: z } = await db.query<{ latitude: number; longitude: number }>(`select latitude, longitude from public.zones where id = $1`, [zone]);
    expect(z[0].latitude).toBeCloseTo((45.758 + 45.7707) / 2, 4);
    expect(z[0].longitude).toBeCloseTo((4.8351 + 4.8889) / 2, 4);
  });

  it('does not steal a commune from another zone unless asked to', async () => {
    const other = (await asAdmin(() => db.query<{ id: string }>(
      `insert into public.zones (slug, name, latitude, longitude) values ('est-lyonnais', 'Est lyonnais', 0, 0) returning id`))).rows[0].id;
    const keep = await asAdmin(() => db.query(`select * from public.admin_add_zone_communes($1, $2::jsonb)`, [other, JSON.stringify([VILLEURBANNE, BRON])]));
    expect(keep.rows[0]).toEqual({ added: 1, moved: 0, skipped: 1 });
    const move = await asAdmin(() => db.query(`select * from public.admin_add_zone_communes($1, $2::jsonb, true)`, [other, JSON.stringify([VILLEURBANNE])]));
    expect(move.rows[0]).toEqual({ added: 0, moved: 1, skipped: 0 });
    const { rows } = await db.query<{ zone_id: string }>(`select zone_id from public.zone_communes where commune_code = '69266'`);
    expect(rows[0].zone_id).toBe(other);
  });

  it('gives admins an overview with commune and member counts', async () => {
    await createUser(db, 'Lyonnais', { commune_code: '69123' });
    const { rows } = await asAdmin(() => db.query<{ slug: string; commune_count: number; member_count: number; is_default: boolean }>(
      `select slug, commune_count, member_count, is_default from public.admin_zone_overview()`));
    expect(rows[0].is_default).toBe(true);
    expect(rows.find(r => r.slug === 'ile-de-re')?.commune_count).toBe(10);
    expect(rows.find(r => r.slug === 'lyon')).toMatchObject({ commune_count: 1, member_count: 1 });
  });

  it('shows where members without an open zone live (aggregated)', async () => {
    await createUser(db, 'Nantais', { commune_code: '44109', commune_name: 'Nantes', department_code: '44', latitude: 47.2184, longitude: -1.5536 });
    await createUser(db, 'Nantaise', { commune_code: '44109', commune_name: 'Nantes', department_code: '44', latitude: 47.2184, longitude: -1.5536 });
    const { rows } = await asAdmin(() => db.query<{ commune_name: string; waitlist_zone: string | null; member_count: number }>(
      `select commune_name, waitlist_zone, member_count from public.admin_zone_demand()`));
    expect(rows[0]).toEqual({ commune_name: 'Nantes', waitlist_zone: null, member_count: 2 });
    // Lyon est en liste d'attente : son membre apparaît dans la demande, avec le nom de la zone.
    expect(rows).toContainEqual({ commune_name: 'Lyon', waitlist_zone: 'Lyon', member_count: 1 });
  });

  it('is reserved to admins', async () => {
    for (const sql of [
      `select * from public.admin_zone_overview()`,
      `select * from public.admin_zone_demand()`,
      `select * from public.admin_add_zone_communes('${zone}', '[]'::jsonb)`,
    ]) {
      await expect(asUser(db, member, () => db.query(sql))).rejects.toThrow(/administrateurs/);
      await expect(asUser(db, null, () => db.query(sql))).rejects.toThrow(/permission denied/);
    }
  });

  it('protects the default zone', async () => {
    await expect(asAdmin(() => db.query(`delete from public.zones where is_default`))).rejects.toThrow(/par défaut/);
    await expect(asAdmin(() => db.query(`update public.zones set status = 'waitlist' where is_default`))).rejects.toThrow();
    await expect(asAdmin(() => db.query(`update public.zones set is_default = false where is_default`))).rejects.toThrow(/par défaut/);
  });

  it('cannot delete a zone that still has content, but can delete an empty one', async () => {
    await db.query(`update public.zones set status = 'open' where id = $1`, [zone]);
    const author = await createUser(db, 'Author', { commune_code: '69123' });
    await db.query(`insert into public.forum_posts (author_id, content) values ($1, 'hello')`, [author]);
    await expect(asAdmin(() => db.query(`delete from public.zones where id = $1`, [zone]))).rejects.toThrow(/foreign key/);

    const empty = (await asAdmin(() => db.query<{ id: string }>(
      `insert into public.zones (slug, name, latitude, longitude) values ('vide', 'Vide', 0, 0) returning id`))).rows[0].id;
    await asAdmin(() => db.query(`delete from public.zones where id = $1`, [empty]));
    const { rows } = await db.query(`select 1 from public.zones where id = $1`, [empty]);
    expect(rows).toHaveLength(0);
  });
});
