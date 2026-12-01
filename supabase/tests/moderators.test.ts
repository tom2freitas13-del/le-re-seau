// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';

describe('zone moderators', () => {
  let db: PGlite;
  let admin: string;
  let mod: string;          // modérateur de la zone Rodez
  let rodez: string;        // zone ouverte
  let re: string;           // zone par défaut
  let rodezMember: string;
  let reMember: string;
  let outsider: string;

  const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
  const count = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows.length;
  const asMod = <T>(fn: () => Promise<T>) => asUser(db, mod, fn);

  beforeAll(async () => {
    db = await freshDatabase();
    admin = await createUser(db, 'Admin', { is_admin: true });
    re = (await one<{ id: string }>(`select id from public.zones where is_default`)).id;
    rodez = (await one<{ id: string }>(
      `insert into public.zones (slug, name, status, latitude, longitude) values ('rodez', 'Rodez', 'open', 44.35, 2.57) returning id`)).id;
    await db.query(`insert into public.zone_communes values ('12202', $1, 'Rodez', '12', 44.3506, 2.575)`, [rodez]);
    mod = await createUser(db, 'Mod', { age: 30, commune_code: '12202' });
    rodezMember = await createUser(db, 'RodezMember', { commune_code: '12202' });
    reMember = await createUser(db, 'ReMember', { city: 'Loix' });
    outsider = await createUser(db, 'Outsider', { age: 30, commune_code: '12202' });
    await asUser(db, admin, () => db.query(
      `insert into public.zone_moderators (zone_id, user_id, created_by) values ($1, $2, $3)`, [rodez, mod, admin]));
  }, 120_000);

  beforeEach(async () => { await db.exec(`truncate net.http_requests`); });

  describe('appointment', () => {
    it('only admins can appoint or remove moderators', async () => {
      await expect(asUser(db, outsider, () => db.query(
        `insert into public.zone_moderators (zone_id, user_id, created_by) values ($1, $2, $2)`, [rodez, outsider])))
        .rejects.toThrow(/row-level security/);
      await asUser(db, outsider, () => db.query(`delete from public.zone_moderators where user_id = $1`, [mod]));
      expect(await count(`select 1 from public.zone_moderators where user_id = $1`, [mod])).toBe(1);
    });

    it('a moderator sees their own appointment, not other moderators', async () => {
      const other = await createUser(db, 'OtherMod', { age: 30, city: 'Loix' });
      await asUser(db, admin, () => db.query(`insert into public.zone_moderators (zone_id, user_id, created_by) values ($1, $2, $3)`, [re, other, admin]));
      const { rows } = await asMod(() => db.query<{ user_id: string }>(`select user_id from public.zone_moderators`));
      expect(rows.map(r => r.user_id)).toEqual([mod]);
    });

    it('admins list a zone moderators with their names', async () => {
      const { rows } = await asUser(db, admin, () => db.query<{ name: string }>(`select name from public.admin_zone_moderators($1)`, [rodez]));
      expect(rows.map(r => r.name)).toEqual(['Mod']);
      await expect(asMod(() => db.query(`select * from public.admin_zone_moderators($1)`, [rodez]))).rejects.toThrow(/administrateurs/);
    });
  });

  describe('content', () => {
    it('can delete public content of their zone only', async () => {
      const here = (await one<{ id: string }>(`insert into public.salon_messages (salon, user_id, content) values ('general', $1, 'x') returning id`, [rodezMember])).id;
      const there = (await one<{ id: string }>(`insert into public.salon_messages (salon, user_id, content) values ('general', $1, 'y') returning id`, [reMember])).id;
      await asMod(() => db.query(`select public.moderate_remove('salon_message', $1, 'spam', 'Publicité répétée dans le salon.')`, [here]));
      await expect(asMod(() => db.query(`select public.moderate_remove('salon_message', $1, 'spam', 'Publicité répétée dans le salon.')`, [there]))).rejects.toThrow(/hors de ta zone/);
      expect(await count(`select 1 from public.salon_messages where id = $1`, [here])).toBe(0);
      expect(await count(`select 1 from public.salon_messages where id = $1`, [there])).toBe(1);
    });

    it('can delete comments under a post of their zone', async () => {
      const post = (await one<{ id: string }>(`insert into public.feed_posts (author_id, photo_url) values ($1, 'p.jpg') returning id`, [rodezMember])).id;
      const comment = (await one<{ id: string }>(`insert into public.feed_comments (post_id, author_id, content) values ($1, $2, 'nul') returning id`, [post, reMember])).id;
      await asMod(() => db.query(`select public.moderate_remove('feed_comment', $1, 'harcelement', 'Commentaire insultant.')`, [comment]));
      expect(await count(`select 1 from public.feed_comments where id = $1`, [comment])).toBe(0);
    });

    it('cannot ban anyone (global decision, admins only)', async () => {
      // Un membre ne peut modifier que son propre profil : la requête ne touche aucune ligne.
      await asMod(() => db.query(`update public.profiles set is_banned = true where user_id = $1`, [rodezMember]));
      expect((await one<{ is_banned: boolean }>(`select is_banned from public.profiles where user_id = $1`, [rodezMember])).is_banned).toBe(false);
    });

    it('cannot read private messages of their zone members', async () => {
      await db.query(`insert into public.messages (sender_id, receiver_id, content) values ($1, $2, 'secret')`, [rodezMember, outsider]);
      const { rows } = await asMod(() => db.query(`select 1 from public.messages where content = 'secret'`));
      expect(rows).toHaveLength(0);
    });

    it('loses every right once banned', async () => {
      const banned = await createUser(db, 'BannedMod', { age: 30, commune_code: '12202' });
      await asUser(db, admin, () => db.query(`insert into public.zone_moderators (zone_id, user_id, created_by) values ($1, $2, $3)`, [rodez, banned, admin]));
      const id = (await one<{ id: string }>(`insert into public.forum_posts (author_id, content) values ($1, 'z') returning id`, [rodezMember])).id;
      await db.query(`update public.profiles set is_banned = true where user_id = $1`, [banned]);
      await asUser(db, banned, () => db.query(`delete from public.forum_posts where id = $1`, [id]));
      expect(await count(`select 1 from public.forum_posts where id = $1`, [id])).toBe(1);
    });
  });

  describe('reports', () => {
    const report = (reporter: string, type: string, target: string, targetUser: string | null) =>
      asUser(db, reporter, () => db.query<{ id: string; zone_id: string | null }>(
        `insert into public.reports (reporter_id, target_type, target_id, target_user_id, reason) values ($1, $2, $3, $4, 'spam') returning id, zone_id`,
        [reporter, type, target, targetUser])).then(r => r.rows[0]);

    it('stamps each report with the zone of the reported content', async () => {
      const post = (await one<{ id: string }>(`insert into public.forum_posts (author_id, content) values ($1, 'a') returning id`, [rodezMember])).id;
      const comment = (await one<{ id: string }>(`insert into public.forum_comments (post_id, author_id, content) values ($1, $2, 'c') returning id`, [post, reMember])).id;
      const msg = (await one<{ id: string }>(`insert into public.messages (sender_id, receiver_id, content) values ($1, $2, 'm') returning id`, [rodezMember, outsider])).id;
      expect((await report(outsider, 'forum_post', post, rodezMember)).zone_id).toBe(rodez);
      expect((await report(outsider, 'forum_comment', comment, reMember)).zone_id).toBe(rodez);
      expect((await report(outsider, 'profile', reMember, reMember)).zone_id).toBe(re);
      expect((await report(outsider, 'message', msg, rodezMember)).zone_id).toBeNull();
    });

    // ProfileCard sends profiles.id as the target, Chat sends the user id.
    it('finds the zone of a reported member whichever id identifies the profile', async () => {
      const profileId = (await one<{ id: string }>(`select id from public.profiles where user_id = $1`, [rodezMember])).id;
      expect((await report(reMember, 'profile', profileId, rodezMember)).zone_id).toBe(rodez);
      expect((await report(reMember, 'profile', rodezMember, rodezMember)).zone_id).toBe(rodez);
    });

    it('moderators see and handle only the reports of their zone', async () => {
      const { rows } = await asMod(() => db.query<{ zone_id: string | null }>(`select zone_id from public.reports`));
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.every(r => r.zone_id === rodez)).toBe(true);

      const target = (await one<{ id: string }>(`select id from public.reports where zone_id = $1 limit 1`, [rodez])).id;
      await asMod(() => db.query(`update public.reports set status = 'reviewed' where id = $1`, [target]));
      const r = await one<{ status: string; reviewed_by: string; reviewed_at: string | null }>(`select status, reviewed_by, reviewed_at from public.reports where id = $1`, [target]);
      expect(r).toMatchObject({ status: 'reviewed', reviewed_by: mod });
      expect(r.reviewed_at).not.toBeNull();

      const elsewhere = (await one<{ id: string }>(`select id from public.reports where zone_id = $1 limit 1`, [re])).id;
      await asMod(() => db.query(`update public.reports set status = 'dismissed' where id = $1`, [elsewhere]));
      expect((await one<{ status: string }>(`select status from public.reports where id = $1`, [elsewhere])).status).toBe('pending');
    });

    it('the content of a report cannot be rewritten, even by an admin', async () => {
      const target = (await one<{ id: string }>(`select id from public.reports limit 1`)).id;
      await expect(asUser(db, admin, () => db.query(`update public.reports set reason = 'autre' where id = $1`, [target])))
        .rejects.toThrow(/suivi/);
    });

    it('notifies admins and the moderators of the zone', async () => {
      await db.query(`insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, 'https://push.test/mod', 'k', 'a')`, [mod]);
      const id = (await one<{ id: string }>(`insert into public.activities (author_id, title) values ($1, 'Rando') returning id`, [rodezMember])).id;
      await db.exec(`truncate net.http_requests`);
      await report(outsider, 'activity', id, rodezMember);
      const { rows } = await db.query<{ r: string }>(`select body->>'receiver_id' as r from net.http_requests where body->>'title' like '%signalement%'`);
      expect(rows.map(x => x.r).sort()).toEqual([admin, mod].sort());

      await db.exec(`truncate net.http_requests`);
      const reActivity = (await one<{ id: string }>(`insert into public.activities (author_id, title) values ($1, 'Plage') returning id`, [reMember])).id;
      await db.exec(`truncate net.http_requests`);
      await report(outsider, 'activity', reActivity, reMember);
      const { rows: reRows } = await db.query<{ r: string }>(`select body->>'receiver_id' as r from net.http_requests where body->>'title' like '%signalement%'`);
      // Ré a son propre modérateur (nommé plus haut) ; celui de Rodez n'est pas prévenu.
      expect(reRows.map(x => x.r)).toContain(admin);
      expect(reRows.map(x => x.r)).not.toContain(mod);
    });
  });
});
