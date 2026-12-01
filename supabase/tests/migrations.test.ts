// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { freshDatabase, migrationFiles } from './db';

describe('migrations', () => {
  // Supabase deploys them on every push to main: a file whose version is not
  // the one recorded in production would be replayed or block the deployment.
  it('are named with the version recorded in production (timestamps after 073)', () => {
    for (const f of migrationFiles()) expect(f).toMatch(/^(0[0-6]\d|07[0-3]|\d{14})_[a-z0-9_]+\.sql$/);
  });

  it('replay cleanly from scratch, in order', async () => {
    const db = await freshDatabase();
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from information_schema.tables where table_schema = 'public'`,
    );
    expect(rows[0].n).toBeGreaterThan(30);
  }, 120_000);
});
