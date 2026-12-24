import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MarketsDay, MarketsNow } from '../src/server/market-days.ts';
import type { premiumReading as Reading } from '../src/server/premium.ts';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ unstable_cache: <F>(read: F) => read }));
vi.mock('../src/server/database.ts', () => ({ appDatabase: () => ({}) }));

/** What the database has, and what it was asked for. */
const db = vi.hoisted(() => ({
  now: null as unknown,
  days: null as unknown,
  asked: [] as unknown[],
}));
vi.mock('../src/server/market-days.ts', () => ({
  marketsNow: async () => {
    db.asked.push('now');
    return (db.now as () => unknown)();
  },
  marketsDays: async (_: unknown, span: unknown) => {
    db.asked.push(span);
    return (db.days as (span: unknown) => unknown)(span);
  },
}));

/** 24 December 2026, 21:00 in India; the ECB's dollar of the day before, and of the Friday before the weekend. */
const START = Date.parse('2026-12-24T15:30:00.000Z');
const ECB = ['2026-12-23', '2026-12-18'].map((d) => `<Cube time="${d}"><Cube currency="USD" rate="1"/><Cube currency="INR" rate="${d === '2026-12-23' ? 100 : 80}"/></Cube>`).join('');

const market = (sell: string | null, buy: string | null = sell) => ({ SELL_USDT: sell, BUY_USDT: buy });
const both: MarketsNow = { p2p: market('110.000000', '110.200000'), exchanges: market('104.900000', '105.100000') };
const day = (date: string, p2p: string | null, exchanges: string | null): MarketsDay => ({ day: date, p2p, exchanges });
const minutes = (n: number) => vi.advanceTimersByTimeAsync(n * 60_000);

/**
 * India's two markets against the dollar, as the premium page is given them (ADR 0053 §8): what a page says when one of
 * them is not known, and how often, and for how long, the database is asked.
 */
describe('the premium page’s reading', () => {
  let reading: typeof Reading;

  beforeEach(async () => {
    vi.useFakeTimers({ now: START });
    vi.resetModules();
    vi.stubGlobal('fetch', async () => new Response(`<Cube>${ECB}</Cube>`));
    db.asked = [];
    db.now = () => both;
    db.days = () => [day('2026-12-20', null, '84.000000'), day('2026-12-24', '110.000000', '105.000000')];
    const { premiumReading } = await import('../src/server/premium.ts');
    reading = premiumReading;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('has both markets’ mids over the same dollar, and each day’s over that day’s', async () => {
    expect(await reading()).toEqual({
      now: { p2p: { micro: 110_100_000n, hundredths: 1010n }, exchanges: { micro: 105_000_000n, hundredths: 500n }, dollar: { date: '2026-12-23', micro: 100_000_000n }, at: new Date(START) },
      days: [
        // A Sunday is measured against Friday's dollar, and a market nobody read that day has no figure.
        { day: '2026-12-20', p2p: null, exchanges: { micro: 84_000_000n, hundredths: 500n }, dollar: { date: '2026-12-18', micro: 80_000_000n } },
        { day: '2026-12-24', p2p: { micro: 110_000_000n, hundredths: 1000n }, exchanges: { micro: 105_000_000n, hundredths: 500n }, dollar: { date: '2026-12-23', micro: 100_000_000n } },
      ],
    });
  });

  it('is of the one market that is known, and never calls the exchanges’ price P2P’s', async () => {
    db.now = () => ({ p2p: market(null), exchanges: both.exchanges });
    expect((await reading())?.now).toMatchObject({ p2p: null, exchanges: { hundredths: 500n } });
  });

  it('has no price now without a fresh one, and nothing at all without a day either', async () => {
    db.now = () => ({ p2p: market(null), exchanges: market(null) });
    expect(await reading()).toMatchObject({ now: null, days: [{ day: '2026-12-20' }, { day: '2026-12-24' }] });
    db.days = () => [];
    await minutes(11);
    // The days it has stay: an empty answer takes none of them away.
    expect((await reading())?.days).toHaveLength(2);
  });

  it('asks for every day once, and from then on only from the last one it has', async () => {
    await reading();
    await reading();
    expect(db.asked).toEqual(['now', { days: 90 }]);

    // The day that was not over has moved, and a new one has begun.
    db.days = () => [day('2026-12-24', '110.500000', '105.500000'), day('2026-12-25', '111.000000', '106.000000')];
    db.asked = [];
    await minutes(11);
    const later = await reading();
    expect(db.asked).toEqual(['now', { from: '2026-12-24' }]);
    expect(later?.days.map((d) => [d.day, d.p2p?.micro ?? null])).toEqual([['2026-12-20', null], ['2026-12-24', 110_500_000n], ['2026-12-25', 111_000_000n]]);
  });

  it('is made once for all the pages that ask at the same time', async () => {
    const [a, b, c] = await Promise.all([reading(), reading(), reading()]);
    expect(db.asked).toEqual(['now', { days: 90 }]);
    expect(a).toEqual(b);
    expect(b).toEqual(c);
  });

  it('keeps the days it has while the database fails, and lets go of a price that is no longer now', async () => {
    await reading();
    const down = () => {
      throw new Error('the database is away');
    };
    db.now = down;
    db.days = down;
    await minutes(5);
    expect(await reading(), 'a few minutes old').toMatchObject({ now: { at: new Date(START) } });
    await minutes(6);
    const later = await reading();
    expect(later?.now).toBeNull();
    expect(later?.days).toHaveLength(2);
  });

  it('does not hold a page up for a slow reading, and has it for the next one', async () => {
    db.now = () => new Promise((resolve) => setTimeout(() => resolve(both), 3_000));
    const first = reading();
    await vi.advanceTimersByTimeAsync(1_600);
    expect((await first)?.now).toBeNull();
    await vi.advanceTimersByTimeAsync(1_500);
    expect((await reading())?.now).toMatchObject({ p2p: { hundredths: 1010n } });
    expect(db.asked.filter((a) => a === 'now')).toHaveLength(1);
  });

  it('gives up a reading that never comes back, and makes another', async () => {
    db.now = () => new Promise(() => {});
    const first = reading();
    await vi.advanceTimersByTimeAsync(1_600);
    expect((await first)?.now).toBeNull();
    db.now = () => both;
    await minutes(1);
    expect((await reading())?.now).toMatchObject({ exchanges: { hundredths: 500n } });
  });
});
