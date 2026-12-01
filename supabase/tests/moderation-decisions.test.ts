// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';

type Decision = {
  id: string; kind: string; ground: string; explanation: string; content_type: string | null; content_excerpt: string | null;
  lifted_at: string | null; appeal_status: string | null; appeal_answer: string | null;
};

const WHY = 'Message insultant envers une autre personne du salon.';

// Digital Services Act, art. 16 and 17: whoever is sanctioned is told what was
// decided and why, and can contest it; whoever reported is told the outcome.
describe('moderation decisions', () => {
  let db: PGlite;
  let owner: string;
  let admin: string;
  let admin2: string;
  let moderator: string;
  let bob: string;
  let alice: string;
  let zone: string;

  const rows = async <T = Record<string, unknown>>(uid: string | null, sql: string, params: unknown[] = []) =>
    (await asUser(db, uid, () => db.query<T>(sql, params))).rows;
  const raw = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
  const salonMessage = async (author: string, content = 'insulte') =>
    (await raw<{ id: string }>(`insert into public.salon_messages (salon, user_id, content) values ('general', $1, $2) returning id`, [author, content]))[0].id;
  const exists = async (table: string, id: string) => (await raw(`select 1 from public.${table} where id = $1`, [id])).length === 1;
  const mine = (uid: string) => rows<Decision>(uid, `select * from public.my_moderation_decisions()`);
  const remove = (uid: string, type: string, id: string, ground = 'harcelement', why = WHY, report: string | null = null) =>
    rows(uid, `select public.moderate_remove($1, $2, $3, $4, $5)`, [type, id, ground, why, report]);
  const suspend = (uid: string, target: string, why = WHY, report: string | null = null) =>
    rows(uid, `select public.moderate_suspend($1, 'harcelement', $2, $3)`, [target, why, report]);
  const banned = async (uid: string) => (await raw<{ is_banned: boolean }>(`select is_banned from public.profiles where user_id = $1`, [uid]))[0].is_banned;
  const notified = (uid: string, type: string) => raw<{ title: string; body: string; link: string }>(
    `select title, body, link from public.notifications where user_id = $1 and type = $2 order by created_at`, [uid, type]);
  const reportOn = async (type: string, id: string, target: string | null) =>
    (await rows<{ id: string }>(alice, `insert into public.reports (reporter_id, target_type, target_id, target_user_id, reason) values ($1, $2, $3, $4, 'harcelement') returning id`, [alice, type, id, target]))[0].id;
  const reportStatus = async (id: string) => (await raw<{ status: string }>(`select status from public.reports where id = $1`, [id]))[0].status;

  beforeAll(async () => {
    db = await freshDatabase();
    owner = await createUser(db, 'Owner', { is_admin: true, is_owner: true, age: 30 });
    admin = await createUser(db, 'Admin', { is_admin: true, age: 30 });
    admin2 = await createUser(db, 'Admin2', { is_admin: true, age: 30 });
    moderator = await createUser(db, 'Mod', { age: 30 });
    bob = await createUser(db, 'Bob', { age: 30 });
    alice = await createUser(db, 'Alice', { age: 30 });
    zone = (await raw<{ id: string }>(`select id from public.zones where is_default`))[0].id;
    await db.query(`insert into public.zone_moderators (zone_id, user_id) values ($1, $2)`, [zone, moderator]);
  }, 120_000);

  beforeEach(async () => {
    await db.exec(`update public.profiles set is_banned = false; delete from public.moderation_decisions; delete from public.notifications; delete from public.reports;`);
  });

  describe('removing a content', () => {
    it.each(['admin', 'moderator'])('tells its author what was removed and why (%s)', async who => {
      const id = await salonMessage(bob, 'tu es nul');
      await remove(who === 'admin' ? admin : moderator, 'salon_message', id);
      expect(await exists('salon_messages', id)).toBe(false);
      expect(await mine(bob)).toMatchObject([{ kind: 'content_removed', ground: 'harcelement', explanation: WHY, content_type: 'salon_message', content_excerpt: 'tu es nul' }]);
      expect(await notified(bob, 'moderation_decision')).toMatchObject([{ link: '/decisions' }]);
    });

    it('cannot be done by staff without saying why', async () => {
      const id = await salonMessage(bob);
      await expect(rows(admin, `delete from public.salon_messages where id = $1`, [id])).rejects.toThrow(/motivée/);
      await expect(remove(admin, 'salon_message', id, 'harcelement', 'non')).rejects.toThrow();
      await expect(remove(admin, 'salon_message', id, 'nimporte')).rejects.toThrow();
      expect(await exists('salon_messages', id)).toBe(true);
    });

    it('is refused to members, and to moderators outside their zone', async () => {
      const id = await salonMessage(bob);
      await expect(remove(alice, 'salon_message', id)).rejects.toThrow();
      const other = (await raw<{ id: string }>(`insert into public.zones (slug, name, status, latitude, longitude) values ('ailleurs', 'Ailleurs', 'open', 45, 4) returning id`))[0].id;
      await db.query(`alter table public.salon_messages disable trigger user`);
      await db.query(`update public.salon_messages set zone_id = $1 where id = $2`, [other, id]);
      await db.query(`alter table public.salon_messages enable trigger user`);
      await expect(remove(moderator, 'salon_message', id)).rejects.toThrow();
      expect(await exists('salon_messages', id)).toBe(true);
    });

    it('members and staff still delete their own content freely, without any decision', async () => {
      for (const uid of [bob, admin]) {
        const id = await salonMessage(uid);
        await rows(uid, `delete from public.salon_messages where id = $1`, [id]);
        expect(await exists('salon_messages', id)).toBe(false);
      }
      expect(await raw(`select 1 from public.moderation_decisions`)).toEqual([]);
    });

    it('what disappears with it (comments of a post, messages of a group) is no separate decision', async () => {
      const post = (await raw<{ id: string }>(`insert into public.forum_posts (author_id, content) values ($1, 'x') returning id`, [bob]))[0].id;
      await db.query(`insert into public.forum_comments (post_id, author_id, content) values ($1, $2, 'c')`, [post, alice]);
      await remove(admin, 'forum_post', post);
      expect(await raw(`select 1 from public.moderation_decisions`)).toHaveLength(1);

      const group = (await rows<{ id: string }>(admin, `insert into public.chat_groups (name, created_by) values ('G', $1) returning id`, [admin]))[0].id;
      await rows(admin, `insert into public.chat_group_members (group_id, user_id) values ($1, $2)`, [group, bob]);
      await rows(bob, `insert into public.chat_group_messages (group_id, sender_id, content) values ($1, $2, 'm')`, [group, bob]);
      await db.query(`delete from public.chat_groups where id = $1`, [group]);
      expect(await raw(`select 1 from public.moderation_decisions`)).toHaveLength(1);
    });

    it('covers every kind of content', async () => {
      const ins = async (sql: string, params: unknown[]) => (await raw<{ id: string }>(sql, params))[0].id;
      const post = await ins(`insert into public.forum_posts (author_id, content) values ($1, 'x') returning id`, [bob]);
      const photo = await ins(`insert into public.feed_posts (author_id, photo_url, caption) values ($1, 'p', 'legende') returning id`, [bob]);
      const poi = await ins(`select id from public.points_of_interest limit 1`, []);
      const contents: [string, string][] = [
        ['forum_comment', await ins(`insert into public.forum_comments (post_id, author_id, content) values ($1, $2, 'c') returning id`, [post, bob])],
        ['forum_post', post],
        ['feed_comment', await ins(`insert into public.feed_comments (post_id, author_id, content) values ($1, $2, 'c') returning id`, [photo, bob])],
        ['feed_post', photo],
        ['activity', await ins(`insert into public.activities (author_id, title) values ($1, 'a') returning id`, [bob])],
        ['job_offer', await ins(`insert into public.job_offers (author_id, title) values ($1, 'a') returning id`, [bob])],
        ['job_request', await ins(`insert into public.job_requests (author_id, title) values ($1, 'a') returning id`, [bob])],
        ['story', await ins(`insert into public.stories (user_id, text) values ($1, 'a') returning id`, [bob])],
        ['message', await ins(`insert into public.messages (sender_id, receiver_id, content) values ($1, $2, 'a') returning id`, [bob, admin])],
        ['poi_review', await ins(`insert into public.poi_reviews (poi_id, user_id, rating, comment) values ($1, $2, 1, 'a') returning id`, [poi, bob])],
        ['user_review', await ins(`insert into public.user_reviews (reviewer_id, reviewed_user_id, rating, comment) values ($1, $2, 1, 'a') returning id`, [bob, alice])],
      ];
      for (const [type, id] of contents) await remove(admin, type, id);
      const seen = (await mine(bob)).map(d => d.content_type).sort();
      expect(seen).toEqual(contents.map(c => c[0]).sort());
    });

    it('closes the report it answers, and only that one', async () => {
      const id = await salonMessage(bob);
      const other = await reportOn('profile', bob, bob);
      const report = await reportOn('salon_message', id, bob);
      await remove(moderator, 'salon_message', id, 'harcelement', WHY, report);
      expect(await reportStatus(report)).toBe('reviewed');
      expect(await reportStatus(other)).toBe('pending');
    });

    it('never closes a report the moderator cannot handle', async () => {
      const id = await salonMessage(bob);
      const priv = (await raw<{ id: string }>(`insert into public.messages (sender_id, receiver_id, content) values ($1, $2, 'x') returning id`, [bob, alice]))[0].id;
      const report = await reportOn('message', priv, bob);
      await remove(moderator, 'salon_message', id, 'harcelement', WHY, report).catch(() => {});
      expect(await reportStatus(report)).toBe('pending');
    });
  });

  describe('suspending an account', () => {
    it('needs a reason, shown to the member', async () => {
      const report = await reportOn('profile', bob, bob);
      await suspend(admin, bob, WHY, report);
      expect(await banned(bob)).toBe(true);
      expect(await reportStatus(report)).toBe('reviewed');
      expect(await mine(bob)).toMatchObject([{ kind: 'account_suspended', explanation: WHY, lifted_at: null }]);
    });

    it('cannot be done by changing the profile directly', async () => {
      await expect(rows(admin, `update public.profiles set is_banned = true where user_id = $1`, [bob])).rejects.toThrow(/motivée/);
      expect(await banned(bob)).toBe(false);
    });

    it('is reserved to admins, who can neither suspend themselves nor the owner', async () => {
      for (const uid of [moderator, alice, bob]) await expect(suspend(uid, bob)).rejects.toThrow();
      await expect(suspend(admin, admin)).rejects.toThrow();
      await expect(suspend(admin, owner)).rejects.toThrow();
      await expect(asUser(db, null, () => db.query(`select public.moderate_suspend($1, 'spam', $2)`, [bob, WHY]))).rejects.toThrow(/permission denied/);
    });

    it('can be lifted by an admin only', async () => {
      await suspend(admin, bob);
      await expect(rows(bob, `select public.moderate_restore($1)`, [bob])).rejects.toThrow();
      await rows(admin2, `select public.moderate_restore($1)`, [bob]);
      expect(await banned(bob)).toBe(false);
      expect((await mine(bob))[0].lifted_at).not.toBeNull();
    });
  });

  describe('warning a member', () => {
    it('is recorded and notified, without suspending', async () => {
      const report = await reportOn('salon_message', await salonMessage(bob), bob);
      await rows(moderator, `select public.moderate_warn($1, 'spam', $2, $3)`, [bob, WHY, report]);
      expect(await banned(bob)).toBe(false);
      expect(await mine(bob)).toMatchObject([{ kind: 'warning', ground: 'spam' }]);
      expect(await reportStatus(report)).toBe('reviewed');
    });

    it('a zone moderator only warns the person concerned by a report of their zone', async () => {
      const report = await reportOn('salon_message', await salonMessage(bob), bob);
      await expect(rows(moderator, `select public.moderate_warn($1, 'spam', $2, $3)`, [alice, WHY, report])).rejects.toThrow();
      await expect(rows(moderator, `select public.moderate_warn($1, 'spam', $2)`, [bob, WHY])).rejects.toThrow();
      await expect(rows(alice, `select public.moderate_warn($1, 'spam', $2)`, [bob, WHY])).rejects.toThrow();
    });
  });

  describe('privacy of decisions', () => {
    it('members only see their own, never who decided', async () => {
      await suspend(admin, bob);
      expect(await mine(alice)).toEqual([]);
      const own = await mine(bob);
      expect(Object.keys(own[0])).not.toContain('decided_by');
      expect(await rows(bob, `select * from public.moderation_decisions`)).toEqual([]);
      expect(await rows(moderator, `select * from public.moderation_decisions`)).toEqual([]);
      expect(await rows(admin2, `select * from public.moderation_decisions`)).toHaveLength(1);
      await expect(rows(bob, `insert into public.moderation_decisions (user_id, kind, ground, explanation) values ($1, 'warning', 'spam', $2)`, [alice, WHY])).rejects.toThrow();
    });
  });

  describe('contesting', () => {
    const appeal = (uid: string, id: string, text = 'Je conteste, ce message n’était pas une insulte.') =>
      rows(uid, `select public.appeal_moderation_decision($1, $2)`, [id, text]);
    const answer = (uid: string, id: string, overturn: boolean) =>
      rows(uid, `select public.answer_moderation_appeal($1, $2, 'Après relecture, voici notre réponse.')`, [id, overturn]);

    it('a suspended member can contest once; every admin is told', async () => {
      await suspend(admin, bob);
      const [d] = await mine(bob);
      await appeal(bob, d.id);
      expect((await mine(bob))[0].appeal_status).toBe('pending');
      for (const uid of [owner, admin, admin2]) expect(await notified(uid, 'moderation_appeal')).toMatchObject([{ link: '/admin' }]);
      await expect(appeal(bob, d.id)).rejects.toThrow(/déjà/);
    });

    it('nobody contests for someone else, nor after six months, nor without arguments', async () => {
      await suspend(admin, bob);
      const [d] = await mine(bob);
      await expect(appeal(alice, d.id)).rejects.toThrow();
      await expect(appeal(bob, d.id, 'non')).rejects.toThrow();
      await db.exec(`update public.moderation_decisions set created_at = now() - interval '6 months 2 days'`);
      await expect(appeal(bob, d.id)).rejects.toThrow(/six mois/);
    });

    it('is answered by another admin than the one who decided', async () => {
      await suspend(admin, bob);
      const [d] = await mine(bob);
      await expect(answer(admin2, d.id, true)).rejects.toThrow();
      await appeal(bob, d.id);
      await expect(answer(admin, d.id, true)).rejects.toThrow(/autre admin/);
      await expect(answer(moderator, d.id, true)).rejects.toThrow();
      await answer(admin2, d.id, true);
      expect(await banned(bob)).toBe(false);
      expect(await mine(bob)).toMatchObject([{ appeal_status: 'overturned', appeal_answer: 'Après relecture, voici notre réponse.' }]);
      expect(await notified(bob, 'moderation_decision')).toHaveLength(2);
      await expect(answer(admin2, d.id, false)).rejects.toThrow();
    });

    it('upholding keeps the suspension', async () => {
      await suspend(admin, bob);
      const [d] = await mine(bob);
      await appeal(bob, d.id);
      await answer(admin2, d.id, false);
      expect(await banned(bob)).toBe(true);
      expect((await mine(bob))[0].appeal_status).toBe('upheld');
    });

    it('a lone admin can still answer', async () => {
      await db.exec(`update public.profiles set is_admin = false where name in ('Admin2', 'Owner')`);
      await suspend(admin, bob);
      const [d] = await mine(bob);
      await appeal(bob, d.id);
      await answer(admin, d.id, true);
      expect(await banned(bob)).toBe(false);
      await db.exec(`update public.profiles set is_admin = true where name in ('Admin2', 'Owner')`);
    });
  });

  describe('whoever reported', () => {
    it('is told when a measure was taken, without details about the other person', async () => {
      const report = await reportOn('profile', bob, bob);
      await suspend(admin, bob, WHY, report);
      const [n] = await notified(alice, 'report_resolved');
      expect(n.body).toMatch(/a pris une mesure/);
      expect(n.body).not.toMatch(/suspen|Bob/);
    });

    it.each([['reviewed', /examiné et traité/], ['dismissed', /pas constaté/]])('is told the outcome (%s)', async (status, text) => {
      const report = await reportOn('profile', bob, bob);
      await rows(admin, `update public.reports set status = $1 where id = $2`, [status, report]);
      expect((await notified(alice, 'report_resolved'))[0].body).toMatch(text);
    });
  });

  it('keeps decisions 12 months, and an active suspension as long as it lasts', async () => {
    await suspend(admin, bob);
    await remove(admin, 'salon_message', await salonMessage(alice));
    await db.exec(`update public.moderation_decisions set created_at = now() - interval '13 months'`);
    await db.query(`select public.purge_moderation_decisions()`);
    expect(await raw<{ kind: string }>(`select kind from public.moderation_decisions`)).toEqual([{ kind: 'account_suspended' }]);
    await rows(admin, `select public.moderate_restore($1)`, [bob]);
    await db.exec(`update public.moderation_decisions set lifted_at = now() - interval '13 months'`);
    await db.query(`select public.purge_moderation_decisions()`);
    expect(await raw(`select 1 from public.moderation_decisions`)).toEqual([]);
  });
});
