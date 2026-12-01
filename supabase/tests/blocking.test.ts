// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';

describe('private messages respect blocking', () => {
  let db: PGlite;
  let alice: string;
  let bob: string;

  beforeAll(async () => {
    db = await freshDatabase();
    alice = await createUser(db, 'Alice');
    bob = await createUser(db, 'Bob');
    // Alice blocks Bob.
    await asUser(db, alice, () =>
      db.query(`insert into public.blocked_users (blocker_id, blocked_id) values ($1, $2)`, [alice, bob]));
  }, 120_000);

  const send = (from: string, to: string) =>
    asUser(db, from, () =>
      db.query(`insert into public.messages (sender_id, receiver_id, content) values ($1, $2, 'hi')`, [from, to]));

  it('the blocked person cannot message the person who blocked them', async () => {
    await expect(send(bob, alice)).rejects.toThrow(/row-level security/);
  });

  it('the blocker cannot message the person they blocked either', async () => {
    await expect(send(alice, bob)).rejects.toThrow(/row-level security/);
  });

  it('unrelated people can still message each other', async () => {
    const carol = await createUser(db, 'Carol');
    await expect(send(carol, alice)).resolves.toBeDefined();
  });

  it('a user only sees the blocks they created', async () => {
    const { rows } = await asUser(db, bob, () => db.query(`select * from public.blocked_users`));
    expect(rows).toHaveLength(0);
  });
});
