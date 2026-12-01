// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';

describe('opening zones', () => {
  let db: PGlite;
  let admin: string;
  let lyon: string;
  let waiting: string;
  let english: string;
  let elsewhere: string;

  const rows = async <T = Record<string, unknown>>(uid: string | null, sql: string, params: unknown[] = []) =>
    (await asUser(db, uid, () => db.query<T>(sql, params))).rows;
  const raw = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
  const inLyon = { age: 30, commune_code: '69123', commune_name: 'Lyon', department_code: '69', latitude: 45.75, longitude: 4.85 };
  const setStatus = (status: string) => rows(admin, `update public.zones set status = $1 where id = $2`, [status, lyon]);
  const openedNotifs = (uid: string) => raw<{ title: string; link: string }>(`select title, link from public.notifications where user_id = $1 and type = 'zone_opened'`, [uid]);

  beforeAll(async () => {
    db = await freshDatabase();
    admin = await createUser(db, 'Admin', { is_admin: true, age: 30 });
    lyon = (await raw<{ id: string }>(`insert into public.zones (slug, name, status, latitude, longitude) values ('lyon', 'Lyon', 'waitlist', 45.7, 4.8) returning id`))[0].id;
    await db.query(`insert into public.zone_communes (commune_code, zone_id, name, department_code, latitude, longitude) values ('69123', $1, 'Lyon', '69', 45.75, 4.85)`, [lyon]);
    waiting = await createUser(db, 'Waiting', inLyon);
    english = await createUser(db, 'English', { ...inLyon, language: 'en' });
    const banned = await createUser(db, 'Banned', inLyon);
    await db.query(`update public.profiles set is_banned = true where user_id = $1`, [banned]);
    elsewhere = await createUser(db, 'Elsewhere', { age: 30, commune_code: '44109', commune_name: 'Nantes', department_code: '44', latitude: 47.2, longitude: -1.5 });
  }, 120_000);

  beforeEach(async () => { await db.exec(`delete from public.notifications; delete from net.http_requests;`); });

  it('tells the members who were waiting, in their language, and nobody else', async () => {
    await setStatus('open');
    expect(await openedNotifs(waiting)).toEqual([{ title: 'Lyon est ouverte !', link: '/social' }]);
    expect(await openedNotifs(english)).toEqual([{ title: 'Lyon is open!', link: '/social' }]);
    expect(await raw(`select 1 from public.notifications where type = 'zone_opened'`)).toHaveLength(2);
    expect(await openedNotifs(elsewhere)).toEqual([]);
    const pushes = await raw<{ body: { receiver_id: string } }>(`select body from net.http_requests`);
    expect(pushes.map(p => p.body.receiver_id).sort()).toEqual([waiting, english].sort());
  });

  it('only once: closing and opening again stays silent', async () => {
    await setStatus('waitlist');
    await setStatus('open');
    expect(await raw(`select 1 from public.notifications where type = 'zone_opened'`)).toEqual([]);
  });

  it('remembers when a zone first opened, which nobody can rewrite', async () => {
    const [z] = await raw<{ opened_at: Date }>(`select opened_at from public.zones where id = $1`, [lyon]);
    expect(z.opened_at).not.toBeNull();
    await rows(admin, `update public.zones set opened_at = null, name = 'Lyon' where id = $1`, [lyon]);
    expect((await raw<{ opened_at: Date }>(`select opened_at from public.zones where id = $1`, [lyon]))[0].opened_at).toEqual(z.opened_at);
    expect((await raw<{ opened_at: Date | null }>(`select opened_at from public.zones where is_default`))[0].opened_at).not.toBeNull();
  });

  it('sums up a zone for admins only', async () => {
    await db.exec(`alter table public.profiles disable trigger user`);
    await db.query(`update public.profiles set created_at = now() - interval '60 days', last_seen = now() - interval '3 days' where user_id = $1`, [waiting]);
    await db.query(`update public.profiles set created_at = now() - interval '40 days', last_seen = now() - interval '35 days' where user_id = $1`, [english]);
    await db.exec(`alter table public.profiles enable trigger user`);
    await createUser(db, 'Newcomer', { ...inLyon, last_seen: new Date().toISOString() });
    await db.query(`insert into public.activities (author_id, title, activity_date) values ($1, 'Balade', current_date + 3)`, [waiting]);
    await db.query(`insert into public.forum_posts (author_id, content) values ($1, 'x')`, [waiting]);

    const [s] = await rows(admin, `select * from public.admin_zone_stats($1)`, [lyon]);
    expect(s).toEqual({ members: 3, new_30d: 1, active_7d: 2, active_30d: 2, older_members: 2, older_active_30d: 1, activities_30d: 1, upcoming_activities: 1, posts_30d: 1 });
    await expect(rows(waiting, `select * from public.admin_zone_stats($1)`, [lyon])).rejects.toThrow(/administrateurs/);
    await expect(rows(null, `select * from public.admin_zone_stats($1)`, [lyon])).rejects.toThrow(/permission denied/);
  });

  it('shows where people wait, by department', async () => {
    await createUser(db, 'Elsewhere2', { age: 30, commune_code: '44143', commune_name: 'Rezé', department_code: '44', latitude: 47.1, longitude: -1.5 });
    expect(await rows(admin, `select * from public.admin_department_demand()`)).toEqual([{ department_code: '44', member_count: 2, commune_count: 2 }]);
    await expect(rows(waiting, `select * from public.admin_department_demand()`)).rejects.toThrow(/administrateurs/);
  });

  it('accepts the largest department at once', async () => {
    const many = Array.from({ length: 890 }, (_, i) => ({ code: `62${String(i + 1).padStart(3, '0')}`, name: `C${i}`, department_code: '62', latitude: 50, longitude: 2 }));
    const [r] = await rows<{ added: number }>(admin, `select * from public.admin_add_zone_communes($1, $2::jsonb)`, [lyon, JSON.stringify(many)]);
    expect(r.added).toBe(890);
  });
});
