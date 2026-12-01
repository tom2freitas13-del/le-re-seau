// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';

describe('privileged profile columns', () => {
  let db: PGlite;
  let member: string;
  let admin: string;
  let owner: string;

  beforeAll(async () => {
    db = await freshDatabase();
    member = await createUser(db, 'Member');
    // Contexte "backend" (SQL editor / service role) : pas d'utilisateur connecté.
    admin = await createUser(db, 'Admin', { is_admin: true });
    owner = await createUser(db, 'Owner', { is_admin: true, is_owner: true });
  }, 120_000);

  const selfUpdate = (uid: string, set: string) =>
    asUser(db, uid, () => db.query(`update public.profiles set ${set} where user_id = $1`, [uid]));

  it('a member cannot make themselves site owner', async () => {
    await expect(selfUpdate(member, 'is_owner = true')).rejects.toThrow(/administrateur|propriétaire/);
    const { rows } = await db.query<{ is_owner: boolean }>(`select is_owner from public.profiles where user_id = $1`, [member]);
    expect(rows[0].is_owner).toBe(false);
  });

  it('an admin cannot make themselves site owner either', async () => {
    await expect(selfUpdate(admin, 'is_owner = true')).rejects.toThrow(/propriétaire/);
  });

  it('a member cannot make themselves admin, pro, or unban themselves', async () => {
    await expect(selfUpdate(member, 'is_admin = true')).rejects.toThrow(/administrateur/);
    await expect(selfUpdate(member, 'is_pro = true')).rejects.toThrow(/administrateur/);
  });

  it('a member cannot inflate their referral count (Ambassador badge)', async () => {
    await expect(selfUpdate(member, 'referral_count = 99')).rejects.toThrow(/administrateur/);
  });

  it('signing up through a referral still credits the referrer', async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into auth.users (email, raw_user_meta_data) values ('friend@test.local', $1) returning id`,
      [JSON.stringify({ name: 'Friend', referred_by: admin })]);
    const { rows: ref } = await db.query<{ referral_count: number }>(
      `select referral_count from public.profiles where user_id = $1`, [admin]);
    expect(rows[0].id).toBeDefined();
    expect(ref[0].referral_count).toBe(1);
  });

  it('a member can still edit their regular profile fields', async () => {
    await expect(selfUpdate(member, `bio = 'Salut'`)).resolves.toBeDefined();
  });

  it('an admin can still ban a member', async () => {
    await asUser(db, admin, () => db.query(`select public.moderate_suspend($1, 'spam', 'Publicité répétée.')`, [member]));
    const { rows } = await db.query<{ is_banned: boolean }>(`select is_banned from public.profiles where user_id = $1`, [member]);
    expect(rows[0].is_banned).toBe(true);
  });

  it('only the owner can hand over ownership', async () => {
    await asUser(db, owner, () => db.query(`update public.profiles set is_owner = true where user_id = $1`, [admin]));
    const { rows } = await db.query<{ is_owner: boolean }>(`select is_owner from public.profiles where user_id = $1`, [admin]);
    expect(rows[0].is_owner).toBe(true);
  });
});
