import { useEffect } from 'react';
import { usePrerenderHead } from '@/lib/prerender';

export const SITE_URL = 'https://re-seau.fr';

// Pas de librairie dédiée (react-helmet...) : les pages publiques sont rendues
// au build (scripts/prerender.mjs, qui lit ce que ce hook demande), et le
// reste ne concerne que l'onglet du navigateur.

/** Sets one attribute of a <head> element and returns how to undo it. */
function setHead(selector: string, create: () => Element, attribute: string, value: string): () => void {
  const existing = document.head.querySelector(selector);
  const el = existing ?? document.head.appendChild(create());
  const previous = existing?.getAttribute(attribute) ?? null;
  el.setAttribute(attribute, value);
  return () => {
    if (!existing) el.remove();
    else if (previous !== null) el.setAttribute(attribute, previous);
  };
}

function metaElement(attribute: 'name' | 'property', value: string) {
  return () => {
    const el = document.createElement('meta');
    el.setAttribute(attribute, value);
    return el;
  };
}

interface SeoOptions {
  /** Keeps the page out of search engines (nothing to say yet, not found…). */
  noindex?: boolean;
  jsonLd?: unknown[];
}

/**
 * Title and description of a page. `path` adds a canonical link: the site
 * answers on both re-seau.fr and www.re-seau.fr.
 */
export function useSeo(title: string, description: string, path?: string, { noindex = false, jsonLd }: SeoOptions = {}) {
  const head = usePrerenderHead();
  if (head) Object.assign(head, { title, description, path, noindex, jsonLd });

  const structured = jsonLd ? JSON.stringify(jsonLd) : null;

  useEffect(() => {
    const prevTitle = document.title;
    document.title = title;
    const undo = [
      setHead('meta[name="description"]', metaElement('name', 'description'), 'content', description),
      setHead('meta[property="og:title"]', metaElement('property', 'og:title'), 'content', title),
      setHead('meta[property="og:description"]', metaElement('property', 'og:description'), 'content', description),
    ];
    if (path) {
      undo.push(
        setHead('link[rel="canonical"]', () => {
          const el = document.createElement('link');
          el.rel = 'canonical';
          return el;
        }, 'href', SITE_URL + path),
        setHead('meta[property="og:url"]', metaElement('property', 'og:url'), 'content', SITE_URL + path),
      );
    }
    if (noindex) undo.push(setHead('meta[name="robots"]', metaElement('name', 'robots'), 'content', 'noindex'));
    if (structured) {
      // Replaces the block written at build time, if any.
      document.head.querySelectorAll('script[data-page-jsonld]').forEach(el => el.remove());
      const el = document.createElement('script');
      el.type = 'application/ld+json';
      el.dataset.pageJsonld = '';
      el.textContent = structured;
      document.head.appendChild(el);
      undo.push(() => el.remove());
    }

    return () => {
      document.title = prevTitle;
      undo.forEach(f => f());
    };
  }, [title, description, path, noindex, structured]);
}
