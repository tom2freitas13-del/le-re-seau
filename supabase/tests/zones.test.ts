// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';

// Communes hors zone (données API Géo) pour simuler des membres ailleurs en France.
const LYON = { commune_code: '69123', commune_name: 'Lyon', department_code: '69', latitude: 45.758, longitude: 4.8351 };
const VILLEURBANNE = { commune_code: '69266', commune_name: 'Villeurbanne', department_code: '69', latitude: 45.7707, longitude: 4.8889 };

let db: PGlite;

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<T>(sql, params);
  return rows[0];
}

async function zoneId(slug: string): Promise<string> {
  return (await one<{ id: string }>(`select id from public.zones where slug = $1`, [slug])).id;
}

async function subscribePush(userId: string) {
  await db.query(`insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, $2, 'k', 'a')`,
    [userId, `https://push.test/${userId}`]);
}

async function pushReceivers(): Promise<string[]> {
  const { rows } = await db.query<{ r: string }>(`select body->>'receiver_id' as r from net.http_requests order by id`);
  return rows.map(x => x.r);
}

beforeAll(async () => {
  db = await freshDatabase();
}, 120_000);

beforeEach(async () => {
  await db.exec(`truncate net.http_requests`);
});

describe('zones', () => {
  it('seeds the historical Île de Ré zone with its 10 communes, open and default', async () => {
    const z = await one<{ status: string; is_default: boolean; n: number }>(
      `select status, is_default, (select count(*)::int from public.zone_communes c where c.zone_id = z.id) as n
       from public.zones z where slug = 'ile-de-re'`);
    expect(z).toEqual({ status: 'open', is_default: true, n: 10 });
  });

  it('is readable by anonymous visitors but not writable by members', async () => {
    const member = await createUser(db, 'Member');
    const { rows } = await asUser(db, null, () => db.query(`select slug from public.zones`));
    expect(rows.length).toBeGreaterThan(0);
    await expect(asUser(db, member, () =>
      db.query(`insert into public.zones (slug, name, latitude, longitude) values ('x', 'X', 0, 0)`)))
      .rejects.toThrow(/row-level security/);
  });
});

describe('profile location', () => {
  it('resolves a legacy village name (old app) to its commune and zone', async () => {
    const u = await createUser(db, 'Legacy', { city: 'Loix' });
    const p = await one<{ commune_code: string; zone_id: string; latitude: number; city: string }>(
      `select commune_code, zone_id, latitude, city from public.profiles where user_id = $1`, [u]);
    expect(p.commune_code).toBe('17207');
    expect(p.zone_id).toBe(await zoneId('ile-de-re'));
    expect(p.latitude).toBeCloseTo(46.2202, 3);
    expect(p.city).toBe('Loix');
  });

  it('uses official coordinates for zone communes, whatever the client sends', async () => {
    const u = await createUser(db, 'Spoofer');
    await asUser(db, u, () => db.query(
      `update public.profiles set commune_code = '17161', commune_name = 'Fake', latitude = 0, longitude = 0 where user_id = $1`, [u]));
    const p = await one<{ commune_name: string; latitude: number }>(
      `select commune_name, latitude from public.profiles where user_id = $1`, [u]);
    expect(p).toEqual({ commune_name: 'La Flotte', latitude: 46.1829 });
  });

  it('accepts a commune outside any zone (no zone, falls back to the default zone)', async () => {
    const u = await createUser(db, 'Lyonnais', LYON);
    const p = await one<{ zone_id: string | null; city: string }>(`select zone_id, city from public.profiles where user_id = $1`, [u]);
    expect(p).toEqual({ zone_id: null, city: 'Lyon' });
    expect((await one<{ z: string }>(`select public.effective_zone_id($1) as z`, [u])).z).toBe(await zoneId('ile-de-re'));
  });

  it('rejects an out-of-zone commune without coordinates', async () => {
    const u = await createUser(db, 'Incomplete');
    await expect(db.query(`update public.profiles set commune_code = '75056' where user_id = $1`, [u]))
      .rejects.toThrow(/Commune incomplète/);
  });

  it('ignores direct edits of the zone or coordinates', async () => {
    const u = await createUser(db, 'Cheater', { city: 'Loix' });
    const before = await one(`select zone_id, latitude from public.profiles where user_id = $1`, [u]);
    await asUser(db, u, () => db.query(
      `update public.profiles set zone_id = null, latitude = 1, bio = 'hello' where user_id = $1`, [u]));
    expect(await one(`select zone_id, latitude from public.profiles where user_id = $1`, [u])).toEqual(before);
  });

  it('clears every derived field when the commune is removed', async () => {
    const u = await createUser(db, 'Leaver', { city: 'Loix' });
    await db.query(`update public.profiles set commune_code = null, city = null where user_id = $1`, [u]);
    expect(await one(`select zone_id, latitude, commune_name from public.profiles where user_id = $1`, [u]))
      .toEqual({ zone_id: null, latitude: null, commune_name: null });
  });

  it('bounds the search radius', async () => {
    const u = await createUser(db, 'Radius');
    await expect(db.query(`update public.profiles set search_radius_km = 500 where user_id = $1`, [u])).rejects.toThrow();
  });
});

