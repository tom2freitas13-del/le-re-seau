// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';

describe('groups are by invitation', () => {
  let db: PGlite;
  let creator: string;
  let friend: string;
  let outsider: string;
  let group: string;

  const rows = async <T = Record<string, unknown>>(uid: string, sql: string, params: unknown[] = []) =>
    (await asUser(db, uid, () => db.query<T>(sql, params))).rows;
  const newGroup = async (uid: string, name = 'Surf') =>
    (await rows<{ id: string }>(uid, `insert into public.chat_groups (name, created_by) values ($1, $2) returning id`, [name, uid]))[0].id;
  const add = (by: string, gid: string, uid: string) =>
    rows<{ user_id: string }>(by, `insert into public.chat_group_members (group_id, user_id) values ($1, $2) returning user_id`, [gid, uid]);
  const say = (uid: string, gid: string) =>
    rows(uid, `insert into public.chat_group_messages (group_id, sender_id, content) values ($1, $2, 'secret')`, [gid, uid]);
  const read = (uid: string, gid: string) => rows(uid, `select 1 from public.chat_group_messages where group_id = $1`, [gid]);
  const members = async (gid: string) =>
    (await db.query<{ user_id: string }>(`select user_id from public.chat_group_members where group_id = $1`, [gid])).rows.map(r => r.user_id);

  beforeAll(async () => {
    db = await freshDatabase();
    creator = await createUser(db, 'Creator', { age: 30 });
    friend = await createUser(db, 'Friend', { age: 30 });
    outsider = await createUser(db, 'Outsider', { age: 30 });
    group = await newGroup(creator);
    await add(creator, group, friend);
    await say(creator, group);
  }, 120_000);

  it('the creator and the people added take part', async () => {
    expect((await members(group)).sort()).toEqual([creator, friend].sort());
    expect(await read(friend, group)).toHaveLength(1);
    await say(friend, group);
  });

  it('nobody can let themselves in, nor read or write from outside', async () => {
    await expect(add(outsider, group, outsider)).rejects.toThrow(/row-level security/);
    expect(await read(outsider, group)).toEqual([]);
    await expect(say(outsider, group)).rejects.toThrow(/row-level security/);
  });

  it('a simple member cannot add people', async () => {
    await expect(add(friend, group, outsider)).rejects.toThrow(/row-level security/);
  });

  it('the group and its members are only visible from inside', async () => {
    expect(await rows(outsider, `select 1 from public.chat_groups where id = $1`, [group])).toEqual([]);
    expect(await rows(outsider, `select 1 from public.chat_group_members where group_id = $1`, [group])).toEqual([]);
    expect(await rows(friend, `select 1 from public.chat_groups where id = $1`, [group])).toHaveLength(1);
    expect(await rows(friend, `select 1 from public.chat_group_members where group_id = $1`, [group])).toHaveLength(2);
  });

  it('leaving ends the access, and the creator can add the person back', async () => {
    const g = await newGroup(creator, 'Leave');
    await add(creator, g, friend);
    await rows(friend, `delete from public.chat_group_members where group_id = $1 and user_id = $2`, [g, friend]);
    await say(creator, g);
    expect(await read(friend, g)).toEqual([]);
    await add(creator, g, friend);
    expect(await members(g)).toContain(friend);
  });

  it('a creator who left their group can still see it and manage it, not its messages', async () => {
    const g = await newGroup(creator, 'Left');
    await add(creator, g, friend);
    await rows(creator, `delete from public.chat_group_members where group_id = $1 and user_id = $2`, [g, creator]);
    expect(await rows(creator, `select 1 from public.chat_groups where id = $1`, [g])).toHaveLength(1);
    await say(friend, g);
    expect(await read(creator, g)).toEqual([]);
  });

  it('someone who blocked the creator is not added, the others are', async () => {
    const g = await newGroup(creator, 'Block');
    await rows(outsider, `insert into public.blocked_users (blocker_id, blocked_id) values ($1, $2)`, [outsider, creator]);
    expect(await add(creator, g, outsider)).toEqual([]);
    expect(await add(creator, g, friend)).toHaveLength(1);
    expect(await members(g)).not.toContain(outsider);
  });

  describe('activity groups', () => {
    const activity = async (minAge: number | null = null) => {
      const id = (await rows<{ id: string }>(creator, `insert into public.activities (author_id, title, min_age) values ($1, 'Balade', $2) returning id`, [creator, minAge]))[0].id;
      const gid = (await db.query<{ group_id: string }>(`select group_id from public.activities where id = $1`, [id])).rows[0].group_id;
      return { id, gid };
    };

    it('joining the activity gives access, leaving it removes it', async () => {
      const { id, gid } = await activity();
      await rows(friend, `insert into public.activity_participants (activity_id, user_id) values ($1, $2)`, [id, friend]);
      expect(await members(gid)).toContain(friend);
      expect((await read(friend, gid)).length).toBeGreaterThan(0);
      await rows(friend, `delete from public.activity_participants where activity_id = $1 and user_id = $2`, [id, friend]);
      expect(await members(gid)).not.toContain(friend);
    });

    it('the minimum age of the activity cannot be skipped by entering the group directly', async () => {
      const teen = await createUser(db, 'Teen', { age: 16 });
      const { gid } = await activity(18);
      await expect(add(teen, gid, teen)).rejects.toThrow(/row-level security/);
    });
  });
});
