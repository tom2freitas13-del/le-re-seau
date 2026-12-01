// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';

type Listed = { report_id: string; scope: string; reporter_id: string; reported_id: string | null; group_id: string | null; reason: string };

// The privacy policy says private content is only read to handle a report.
// These tests make sure the database enforces it, owner included.
describe('private conversations are only readable to handle a report', () => {
  let db: PGlite;
  let owner: string;
  let admin: string;
  let alice: string;
  let bob: string;
  let carol: string;
  let group: string;
  let groupMsg: string;
  let toAlice: string;

  const one = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0];
  const msg = async (from: string, to: string, content: string) =>
    (await one<{ id: string }>(`insert into public.messages (sender_id, receiver_id, content) values ($1, $2, $3) returning id`, [from, to, content])).id;
  const report = async (reporter: string, type: string, target: string, targetUser: string | null) =>
    (await asUser(db, reporter, () => db.query<{ id: string }>(
      `insert into public.reports (reporter_id, target_type, target_id, target_user_id, reason) values ($1, $2, $3, $4, 'harcelement') returning id`,
      [reporter, type, target, targetUser]))).rows[0].id;
  const close = (id: string) => asUser(db, admin, () => db.query(`update public.reports set status = 'reviewed' where id = $1`, [id]));

  const readPair = async (uid: string, a: string, b: string) => (await asUser(db, uid, () => db.query<{ content: string }>(
    `select content from public.messages where (sender_id = $1 and receiver_id = $2) or (sender_id = $2 and receiver_id = $1) order by created_at, content`, [a, b]))).rows.map(r => r.content);
  const readGroup = async (uid: string) => (await asUser(db, uid, () => db.query<{ content: string }>(
    `select content from public.chat_group_messages where group_id = $1 order by created_at`, [group]))).rows.map(r => r.content);
  const openPair = (uid: string, a: string, b: string) => asUser(db, uid, () =>
    db.query(`select public.log_moderation_access('private_conversation', $1, $2)`, [a, b]));
  const openGroup = (uid: string) => asUser(db, uid, () =>
    db.query(`select public.log_moderation_access('group_conversation', null, null, $1)`, [group]));
  const listed = async (uid: string) => (await asUser(db, uid, () => db.query<Listed>(`select * from public.owner_reported_conversations()`))).rows;
  const logged = async () => (await db.query<{ scope: string; report_id: string | null }>(`select scope, report_id from public.moderation_access_log order by created_at`)).rows;

  beforeAll(async () => {
    db = await freshDatabase();
    owner = await createUser(db, 'Owner', { is_admin: true, is_owner: true });
    admin = await createUser(db, 'Admin', { is_admin: true });
    alice = await createUser(db, 'Alice');
    bob = await createUser(db, 'Bob');
    carol = await createUser(db, 'Carol');
    toAlice = await msg(bob, alice, 'insulte');
    await msg(alice, bob, 'stop');
    await msg(bob, carol, 'autre fil');
    group = (await one<{ id: string }>(`insert into public.chat_groups (name, created_by) values ('Surf', $1) returning id`, [alice])).id;
    await db.query(`insert into public.chat_group_members (group_id, user_id) values ($1, $2), ($1, $3) on conflict do nothing`, [group, alice, bob]);
    groupMsg = (await one<{ id: string }>(`insert into public.chat_group_messages (group_id, sender_id, content) values ($1, $2, 'msg signalé') returning id`, [group, bob])).id;
    await db.query(`insert into public.chat_group_messages (group_id, sender_id, content) values ($1, $2, 'réponse')`, [group, alice]);
  }, 120_000);

  beforeEach(async () => { await db.exec(`delete from public.reports; delete from public.moderation_access_log;`); });

  it('the owner reads nothing without a report', async () => {
    expect(await readPair(owner, alice, bob)).toEqual([]);
    expect(await readGroup(owner)).toEqual([]);
    expect(await listed(owner)).toEqual([]);
    await expect(openPair(owner, alice, bob)).rejects.toThrow(/signalement/);
    await expect(openGroup(owner)).rejects.toThrow(/signalement/);
    expect(await logged()).toEqual([]);
  });

  it.each(['profile', 'message'])('a %s report opens the conversation between reporter and reported, once logged', async type => {
    const id = await report(alice, type, type === 'message' ? toAlice : bob, bob);
    expect(await listed(owner)).toMatchObject([{ report_id: id, scope: 'private_conversation', reporter_id: alice, reported_id: bob, reason: 'harcelement' }]);

    await openPair(owner, bob, alice);
    expect(await readPair(owner, alice, bob)).toEqual(['insulte', 'stop']);
    expect(await logged()).toEqual([{ scope: 'private_conversation', report_id: id }]);
  });

  it('reads nothing while the access is not logged, even with a report', async () => {
    await report(alice, 'profile', bob, bob);
    expect(await readPair(owner, alice, bob)).toEqual([]);
  });

  it('a report never opens the other conversations of the reported member', async () => {
    await report(alice, 'profile', bob, bob);
    await openPair(owner, alice, bob);
    expect(await readPair(owner, bob, carol)).toEqual([]);
    await expect(openPair(owner, bob, carol)).rejects.toThrow(/signalement/);
  });

  it('access ends when the report is handled', async () => {
    const id = await report(alice, 'profile', bob, bob);
    await openPair(owner, alice, bob);
    await close(id);
    expect(await readPair(owner, alice, bob)).toEqual([]);
    expect(await listed(owner)).toEqual([]);
    await expect(openPair(owner, alice, bob)).rejects.toThrow(/signalement/);
  });

  it('each access has to be logged again after an hour', async () => {
    await report(alice, 'profile', bob, bob);
    await openPair(owner, alice, bob);
    await db.exec(`update public.moderation_access_log set created_at = now() - interval '61 minutes'`);
    expect(await readPair(owner, alice, bob)).toEqual([]);
    await openPair(owner, alice, bob);
    expect(await readPair(owner, alice, bob)).toHaveLength(2);
  });

  it('a report on public content opens no private conversation', async () => {
    const post = (await one<{ id: string }>(`insert into public.forum_posts (author_id, content) values ($1, 'x') returning id`, [bob])).id;
    await report(alice, 'forum_post', post, bob);
    await expect(openPair(owner, alice, bob)).rejects.toThrow(/signalement/);
  });

  it('the owner cannot open a conversation by reporting it', async () => {
    await report(owner, 'profile', bob, bob);
    await report(owner, 'group_message', groupMsg, bob);
    await expect(openPair(owner, alice, bob)).rejects.toThrow(/signalement/);
    await expect(openGroup(owner)).rejects.toThrow(/signalement/);
    expect((await listed(owner)).filter(r => r.scope === 'group_conversation')).toEqual([]);
  });

  it('a group message report opens that group, once logged', async () => {
    const id = await report(alice, 'group_message', groupMsg, bob);
    expect(await listed(owner)).toMatchObject([{ report_id: id, scope: 'group_conversation', group_id: group }]);
    // Like every admin: only the reported message until the group is opened.
    expect(await readGroup(owner)).toEqual(['msg signalé']);
    await openGroup(owner);
    expect(await readGroup(owner)).toEqual(['msg signalé', 'réponse']);
    expect(await logged()).toEqual([{ scope: 'group_conversation', report_id: id }]);
    await close(id);
    expect(await readGroup(owner)).toEqual(['msg signalé']);
  });

  it('does not list a reported member the reporter never talked to', async () => {
    await report(carol, 'profile', alice, alice);
    expect(await listed(owner)).toEqual([]);
  });

  it('the owner can remove any message of a conversation they opened', async () => {
    const extra = await msg(bob, alice, 'à supprimer');
    await report(alice, 'profile', bob, bob);
    await openPair(owner, alice, bob);
    await asUser(db, owner, () => db.query(`select public.moderate_remove('message', $1, 'harcelement', 'Insultes répétées.')`, [extra]));
    expect(await readPair(owner, alice, bob)).toEqual(['insulte', 'stop']);
  });

  it('nobody else gains anything: admins only see the reported message, members their own', async () => {
    await report(alice, 'message', toAlice, bob);
    await expect(openPair(admin, alice, bob)).rejects.toThrow(/propriétaire/);
    await expect(listed(admin)).rejects.toThrow(/propriétaire/);
    await expect(listed(alice)).rejects.toThrow(/propriétaire/);
    await expect(asUser(db, null, () => db.query(`select * from public.owner_reported_conversations()`))).rejects.toThrow(/permission denied/);
    expect(await readPair(admin, alice, bob)).toEqual(['insulte']);
    expect(await readPair(carol, alice, bob)).toEqual([]);
    expect(await readPair(alice, alice, bob)).toEqual(['insulte', 'stop']);
  });

  it('members cannot probe who reported whom', async () => {
    await expect(asUser(db, carol, () => db.query(`select public.open_private_report($1, $2)`, [alice, bob]))).rejects.toThrow(/permission denied/);
    await expect(asUser(db, carol, () => db.query(`select public.open_group_report($1)`, [group]))).rejects.toThrow(/permission denied/);
  });

  it('salons are public: no report needed, still logged', async () => {
    await asUser(db, owner, () => db.query(`select public.log_moderation_access('salon', null, null, null, 'general')`));
    expect(await logged()).toEqual([{ scope: 'salon', report_id: null }]);
  });

  it('purges access log entries older than 12 months, as the privacy policy states', async () => {
    await db.query(`insert into public.moderation_access_log (accessed_by, scope, created_at) values
      ($1, 'salon', now() - interval '13 months'), ($1, 'salon', now() - interval '11 months')`, [owner]);
    await db.query(`select public.purge_moderation_access_log()`);
    expect(await logged()).toHaveLength(1);
  });
});
