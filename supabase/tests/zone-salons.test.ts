// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';
import { SALONS, DEFAULT_SALONS } from '../../src/lib/salons';

describe('salons of a zone', () => {
  let db: PGlite;
  let admin: string;
  let rodez: string;
  let ruth: string;
  let reAdult: string;
  let teen: string;
  let ageless: string;

  const rows = async <T = Record<string, unknown>>(uid: string | null, sql: string, params: unknown[] = []) =>
    (await asUser(db, uid, () => db.query<T>(sql, params))).rows;
  const raw = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
  const say = (uid: string, salon: string, content = 'coucou') =>
    rows<{ id: string }>(uid, `insert into public.salon_messages (salon, user_id, content) values ($1, $2, $3) returning id`, [salon, uid, content]);
  const setSalons = (uid: string, salons: string[], zid = rodez) => rows(uid, `update public.zones set salons = $1 where id = $2 returning id`, [salons, zid]);

  beforeAll(async () => {
    db = await freshDatabase();
    admin = await createUser(db, 'Admin', { is_admin: true, age: 30 });
    rodez = (await raw<{ id: string }>(`insert into public.zones (slug, name, status, latitude, longitude) values ('rodez', 'Rodez', 'open', 44.3, 2.5) returning id`))[0].id;
    await db.query(`insert into public.zone_communes (commune_code, zone_id, name, department_code, latitude, longitude) values ('12202', $1, 'Rodez', '12', 44.3, 2.5)`, [rodez]);
    ruth = await createUser(db, 'Ruth', { age: 30, commune_code: '12202', commune_name: 'Rodez', department_code: '12', latitude: 44.3, longitude: 2.5 });
    reAdult = await createUser(db, 'Re', { age: 30 });
    teen = await createUser(db, 'Teen', { age: 16 });
    ageless = await createUser(db, 'Ageless');
  }, 120_000);

  beforeEach(async () => { await db.exec(`delete from public.salon_messages; delete from net.http_requests;`); });

  it('Île de Ré keeps the salons it has; a new zone starts with a few that fit anywhere', async () => {
    const zones = await raw<{ slug: string; salons: string[] }>(`select slug, salons from public.zones order by slug`);
    expect(zones.find(z => z.slug === 'ile-de-re')!.salons).toEqual(['plage', 'velo', 'surf', 'apero', 'bateau', 'emploi', 'famille', 'general']);
    expect(zones.find(z => z.slug === 'rodez')!.salons).toEqual([...DEFAULT_SALONS]);
  });

  it('the list in the app is the one the database accepts', async () => {
    await setSalons(admin, SALONS.map(s => s.id));
    expect((await raw<{ salons: string[] }>(`select salons from public.zones where id = $1`, [rodez]))[0].salons).toHaveLength(SALONS.length);
    await expect(setSalons(admin, ['general', 'inconnu'])).rejects.toThrow(/zones_salons_known/);
    await setSalons(admin, [...DEFAULT_SALONS]);
  });

  it('always keeps the general salon, and no duplicate', async () => {
    await expect(setSalons(admin, ['famille'])).rejects.toThrow(/zones_salons_general/);
    await expect(setSalons(admin, [])).rejects.toThrow(/zones_salons_general/);
    await expect(setSalons(admin, ['general', 'general'])).rejects.toThrow(/zones_salons_known/);
  });

  it('only admins choose them', async () => {
    expect(await setSalons(ruth, ['general'])).toEqual([]);
  });

  it('members only write in the salons of their zone', async () => {
    await say(ruth, 'sorties');
    await say(reAdult, 'surf');
    await expect(say(ruth, 'surf')).rejects.toThrow(/salon/);
    await expect(say(reAdult, 'sorties')).rejects.toThrow(/salon/);
  });

  it('removing a salon from a zone keeps its messages', async () => {
    await say(ruth, 'sorties');
    await setSalons(admin, ['general']);
    expect(await raw(`select 1 from public.salon_messages where salon = 'sorties'`)).toHaveLength(1);
    await setSalons(admin, [...DEFAULT_SALONS]);
  });

  describe('drinks are for adults', () => {
    it.each([['a minor', () => teen], ['someone without a declared age', () => ageless]])('%s neither reads nor writes in that salon', async (_who, who) => {
      await say(reAdult, 'apero');
      expect(await rows(who(), `select 1 from public.salon_messages where salon = 'apero'`)).toEqual([]);
      await expect(say(who(), 'apero')).rejects.toThrow();
      await say(who(), 'general');
      expect(await rows(reAdult, `select 1 from public.salon_messages`)).toHaveLength(2);
    });

    it('its messages are not pushed to minors', async () => {
      for (const u of [teen, admin]) await db.query(`insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, $2, 'p', 'a') on conflict do nothing`, [u, `https://push/${u}`]);
      await say(reAdult, 'apero');
      const to = (await raw<{ body: { receiver_id: string } }>(`select body from net.http_requests`)).map(r => r.body.receiver_id);
      expect(to).toContain(admin);
      expect(to).not.toContain(teen);
      await db.exec(`delete from net.http_requests`);
      await say(reAdult, 'general');
      expect((await raw<{ body: { receiver_id: string } }>(`select body from net.http_requests`)).map(r => r.body.receiver_id)).toContain(teen);
    });

    const outing = (uid: string, category: string, minAge: number | null = null) =>
      rows<{ id: string; min_age: number | null }>(uid, `insert into public.activities (author_id, title, category, min_age, location) values ($1, 'Sortie', $2, $3, 'Loix') returning id, min_age`, [uid, category, minAge]);

    it('a drinks outing is 18 and over, whatever its author asks', async () => {
      expect((await outing(reAdult, 'apero'))[0].min_age).toBe(18);
      expect((await outing(reAdult, 'apero', 16))[0].min_age).toBe(18);
      expect((await outing(reAdult, 'apero', 21))[0].min_age).toBe(21);
      expect((await outing(reAdult, 'velo'))[0].min_age).toBeNull();
      const [o] = await outing(reAdult, 'apero');
      const [u] = await rows<{ min_age: number }>(reAdult, `update public.activities set min_age = null where id = $1 returning min_age`, [o.id]);
      expect(u.min_age).toBe(18);
      await expect(rows(teen, `insert into public.activity_participants (activity_id, user_id) values ($1, $2)`, [o.id, teen])).rejects.toThrow(/row-level security/);
    });

    it('a minor cannot organise one', async () => {
      await expect(outing(teen, 'apero')).rejects.toThrow(/18 ans/);
      await outing(teen, 'velo');
    });

    it('nobody is notified of an outing they are too young for', async () => {
      await db.query(`update public.profiles set city = 'Loix' where user_id in ($1, $2)`, [teen, admin]);
      await outing(reAdult, 'apero');
      const to = (await raw<{ body: { receiver_id: string } }>(`select body from net.http_requests`)).map(r => r.body.receiver_id);
      expect(to).toContain(admin);
      expect(to).not.toContain(teen);
      await db.exec(`delete from net.http_requests`);
      await outing(reAdult, 'velo');
      expect((await raw<{ body: { receiver_id: string } }>(`select body from net.http_requests`)).map(r => r.body.receiver_id)).toContain(teen);
    });
  });

  it('drinks outings that already exist become 18 and over', async () => {
    const old = await freshDatabase(files => files.filter(f => !/zone_salons/.test(f)));
    const u = await createUser(old, 'Old', { age: 16 });
    await old.query(`insert into public.activities (author_id, title, category) values ($1, 'Apéro', 'apero')`, [u]);
    const { readFileSync, readdirSync } = await import('node:fs');
    const { join } = await import('node:path');
    const dir = join(__dirname, '..', 'migrations');
    await old.exec(readFileSync(join(dir, readdirSync(dir).find(f => /zone_salons/.test(f))!), 'utf8'));
    expect((await old.query<{ min_age: number | null }>(`select min_age from public.activities`)).rows).toEqual([{ min_age: 18 }]);
  }, 120_000);

  it('the old per-village counts are no longer public', async () => {
    await expect(rows(null, `select * from public.city_member_counts`)).rejects.toThrow();
  });
});
