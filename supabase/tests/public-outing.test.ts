// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';

type Outing = {
  title: string; category: string; activity_date: string | null; activity_time: string | null; min_age: number | null;
  zone_name: string; zone_slug: string; participant_count: number; max_participants: number | null;
};

// A shared outing link shows a preview to someone without an account:
// what and when, never who, nor where exactly.
describe('outing preview for visitors', () => {
  let db: PGlite;
  let adult: string;
  let teen: string;
  let friend: string;

  const preview = async (id: string, uid: string | null = null) =>
    (await asUser(db, uid, () => db.query<Outing>(`select * from public.public_outing($1)`, [id]))).rows;
  const outing = async (author: string, days = 3, extra: Record<string, unknown> = {}) => {
    const cols = ['author_id', 'title', 'description', 'location', 'category', 'activity_date', 'activity_time', 'max_participants', ...Object.keys(extra)];
    const values = [author, 'Balade à vélo', 'On se retrouve chez moi, 12 rue des Lilas', 'Port de Saint-Martin', 'velo', `${days} days`, '10h', 8, ...Object.values(extra)];
    const placeholders = cols.map((c, i) => (c === 'activity_date' ? `current_date + $${i + 1}::interval` : `$${i + 1}`));
    const { rows } = await db.query<{ id: string }>(`insert into public.activities (${cols.join(', ')}) values (${placeholders.join(', ')}) returning id`, values);
    return rows[0].id;
  };

  beforeAll(async () => {
    db = await freshDatabase();
    adult = await createUser(db, 'Adult', { age: 30 });
    teen = await createUser(db, 'Teen', { age: 16 });
    friend = await createUser(db, 'Friend', { age: 31 });
  }, 120_000);

  it('shows what and when to anyone with the link', async () => {
    const id = await outing(adult);
    await db.query(`insert into public.activity_participants (activity_id, user_id) values ($1, $2), ($1, $3)`, [id, adult, friend]);
    const [shown] = await preview(id);
    expect(shown).toMatchObject({ title: 'Balade à vélo', category: 'velo', activity_time: '10h', zone_name: 'Île de Ré', zone_slug: 'ile-de-re', participant_count: 2, max_participants: 8 });
    expect(Object.keys(shown).sort()).toEqual(['activity_date', 'activity_time', 'category', 'max_participants', 'min_age', 'participant_count', 'title', 'zone_name', 'zone_slug']);
    expect(JSON.stringify(shown)).not.toMatch(/Lilas|Port de Saint-Martin|Adult/);
  });

  it('never shows an outing organised by a minor', async () => {
    expect(await preview(await outing(teen))).toEqual([]);
  });

  it('hides past outings, those of banned members, and unknown ones', async () => {
    expect(await preview(await outing(adult, -2))).toEqual([]);
    const banned = await createUser(db, 'Banned', { age: 40 });
    const id = await outing(banned);
    await db.exec(`update public.profiles set is_banned = true where name = 'Banned'`);
    expect(await preview(id)).toEqual([]);
    expect(await preview('00000000-0000-0000-0000-000000000000')).toEqual([]);
  });

  it('is the only way in: the outings themselves stay closed to visitors', async () => {
    await outing(adult);
    const { rows } = await asUser(db, null, () => db.query(`select id from public.activities`));
    expect(rows).toEqual([]);
  });
});
