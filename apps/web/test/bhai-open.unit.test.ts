import { describe, expect, it } from 'vitest';
import { RELOAD_GUARD_MS, askedText, focusOfPath, mayReloadForUpdate } from '../src/app/(client)/_robot/open.ts';

/**
 * What Bhai's conversation knows from the page alone: which deal the page is about, and whether he may reload a page
 * that a release left behind by himself — once, never in a loop.
 */
describe('the deal a page is about', () => {
  it('a client’s trade and a trader’s order are named; anything else is no deal', () => {
    expect(focusOfPath('/trades/IX-261201-0012')).toEqual({ kind: 'trade', ref: 'IX-261201-0012' });
    expect(focusOfPath('/traders/orders/TO-261201-0003')).toEqual({ kind: 'order', ref: 'TO-261201-0003' });
    // The other side of a meeting is an order to the server, whatever address it has.
    expect(focusOfPath('/deals/TO-261222-0004')).toEqual({ kind: 'order', ref: 'TO-261222-0004' });
    expect(focusOfPath('/desk/deals/TO-261222-0004')).toBeNull();
    expect(focusOfPath('/trades/IX-261201-0012/anything')).toEqual({ kind: 'trade', ref: 'IX-261201-0012' });
    expect(focusOfPath('/exchange')).toBeNull();
    expect(focusOfPath('/traders/orders')).toBeNull();
    expect(focusOfPath(null)).toBeNull();
  });
});

describe('a question typed where he stands on a page', () => {
  it('is taken as the person wrote it, tidied — and only when it is words', () => {
    expect(askedText('  paisa   safe hai\nkya? ')).toBe('paisa safe hai kya?');
    expect(askedText('x'.repeat(1500))).toHaveLength(1000);
  });

  it('nothing typed, or a click that brought no words, opens him with no question', () => {
    expect(askedText('')).toBeNull();
    expect(askedText('   ')).toBeNull();
    expect(askedText(undefined)).toBeNull();
    // The box's own button and the robot on the stage call it as a click handler: the event is not a question.
    expect(askedText({ type: 'click' })).toBeNull();
  });
});

describe('a page a release left behind', () => {
  const NOW = Date.parse('2026-12-01T10:26:00Z');

  it('is reloaded by itself when it has not just been', () => {
    expect(mayReloadForUpdate(null, NOW)).toBe(true);
    expect(mayReloadForUpdate(String(NOW - RELOAD_GUARD_MS), NOW)).toBe(true);
    expect(mayReloadForUpdate(String(NOW - 10 * 60_000), NOW)).toBe(true);
  });

  it('is not reloaded twice in a minute: a page that still does not match says so instead of looping', () => {
    expect(mayReloadForUpdate(String(NOW - 1_000), NOW)).toBe(false);
    expect(mayReloadForUpdate(String(NOW - RELOAD_GUARD_MS + 1), NOW)).toBe(false);
  });

  it('a mark it cannot read, or one from a clock ahead of this one, never blocks it', () => {
    expect(mayReloadForUpdate('', NOW)).toBe(true);
    expect(mayReloadForUpdate('yesterday', NOW)).toBe(true);
    expect(mayReloadForUpdate(String(NOW + 5_000), NOW)).toBe(true);
  });
});
