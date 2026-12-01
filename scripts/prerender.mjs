// Renders the public pages to HTML after `vite build` (see src/prerender).
// A rendering error fails the build, so that the previous version stays online.
// If the database cannot be reached, pages are built from what the code knows.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadEnv } from 'vite';

const root = process.cwd();
const dist = join(root, 'dist');
const env = loadEnv('production', root, 'VITE_');

const { publicPages, render, pageHtml, sitemap, FALLBACK } = await import(pathToFileURL(join(root, 'dist-ssr', 'entry.js')).href);

async function rest(path, init) {
  const res = await fetch(`${env.VITE_SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: env.VITE_SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
}

async function loadData() {
  try {
    if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_ANON_KEY) throw new Error('VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY missing');
    const [zones, pois, stats] = await Promise.all([
      rest('rpc/public_zones', { method: 'POST', body: '{}' }),
      rest('points_of_interest?select=id,name,category,description,description_en,zone_id,commune_code,source'),
      rest('site_stats?select=total_members'),
    ]);
    return { zones, pois, members: stats[0]?.total_members };
  } catch (e) {
    console.warn(`[prerender] no live data (${e.message}): using the built-in pages only`);
    return FALLBACK;
  }
}

const template = readFileSync(join(dist, 'index.html'), 'utf8');
const pages = publicPages(await loadData());
for (const page of pages) {
  const { html, head } = render(page);
  // Cloudflare Pages serves /about from about.html, without any redirect.
  const file = join(dist, page.path === '/' ? 'index.html' : `${page.path.slice(1)}.html`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, pageHtml(template, page.path, html, head, page.data));
}
writeFileSync(join(dist, 'sitemap.xml'), sitemap(pages.map(p => p.path)));
rmSync(join(root, 'dist-ssr'), { recursive: true, force: true });
console.log(`[prerender] ${pages.length} pages`);
