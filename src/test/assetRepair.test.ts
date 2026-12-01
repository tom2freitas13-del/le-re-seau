import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// During a deployment a file of the new version can briefly be answered with
// the home page, which browsers then keep for a year: the app stays broken
// whatever the reloads. The script in index.html fetches them again.
const HTML = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
const SCRIPT = /<script id="asset-repair">([\s\S]*?)<\/script>/.exec(HTML)?.[1] ?? '';
const asset = (name: string) => `${location.origin}/assets/${name}`;
const answer = (type: string, ok = true) => ({ ok, headers: new Headers({ 'content-type': type }) });

let pathname = '/';
let reload: ReturnType<typeof vi.fn>;
let fetchFn: ReturnType<typeof vi.fn>;
const listeners: [string, EventListenerOrEventListenerObject, boolean?][] = [];

const add = window.addEventListener.bind(window);
const install = () => {
  vi.spyOn(window, 'addEventListener').mockImplementation(((type: string, fn: EventListener, capture?: boolean) => {
    listeners.push([type, fn, capture]);
    add(type, fn, capture);
  }) as typeof window.addEventListener);
  new Function('location', SCRIPT)({ origin: location.origin, pathname, reload });
};

beforeEach(() => {
  vi.useFakeTimers();
  sessionStorage.clear();
  reload = vi.fn();
  fetchFn = vi.fn().mockResolvedValue(answer('application/javascript'));
  vi.stubGlobal('fetch', fetchFn);
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ name: asset('Index-1.js') }, { name: 'https://x.supabase.co/rest' }] as unknown as PerformanceEntryList);
  document.head.innerHTML = `<link rel="modulepreload" href="/assets/star-1.js"><link rel="icon" href="/favicon.svg">`;
  install();
});

afterEach(() => {
  for (const [type, fn, capture] of listeners.splice(0)) window.removeEventListener(type, fn, capture);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('files kept wrong by the browser', () => {
  it('are fetched again, past its cache, then the page reloads', async () => {
    window.dispatchEvent(new Event('vite:preloadError'));
    await vi.runAllTimersAsync();
    expect(fetchFn.mock.calls.map(c => c[0]).sort()).toEqual([asset('Index-1.js'), asset('star-1.js')]);
    expect(fetchFn.mock.calls.every(c => c[1].cache === 'reload')).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('also when the entry file or the stylesheet itself is wrong', async () => {
    const script = document.createElement('script');
    script.setAttribute('src', asset('index-1.js'));
    script.type = 'text/plain';
    document.head.appendChild(script);
    script.dispatchEvent(new Event('error'));
    await vi.runAllTimersAsync();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('waits while the deployment still answers with a page', async () => {
    fetchFn.mockResolvedValueOnce(answer('text/html')).mockResolvedValueOnce(answer('application/javascript')).mockResolvedValueOnce(answer('application/javascript'));
    window.dispatchEvent(new Event('vite:preloadError'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(reload).not.toHaveBeenCalled();
    await vi.runAllTimersAsync();
    expect(fetchFn).toHaveBeenCalledTimes(3);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('never reloads in a loop', async () => {
    window.dispatchEvent(new Event('vite:preloadError'));
    await vi.runAllTimersAsync();
    for (const [type, fn, capture] of listeners.splice(0)) window.removeEventListener(type, fn, capture);
    install();
    window.dispatchEvent(new Event('vite:preloadError'));
    await vi.runAllTimersAsync();
    expect(reload).toHaveBeenCalledTimes(1);
    // The person can still ask for it.
    (window as unknown as { repairAssets: (force?: boolean) => boolean }).repairAssets(true);
    await vi.runAllTimersAsync();
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('repairs another page right after', async () => {
    window.dispatchEvent(new Event('vite:preloadError'));
    await vi.runAllTimersAsync();
    for (const [type, fn, capture] of listeners.splice(0)) window.removeEventListener(type, fn, capture);
    pathname = '/ile-de-re/loix';
    install();
    window.dispatchEvent(new Event('vite:preloadError'));
    await vi.runAllTimersAsync();
    pathname = '/';
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('ignores a photo that does not load', async () => {
    const img = document.body.appendChild(document.createElement('img'));
    img.setAttribute('src', '/images/hero.jpg');
    img.dispatchEvent(new Event('error'));
    await vi.runAllTimersAsync();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('runs before the app, and is not kept by the CDN', () => {
    expect(HTML.indexOf('asset-repair')).toBeLessThan(HTML.indexOf('type="module"'));
    const headers = readFileSync(join(process.cwd(), 'public', '_headers'), 'utf8');
    expect(headers).toMatch(/\/assets\/\*\r?\n\s+Cache-Control: public, max-age=31536000, immutable\r?\n\s+Cloudflare-CDN-Cache-Control: no-store/);
  });
});