describe('content zoning', () => {
  it('stamps new content with the author zone, ignoring any value sent by the client', async () => {
    const u = await createUser(db, 'Poster', { city: 'Ars-en-Ré' });
    const lyonZone = await one<{ id: string }>(
      `insert into public.zones (slug, name, status, latitude, longitude) values ('lyon-test-a', 'Lyon', 'open', 45.75, 4.85) returning id`);
    const row = await asUser(db, u, () => db.query<{ zone_id: string }>(
      `insert into public.forum_posts (author_id, content, zone_id) values ($1, 'hello', $2) returning zone_id`, [u, lyonZone.id]));
    expect(row.rows[0].zone_id).toBe(await zoneId('ile-de-re'));
  });

  it('never moves content to another zone afterwards', async () => {
    const u = await createUser(db, 'Mover', { city: 'Loix' });
    const { rows } = await db.query<{ id: string }>(`insert into public.salon_messages (salon, user_id, content) values ('plage', $1, 'x') returning id`, [u]);
    const other = await one<{ id: string }>(
      `insert into public.zones (slug, name, status, latitude, longitude) values ('elsewhere', 'Elsewhere', 'open', 1, 1) returning id`);
    await db.query(`update public.salon_messages set zone_id = $2 where id = $1`, [rows[0].id, other.id]);
    expect((await one<{ zone_id: string }>(`select zone_id from public.salon_messages where id = $1`, [rows[0].id])).zone_id)
      .toBe(await zoneId('ile-de-re'));
  });

  it('moves members into a zone when an admin opens it, and keeps waitlist zones on the default', async () => {
    const lyonnais = await createUser(db, 'Opener', LYON);
    const villeurbannais = await createUser(db, 'Waiter', VILLEURBANNE);
    const lyon = await one<{ id: string }>(
      `insert into public.zones (slug, name, status, latitude, longitude) values ('lyon', 'Lyon', 'open', 45.758, 4.8351) returning id`);
    const villeurbanne = await one<{ id: string }>(
      `insert into public.zones (slug, name, status, latitude, longitude) values ('villeurbanne', 'Villeurbanne', 'waitlist', 45.77, 4.89) returning id`);
    await db.query(`insert into public.zone_communes values ('69123', $1, 'Lyon', '69', 45.758, 4.8351)`, [lyon.id]);
    await db.query(`insert into public.zone_communes values ('69266', $1, 'Villeurbanne', '69', 45.7707, 4.8889)`, [villeurbanne.id]);

    expect((await one<{ zone_id: string }>(`select zone_id from public.profiles where user_id = $1`, [lyonnais])).zone_id).toBe(lyon.id);
    expect((await one<{ z: string }>(`select public.effective_zone_id($1) as z`, [lyonnais])).z).toBe(lyon.id);
    // Zone en liste d'attente : rattaché, mais continue de voir la zone par défaut.
    expect((await one<{ zone_id: string }>(`select zone_id from public.profiles where user_id = $1`, [villeurbannais])).zone_id).toBe(villeurbanne.id);
    expect((await one<{ z: string }>(`select public.effective_zone_id($1) as z`, [villeurbannais])).z).toBe(await zoneId('ile-de-re'));

    const post = await db.query<{ zone_id: string }>(
      `insert into public.feed_posts (author_id, photo_url) values ($1, 'x.jpg') returning zone_id`, [lyonnais]);
    expect(post.rows[0].zone_id).toBe(lyon.id);

    // Retirer la commune de la zone renvoie le membre hors zone.
    await db.query(`delete from public.zone_communes where commune_code = '69123'`);
    expect((await one<{ zone_id: string | null }>(`select zone_id from public.profiles where user_id = $1`, [lyonnais])).zone_id).toBeNull();
  });
});

