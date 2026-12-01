// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';

// The currently deployed frontend only knows `city` (one of the 10 villages)
// and never sends commune_code.
describe('profile updates from the pre-zones frontend (city only)', () => {
  let db: PGlite;
  let member: string;

  const save = (city: string | null) => asUser(db, member, () =>
    db.query(`update public.profiles set city = $2, bio = 'hello' where user_id = $1`, [member, city]));
  const location = async () => (await db.query<{ city: string | null; commune_code: string | null; zone_id: string | null }>(
    `select city, commune_code, zone_id from public.profiles where user_id = $1`, [member])).rows[0];

  beforeAll(async () => {
    db = await freshDatabase();
    member = await createUser(db, 'Legacy');
  }, 120_000);

  it('can pick a village', async () => {
    await save('La Flotte');
    expect(await location()).toMatchObject({ city: 'La Flotte', commune_code: '17161' });
  });

  it('can switch to another village', async () => {
    await save('Loix');
    expect(await location()).toMatchObject({ city: 'Loix', commune_code: '17207' });
  });

  it('can remove the village', async () => {
    await save(null);
    expect(await location()).toEqual({ city: null, commune_code: null, zone_id: null });
  });
});
