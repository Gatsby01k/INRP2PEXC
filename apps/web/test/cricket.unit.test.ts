import { describe, expect, it } from 'vitest';
import { PRIZE_DAYS } from '@inrp2p/robot/prize';
import {
  MATCH_INDEX_LEAD_DAYS, MATCH_PAGES, type MatchStatus, matchIndexable, matchPageForPath, matchPageForSlug, matchPageNear, matchSitePage, matchStatus, seriesOf,
} from '../src/content/cricket.ts';
import { INDIA_MATCH_DAYS } from '../src/content/match-days.ts';
import { GAME_PAGE_PATH, SITE_PAGES, pageForPath, withTerms } from '../src/content/site.ts';
import { factsOf, prizeOfMatch, whenOf } from '../src/app/(public)/_landing/cricket/facts.ts';
import { rivalKit } from '../src/app/(client)/_play/kits.ts';
import { PASS_SHAPE, passOfHash } from '../src/app/(client)/_play/telegram.ts';

/**
 * The season's matches as public pages (ADR 0051): made from the fixtures, one page a match, each with a title and a
 * description a search result can show whatever day it is read on.
 */
describe('a page for every match of the season', () => {
  it('is made from the fixtures: one page a match, a Test’s days together, in the order they are played', () => {
    expect(MATCH_PAGES.map((p) => p.slug).slice(0, 4)).toEqual([
      'india-vs-sri-lanka-1st-odi-delhi-2026',
      'india-vs-sri-lanka-2nd-odi-bengaluru-2026',
      'india-vs-sri-lanka-3rd-odi-ahmedabad-2026',
      'india-vs-sri-lanka-1st-t20i-rajkot-2026',
    ]);
    // Every fixture day belongs to exactly one page, and no page has a day the fixtures do not.
    expect(MATCH_PAGES.flatMap((p) => p.days)).toEqual(INDIA_MATCH_DAYS.map((m) => m.date));
    const tests = MATCH_PAGES.filter((p) => p.match.endsWith('Test'));
    expect(tests.length).toBeGreaterThan(0);
    for (const t of tests) expect(t.days, t.slug).toHaveLength(5);
    expect(tests[0]!.match).toBe('1st Test');
    for (const p of MATCH_PAGES.filter((x) => !x.match.endsWith('Test'))) expect(p.days, p.slug).toHaveLength(1);
  });

  it('gives each one address under the game’s page, in letters an address is typed in', () => {
    expect(new Set(MATCH_PAGES.map((p) => p.path)).size).toBe(MATCH_PAGES.length);
    for (const p of MATCH_PAGES) {
      expect(p.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(p.path).toBe(`${GAME_PAGE_PATH}/${p.slug}`);
      expect(matchPageForPath(p.path)).toBe(p);
      expect(matchPageForSlug(p.slug)).toBe(p);
    }
    expect(matchPageForSlug('india-vs-england-1st-odi-delhi-2026')).toBeUndefined();
    expect(matchPageForSlug('c')).toBeUndefined();
    // Never the address of a page the site already has.
    for (const p of SITE_PAGES) expect(matchPageForPath(p.path), p.path).toBeUndefined();
  });

  it('has a kit for every side India meets, so the day offers two sides to bat for', () => {
    for (const p of MATCH_PAGES) expect(rivalKit(p.rival), p.rival).not.toBeNull();
  });

  it('knows where a match stands on an India day, and which one is next', () => {
    const first = MATCH_PAGES[0]!;
    expect(matchStatus(first, '2026-12-12')).toBe('AHEAD');
    expect(matchStatus(first, '2026-12-13')).toBe('TODAY');
    expect(matchStatus(first, '2026-12-14')).toBe('OVER');
    const test = MATCH_PAGES.find((p) => p.days.length > 1)!;
    expect(matchStatus(test, test.days[2]!)).toBe('TODAY');
    expect(matchPageNear('2026-12-06')).toBe(first);
    expect(matchPageNear('2026-12-13')).toBe(first);
    expect(matchPageNear('2026-12-14')).toBe(MATCH_PAGES[1]);
    expect(matchPageNear('2031-01-01')).toBeNull();
    // A series is the same side's matches, one after another.
    expect(seriesOf(first).map((p) => p.rival)).toEqual(Array.from({ length: 6 }, () => 'Sri Lanka'));
    expect(seriesOf(test).every((p) => p.rival === test.rival)).toBe(true);
  });

  it('asks to be indexed from a week before the match, and on and after its day; until then only the game’s page lists it', () => {
    expect(MATCH_INDEX_LEAD_DAYS).toBe(7);
    const first = MATCH_PAGES[0]!; // 13 Dec
    expect(matchIndexable(first, '2026-12-05')).toBe(false);
    expect(matchIndexable(first, '2026-12-06')).toBe(true);
    expect(matchIndexable(first, '2026-12-13')).toBe(true);
    expect(matchIndexable(first, '2027-06-01')).toBe(true);
    // A Test: a week before its first day, then through its five days and after.
    const test = MATCH_PAGES.find((p) => p.days.length > 1)!;
    const weekBefore = new Date(Date.parse(`${test.days[0]!}T00:00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10);
    const dayBefore = new Date(Date.parse(`${weekBefore}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    expect(matchIndexable(test, dayBefore)).toBe(false);
    expect(matchIndexable(test, weekBefore)).toBe(true);
    for (const day of test.days) expect(matchIndexable(test, day), day).toBe(true);
    // On the day this rule was written, the season's far matches are left to the game's page.
    expect(MATCH_PAGES.filter((p) => matchIndexable(p, '2026-12-09')).map((p) => p.slug)).toEqual([
      'india-vs-sri-lanka-1st-odi-delhi-2026',
      'india-vs-sri-lanka-2nd-odi-bengaluru-2026',
    ]);
  });

  it('offers the game’s two pages and the rupees a prize sells for, every one a page the site has', () => {
    const site = matchSitePage(MATCH_PAGES[0]!, factsOf(MATCH_PAGES[0]!, '2026-12-06'));
    expect(site.related?.[0]).toBe(GAME_PAGE_PATH);
    for (const path of site.related ?? []) expect(pageForPath(path), path).toBeDefined();
  });

  it('says when it is as a line and as a sentence, and the prize only of a day the prize list has', () => {
    const first = MATCH_PAGES[0]!;
    expect(whenOf(first)).toBe('Sun 13 Dec');
    expect(factsOf(first, '2026-12-06')).toEqual({ status: 'AHEAD', when: 'on Sun 13 Dec', prize: { places: 30, usdt: 500 } });
    const test = MATCH_PAGES.find((p) => p.days.length > 1)!;
    expect(whenOf(test)).toMatch(/^\w{3} \d+ \w{3} – \w{3} \d+ \w{3}$/);
    expect(factsOf(test, '2026-12-06').when).toMatch(/^from /);
    const paid = new Set(PRIZE_DAYS.map((p) => p.day));
    for (const p of MATCH_PAGES) expect(prizeOfMatch(p) !== null, p.slug).toBe(p.days.some((d) => paid.has(d)));
  });

  it.each(MATCH_PAGES.flatMap((p) => (['AHEAD', 'TODAY', 'OVER'] as const).map((status) => ({ slug: p.slug, page: p, status }))))(
    '$slug, $status: a title and a description a search result can show, with every name filled in',
    ({ page, status }: { page: (typeof MATCH_PAGES)[number]; status: MatchStatus }) => {
      const today = status === 'AHEAD' ? '2026-01-01' : status === 'TODAY' ? page.days[0]! : '2030-01-01';
      const site = matchSitePage(page, factsOf(page, today));
      expect(matchStatus(page, today)).toBe(status);
      expect(site.title.length, site.title).toBeLessThanOrEqual(70);
      expect(site.description.length, site.description).toBeGreaterThanOrEqual(70);
      expect(site.description.length, site.description).toBeLessThanOrEqual(200);
      expect(site.sections.length).toBeGreaterThanOrEqual(2);
      expect(site.game).toBe(true);
      expect(site.parent).toEqual({ path: GAME_PAGE_PATH, name: 'SuperCricket' });
      const words = [site.title, site.description, site.h1, site.lede, ...site.sections.flatMap((s) => [s.heading, ...s.body]), ...(site.faq ?? []).flatMap((q) => [q.question, q.answer])];
      for (const text of words) {
        expect(text, text).not.toMatch(/[{}]/);
        // Nothing on the page is one of the trader programme's terms: it is printed as written.
        expect(withTerms(text)).toBe(text);
      }
      // A prize is spoken of only on the page of a match whose day has one, and as to be won only until the match is over.
      const prize = prizeOfMatch(page);
      expect(words.some((w) => /USDT/.test(w) && /share/.test(w))).toBe(prize !== null);
      if (prize && status !== 'OVER') expect(site.description).toContain(`top ${prize.places} share ${prize.usdt} USDT`);
      if (status === 'OVER') expect(site.description).not.toMatch(/share \d+ USDT/);
    },
  );
});

describe('the pass a tab opened from Telegram carries (ADR 0051)', () => {
  it('is read from the address’s fragment only when it has a pass’s shape', () => {
    const pass = `${'a'.repeat(40)}.${'b'.repeat(43)}`;
    expect(PASS_SHAPE.test(pass)).toBe(true);
    expect(passOfHash(`#tg=${pass}`)).toBe(pass);
    expect(passOfHash(`tg=${pass}&x=1`)).toBe(pass);
    for (const hash of ['', '#', '#tg=', '#tg=short.x', `#keep=${pass}`, `#tg=${'a'.repeat(40)}`, `#tg=${'a'.repeat(40)}.${'<'.repeat(43)}`]) expect(passOfHash(hash), hash).toBeNull();
  });
});
