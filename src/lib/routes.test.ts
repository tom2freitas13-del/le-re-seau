// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { APP_SEGMENTS, isZonePath } from './routes';

describe('routes', () => {
  it('APP_SEGMENTS matches the pages declared in App.tsx', () => {
    const app = readFileSync(join(process.cwd(), 'src', 'App.tsx'), 'utf8');
    const declared = new Set([...app.matchAll(/path="\/([a-z-]+)/g)].map(m => m[1]));
    expect([...declared].sort()).toEqual([...APP_SEGMENTS].sort());
  });

  it.each([['/ile-de-re', true], ['/ile-de-re/loix', true], ['/', false], ['/chat/123', false], ['/settings', false]])('%s is a zone page: %s', (path, expected) => {
    expect(isZonePath(path)).toBe(expected);
  });
});
