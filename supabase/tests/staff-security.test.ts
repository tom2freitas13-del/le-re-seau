// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';

// Staff powers need the second sign-in step once an authenticator app is set
// up: a stolen password alone is no longer enough.
describe('second sign-in step for staff', () => {
  let db: PGlite;
  let admin: string;
  let owner: string;
  let mod: string;
  let member: string;
  let zone: string;

  const as = async <T = Record<string, unknown>>(uid: string, aal: 'aal1' | 'aal2', sql: string, params: unknown[] = []) =>
    (await asUser(db, uid, () => db.query<T>(sql, params), aal)).rows;
  const can = async (uid: string, aal: 'aal1' | 'aal2', fn: string) =>
    (await as<{ ok: boolean }>(uid, aal, `select ${fn} as ok`))[0].ok;
  const setUpApp = (uid: string, status = 'verified') =>
    db.query(`insert into auth.mfa_factors (user_id, status) values ($1, $2)`, [uid, status]);
  const activity = async () =>
    (await as<{ id: string }>(member, 'aal1', `insert into public.activities (title, author_id) values ('Balade', $1) returning id`, [member]))[0].id;

  beforeAll(async () => {
    db = await freshDatabase();
    admin = await createUser(db, 'Admin', { is_admin: true, age: 30 });
    owner = await createUser(db, 'Owner', { is_admin: true, is_owner: true, age: 30 });
    mod = await createUser(db, 'Mod', { age: 30 });
    member = await createUser(db, 'Member', { age: 30 });
    zone = (await db.query<{ id: string }>(`select id from public.zones where is_default`)).rows[0].id;
    await db.query(`insert into public.zone_moderators (zone_id, user_id, created_by) values ($1, $2, $3)`, [zone, mod, admin]);
  }, 120_000);

  beforeEach(async () => {
    await db.exec(`delete from auth.mfa_factors; delete from public.reports; delete from public.activities;`);
  });

  it('changes nothing for staff without an authenticator app', async () => {
    expect(await can(admin, 'aal1', `public.is_admin_user(auth.uid())`)).toBe(true);
    expect(await can(owner, 'aal1', `public.is_site_owner(auth.uid())`)).toBe(true);
    expect(await can(mod, 'aal1', `public.is_zone_moderator(auth.uid(), '${zone}')`)).toBe(true);
  });

  it('once an app is set up, a session without the second step has no powers', async () => {
    for (const uid of [admin, owner, mod]) await setUpApp(uid);
    expect(await can(admin, 'aal1', `public.is_admin_user(auth.uid())`)).toBe(false);
    expect(await can(owner, 'aal1', `public.is_site_owner(auth.uid())`)).toBe(false);
    expect(await can(mod, 'aal1', `public.is_zone_moderator(auth.uid(), '${zone}')`)).toBe(false);
    expect(await can(admin, 'aal2', `public.is_admin_user(auth.uid())`)).toBe(true);
    expect(await can(owner, 'aal2', `public.is_site_owner(auth.uid())`)).toBe(true);
    expect(await can(mod, 'aal2', `public.is_zone_moderator(auth.uid(), '${zone}')`)).toBe(true);
  });

  it('an app whose setup was not finished does not count', async () => {
    await setUpApp(admin, 'unverified');
    expect(await can(admin, 'aal1', `public.is_admin_user(auth.uid())`)).toBe(true);
  });

  it('what someone else is does not depend on the session of the one asking', async () => {
    await setUpApp(admin);
    expect(await can(member, 'aal1', `public.is_admin_user('${admin}')`)).toBe(true);
  });

  it('applies to the rules that used to read the admin flag directly', async () => {
    await setUpApp(admin);
    await as(member, 'aal1', `insert into public.reports (reporter_id, target_type, target_id, target_user_id, reason) values ($1, 'profile', $2, $2, 'spam')`, [member, mod]);
    expect(await as(admin, 'aal1', `select id from public.reports`)).toHaveLength(0);
    expect(await as(admin, 'aal2', `select id from public.reports`)).toHaveLength(1);

    const id = await activity();
    await as(admin, 'aal1', `delete from public.activities where id = $1`, [id]);
    expect((await db.query(`select 1 from public.activities where id = $1`, [id])).rows).toHaveLength(1);
  });

  it('leaves no table checking the admin flag by itself', async () => {
    const { rows } = await db.query<{ name: string }>(
      `select tablename || ': ' || policyname as name from pg_policies
        where coalesce(qual, '') || coalesce(with_check, '') ~ 'is_admin = true|is_owner = true'`,
    );
    expect(rows.map(r => r.name)).toEqual([]);
  });
});
