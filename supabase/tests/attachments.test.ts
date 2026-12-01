// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';

const HOST = 'https://project.supabase.co/storage/v1/object/public';

// Photos and voice messages are as private as the message they come with.
describe('files', () => {
  let db: PGlite;
  let alice: string;
  let bob: string;
  let carol: string;
  let owner: string;
  let teen: string;

  const rows = async <T = Record<string, unknown>>(uid: string | null, sql: string, params: unknown[] = []) =>
    (await asUser(db, uid, () => db.query<T>(sql, params))).rows;
  const raw = async <T = Record<string, unknown>>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
  const visible = async (uid: string | null, bucket?: string) =>
    (await rows<{ name: string }>(uid, `select name from storage.objects where $1::text is null or bucket_id = $1 order by name`, [bucket ?? null])).map(r => r.name);
  let n = 0;
  const file = async (bucket: string, uid: string, age = '2 days') => {
    const name = `${uid}/${++n}.webm`;
    await db.query(`insert into storage.objects (bucket_id, name, created_at) values ($1, $2, now() - $3::interval)`, [bucket, name, age]);
    return name;
  };
  const url = (bucket: string, name: string) => `${HOST}/${bucket}/${name}`;

  beforeAll(async () => {
    db = await freshDatabase();
    alice = await createUser(db, 'Alice', { age: 30 });
    bob = await createUser(db, 'Bob', { age: 30 });
    carol = await createUser(db, 'Carol', { age: 30 });
    teen = await createUser(db, 'Teen', { age: 16 });
    owner = await createUser(db, 'Owner', { is_admin: true, is_owner: true, age: 30 });
  }, 120_000);

  beforeEach(async () => {
    await db.exec(`delete from public.reports; delete from public.messages; delete from public.chat_groups; delete from public.salon_messages; delete from public.stories; delete from storage.objects; delete from public.moderation_access_log;`);
  });

  it('nobody can list anything without an account, in any bucket', async () => {
    for (const b of ['chat-audio', 'chat-images', 'avatars', 'feed-photos', 'activity-photos']) await file(b, alice);
    expect(await visible(null)).toEqual([]);
  });

  it('members only find their own files', async () => {
    const mine = await file('avatars', bob);
    await file('avatars', alice);
    expect(await visible(bob)).toEqual([mine]);
  });

  it('message files are not served to everyone any more; profile photos still are', async () => {
    const buckets = await raw<{ id: string; public: boolean }>(`select id, public from storage.buckets order by id`);
    expect(Object.fromEntries(buckets.map(b => [b.id, b.public]))).toEqual({
      'activity-photos': true, avatars: true, 'chat-audio': false, 'chat-images': false, 'feed-photos': true,
    });
  });

  it('a private voice message is for the two people of the conversation', async () => {
    const f = await file('chat-audio', alice);
    await db.query(`insert into public.messages (sender_id, receiver_id, content, attachment_url, attachment_type) values ($1, $2, 'vocal', $3, 'audio')`, [alice, bob, url('chat-audio', f)]);
    expect(await visible(alice)).toEqual([f]);
    expect(await visible(bob)).toEqual([f]);
    expect(await visible(carol)).toEqual([]);
    expect(await visible(owner)).toEqual([]);
  });

  it('the owner hears it only to handle a report, like the message itself', async () => {
    const f = await file('chat-audio', alice);
    await db.query(`insert into public.messages (sender_id, receiver_id, content, attachment_url, attachment_type) values ($1, $2, 'vocal', $3, 'audio')`, [alice, bob, url('chat-audio', f)]);
    await rows(bob, `insert into public.reports (reporter_id, target_type, target_id, target_user_id, reason) values ($1, 'profile', $2, $2, 'harcelement')`, [bob, alice]);
    expect(await visible(owner)).toEqual([]);
    await rows(owner, `select public.log_moderation_access('private_conversation', $1, $2)`, [alice, bob]);
    expect(await visible(owner)).toEqual([f]);
  });

  it('a group photo is for the members of the group', async () => {
    const f = await file('chat-images', alice);
    const g = (await rows<{ id: string }>(alice, `insert into public.chat_groups (name, created_by) values ('G', $1) returning id`, [alice]))[0].id;
    await rows(alice, `insert into public.chat_group_members (group_id, user_id) values ($1, $2)`, [g, bob]);
    await rows(alice, `insert into public.chat_group_messages (group_id, sender_id, content, attachment_url, attachment_type) values ($1, $2, 'p', $3, 'image')`, [g, alice, url('chat-images', f)]);
    expect(await visible(bob)).toEqual([f]);
    expect(await visible(carol)).toEqual([]);
  });

  it('salon, forum and story photos are for members; the drinks room stays for adults', async () => {
    const s = await file('chat-images', alice);
    await rows(alice, `insert into public.salon_messages (salon, user_id, content, attachment_url, attachment_type) values ('general', $1, 'p', $2, 'image')`, [alice, url('chat-images', s)]);
    const st = await file('chat-images', alice);
    await rows(alice, `insert into public.stories (user_id, image_url) values ($1, $2)`, [alice, url('chat-images', st)]);
    const fo = await file('chat-images', alice);
    await rows(alice, `insert into public.forum_posts (author_id, content, attachment_url, attachment_type) values ($1, 'x', $2, 'image')`, [alice, url('chat-images', fo)]);
    const ap = await file('chat-images', alice);
    await rows(alice, `insert into public.salon_messages (salon, user_id, content, attachment_url, attachment_type) values ('apero', $1, 'p', $2, 'image')`, [alice, url('chat-images', ap)]);
    expect(await visible(carol)).toEqual([s, st, fo, ap].sort());
    expect(await visible(teen)).toEqual([s, st, fo].sort());
    expect(await visible(null)).toEqual([]);
  });

  it('a file cannot be claimed by someone else to read it', async () => {
    const f = await file('chat-audio', alice);
    await db.query(`insert into public.messages (sender_id, receiver_id, content, attachment_url, attachment_type) values ($1, $2, 'vocal', $3, 'audio')`, [alice, bob, url('chat-audio', f)]);
    // Carol sends herself a message pointing at Alice's file.
    await expect(rows(carol, `insert into public.messages (sender_id, receiver_id, content, attachment_url, attachment_type) values ($1, $2, 'x', $3, 'audio')`, [carol, teen, url('chat-audio', f)])).rejects.toThrow();
    await expect(rows(carol, `insert into public.salon_messages (salon, user_id, content, attachment_url, attachment_type) values ('general', $1, 'x', $2, 'audio')`, [carol, url('chat-audio', f)])).rejects.toThrow(/fichier/);
    await expect(rows(carol, `insert into public.messages (sender_id, receiver_id, content, attachment_url, attachment_type) values ($1, $2, 'x', $3, 'audio')`, [carol, bob, url('chat-audio', f)])).rejects.toThrow(/fichier/);
    await expect(rows(carol, `insert into public.stories (user_id, image_url) values ($1, $2)`, [carol, url('chat-audio', f)])).rejects.toThrow(/fichier/);
    expect(await visible(carol)).toEqual([]);
  });

  it('nobody can point at a file through another spelling of its address', async () => {
    const f = await file('chat-audio', alice);
    for (const bad of [`chat-audio/${f}`, `${HOST}/chat-audio/${f}?download=1`, `https://evil.example/storage/v1/object/public/chat-audio/${f}`]) {
      await expect(rows(carol, `insert into public.salon_messages (salon, user_id, content, attachment_url, attachment_type) values ('general', $1, 'x', $2, 'audio')`, [carol, bad])).rejects.toThrow(/fichier/);
    }
    expect(await visible(carol)).toEqual([]);
  });

  describe('files left behind', () => {
    const orphans = async () => (await raw<{ bucket_id: string; name: string }>(`select * from public.orphan_files(100)`)).map(o => o.name).sort();

    it('are those nothing points at any more, after a day', async () => {
      const kept = await file('chat-audio', alice);
      await db.query(`insert into public.messages (sender_id, receiver_id, content, attachment_url, attachment_type) values ($1, $2, 'v', $3, 'audio')`, [alice, bob, url('chat-audio', kept)]);
      const avatar = await file('avatars', bob);
      await db.query(`update public.profiles set photo_url = $1 where user_id = $2`, [`${url('avatars', avatar)}?t=1`, bob]);
      const feed = await file('feed-photos', bob);
      await db.query(`insert into public.feed_posts (author_id, photo_url) values ($1, $2)`, [bob, url('feed-photos', feed)]);
      const outing = await file('activity-photos', bob);
      await db.query(`insert into public.activities (author_id, title, photo_url) values ($1, 'x', $2)`, [bob, url('activity-photos', outing)]);
      const story = await file('chat-images', bob);
      await db.query(`insert into public.stories (user_id, image_url) values ($1, $2)`, [bob, url('chat-images', story)]);
      const recent = await file('chat-images', bob, '2 hours');
      const gone = [await file('chat-audio', alice), await file('avatars', bob), await file('feed-photos', carol)];
      expect(await orphans()).toEqual(gone.sort());
      expect(recent).toBeTruthy();
      await db.exec(`delete from public.messages`);
      expect(await orphans()).toContain(kept);
      await db.exec(`update public.profiles set photo_url = null; delete from public.feed_posts; delete from public.activities`);
    });

    it('cannot be listed through the API', async () => {
      for (const uid of [null, alice, owner]) await expect(asUser(db, uid, () => db.query(`select * from public.orphan_files(1)`))).rejects.toThrow(/permission denied/);
    });

    it('are removed once a day by the server', async () => {
      const [job] = await raw<{ command: string }>(`select command from cron.job where jobname = 'purge-orphan-files-daily'`);
      expect(job.command).not.toMatch(/Bearer|eyJ/);
      await db.exec(`delete from net.http_requests`);
      await db.exec(job.command);
      const [call] = await raw<{ url: string; headers: Record<string, string> }>(`select url, headers from net.http_requests`);
      expect(call.url).toMatch(/purge-orphan-files$/);
      expect(call.headers['x-webhook-secret']).toBe('test-secret');
    });
  });
});
