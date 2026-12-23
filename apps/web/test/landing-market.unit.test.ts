import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { midText } = await import('../src/app/(public)/_landing/market.ts');
const { laterReading } = await import('../src/components/later-reading.ts');

/**
 * The public site prints the market's mid one way everywhere — the masthead, the trader page's board, the earnings card —
 * to the paisa. The reference can carry four places; printed as it came, the masthead grew with the market until its
 * last button hung off a phone's screen.
 */
describe('the mid as the public site prints it', () => {
  it('is rupees to the paisa, however many places the reference carries', () => {
    expect(midText(104.5125)).toBe('104.51');
    expect(midText(104.5)).toBe('104.50');
    expect(midText(104.519)).toBe('104.52');
    expect(midText(99.999)).toBe('100.00');
  });

  it('groups a large figure the way the rest of the site does', () => {
    expect(midText(1234.5)).toBe('1,234.50');
  });
});

/**
 * An answer of `/api/market-rate` lives at the edge for minutes; a page is drawn with the market as it is. What the
 * browser is given first is therefore usually the earlier of the two, and a page may not go back to it.
 */
describe('a page and the rate its browser is given after', () => {
  const opened = { SELL_USDT: '101.000000', at: '2026-12-01T10:05:00.000Z' };

  it('keeps to its own reading while the browser has an earlier one, or the same', () => {
    expect(laterReading(opened, { SELL_USDT: '100.500000', at: '2026-12-01T10:00:00.000Z' })).toBe(opened);
    expect(laterReading(opened, { ...opened })).toBe(opened);
  });

  it('takes a later one', () => {
    const later = { SELL_USDT: '101.500000', at: '2026-12-01T10:06:00.000Z' };
    expect(laterReading(opened, later)).toBe(later);
  });

  it('keeps to its own while there is none, and when an answer does not say when it was read', () => {
    expect(laterReading(opened, null)).toBe(opened);
    expect(laterReading<{ SELL_USDT: string; at?: string }>(opened, { SELL_USDT: '100.500000' })).toBe(opened);
  });
});
