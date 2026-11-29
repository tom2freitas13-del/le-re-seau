// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';

// Fonctions appelées uniquement par pg_cron : personne ne doit pouvoir les
// déclencher via l'API (/rest/v1/rpc/...), sinon n'importe qui pourrait par
// exemple spammer tous les membres de notifications push.
const CRON_ONLY = [
  'send_weekly_digest',
  'send_activity_reminders',
  'send_profile_completion_nudges',
  'expire_old_job_ads',
  'delete_expired_stories',
];

describe('API surface hardening', () => {
  let db: PGlite;
  let member: string;

  beforeAll(async () => {
    db = await freshDatabase();
    member = await createUser(db, 'Member', { city: 'Loix' });
  }, 120_000);

  for (const fn of CRON_ONLY) {
    it(`${fn}() cannot be called by visitors or members`, async () => {
      await expect(asUser(db, null, () => db.query(`select public.${fn}()`))).rejects.toThrow(/permission denied/);
      await expect(asUser(db, member, () => db.query(`select public.${fn}()`))).rejects.toThrow(/permission denied/);
    });
  }

  it('cron-only functions still run for the scheduler (database owner)', async () => {
    for (const fn of CRON_ONLY) await expect(db.query(`select public.${fn}()`)).resolves.toBeDefined();
  });

  it('the list of push recipients of a zone is not exposed through the API', async () => {
    const { rows } = await db.query<{ id: string }>(`select id from public.zones where is_default`);
    await expect(asUser(db, member, () =>
      db.query(`select * from public.zone_push_recipients($1, $2)`, [rows[0].id, member]))).rejects.toThrow(/permission denied/);
  });

  it('no trigger function can be called directly through the API', async () => {
    const { rows } = await db.query<{ fn: string }>(`
      select p.oid::regprocedure::text as fn
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prorettype = 'trigger'::regtype
        and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))`);
    expect(rows.map(r => r.fn)).toEqual([]);
  });

  it('triggers keep firing for members after the revocation', async () => {
    await db.exec(`truncate net.http_requests`);
    const other = await createUser(db, 'Other', { city: 'Loix' });
    await db.query(`insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, 'https://push.test/o', 'k', 'a')`, [other]);
    await asUser(db, member, async () => {
      await db.query(`insert into public.salon_messages (salon, user_id, content) values ('general', $1, 'salut')`, [member]);
      await db.query(`insert into public.activities (author_id, title) values ($1, 'Balade')`, [member]);
    });
    const { rows: pushes } = await db.query(`select 1 from net.http_requests`);
    expect(pushes.length).toBeGreaterThan(0);
    const { rows: points } = await db.query(`select 1 from public.user_points_ledger where user_id = $1 and reason = 'activity_created'`, [member]);
    expect(points).toHaveLength(1);
  });

  it('still holds when migrations are applied in production order (078 before 076)', async () => {
    const prodOrder = (files: string[]) => {
      const hardening = files.find(f => f.startsWith('078_'))!;
      const rest = files.filter(f => f !== hardening);
      rest.splice(rest.findIndex(f => f.startsWith('076_')), 0, hardening);
      return rest;
    };
    const prod = await freshDatabase(prodOrder);
    const { rows } = await prod.query(`
      select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prorettype = 'trigger'::regtype
        and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))`);
    expect(rows).toHaveLength(0);
  }, 120_000);

  it('security-relevant trigger functions pin their search_path', async () => {
    const { rows } = await db.query<{ proname: string; config: string[] | null }>(`
      select proname, proconfig as config from pg_proc
      where proname in ('messages_lock_immutable_fields', 'protect_profile_privileged_columns', 'protect_profile_privileged_columns_on_insert')`);
    expect(rows).toHaveLength(3);
    for (const r of rows) expect(r.config ?? []).toContain('search_path=public');
  });
});
