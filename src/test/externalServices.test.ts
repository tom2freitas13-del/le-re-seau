// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import fr from '@/locales/fr.json';
import en from '@/locales/en.json';

// Hosts the browser contacts by itself -> how the privacy policy names them.
const CALLED: Record<string, string> = {
  'geo.api.gouv.fr': 'geo.api.gouv.fr',
  'data.geopf.fr': 'data.geopf.fr',
  'api.open-meteo.com': 'Open-Meteo',
  '{s}.tile.openstreetmap.org': 'OpenStreetMap',
};
// Only reached when someone follows a link, or mere identifiers.
const LINKS = ['instagram.com', 'www.instagram.com', 'linkedin.com', 'wa.me', 'www.cnil.fr', 'www.openstreetmap.org', 'www.google.com', 're-seau.fr', 'schema.org'];

const ROOT = process.cwd();
const sources = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(e => {
  const path = join(dir, e.name);
  if (e.isDirectory()) return e.name === 'test' ? [] : sources(path);
  return /\.(tsx?|css)$/.test(e.name) && !/\.test\./.test(e.name) ? [path] : [];
});
const hosts = new Set([join(ROOT, 'index.html'), ...sources(join(ROOT, 'src'))]
  .flatMap(f => [...readFileSync(f, 'utf8').matchAll(/https:\/\/([a-zA-Z0-9.{}-]+)/g)].map(m => m[1])));

describe('external services', () => {
  it('the browser only contacts known hosts (list new ones in the privacy policy)', () => {
    const unknown = [...hosts].filter(h => !(h in CALLED) && !LINKS.includes(h));
    expect(unknown).toEqual([]);
  });

  it.each([['fr', fr], ['en', en]])('the privacy policy (%s) lists every service actually contacted, and only those', (_lang, locale) => {
    const items: string[] = locale.privacy.servicesItems;
    for (const name of Object.values(CALLED)) expect(items.some(i => i.includes(name))).toBe(true);
    // + Google sign-in, which goes through Supabase rather than a URL in the code,
    // + Sentry, whose address comes from VITE_SENTRY_DSN.
    expect(items.some(i => i.includes('Sentry'))).toBe(true);
    expect(items).toHaveLength(Object.keys(CALLED).length + 2);
  });
});
