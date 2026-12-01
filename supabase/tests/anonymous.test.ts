// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';

// What a visitor without an account may read. Anything new has to be added
// here on purpose.
const PUBLIC = ['points_of_interest', 'site_stats', 'zone_communes', 'zones'];

describe('without an account', () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await freshDatabase();
    const a = await createUser(db, 'A', { age: 30, city: 'Loix' });
    const b = await createUser(db, 'B', { age: 16 });
    const one = async (sql: string, p: unknown[]) => (await db.query<{ id: string }>(sql, p)).rows[0].id;
    await db.query(`insert into public.messages (sender_id, receiver_id, content) values ($1, $2, 'x')`, [b, a]);
    const g = await one(`insert into public.chat_groups (name, created_by) values ('G', $1) returning id`, [a]);
    await db.query(`insert into public.chat_group_messages (group_id, sender_id, content) values ($1, $2, 'x')`, [g, a]);
    await db.query(`insert into public.salon_messages (salon, user_id, content) values ('general', $1, 'x')`, [a]);
    const f = await one(`insert into public.forum_posts (author_id, content) values ($1, 'x') returning id`, [a]);
    await db.query(`insert into public.forum_comments (post_id, author_id, content) values ($1, $2, 'x')`, [f, b]);
    const p = await one(`insert into public.feed_posts (author_id, photo_url) values ($1, 'x') returning id`, [a]);
    await db.query(`insert into public.feed_comments (post_id, author_id, content) values ($1, $2, 'x')`, [p, b]);
    await db.query(`insert into public.stories (user_id, text) values ($1, 'x')`, [a]);
    await db.query(`insert into public.activities (author_id, title) values ($1, 'x')`, [a]);
    await db.query(`insert into public.job_offers (author_id, title) values ($1, 'x')`, [a]);
    await db.query(`insert into public.job_requests (author_id, title) values ($1, 'x')`, [a]);
    await db.query(`insert into public.reports (reporter_id, target_type, target_id, target_user_id, reason) values ($1, 'profile', $2, $2, 'spam')`, [a, b]);
    await db.query(`insert into public.user_reviews (reviewer_id, reviewed_user_id, rating) values ($1, $2, 5)`, [a, b]);
    await db.query(`insert into public.moderation_decisions (user_id, kind, ground, explanation) values ($1, 'warning', 'spam', 'Publicité répétée.')`, [a]);
    await db.query(`insert into public.moderator_applications (user_id, motivation) values ($1, 'Je connais bien la zone et ses habitants.')`, [a]);
  }, 120_000);

  it('only public data can be read, in every table and view', async () => {
    const { rows } = await db.query<{ name: string }>(`select c.relname as name from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'p') order by 1`);
    expect(rows.length).toBeGreaterThan(40);
    const readable: string[] = [];
    let filled = 0;
    for (const { name } of rows) {
      if ((await db.query(`select 1 from public."${name}" limit 1`)).rows.length) filled++;
      const seen = await asUser(db, null, () => db.query(`select 1 from public."${name}" limit 1`)).catch(() => ({ rows: [] }));
      if (seen.rows.length) readable.push(name);
    }
    // The test is worth something only if most tables hold something to leak.
    expect(filled).toBeGreaterThan(20);
    expect(readable).toEqual(PUBLIC);
  });

  it('nothing can be written', async () => {
    const { rows } = await db.query<{ tablename: string; policyname: string }>(
      `select tablename, policyname from pg_policies where schemaname = 'public' and cmd in ('INSERT', 'UPDATE', 'DELETE') and (roles::text like '%anon%' or roles::text = '{public}')`);
    expect(rows).toEqual([]);
  });
});
