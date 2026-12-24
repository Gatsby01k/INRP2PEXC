import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MarketsDay, MarketsNow } from '../src/server/market-days.ts';
import type { premiumReading as Reading, premiumRecord as Record } from '../src/server/premium.ts';

vi.mock('server-only', () => ({}));
// The framework's cache has tests of its own: here every read goes to the source, and what it would be kept under is noted.
// As with the real one, a thing is looked up first, and its reading begins whenever that is done: no two at one moment.
const kept = vi.hoisted(() => [] as string[]);
vi.mock('next/cache', () => ({
  unstable_cache: <T>(read: () => Promise<T>, key: readonly string[]) => {
    kept.push(`${String(read)}: ${key.join(' ')}`);
    const turns = kept.length * 50;
    return async () => {
      for (let i = 0; i < turns; i++) await null;
      return read();
    };
  },
}));
vi.mock('../src/server/database.ts', () => ({ appDatabase: () => ({}) }));

/** What the database has, and what it was asked for. */
const db = vi.hoisted(() => ({
  now: null as unknown,
  days: null as unknown,
  first: null as unknown,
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
  marketsFirst: async () => db.first,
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
  let record: typeof Record;

  beforeEach(async () => {
    vi.useFakeTimers({ now: START });
    vi.resetModules();
    vi.stubGlobal('fetch', async () => new Response(`<Cube>${ECB}</Cube>`));
    kept.length = 0;
    db.asked = [];
    db.first = { id: 'the-first', day: '2026-12-20' };
    db.now = () => both;
    db.days = () => [day('2026-12-20', null, '84.000000'), day('2026-12-24', '110.000000', '105.000000')];
    ({ premiumReading: reading, premiumRecord: record } = await import('../src/server/premium.ts'));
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
      whole: true,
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

  it('has the file wait for the days that a page is drawn without', async () => {
    const days = db.days as () => MarketsDay[];
    db.days = () => new Promise((resolve) => setTimeout(() => resolve(days()), 3_000));
    const [page, file] = [reading(), record()];
    await vi.advanceTimersByTimeAsync(1_600);
    expect(await page).toMatchObject({ now: { p2p: { hundredths: 1010n } }, days: [], whole: false });
    await vi.advanceTimersByTimeAsync(1_500);
    expect((await file)?.map((d) => d.day)).toEqual(['2026-12-20', '2026-12-24']);
  });

  /** 15 March 2027. The bank's short file begins on 21 December; its long one has the dollar of the days before, which was another. */
  describe('of a record older than the days a server reads itself', () => {
    const dollar = (date: string, inr: number) => `<Cube time="${date}"><Cube currency="USD" rate="1"/><Cube currency="INR" rate="${inr}"/></Cube>`;
    const SHORT = `<Cube>${dollar('2027-03-15', 100)}${dollar('2026-12-21', 100)}</Cube>`;
    const LONG = `<Cube>${dollar('2026-12-16', 88)}${dollar('2026-12-01', 90)}${dollar('2026-10-30', 80)}</Cube>`;
    const NOVEMBER = [day('2026-11-03', null, '88.000000'), day('2026-11-30', null, '84.000000')];
    const DECEMBER = [day('2026-12-01', null, '99.000000'), day('2026-12-16', '110.000000', '96.800000'), day('2026-12-21', '110.000000', '105.000000')];
    const LAST = [...DECEMBER.slice(1), day('2027-03-15', '110.000000', '105.000000')];
    let fetched: string[];
    let long: () => Response;

    beforeEach(() => {
      vi.setSystemTime(Date.parse('2027-03-15T15:30:00.000Z'));
      fetched = [];
      long = () => new Response(LONG);
      vi.stubGlobal('fetch', async (url: string) => {
        fetched.push(new URL(url).pathname.split('/').at(-1)!);
        return url.endsWith('/eurofxref-hist.xml') ? long() : new Response(SHORT);
      });
      db.first = { id: 'the-first', day: '2026-11-03' };
      db.days = (span: { month?: string }) => (span.month === '2026-11' ? NOVEMBER : span.month === '2026-12' ? DECEMBER : LAST);
    });

    it('goes back to the first day there is, each day once and over its own dollar', async () => {
      const { days, whole } = (await reading())!;
      expect(whole).toBe(true);
      expect(days.map((d) => [d.day, d.dollar.date, d.exchanges?.hundredths])).toEqual([
        ['2026-11-03', '2026-10-30', 1000n],
        ['2026-11-30', '2026-10-30', 500n],
        ['2026-12-01', '2026-12-01', 1000n],
        // Read among the last days too, but the short file has no dollar for it.
        ['2026-12-16', '2026-12-16', 1000n],
        ['2026-12-21', '2026-12-21', 500n],
        ['2027-03-15', '2027-03-15', 500n],
      ]);
      expect(await record()).toEqual(days);
    });

    it('reads a month that is over once, keeps it under the record it is of, and the bank’s long file once for all of them', async () => {
      kept.length = 0;
      await reading();
      expect(kept).toEqual(['india-usdt-month: india-usdt-month the-first 2026-11', 'india-usdt-month: india-usdt-month the-first 2026-12']);
      await minutes(11);
      await reading();
      await record();
      expect(db.asked.filter((a) => a !== 'now')).toEqual([{ days: 90 }, { month: '2026-11' }, { month: '2026-12' }, { from: '2027-03-15' }]);
      expect(fetched.filter((f) => f === 'eurofxref-hist.xml')).toHaveLength(1);
    });

    it('puts a month together from the dollars it has when it is first asked for, and does not need the long file', async () => {
      // November falls due on 18 January, seventy-six days after the record began. The short file reaches October then.
      vi.setSystemTime(Date.parse('2027-01-18T15:30:00.000Z'));
      const reach = `<Cube>${dollar('2027-01-18', 100)}${dollar('2026-11-30', 84)}${dollar('2026-10-30', 80)}</Cube>`;
      vi.stubGlobal('fetch', async (url: string) => {
        fetched.push(new URL(url).pathname.split('/').at(-1)!);
        return url.endsWith('/eurofxref-hist.xml') ? new Response('', { status: 503 }) : new Response(reach);
      });
      db.days = (span: { month?: string }) => (span.month === '2026-11' ? NOVEMBER : [...NOVEMBER, day('2027-01-18', '110.000000', '105.000000')]);
      expect((await record())?.map((d) => [d.day, d.dollar.date])).toEqual([['2026-11-03', '2026-10-30'], ['2026-11-30', '2026-11-30'], ['2027-01-18', '2027-01-18']]);
      expect(db.asked).toContainEqual({ month: '2026-11' });
      expect(fetched).not.toContain('eurofxref-hist.xml');
    });

    it('leaves no day out as weeks go by and the last ninety days move on', async () => {
      const DAY = 86_400_000;
      const dayAt = (at: number) => new Date(at + 19_800_000).toISOString().slice(0, 10);
      const FIRST = Date.parse('2026-11-03T06:30:00.000Z');
      const everyDay = () => Array.from({ length: Math.floor((Date.now() - FIRST) / DAY) + 1 }, (_, i) => day(dayAt(FIRST + i * DAY), '110.000000', '105.000000'));
      db.days = (span: { month?: string; days?: number; from?: string }) => {
        const all = everyDay();
        return span.month ? all.filter((d) => d.day.startsWith(span.month!)) : span.from ? all.filter((d) => d.day >= span.from!) : all.slice(-span.days!);
      };
      // The bank's short file as it is: some days short of ninety, whatever day it is.
      vi.stubGlobal('fetch', async (url: string) => {
        const back = url.endsWith('/eurofxref-hist.xml') ? 400 : 86;
        return new Response(`<Cube>${Array.from({ length: back }, (_, i) => dollar(dayAt(Date.now() - i * DAY), 100)).join('')}</Cube>`);
      });
      for (let passed = 0; passed <= 70; passed += 5) {
        const now = await record();
        expect(now?.map((d) => d.day), `${passed} days on`).toEqual(everyDay().map((d) => d.day));
        vi.setSystemTime(Date.now() + 5 * DAY);
      }
    });

    it('has the last days while the older ones cannot be read, does not call them the record, and tries again', async () => {
      long = () => new Response('', { status: 503 });
      expect(await reading()).toMatchObject({ whole: false, days: [{ day: '2026-12-21' }, { day: '2027-03-15' }] });
      expect(await record()).toBeNull();
      // Two months were missing it, and the bank was asked once.
      expect(fetched.filter((f) => f === 'eurofxref-hist.xml')).toHaveLength(1);
      long = () => new Response(LONG);
      await minutes(2);
      expect((await reading())?.days).toHaveLength(6);
      expect(await record()).toHaveLength(6);
    });

    it('never has the older days alone, which would pass for the latest', async () => {
      const span = db.days as (span: unknown) => unknown;
      db.days = (asked: { month?: string }) => {
        if (!asked.month) throw new Error('the database is away');
        return span(asked);
      };
      expect(await reading()).toMatchObject({ now: { p2p: { hundredths: 1010n } }, days: [], whole: false });
    });
  });
});
