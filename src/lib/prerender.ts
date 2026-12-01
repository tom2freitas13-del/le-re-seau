import { createContext, useContext, useState } from 'react';

// Public pages are rendered to HTML at build time (scripts/prerender.mjs), so
// that search engines, link previews and slow phones get their content without
// waiting for the app. The browser shows that HTML first, then replaces it with
// the live page once it is ready (see PrerenderSwap).

export const DATA_ELEMENT_ID = 'prerender-data';
export const HTML_ELEMENT_ID = 'prerendered';
const VISIBLE_CLASS = 'prerendered';

export interface PrerenderHead {
  title?: string;
  description?: string;
  path?: string;
  noindex?: boolean;
  jsonLd?: unknown[];
}

interface PrerenderState {
  data: Record<string, unknown>;
  /** Only during the build: collects what the page wants in <head>. */
  head?: PrerenderHead;
}

function embeddedData(): Record<string, unknown> {
  if (typeof document === 'undefined') return {};
  try {
    return JSON.parse(document.getElementById(DATA_ELEMENT_ID)?.textContent ?? '{}');
  } catch {
    return {};
  }
}

export const PrerenderContext = createContext<PrerenderState>({ data: embeddedData() });

/** Data fetched at build time for this page, to start from. */
export function usePrerendered<T>(key: string): T | undefined {
  const { data } = useContext(PrerenderContext);
  return useState(() => data[key] as T | undefined)[0];
}

export function usePrerenderHead(): PrerenderHead | undefined {
  return useContext(PrerenderContext).head;
}

/** Replaces the build-time HTML with the live app. Safe to call more than once. */
export function showLiveApp(): void {
  document.getElementById(HTML_ELEMENT_ID)?.remove();
  document.documentElement.classList.remove(VISIBLE_CLASS);
}
