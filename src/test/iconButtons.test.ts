// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

// A button showing only an icon must say what it does (aria-label or title):
// otherwise a screen reader announces just "button". Rough scan of the JSX.
const SRC = join(__dirname, '..');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === 'ui' ? [] : sources(path);
    return /\.tsx$/.test(e.name) && !/\.test\.tsx$/.test(e.name) ? [path] : [];
  });
}

/** Index of the ">" closing the opening tag that starts at `from`. */
function openingEnd(s: string, from: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = from; i < s.length; i++) {
    const c = s[i];
    if (quote) { if (c === quote) quote = null; continue; }
    if (depth > 0 && (c === '"' || c === '\'' || c === '`')) { quote = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '>' && depth === 0) return i;
  }
  return -1;
}

function unnamedIconButtons(file: string): string[] {
  const s = readFileSync(file, 'utf8');
  const found: string[] = [];
  for (let i = s.indexOf('<button'); i >= 0; i = s.indexOf('<button', i + 1)) {
    const end = openingEnd(s, i + 7);
    const close = s.indexOf('</button>', end);
    if (end < 0 || close < 0) continue;
    const attrs = s.slice(i, end);
    const inner = s.slice(end + 1, close);
    if (/aria-label|aria-labelledby|\btitle=/.test(attrs) || /\balt=/.test(inner)) continue;
    const rest = inner
      .replace(/<[A-Z][\w.]*[^>]*\/>/g, '')            // icons
      .replace(/\{[^{}]*\?\s*:\s*\}/g, '')             // {a ? <Icon/> : <Icon/>}
      .replace(/<\/?[a-z][^>]*>/g, '');                 // wrappers
    if (!/[A-Za-zÀ-ÿ]{2,}|\{[^}]+\}/.test(rest)) found.push(`${relative(SRC, file)}:${s.slice(0, i).split('\n').length}`);
  }
  return found;
}

describe('icon buttons', () => {
  it('all say what they do', () => {
    expect(sources(SRC).flatMap(unnamedIconButtons)).toEqual([]);
  });
});
