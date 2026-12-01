import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LANGUAGE_STORAGE_KEY } from '@/lib/i18n';
import { CITY_CONTENT } from '@/lib/cityContent';
import { showLiveApp } from '@/lib/prerender';
import { BuildData, FALLBACK, pageHtml, publicPages, render, sitemap } from './entry';
import { GATE_SCRIPT } from './gate';

vi.mock('@/integrations/supabase/client', async () => ({ supabase: (await import('./supabaseStub')).supabase }));

const TEMPLATE = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
const doc = (html: string) => new DOMParser().parseFromString(html, 'text/html');

const DATA: BuildData = {
  members: 291,
  pois: [{ id: 'p1', zone_id: 'z2', address: 'Place du Bourg, 12000 Rodez', name: 'Cathédrale', category: 'marche', description: 'Grès rose </script><b>x</b>', description_en: null }],
  zones: [
    { ...FALLBACK.zones[0], communes: FALLBACK.zones[0].communes.map(c => ({ ...c, member_count: c.name === 'Loix' ? 12 : 0 })) },
    { id: 'z2', slug: 'rodez', name: 'Rodez', status: 'open', member_count: 60, communes: [
      { code: '12202', name: 'Rodez', department_code: '12', latitude: 44.35, longitude: 2.57, member_count: 0, place_count: 1 },
      { code: '12133', name: 'Vide', department_code: '12', latitude: 44.36, longitude: 2.6, member_count: 0, place_count: 0 },
    ] },
    { id: 'z3', slug: 'lyon', name: 'Lyon', status: 'waitlist', member_count: 300, communes: [
      { code: '69123', name: 'Lyon', department_code: '69', latitude: 45.75, longitude: 4.83, member_count: 300, place_count: 4 },
    ] },
  ],
};
const pages = publicPages(DATA);
const page = (path: string) => pages.find(p => p.path === path)!;
const html = (path: string) => { const { html, head } = render(page(path)); return pageHtml(TEMPLATE, path, html, head, page(path).data); };

describe('which pages are built', () => {
  it('the fixed pages, open zones and communes with something to say; nothing else', () => {
    expect(pages.map(p => p.path)).toEqual([
      '/', '/about', '/community-rules', '/privacy', '/terms', '/legal-notice',
      '/ile-de-re', ...FALLBACK.zones[0].communes.map(c => expect.stringMatching(/^\/ile-de-re\/[a-z-]+$/) && `/ile-de-re/${CITY_CONTENT.find(x => x.name === c.name)!.slug}`),
      '/rodez', '/rodez/rodez',
    ]);
  });

  it('keeps every page already online when the database cannot be reached', () => {
    expect(publicPages(FALLBACK).map(p => p.path)).toEqual(expect.arrayContaining(CITY_CONTENT.map(c => `/ile-de-re/${c.slug}`)));
  });

  it('the sitemap lists them', () => {
    const xml = sitemap(pages.map(p => p.path));
    expect(xml).toContain('<loc>https://re-seau.fr/rodez/rodez</loc>');
    expect(xml).not.toContain('lyon');
    expect(xml.match(/<url>/g)).toHaveLength(pages.length);
  });
});

describe('what a page contains', () => {
  it.each(pages.map(p => p.path))('%s: one title, description, canonical and main heading', path => {
    const d = doc(html(path));
    expect(d.querySelectorAll('title')).toHaveLength(1);
    expect(d.title.length).toBeGreaterThan(10);
    expect(d.querySelectorAll('meta[name="description"]')).toHaveLength(1);
    expect([...d.querySelectorAll('link[rel="canonical"]')].map(l => l.getAttribute('href'))).toEqual([`https://re-seau.fr${path}`]);
    expect(d.querySelector('meta[name="robots"]')).toBeNull();
    expect(d.querySelectorAll('#prerendered h1')).toHaveLength(1);
    expect(d.querySelector('#root')!.childNodes).toHaveLength(0);
    // No text key left untranslated.
    expect(d.querySelector('#prerendered')!.textContent).not.toMatch(/\b(home|cityPage|zonePage|cityVillages|about)\.[a-zA-Z]+/);
  });

  it('titles are unique', () => {
    const titles = pages.map(p => doc(html(p.path)).title);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it('the home page shows the real member count and the question a visitor has', () => {
    const body = doc(html('/')).querySelector('#prerendered')!;
    expect(body.textContent).toContain('291 membres');
    expect(body.textContent).toContain('Est-ce ouvert chez toi ?');
    expect(body.querySelector('img[fetchpriority="high"]')).not.toBeNull();
  });

  it('a commune page shows its text, members, places and neighbours', () => {
    const loix = doc(html('/ile-de-re/loix')).querySelector('#prerendered')!;
    expect(loix.textContent).toContain('12 membres');
    expect([...loix.querySelectorAll('a')].map(a => a.getAttribute('href'))).toEqual(expect.arrayContaining(['/ile-de-re', '/ile-de-re/ars-en-re', '/auth?mode=signup']));
    expect(doc(html('/rodez/rodez')).querySelector('#prerendered')!.textContent).toContain('Cathédrale');
  });

  it('embedded data cannot break out of its script, and describes the place', () => {
    const d = doc(html('/rodez/rodez'));
    expect(JSON.parse(d.getElementById('prerender-data')!.textContent!)['pois:12202'][0].description).toBe('Grès rose </script><b>x</b>');
    const ld = JSON.parse(d.querySelector('script[data-page-jsonld]')!.textContent!);
    expect(ld.map((x: { '@type': string }) => x['@type'])).toEqual(['BreadcrumbList', 'City']);
  });

  it('refuses to write a page that has no title or is kept out of search engines', () => {
    expect(() => pageHtml(TEMPLATE, '/x', '', { path: '/x' }, {})).toThrow(/title/);
    expect(() => pageHtml(TEMPLATE, '/x', '', { title: 't', description: 'd', path: '/x', noindex: true }, {})).toThrow(/prerendered/);
    expect(() => pageHtml('<html></html>', '/x', '', { title: 't', description: 'd', path: '/x' }, {})).toThrow(/no longer contains/);
  });
});

describe('when the browser keeps it', () => {
  const run = (path = location.pathname) => {
    document.body.innerHTML = `<div id="prerendered" data-path="${path}">contenu</div><div id="root"></div>`;
    document.documentElement.className = '';
    new Function(GATE_SCRIPT)();
    return { kept: !!document.getElementById('prerendered'), hidden: document.documentElement.classList.contains('prerendered') };
  };

  beforeEach(() => {
    localStorage.clear();
    window.matchMedia = vi.fn().mockReturnValue({ matches: false });
  });

  it('for a French-speaking visitor on that address', () => {
    expect(run()).toEqual({ kept: true, hidden: true });
    showLiveApp();
    expect(document.getElementById('prerendered')).toBeNull();
    expect(document.documentElement.classList.contains('prerendered')).toBe(false);
  });

  it('never for a signed-in member, an English speaker, or another address', () => {
    localStorage.setItem('sb-abc-auth-token', '{}');
    expect(run()).toEqual({ kept: false, hidden: false });
    localStorage.clear();
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'en');
    expect(run().kept).toBe(false);
    localStorage.clear();
    expect(run('/about').kept).toBe(false);
  });

  it('applies the dark theme right away', () => {
    localStorage.setItem('app-theme', 'dark');
    run();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(readFileSync(join(process.cwd(), 'src', 'lib', 'theme.ts'), 'utf8')).toContain(`THEME_STORAGE_KEY = 'app-theme'`);
  });
});
