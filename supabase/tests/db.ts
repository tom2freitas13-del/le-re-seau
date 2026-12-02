import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const MIGRATIONS_DIR = join(__dirname, '..', 'migrations');
const STUBS = join(__dirname, 'supabase-stubs.sql');

// Extensions provided by the Supabase platform that PGlite does not ship.
// Their functions are stubbed in supabase-stubs.sql instead.
const PLATFORM_EXTENSIONS = /create extension if not exists (pg_net|pg_cron)[^;]*;/gi;

export function migrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR).filter(f => f.endsWith('.sql')).sort();
}

/**
 * Fresh in-memory Postgres with every migration applied, in order.
 * `order` lets a test replay them in the order they were really applied in
 * production when it differs from the file order.
 */
export async function freshDatabase(order: (files: string[]) => string[] = f => f): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(readFileSync(STUBS, 'utf8'));
  for (const file of order(migrationFiles())) {
    const sql = readFileSync(join(MIGRATIONS_DIR, file), 'utf8').replace(PLATFORM_EXTENSIONS, '');
    try {
      await db.exec(sql);
    } catch (e) {
      throw new Error(`Migration ${file} failed: ${(e as Error).message}`);
    }
  }
  return db;
}

/**
 * Runs `fn` as the given user (anon when null) with RLS applied, then resets to superuser.
 * `aal`: 'aal2' once the session passed the second sign-in step (authenticator app).
 */
export async function asUser<T>(db: PGlite, userId: string | null, fn: () => Promise<T>, aal: 'aal1' | 'aal2' = 'aal1'): Promise<T> {
  const role = userId ? 'authenticated' : 'anon';
  await db.query(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claim.role', $2, false), set_config('request.jwt.claim.aal', $3, false)`, [userId ?? '', role, aal]);
  await db.exec(`set role ${role}`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role`);
    await db.query(`select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.aal', '', false)`);
  }
}

/** Creates an auth user (the signup trigger creates its profile) and returns its id. */
export async function createUser(db: PGlite, name: string, profile: Record<string, unknown> = {}): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
    [`${name.toLowerCase().replace(/\W+/g, '.')}@test.local`, JSON.stringify({ name })],
  );
  const id = rows[0].id;
  const keys = Object.keys(profile);
  if (keys.length) {
    const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(', ');
    await db.query(`update public.profiles set ${sets} where user_id = $1`, [id, ...keys.map(k => profile[k])]);
  }
  return id;
}
