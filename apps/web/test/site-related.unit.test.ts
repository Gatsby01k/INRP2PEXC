import { describe, expect, it } from 'vitest';
import { SITE_PAGES, pageForPath } from '../src/content/site.ts';

/**
 * What a guide offers to read next (`SitePage.related`): a few guides chosen by hand, in place of a block that printed
 * every guide's lede on every guide. The footer links every guide from every page; this block is what makes one guide
 * lead to the next, so it has to stay small, point only at pages the site has, and leave no guide unreached.
 */
const GUIDES = SITE_PAGES.filter((p) => p.path !== '/');

describe('the guides a guide offers next', () => {
  it.each(GUIDES.map((p) => ({ path: p.path, page: p })))('$path offers three or four guides the site has, never itself', ({ page }) => {
    const related = page.related ?? [];
    expect(related.length, page.path).toBeGreaterThanOrEqual(3);
    expect(related.length, page.path).toBeLessThanOrEqual(4);
    expect(new Set(related).size, page.path).toBe(related.length);
    for (const path of related) {
      expect(path, page.path).not.toBe(page.path);
      expect(path, page.path).not.toBe('/');
      expect(pageForPath(path), `${page.path} → ${path}`).toBeDefined();
    }
  });

  it('leaves no guide that no other guide offers', () => {
    const offered = new Set(GUIDES.flatMap((p) => p.related ?? []));
    expect(GUIDES.map((p) => p.path).filter((path) => !offered.has(path))).toEqual([]);
  });

  it('keeps a guide’s own words the larger part of it: the ledes it offers are fewer words than its sections', () => {
    for (const page of GUIDES) {
      const own = page.sections.flatMap((s) => [s.heading, ...s.body]).join(' ').split(/\s+/).length;
      const offered = (page.related ?? []).map((path) => pageForPath(path)!).flatMap((p) => [p.h1, p.lede]).join(' ').split(/\s+/).length;
      expect(offered, page.path).toBeLessThan(own);
    }
  });

  it('the home page offers none: its own story links every guide', () => {
    expect(pageForPath('/')?.related).toBeUndefined();
  });
});