describe('effective_zone computed field', () => {
  it('lists default-zone members including those without a zone, but not members of another open zone', async () => {
    const re = await zoneId('ile-de-re');
    const noCommune = await createUser(db, 'FieldNoCommune');
    const onRe = await createUser(db, 'FieldRe', { city: 'Ars-en-Ré' });
    const other = (await one<{ id: string }>(
      `insert into public.zones (slug, name, status, latitude, longitude) values ('field-zone', 'Field', 'open', 43.6, 1.44) returning id`)).id;
    await db.query(`insert into public.zone_communes values ('31555', $1, 'Toulouse', '31', 43.6045, 1.444)`, [other]);
    const inOther = await createUser(db, 'FieldToulouse', { commune_code: '31555' });

    const viewer = await createUser(db, 'FieldViewer');
    const { rows } = await asUser(db, viewer, () => db.query<{ user_id: string }>(
      `select user_id from public.profiles p where public.effective_zone(p) = $1`, [re]));
    const ids = rows.map(r => r.user_id);
    expect(ids).toEqual(expect.arrayContaining([noCommune, onRe]));
    expect(ids).not.toContain(inOther);
  });
});

describe('zone weekly leaderboard', () => {
  it('ranks this week\'s points of the zone members only, best first, without banned members', async () => {
    const zid = (await one<{ id: string }>(
      `insert into public.zones (slug, name, status, latitude, longitude) values ('board-zone', 'Board', 'open', 47.2, -1.55) returning id`)).id;
    await db.query(`insert into public.zone_communes values ('44109', $1, 'Nantes', '44', 47.2184, -1.5536)`, [zid]);
    const first = await createUser(db, 'BoardFirst', { commune_code: '44109' });
    const second = await createUser(db, 'BoardSecond', { commune_code: '44109' });
    const banned = await createUser(db, 'BoardBanned', { commune_code: '44109', is_banned: true });
    const outsider = await createUser(db, 'BoardOutsider', { city: 'Loix' });
    for (const [u, pts] of [[first, 30], [second, 10], [banned, 99], [outsider, 50]] as const) {
      await db.query(`insert into public.user_points_ledger (user_id, points, reason) values ($1, $2, 'activity_created')`, [u, pts]);
    }
    const viewer = await createUser(db, 'BoardViewer');
    const { rows } = await asUser(db, viewer, () =>
      db.query<{ user_id: string; points_this_week: number }>(`select * from public.zone_weekly_leaderboard($1)`, [zid]));
    expect(rows.map(r => [r.user_id, r.points_this_week])).toEqual([[first, 30], [second, 10]]);
  });
});

describe('distance', () => {
  it('computes great-circle distances in km', async () => {
    const ars_rivedoux = await one<{ d: number }>(`select public.distance_km(46.2121, -1.5084, 46.1587, -1.2791) as d`);
    expect(ars_rivedoux.d).toBeGreaterThan(17);
    expect(ars_rivedoux.d).toBeLessThan(20);
    const paris_lyon = await one<{ d: number }>(`select public.distance_km(48.8566, 2.3522, 45.758, 4.8351) as d`);
    expect(paris_lyon.d).toBeGreaterThan(385);
    expect(paris_lyon.d).toBeLessThan(400);
    expect((await one<{ d: number }>(`select public.distance_km(46.2, -1.4, 46.2, -1.4) as d`)).d).toBe(0);
  });
});

