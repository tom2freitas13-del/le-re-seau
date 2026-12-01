// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { freshDatabase, asUser, createUser } from './db';

type Row = { age: number | null; instagram: string | null; linkedin: string | null; interests: string[] | null };

const profileOf = async (db: PGlite, uid: string) =>
  (await db.query<Row>(`select age, instagram, linkedin, interests from public.profiles where user_id = $1`, [uid])).rows[0];
const save = (db: PGlite, uid: string, set: string, as = uid) =>
  asUser(db, as, () => db.query(`update public.profiles set ${set} where user_id = $1`, [uid]));
const SOCIALS = `instagram = 'insta', linkedin = 'li', interests = array['plage','apéro']`;

describe('what a minor profile shows', () => {
  let db: PGlite;
  beforeAll(async () => { db = await freshDatabase(); }, 120_000);

  it('never keeps social networks nor the drinks interest', async () => {
    const teen = await createUser(db, 'Teen', { age: 16 });
    await save(db, teen, SOCIALS);
    expect(await profileOf(db, teen)).toEqual({ age: 16, instagram: null, linkedin: null, interests: ['plage'] });
  });

  it('is cleaned when the age is declared after the rest', async () => {
    const teen = await createUser(db, 'Late');
    await save(db, teen, SOCIALS);
    await save(db, teen, 'age = 17');
    expect(await profileOf(db, teen)).toMatchObject({ instagram: null, linkedin: null, interests: ['plage'] });
  });

  it('leaves adults alone, and can be filled in again at 18', async () => {
    const adult = await createUser(db, 'Grown', { age: 18 });
    await save(db, adult, SOCIALS);
    expect(await profileOf(db, adult)).toMatchObject({ instagram: 'insta', linkedin: 'li', interests: ['plage', 'apéro'] });
    const teen = await createUser(db, 'Almost', { age: 17 });
    await save(db, teen, 'age = 18');
    await save(db, teen, SOCIALS);
    expect(await profileOf(db, teen)).toMatchObject({ age: 18, instagram: 'insta' });
  });

  it('cleans the profiles that exist when the migration is applied', async () => {
    const file = '20261201081801_minor_protection.sql';
    const old = await freshDatabase(files => files.filter(f => f < file));
    const teen = await createUser(old, 'Teen', { age: 16, instagram: 'insta', interests: ['plage', 'apéro'], name: 'Teen', bio: 'b', photo_url: 'p', status: 'resident', availability: 'summer', city: 'Loix' });
    const adult = await createUser(old, 'Adult', { age: 30, instagram: 'grown', interests: ['apéro'] });
    const points = async () => (await old.query(`select 1 from public.user_points_ledger`)).rows.length;
    const before = await points();
    await old.exec(readFileSync(join(__dirname, '..', 'migrations', file), 'utf8'));
    expect(await profileOf(old, teen)).toMatchObject({ instagram: null, interests: ['plage'] });
    expect(await profileOf(old, adult)).toMatchObject({ instagram: 'grown', interests: ['apéro'] });
    expect(await points()).toBe(before);
  }, 120_000);
});

describe('declared age', () => {
  let db: PGlite;
  beforeAll(async () => { db = await freshDatabase(); }, 120_000);

  it('is free the first time', async () => {
    const u = await createUser(db, 'First');
    await save(db, u, 'age = 16');
    expect((await profileOf(db, u)).age).toBe(16);
  });

  it.each(['age = 16', 'age = null'])('an adult cannot pass for a minor (%s)', async set => {
    const adult = await createUser(db, `Adult${set.length}`, { age: 30 });
    await expect(save(db, adult, set)).rejects.toMatchObject({ code: 'AG001' });
    expect((await profileOf(db, adult)).age).toBe(30);
  });

  it.each(['age = 18', 'age = 40', 'age = null'])('a 16-year-old cannot pass for an adult (%s)', async set => {
    const teen = await createUser(db, `Teen${set}`, { age: 16 });
    await expect(save(db, teen, set)).rejects.toMatchObject({ code: 'AG001' });
  });

  it('a minor gets one year older at a time, at most once in eleven months', async () => {
    const teen = await createUser(db, 'Birthday', { age: 16 });
    await save(db, teen, 'age = 17');
    await expect(save(db, teen, 'age = 18')).rejects.toMatchObject({ code: 'AG001' });
    await db.query(`update public.profiles set age_changed_at = now() - interval '11 months 1 day' where user_id = $1`, [teen]);
    await save(db, teen, 'age = 18');
    expect((await profileOf(db, teen)).age).toBe(18);
  });

  it('the date of the last change cannot be edited to get around it', async () => {
    const teen = await createUser(db, 'Cheat', { age: 16 });
    await save(db, teen, 'age = 17');
    await save(db, teen, `age_changed_at = now() - interval '2 years'`);
    await expect(save(db, teen, 'age = 18')).rejects.toMatchObject({ code: 'AG001' });
  });

  it('adults correct their age freely, and an admin can fix any mistake', async () => {
    const adult = await createUser(db, 'Typo', { age: 91 });
    await save(db, adult, 'age = 19');
    const admin = await createUser(db, 'Admin', { is_admin: true });
    await save(db, adult, 'age = 16', admin);
    expect((await profileOf(db, adult)).age).toBe(16);
  });

  it('saving the profile without touching the age still works', async () => {
    const teen = await createUser(db, 'Same', { age: 16 });
    await save(db, teen, `age = 16, bio = 'hello'`);
    expect((await profileOf(db, teen)).age).toBe(16);
  });
});

