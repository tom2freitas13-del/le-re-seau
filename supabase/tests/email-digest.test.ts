// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';

type Digest = {
  user_id: string; email: string; name: string | null; language: string; zone_name: string; token: string;
  new_members: number; outings: { id: string; title: string; date: string }[]; events: { title: string }[];
};

// Weekly summary by email: only for members who asked for it, only when there
// is something to say, and one click to stop it.
describe('weekly email digest', () => {
  let db: PGlite;
  let me: string;
  let teen: string;
  let author: string;
  let admin: string;
  let zone: string;

  const subscribe = (uid: string) =>
    asUser(db, uid, () => db.query(`insert into public.email_digest_subscriptions (user_id) values ($1)`, [uid]));
  const batch = async () => (await db.query<Digest>(`select * from public.email_digest_batch(250)`)).rows;
  const outing = (title: string, days: number, minAge: number | null = null) =>
    db.query(`insert into public.activities (author_id, title, activity_date, min_age) values ($1, $2, current_date + $3::int, $4)`, [author, title, days, minAge]);

  beforeAll(async () => {
    db = await freshDatabase();
    me = await createUser(db, 'Me', { age: 30 });
    teen = await createUser(db, 'Teen', { age: 16 });
    author = await createUser(db, 'Author', { age: 40 });
    admin = await createUser(db, 'Admin', { age: 40, is_admin: true });
    zone = (await db.query<{ id: string }>(`select id from public.zones where is_default`)).rows[0].id;
  }, 120_000);

  beforeEach(async () => {
    await db.exec(`delete from public.email_digest_subscriptions; delete from public.activities; delete from public.local_events; truncate net.http_requests;`);
    await db.exec(`update public.profiles set created_at = now() - interval '1 year'`);
  });

  it('a member subscribes and unsubscribes only themselves', async () => {
    await subscribe(me);
    await expect(asUser(db, me, () => db.query(`insert into public.email_digest_subscriptions (user_id) values ($1)`, [teen]))).rejects.toThrow(/row-level security/);
    const { rows } = await asUser(db, teen, () => db.query(`select user_id from public.email_digest_subscriptions`));
    expect(rows).toEqual([]);
    await asUser(db, me, () => db.query(`delete from public.email_digest_subscriptions where user_id = $1`, [me]));
    expect((await db.query(`select 1 from public.email_digest_subscriptions`)).rows).toEqual([]);
  });

  it('nothing is sent to someone who did not ask, nor when there is nothing to say', async () => {
    await outing('Balade', 3);
    expect(await batch()).toEqual([]);
    await db.exec(`delete from public.activities`);
    await subscribe(me);
    expect(await batch()).toEqual([]);
  });

  it('gives the coming outings and events of the zone, and the newcomers', async () => {
    await subscribe(me);
    await outing('Balade à vélo', 3);
    await outing('Trop loin', 30);
    await db.query(`insert into public.local_events (zone_id, title, starts_on, created_by) values ($1, 'Marché', current_date + 2, $2)`, [zone, admin]);
    await db.exec(`update public.profiles set created_at = now() where name = 'Author'`);
    const [digest] = await batch();
    expect(digest).toMatchObject({ user_id: me, email: 'me@test.local', name: 'Me', zone_name: 'Île de Ré', new_members: 1 });
    expect(digest.outings.map(o => o.title)).toEqual(['Balade à vélo']);
    expect(digest.events.map(e => e.title)).toEqual(['Marché']);
  });

  it('leaves out outings a minor cannot join', async () => {
    await subscribe(teen);
    await outing('Apéro', 3, 18);
    await outing('Plage', 4);
    const [digest] = await batch();
    expect(digest.outings.map(o => o.title)).toEqual(['Plage']);
  });

  it('once a week at most, and never to a banned member', async () => {
    await subscribe(me);
    await outing('Balade', 3);
    const [digest] = await batch();
    await db.query(`select public.mark_email_digest_sent($1::uuid[])`, [[digest.user_id]]);
    expect(await batch()).toEqual([]);
    await db.exec(`update public.email_digest_subscriptions set last_sent_at = now() - interval '7 days'`);
    expect(await batch()).toHaveLength(1);
    await db.exec(`update public.profiles set is_banned = true where name = 'Me'`);
    expect(await batch()).toEqual([]);
    await db.exec(`update public.profiles set is_banned = false where name = 'Me'`);
  });

  it('stops with the link of the email, even without signing in', async () => {
    await subscribe(me);
    const { rows: [{ token }] } = await db.query<{ token: string }>(`select token from public.email_digest_subscriptions`);
    const stop = async (t: string) =>
      (await asUser(db, null, () => db.query<{ done: boolean }>(`select public.unsubscribe_email_digest($1) as done`, [t]))).rows[0].done;
    expect(await stop('00000000-0000-0000-0000-000000000000')).toBe(false);
    expect(await stop(token)).toBe(true);
    expect((await db.query(`select 1 from public.email_digest_subscriptions`)).rows).toEqual([]);
  });

  it('the list of recipients stays on the server', async () => {
    for (const uid of [me, null]) {
      await expect(asUser(db, uid, () => db.query(`select * from public.email_digest_batch(10)`))).rejects.toThrow(/permission denied/);
      await expect(asUser(db, uid, () => db.query(`select public.mark_email_digest_sent(array[]::uuid[])`))).rejects.toThrow(/permission denied/);
    }
  });

  it('runs on Friday mornings, with the shared secret', async () => {
    const { rows } = await db.query(`select schedule from cron.job where jobname = 'email-digest-weekly'`);
    expect(rows).toEqual([{ schedule: '30 7 * * 5' }]);
    await db.query(`select public.trigger_email_digest()`);
    const { rows: calls } = await db.query<{ url: string; headers: Record<string, string> }>(`select url, headers from net.http_requests`);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toMatch(/functions\/v1\/send-email-digest$/);
    expect(calls[0].headers['x-webhook-secret']).toBe('test-secret');
  });

  it('keeps the address of the unsubscribe page away from zones', async () => {
    await expect(db.query(`insert into public.zones (slug, name, latitude, longitude) values ('unsubscribe', 'X', 45, 4)`)).rejects.toThrow(/zones_slug_not_reserved/);
  });
});