describe('notifications stay within the zone', () => {
  let ze: string;            // a second open zone
  let author: string;
  let sameZone: string;
  let sameZoneNoPush: string;
  let otherZone: string;
  let banned: string;
  let blocker: string;

  beforeAll(async () => {
    ze = (await one<{ id: string }>(
      `insert into public.zones (slug, name, status, latitude, longitude) values ('notif-zone', 'Notif', 'open', 44.0, 2.0) returning id`)).id;
    await db.query(`insert into public.zone_communes values ('12202', $1, 'Rodez', '12', 44.3506, 2.5750)`, [ze]);
    await db.query(`insert into public.zone_communes values ('12145', $1, 'Millau', '12', 44.0977, 3.0778)`, [ze]);

    author = await createUser(db, 'NotifAuthor', { commune_code: '12202' });
    sameZone = await createUser(db, 'NotifSame', { commune_code: '12145' });
    sameZoneNoPush = await createUser(db, 'NotifNoPush', { commune_code: '12145' });
    otherZone = await createUser(db, 'NotifOther', { city: 'Loix' });
    banned = await createUser(db, 'NotifBanned', { commune_code: '12145', is_banned: true });
    blocker = await createUser(db, 'NotifBlocker', { commune_code: '12145' });
    for (const u of [sameZone, otherZone, banned, blocker]) await subscribePush(u);
    await db.query(`insert into public.blocked_users (blocker_id, blocked_id) values ($1, $2)`, [blocker, author]);
  });

  it('salon messages notify only same-zone, subscribed, non-banned, non-blocking members', async () => {
    await db.query(`insert into public.salon_messages (salon, user_id, content) values ('general', $1, 'hello')`, [author]);
    expect(await pushReceivers()).toEqual([sameZone]);
  });

  it('forum posts and photos follow the same rule', async () => {
    await db.query(`insert into public.forum_posts (author_id, content) values ($1, 'hello')`, [author]);
    await db.query(`insert into public.feed_posts (author_id, photo_url) values ($1, 'p.jpg')`, [author]);
    expect(await pushReceivers()).toEqual([sameZone, sameZone]);
  });

  it('in-app notifications of a new photo stay within the zone too', async () => {
    const { rows } = await db.query<{ user_id: string }>(
      `select user_id from public.notifications where type = 'new_post' and user_id = any($1)`,
      [[sameZone, sameZoneNoPush, otherZone, banned, blocker]]);
    expect(rows.map(r => r.user_id).sort()).toEqual([sameZone, sameZoneNoPush].sort());
  });

  it('a new activity notifies members whose own radius covers it', async () => {
    await db.query(`update public.profiles set search_radius_km = 5 where user_id = $1`, [sameZone]);
    // Activité à Millau : dans le rayon de 5 km du membre de Millau.
    await db.query(`insert into public.activities (author_id, title, location, latitude, longitude)
                    values ($1, 'Rando', 'Millau', 44.10, 3.08)`, [author]);
    expect(await pushReceivers()).toEqual([sameZone]);

    await db.exec(`truncate net.http_requests`);
    // Activité à Rodez (~40 km de Millau) : hors de son rayon de 5 km.
    await db.query(`insert into public.activities (author_id, title, location, latitude, longitude)
                    values ($1, 'Apéro', 'Rodez', 44.35, 2.575)`, [author]);
    expect(await pushReceivers()).toEqual([]);
  });

  it('the weekly digest only reaches members whose zone had new activities', async () => {
    await db.query(`select public.send_weekly_digest()`);
    const receivers = await pushReceivers();
    expect(receivers).toContain(sameZone);
    expect(receivers).not.toContain(banned);
    // La zone par défaut n'a pas eu d'activité dans ce test : pas de relance.
    expect(receivers).not.toContain(otherZone);
  });
});
