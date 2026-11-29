// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';

type Row = { user_a: string; user_b: string; name_a: string; name_b: string; last_content: string; last_at: string; message_count: number };

describe('owner conversation index', () => {
  let db: PGlite;
  let owner: string;
  let admin: string;
  let alice: string;
  let bob: string;
  let carol: string;

  const msg = (from: string, to: string, content: string, at: string) =>
    db.query(`insert into public.messages (sender_id, receiver_id, content, created_at) values ($1, $2, $3, $4)`, [from, to, content, at]);
  const index = (uid: string, search: string | null = null, max = 50, before: string | null = null) =>
    asUser(db, uid, () => db.query<Row>(`select * from public.owner_conversation_index($1, $2, $3)`, [search, max, before])).then(r => r.rows);

  beforeAll(async () => {
    db = await freshDatabase();
    owner = await createUser(db, 'Owner', { is_admin: true, is_owner: true });
    admin = await createUser(db, 'Admin', { is_admin: true });
    alice = await createUser(db, 'Alice');
    bob = await createUser(db, 'Bob');
    carol = await createUser(db, 'Carol_100%');
    await msg(alice, bob, 'salut', '2026-11-01T10:00:00Z');
    await msg(bob, alice, 'ça va ?', '2026-11-01T11:00:00Z');
    await msg(alice, carol, 'hello', '2026-11-02T09:00:00Z');
  }, 120_000);

  it('lists one row per pair, newest first, with the last message and the count', async () => {
    const rows = await index(owner);
    expect(rows.map(r => [r.message_count, r.last_content])).toEqual([[1, 'hello'], [2, 'ça va ?']]);
    const ab = rows[1];
    expect([ab.user_a, ab.user_b].sort()).toEqual([alice, bob].sort());
    expect([ab.name_a, ab.name_b].sort()).toEqual(['Alice', 'Bob']);
  });

  it('searches by participant name, treating % and _ literally', async () => {
    expect((await index(owner, 'bo')).map(r => r.message_count)).toEqual([2]);
    expect((await index(owner, 'carol_100%')).map(r => r.last_content)).toEqual(['hello']);
    // « % » est cherché tel quel : seule Carol (qui en a un dans son nom), pas toutes les conversations.
    expect((await index(owner, '%')).map(r => r.last_content)).toEqual(['hello']);
    expect(await index(owner, 'x%')).toHaveLength(0);
  });

  it('paginates by the date of the last message', async () => {
    const first = await index(owner, null, 1);
    expect(first.map(r => r.last_content)).toEqual(['hello']);
    const next = await index(owner, null, 1, first[0].last_at);
    expect(next.map(r => r.last_content)).toEqual(['ça va ?']);
  });

  it('is reserved to the site owner, not other admins', async () => {
    await expect(index(admin)).rejects.toThrow(/propriétaire/);
    await expect(index(alice)).rejects.toThrow(/propriétaire/);
    await expect(asUser(db, null, () => db.query(`select * from public.owner_conversation_index()`))).rejects.toThrow(/permission denied/);
  });
});