describe('who can write to a minor', () => {
  let db: PGlite;
  let n = 0;
  const person = (age: number | null) => createUser(db, `P${++n}`, age === null ? {} : { age });
  const write = (from: string, to: string) => asUser(db, from, () =>
    db.query(`insert into public.messages (sender_id, receiver_id, content) values ($1, $2, 'coucou')`, [from, to]));
  const canMessage = async (from: string, to: string) =>
    (await asUser(db, from, () => db.query<{ ok: boolean }>(`select public.can_message($1) as ok`, [to]))).rows[0].ok;

  beforeAll(async () => { db = await freshDatabase(); }, 120_000);

  it.each([
    [35, 16, false], [20, 16, false], [19, 16, true], [18, 15, true], [null, 16, false],
    [16, 35, true], [15, 17, true], [16, null, true], [40, 25, true], [40, null, true], [null, 30, true],
  ])('age %s can write first to age %s: %s', async (from, to, allowed) => {
    const a = await person(from);
    const b = await person(to);
    expect(await canMessage(a, b)).toBe(allowed);
    if (allowed) await write(a, b);
    else await expect(write(a, b)).rejects.toThrow(/row-level security/);
  });

  it('an adult can answer once the minor has written', async () => {
    const adult = await person(40);
    const teen = await person(16);
    await write(teen, adult);
    expect(await canMessage(adult, teen)).toBe(true);
    await write(adult, teen);
  });

  it('a minor writing to one adult opens nothing to another', async () => {
    const adult = await person(40);
    const other = await person(41);
    const teen = await person(16);
    await write(teen, adult);
    await expect(write(other, teen)).rejects.toThrow(/row-level security/);
  });

  it('creating a group is no way around: the minor is not added, the others are', async () => {
    const adult = await person(40);
    const friend = await person(38);
    const teen = await person(16);
    const group = (await asUser(db, adult, () => db.query<{ id: string }>(
      `insert into public.chat_groups (name, created_by) values ('G', $1) returning id`, [adult]))).rows[0].id;
    const { rows } = await asUser(db, adult, () => db.query<{ user_id: string }>(
      `insert into public.chat_group_members (group_id, user_id) values ($1, $2), ($1, $3) returning user_id`, [group, teen, friend]));
    expect(rows.map(r => r.user_id)).toEqual([friend]);
    const members = async () => (await db.query<{ user_id: string }>(`select user_id from public.chat_group_members where group_id = $1`, [group])).rows.map(r => r.user_id);
    expect(await members()).not.toContain(teen);

    // Once the minor has written to the creator, they can be invited.
    await write(teen, adult);
    await asUser(db, adult, () => db.query(`insert into public.chat_group_members (group_id, user_id) values ($1, $2)`, [group, teen]));
    expect(await members()).toContain(teen);
  });

  it('minors still get the group of an activity they join', async () => {
    const adult = await person(40);
    const teen = await person(16);
    const activity = (await asUser(db, adult, () => db.query<{ id: string }>(
      `insert into public.activities (author_id, title) values ($1, 'Balade') returning id`, [adult]))).rows[0].id;
    await asUser(db, teen, () => db.query(`insert into public.activity_participants (activity_id, user_id) values ($1, $2)`, [activity, teen]));
    const { rows } = await db.query(`select 1 from public.chat_group_members where user_id = $1`, [teen]);
    expect(rows).toHaveLength(1);
  });

  it('is not callable without an account', async () => {
    const teen = await person(16);
    await expect(asUser(db, null, () => db.query(`select public.can_message($1)`, [teen]))).rejects.toThrow(/permission denied/);
  });
});
