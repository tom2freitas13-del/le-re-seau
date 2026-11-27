// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { freshDatabase } from './db';

describe('migrations', () => {
  it('replay cleanly from scratch, in order', async () => {
    const db = await freshDatabase();
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from information_schema.tables where table_schema = 'public'`,
    );
    expect(rows[0].n).toBeGreaterThan(30);
  }, 120_000);
});
