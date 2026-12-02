// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';

type Companion = { user_id: string; name: string };

// Members say when they are around; others see who will be there at the same
// time, never the dates themselves.
describe('stays', () => {
  let db: PGlite;
  let me: string;
  let overlap: string;
  let later: string;
  let teen: string;
  let blocked: string;
  let elsewhere: string;

  const stay = (uid: string, from: number, to: number) =>
    db.query(`insert into public.member_stays (user_id, stay_from, stay_to) values ($1, current_date + $2::int, current_date + $3::int)
              on conflict (user_id) do update set stay_from = excluded.stay_from, stay_to = excluded.stay_to`, [uid, from, to]);
  const companions = async (uid: string) =>
    (await asUser(db, uid, () => db.query<Companion>(`select * from public.stay_companions()`))).rows.map(r => r.name).sort();

  beforeAll(async () => {
    db = await freshDatabase();
    me = await createUser(db, 'Me', { age: 30 });
    overlap = await createUser(db, 'Overlap', { age: 34 });
    later = await createUser(db, 'Later', { age: 40 });
    teen = await createUser(db, 'Teen', { age: 16 });
    blocked = await createUser(db, 'Blocked', { age: 28 });
    elsewhere = await createUser(db, 'Elsewhere', { age: 31 });
    await db.exec(`insert into public.zones (slug, name, status, latitude, longitude) values ('rodez', 'Rodez', 'open', 44.35, 2.57)`);
    await db.query(`insert into public.zone_communes (zone_id, commune_code, name, department_code, latitude, longitude)
                    select id, '12202', 'Rodez', '12', 44.35, 2.57 from public.zones where slug = 'rodez'`);
    await db.query(`update public.profiles set commune_code = '12202', commune_name = 'Rodez', department_code = '12', latitude = 44.35, longitude = 2.57 where user_id = $1`, [elsewhere]);
    await db.query(`insert into public.blocked_users (blocker_id, blocked_id) values ($1, $2)`, [blocked, me]);
  }, 120_000);

  beforeEach(async () => {
    await db.exec(`delete from public.member_stays; delete from public.notifications; truncate net.http_requests;`);
  });

  it('lists who is around at the same time, in my community', async () => {
    await stay(me, 10, 20);
    await stay(overlap, 15, 30);
    await stay(later, 21, 25);
    await stay(elsewhere, 10, 20);
    expect(await companions(me)).toEqual(['Overlap']);
  });

  it('nothing to say without dates of my own', async () => {
    await stay(overlap, 15, 30);
    expect(await companions(me)).toEqual([]);
  });

  it('keeps minors and adults apart, and blocked members out', async () => {
    for (const uid of [me, teen, blocked]) await stay(uid, 10, 20);
    expect(await companions(me)).toEqual([]);
    expect(await companions(teen)).toEqual([]);
  });

  it('never gives the dates of others', async () => {
    await stay(me, 10, 20);
    await stay(overlap, 15, 30);
    const { rows } = await asUser(db, me, () => db.query(`select * from public.stay_companions()`));
    expect(JSON.stringify(rows)).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    const { rows: stays } = await asUser(db, me, () => db.query<{ user_id: string }>(`select user_id from public.member_stays`));
    expect(stays.map(s => s.user_id)).toEqual([me]);
    await asUser(db, me, () => db.query(`update public.member_stays set stay_to = stay_to + 1 where user_id = $1`, [overlap]));
    const { rows: theirs } = await db.query(`select stay_to - current_date as d from public.member_stays where user_id = $1`, [overlap]);
    expect(theirs).toEqual([{ d: 30 }]);
  });

  it('refuses a stay that ends before it starts, or lasts more than a year', async () => {
    await expect(asUser(db, me, () => stay(me, 10, 5))).rejects.toThrow(/stay/);
    await expect(asUser(db, me, () => stay(me, 0, 400))).rejects.toThrow(/stay/);
  });

  it('reminds a member a week before arrival, with who will be there', async () => {
    await stay(me, 7, 14);
    await stay(overlap, 10, 20);
    await stay(later, 8, 9); // arrives in 8 days: no reminder yet, but around at the same time
    await db.query(`select public.send_stay_reminders()`);
    const { rows } = await db.query<{ user_id: string; type: string; body: string; link: string }>(`select user_id, type, body, link from public.notifications`);
    expect(rows).toEqual([{ user_id: me, type: 'stay_soon', body: '2 membres seront là en même temps que toi.', link: '/social' }]);
    const { rows: pushes } = await db.query<{ body: { receiver_id: string } }>(`select body from net.http_requests`);
    expect(pushes.map(p => p.body.receiver_id)).toEqual([me]);
  });

  it('forgets a stay once it is over', async () => {
    await db.query(`insert into public.member_stays (user_id, stay_from, stay_to) values ($1, current_date - 10, current_date - 2)`, [later]);
    await stay(me, 7, 14);
    await db.query(`select public.send_stay_reminders()`);
    const { rows } = await db.query<{ user_id: string }>(`select user_id from public.member_stays`);
    expect(rows.map(r => r.user_id)).toEqual([me]);
  });

  it('runs every day', async () => {
    const { rows } = await db.query(`select schedule from cron.job where jobname = 'stay-reminders'`);
    expect(rows).toEqual([{ schedule: '0 8 * * *' }]);
  });
});
