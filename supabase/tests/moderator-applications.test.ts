// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';

const WHY = 'Je connais bien la zone et j’ai du temps le soir pour traiter les signalements.';

describe('becoming a zone moderator', () => {
  let db: PGlite;
  let admin: string;
  let anna: string;
  let teen: string;
  let ageless: string;
  let nowhere: string;
  let zone: string;

  const rows = async <T = Record<string, unknown>>(uid: string | null, sql: string, params: unknown[] = []) =>
    (await asUser(db, uid, () => db.query<T>(sql, params))).rows;
  const raw = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
  const apply = (uid: string, why = WHY) => rows(uid, `select public.apply_as_moderator($1)`, [why]);
  const mine = async (uid: string) => (await rows<{ id: string; status: string; answer: string | null }>(uid, `select * from public.my_moderator_application()`))[0];
  const pending = (uid: string) => rows<{ id: string; user_name: string; zone_name: string | null; decisions: number }>(uid, `select * from public.admin_moderator_applications()`);
  const answer = (uid: string, id: string, accept: boolean, zid: string | null = null) =>
    rows(uid, `select public.answer_moderator_application($1, $2, 'Merci pour ta candidature.', $3)`, [id, accept, zid]);
  const moderates = async (uid: string) => (await raw(`select 1 from public.zone_moderators where user_id = $1 and zone_id = $2`, [uid, zone])).length === 1;
  const notified = (uid: string, type: string) => raw(`select 1 from public.notifications where user_id = $1 and type = $2`, [uid, type]);

  const inLoix = { commune_code: '17207', commune_name: 'Loix', department_code: '17', latitude: 46.2, longitude: -1.4 };

  beforeAll(async () => {
    db = await freshDatabase();
    zone = (await raw<{ id: string }>(`select id from public.zones where is_default`))[0].id;
    admin = await createUser(db, 'Admin', { is_admin: true, age: 30 });
    anna = await createUser(db, 'Anna', { age: 35, ...inLoix });
    teen = await createUser(db, 'Teen', { age: 16, ...inLoix });
    ageless = await createUser(db, 'Ageless', inLoix);
    nowhere = await createUser(db, 'Nowhere', { age: 35, commune_code: '44109', commune_name: 'Nantes', department_code: '44', latitude: 47.2, longitude: -1.5 });
  }, 120_000);

  beforeEach(async () => {
    await db.exec(`delete from public.moderator_applications; delete from public.zone_moderators; delete from public.notifications; update public.profiles set is_banned = false;`);
  });

  it('an adult applies once for the zone they live in; admins are told', async () => {
    await apply(anna);
    expect(await mine(anna)).toMatchObject({ status: 'pending' });
    expect(await pending(admin)).toMatchObject([{ user_name: 'Anna', zone_name: 'Île de Ré', decisions: 0 }]);
    expect(await notified(admin, 'moderator_application')).toHaveLength(1);
    await expect(apply(anna)).rejects.toThrow(/déjà/);
  });

  it('is refused to minors, to members without an age, suspended members, and empty motivations', async () => {
    await expect(apply(teen)).rejects.toThrow(/18 ans/);
    await expect(apply(ageless)).rejects.toThrow(/18 ans/);
    await expect(apply(anna, 'court')).rejects.toThrow();
    await db.query(`update public.profiles set is_banned = true where user_id = $1`, [anna]);
    await expect(apply(anna)).rejects.toThrow();
    await expect(rows(null, `select public.apply_as_moderator($1)`, [WHY])).rejects.toThrow(/permission denied/);
  });

  it('accepting names the moderator and tells them', async () => {
    await apply(anna);
    const [a] = await pending(admin);
    await answer(admin, a.id, true);
    expect(await moderates(anna)).toBe(true);
    expect(await mine(anna)).toMatchObject({ status: 'accepted', answer: 'Merci pour ta candidature.' });
    expect(await notified(anna, 'moderator_answer')).toHaveLength(1);
    expect(await pending(admin)).toEqual([]);
    await expect(apply(anna)).rejects.toThrow(/déjà/);
  });

  it('declining names nobody; the person can apply again later', async () => {
    await apply(anna);
    await answer(admin, (await pending(admin))[0].id, false);
    expect(await moderates(anna)).toBe(false);
    expect(await mine(anna)).toMatchObject({ status: 'declined' });
    await apply(anna);
    expect(await mine(anna)).toMatchObject({ status: 'pending' });
  });

  it('someone whose commune has no zone can apply, and is accepted once there is one', async () => {
    await apply(nowhere);
    const [a] = await pending(admin);
    expect(a.zone_name).toBeNull();
    await expect(answer(admin, a.id, true)).rejects.toThrow(/zone/);
    await answer(admin, a.id, true, zone);
    expect(await moderates(nowhere)).toBe(true);
  });

  it('can be withdrawn', async () => {
    await apply(anna);
    await rows(anna, `select public.withdraw_moderator_application()`);
    expect(await mine(anna)).toMatchObject({ status: 'withdrawn' });
    expect(await pending(admin)).toEqual([]);
  });

  it('shows admins whether the person was sanctioned', async () => {
    await rows(admin, `select public.moderate_warn($1, 'spam', 'Publicité répétée.')`, [anna]);
    await apply(anna);
    expect(await pending(admin)).toMatchObject([{ decisions: 1 }]);
  });

  it('only admins see and answer applications', async () => {
    await apply(anna);
    const [a] = await pending(admin);
    await expect(pending(anna)).rejects.toThrow(/administrateurs/);
    await expect(answer(anna, a.id, true)).rejects.toThrow(/administrateurs/);
    expect(await rows(nowhere, `select * from public.moderator_applications`)).toEqual([]);
    await expect(rows(anna, `update public.moderator_applications set status = 'accepted'`)).rejects.toThrow(/permission denied/);
  });

  it('a minor can never be named, even directly by an admin', async () => {
    await expect(rows(admin, `insert into public.zone_moderators (zone_id, user_id, created_by) values ($1, $2, $3)`, [zone, teen, admin])).rejects.toThrow(/18 ans/);
  });

  describe('a moderator is never judge of their own case', () => {
    const report = async (by: string, target: string) => {
      const m = (await raw<{ id: string }>(`insert into public.salon_messages (salon, user_id, content) values ('general', $1, 'x') returning id`, [target]))[0].id;
      return (await rows<{ id: string }>(by, `insert into public.reports (reporter_id, target_type, target_id, target_user_id, reason) values ($1, 'salon_message', $2, $3, 'spam') returning id`, [by, m, target]))[0].id;
    };
    const sees = async (uid: string, id: string) => (await rows(uid, `select 1 from public.reports where id = $1`, [id])).length === 1;
    const handle = (uid: string, id: string) => rows(uid, `update public.reports set status = 'dismissed' where id = $1 returning id`, [id]);

    beforeEach(async () => {
      await db.exec(`delete from public.reports; delete from net.http_requests;`);
      await db.query(`insert into public.zone_moderators (zone_id, user_id) values ($1, $2)`, [zone, anna]);
    });

    it('does not see, nor hear about, a report against them', async () => {
      const id = await report(nowhere, anna);
      expect(await sees(anna, id)).toBe(false);
      expect(await handle(anna, id)).toEqual([]);
      const pushed = (await raw<{ body: { receiver_id: string } }>(`select body from net.http_requests`)).map(p => p.body.receiver_id);
      expect(pushed).toContain(admin);
      expect(pushed).not.toContain(anna);
    });

    it('cannot handle a report they sent, only follow it', async () => {
      const id = await report(anna, nowhere);
      expect(await sees(anna, id)).toBe(true);
      expect(await handle(anna, id)).toEqual([]);
    });

    it('still handles the others', async () => {
      const id = await report(nowhere, teen);
      expect(await handle(anna, id)).toHaveLength(1);
    });

    it('an admin cannot close a report against themselves', async () => {
      const id = await report(nowhere, admin);
      await expect(handle(admin, id)).rejects.toThrow(/te concerne/);
    });
  });
});
