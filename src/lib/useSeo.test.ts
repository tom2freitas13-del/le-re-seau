import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useSeo } from './useSeo';

const canonical = () => document.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null;
const meta = (selector: string) => document.querySelector(selector)?.getAttribute('content') ?? null;

beforeEach(() => {
  document.head.innerHTML = '<title>Base</title><meta name="description" content="base"><meta property="og:title" content="Base">';
});

describe('useSeo', () => {
  it('sets title, description, social title and canonical, then restores them', () => {
    const { unmount } = renderHook(() => useSeo('Page', 'desc', '/about'));
    expect(document.title).toBe('Page');
    expect(meta('meta[name="description"]')).toBe('desc');
    expect(meta('meta[property="og:title"]')).toBe('Page');
    expect(canonical()).toBe('https://re-seau.fr/about');
    unmount();
    expect(document.title).toBe('Base');
    expect(meta('meta[name="description"]')).toBe('base');
    expect(meta('meta[property="og:title"]')).toBe('Base');
    expect(canonical()).toBeNull();
  });

  it('adds no canonical when no path is given', () => {
    renderHook(() => useSeo('Page', 'desc'));
    expect(canonical()).toBeNull();
  });
});
