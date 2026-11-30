// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase, asUser, createUser } from './db';

// Fonctions appelées uniquement par pg_cron : personne ne doit pouvoir les
// déclencher via l'API (/rest/v1/rpc/...), sinon n'importe qui pourrait par
// exemple spammer tous les membres de notifications push.
const CRON_ONLY = [
  'trigger_engagement_reminder',
  'purge_moderation_access_log',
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

  it('production order (078 before 076, 083 before 080) gives the same functions and policies', async () => {
    const moveBefore = (files: string[], moved: string, target: string) => {
      const file = files.find(f => f.startsWith(moved))!;
      const rest = files.filter(f => f !== file);
      rest.splice(rest.findIndex(f => f.startsWith(target)), 0, file);
      return rest;
    };
    const prod = await freshDatabase(files => moveBefore(moveBefore(files, '078_', '076_'), '083_', '080_'));
    const { rows } = await prod.query(`
      select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.prorettype = 'trigger'::regtype
        and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))`);
    expect(rows).toHaveLength(0);

    const snapshot = async (d: PGlite) => ({
      functions: (await d.query(`
        select p.oid::regprocedure::text as fn, md5(p.prosrc) as body, p.prosecdef,
               has_function_privilege('anon', p.oid, 'execute') as anon, has_function_privilege('authenticated', p.oid, 'execute') as auth
        from pg_proc p where p.pronamespace = 'public'::regnamespace order by 1`)).rows,
      policies: (await d.query(`select tablename, policyname, cmd, qual, with_check from pg_policies where schemaname = 'public' order by 1, 2, 3`)).rows,
    });
    expect(await snapshot(prod)).toEqual(await snapshot(db));
  }, 120_000);

  it('scheduled jobs carry no credentials in their command', async () => {
    const { rows } = await db.query<{ jobname: string; command: string }>(`select jobname, command from cron.job`);
    expect(rows.map(r => r.jobname)).toContain('engagement-reminder-job');
    for (const r of rows) expect(r.command).not.toMatch(/Bearer|eyJ|sb_secret_/);
  });

  it('the engagement reminder runs once a day', async () => {
    const { rows } = await db.query<{ schedule: string }>(`select schedule from cron.job where jobname = 'engagement-reminder-job'`);
    expect(rows.map(r => r.schedule)).toEqual(['0 17 * * *']);
  });

  it('the engagement reminder sends the shared secret, not a key', async () => {
    await db.exec(`truncate net.http_requests`);
    await db.query(`select public.trigger_engagement_reminder()`);
    const { rows } = await db.query<{ url: string; headers: Record<string, string> }>(`select url, headers from net.http_requests`);
    expect(rows).toHaveLength(1);
    expect(rows[0].url).toMatch(/send-engagement-reminder$/);
    expect(rows[0].headers['x-webhook-secret']).toBe('test-secret');
    expect(rows[0].headers.Authorization).toBeUndefined();
  });

  it('security-relevant trigger functions pin their search_path', async () => {
    const { rows } = await db.query<{ proname: string; config: string[] | null }>(`
      select proname, proconfig as config from pg_proc
      where proname in ('messages_lock_immutable_fields', 'protect_profile_privileged_columns', 'protect_profile_privileged_columns_on_insert')`);
    expect(rows).toHaveLength(3);
    for (const r of rows) expect(r.config ?? []).toContain('search_path=public');
  });
});
