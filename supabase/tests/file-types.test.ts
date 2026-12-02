// @vitest-environment node
import { describe, it, expect, beforeAll } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import { freshDatabase } from './db';

// Storage refuses any other kind of file, whatever the app sends.
describe('kinds of files accepted', () => {
  let db: PGlite;
  let buckets: Record<string, { types: string[] | null; limit: number | null }>;

  beforeAll(async () => {
    db = await freshDatabase();
    const { rows } = await db.query<{ id: string; allowed_mime_types: string[] | null; file_size_limit: number | null }>(
      `select id, allowed_mime_types, file_size_limit from storage.buckets`,
    );
    buckets = Object.fromEntries(rows.map(r => [r.id, { types: r.allowed_mime_types, limit: Number(r.file_size_limit) }]));
  }, 120_000);

  it('photos only where photos go', () => {
    for (const id of ['avatars', 'activity-photos', 'feed-photos', 'chat-images']) {
      expect(buckets[id].types, id).toEqual(['image/jpeg', 'image/png', 'image/webp']);
      expect(buckets[id].limit, id).toBe(5 * 1024 * 1024);
    }
  });

  it('voice messages as recorded by phones and computers', () => {
    expect(buckets['chat-audio'].types).toEqual(expect.arrayContaining(['audio/webm', 'audio/mp4', 'audio/webm;codecs=opus']));
    expect(buckets['chat-audio'].types?.every(t => t.startsWith('audio/'))).toBe(true);
    expect(buckets['chat-audio'].limit).toBe(10 * 1024 * 1024);
  });

  it('every bucket says what it accepts', () => {
    expect(Object.entries(buckets).filter(([, b]) => !b.types?.length).map(([id]) => id)).toEqual([]);
  });
});
