import { DATA_ELEMENT_ID, HTML_ELEMENT_ID, PrerenderHead } from '@/lib/prerender';
import { SITE_URL } from '@/lib/useSeo';
import { GATE_SCRIPT } from './gate';

const text = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attr = (s: string) => text(s).replace(/"/g, '&quot;');
// Inside <script>: "</script>" in a value must not close the element.
const json = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');

function replaceOnce(html: string, pattern: RegExp, replacement: string): string {
  if (!pattern.test(html)) throw new Error(`index.html no longer contains ${pattern}`);
  return html.replace(pattern, () => replacement);
}

/** The built index.html, filled with a page. */
export function pageHtml(template: string, path: string, body: string, head: PrerenderHead, data: Record<string, unknown>): string {
  const { title, description, jsonLd } = head;
  if (!title || !description || head.path !== path) throw new Error(`${path}: useSeo must give a title, a description and this path (got ${head.path})`);
  if (head.noindex) throw new Error(`${path}: a page kept out of search engines must not be prerendered`);

  let html = template;
  html = replaceOnce(html, /<title>[^<]*<\/title>/, `<title>${text(title)}</title>`);
  html = replaceOnce(html, /<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${attr(description)}" />`);
  html = replaceOnce(html, /<meta property="og:title" content="[^"]*"\s*\/?>/, `<meta property="og:title" content="${attr(title)}" />`);
  html = replaceOnce(html, /<meta property="og:description" content="[^"]*"\s*\/?>/, `<meta property="og:description" content="${attr(description)}" />`);
  html = replaceOnce(html, /<\/head>/, [
    `<link rel="canonical" href="${SITE_URL}${path}" />`,
    `<meta property="og:url" content="${SITE_URL}${path}" />`,
    ...(jsonLd ? [`<script type="application/ld+json" data-page-jsonld>${json(jsonLd)}</script>`] : []),
    '</head>',
  ].join('\n    '));
  return replaceOnce(html, /<div id="root"><\/div>/, [
    `<div id="${HTML_ELEMENT_ID}" data-path="${attr(path)}">${body}</div>`,
    `<script>${GATE_SCRIPT}</script>`,
    `<script type="application/json" id="${DATA_ELEMENT_ID}">${json(data)}</script>`,
    '<div id="root"></div>',
  ].join('\n    '));
}

export function sitemap(paths: string[]): string {
  const urls = paths.map(p => `  <url><loc>${SITE_URL}${attr(p)}</loc></url>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}
