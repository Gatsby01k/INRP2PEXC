import { sql } from 'kysely';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { type P2pRelay, readBinanceP2p, readMarketReference, rupeesMicro } from '@inrp2p/adapters';
import type { Db } from '@inrp2p/db';
import { type TestDatabase, createTestDatabase } from '@inrp2p/db/testing';
import { HEALTH_CHECKS, systemHealth } from '@inrp2p/desk';
import { P2P_CARRY_HOURS } from '@inrp2p/kernel';
import { currentReferenceRate, lastP2pReading, marketDays, publicMarketRates } from '@inrp2p/pricing';
import { runMarketReferenceRefresh } from '@inrp2p/quotes';
import { marketsDays, marketsFirst, marketsNow } from '../../apps/web/src/server/market-days.ts';
import { buildTaskList } from '../../apps/worker/src/tasks.ts';

/**
 * The market reference from the ads to the recorded rate (ADR 0053), on the days it is not simply read: a P2P market
 * whose buyers pay more than its sellers ask, the way back from the exchanges' books to it, a worker restarted while it
 * cannot be read, and the signal that says so. Only the edges are made up — what the relay and the two exchanges answer.
 */
const r = (decimal: string) => rupeesMicro(decimal, 'test');
type Pair = readonly [bid: string, ask: string];

/** India's P2P market with ten ads a side: `bid` is what its buyers pay a seller, `ask` what its sellers ask a buyer. */
const market = ([bid, ask]: Pair): P2pRelay => async () => ({
  region: 'ap-south-1',
  answers: ([['BUY', 'SELL', ask], ['SELL', 'BUY', bid]] as const).map(([tradeType, advertiser, price]) => ({
    tradeType, status: 200, code: '000000',
    ads: Array.from({ length: 10 }, () => ({ tradeType: advertiser, asset: 'USDT', fiatUnit: 'INR', price, isTradable: true, methods: ['UPI'] })),
  })),
});
const silent: P2pRelay = async () => {
  throw new Error('the P2P relay did not answer');
};
/** One reading, as the worker makes it: the books, then the P2P market through the relay, then what was recorded of it. */
const refresh = (db: Db, books: Pair, relay: P2pRelay) => runMarketReferenceRefresh(db, (lastP2p) => readMarketReference({
  books: async () => ({ bidMicro: r(books[0]), askMicro: r(books[1]), source: `market: ${books.join('/')}` }), p2p: () => readBinanceP2p(relay), lastP2p,
}));
const published = async (db: Db) => {
  const [sell, buy] = [await currentReferenceRate(db, 'SELL_USDT'), await currentReferenceRate(db, 'BUY_USDT')];
  return { sell: sell?.rate.toDecimalString(), buy: buy?.rate.toDecimalString(), from: [...new Set([sell?.source, buy?.source])] };
};
const both = ['BUY_USDT', 'SELL_USDT'];
/** Hours pass: every reading recorded so far is that much older. The table is append-only, so the owner's own hand does it. */
const pass = (t: TestDatabase, hours: number) => t.owner.transaction().execute(async (tx) => {
  await sql`set local session_replication_role = replica`.execute(tx);
  await sql`update rate_snapshot set effective_at = effective_at - make_interval(mins => ${Math.round(hours * 60)})`.execute(tx);
});

const opened: TestDatabase[] = [];
const database = async (label: string) => {
  const t = await createTestDatabase(label);
  opened.push(t);
  return t;
};
afterAll(async () => {
  for (const t of opened) await t.close();
});

describe('a P2P market whose buyers pay more than its sellers ask', () => {
  let t: TestDatabase;
  beforeAll(async () => {
    t = await database('market_crossed');
  });

  it('is the market: the same rate for selling and buying, the middle of the two, not the books', async () => {
    const out = await refresh(t.worker, ['98.19', '98.25'], market(['103.25', '102.27']));
    expect(out).toMatchObject({ feed: 'P2P', skipped: [] });
    expect(await published(t.app)).toEqual({ sell: '102.760000', buy: '102.760000', from: ['FEED:india_p2p'] });
    expect(await publicMarketRates(t.app)).toEqual({ SELL_USDT: '102.760000', BUY_USDT: '102.760000' });
    // The record keeps what both sides said, and the books they were read against.
    const events = await t.app.selectFrom('audit_event').select('after').where('action', '=', 'rate.market_reference_read').orderBy('seq').execute();
    expect(events.map((e) => e.after)).toEqual([
      expect.objectContaining({ direction: 'SELL_USDT', books: { rate: '98.190000', kind: 'REFERENCE' }, read_from: expect.stringContaining('103.25/102.27 from ap-south-1, the middle 102.76/102.76; books 98.19/98.25') }),
      expect.objectContaining({ direction: 'BUY_USDT', books: { rate: '98.250000', kind: 'REFERENCE' } }),
    ]);
  });

  it('is a broken read past two percent: the rate stands on the market’s last level', async () => {
    const out = await refresh(t.worker, ['98.19', '98.25'], market(['104.40', '102.27']));
    expect(out).toMatchObject({ feed: 'CARRIED', skipped: [] });
    // The books have not moved since, so it stands exactly where it stood.
    expect(await published(t.app)).toEqual({ sell: '102.760000', buy: '102.760000', from: ['FEED:india_p2p_carried'] });
  });
});

describe('the way back from the books to the P2P market', () => {
  let t: TestDatabase;
  beforeAll(async () => {
    t = await database('market_back');
    // The market was never read here, so the reference stands on the books alone.
    expect(await refresh(t.worker, ['98.19', '98.25'], silent)).toMatchObject({ feed: 'BOOKS' });
  });

  it('is not a jump: a market 5.5% above the books is published on its first reading', async () => {
    const market55: Pair = ['103.60', '103.50'];
    // What the guard on jumps alone would do, with nobody able to lift it: refuse the market for as long as it stands there.
    const jump = await runMarketReferenceRefresh(t.worker, async () => ({ bidMicro: r('103.55'), askMicro: r('103.55'), source: 'the same market, its books unsaid', feed: 'P2P' }));
    expect(jump).toMatchObject({ recorded: [], skipped: [expect.stringContaining('moved more than 500 bps'), expect.stringContaining('moved more than 500 bps')] });

    const out = await refresh(t.worker, ['98.20', '98.26'], market(market55));
    expect(out).toMatchObject({ feed: 'P2P', skipped: [] });
    expect(out.recorded.sort()).toEqual(both);
    expect(await published(t.app)).toEqual({ sell: '103.550000', buy: '103.550000', from: ['FEED:india_p2p'] });
  });

  it('the way down is still guarded: books more than 5% away from the market are not published', async () => {
    const down = await runMarketReferenceRefresh(t.worker, async () => ({ bidMicro: r('98.20'), askMicro: r('98.26'), source: 'the books alone', feed: 'BOOKS', books: { bidMicro: r('98.20'), askMicro: r('98.26') } }));
    expect(down).toMatchObject({ recorded: [], skipped: [expect.stringContaining('98.200000 moved more than 500 bps from 103.550000'), expect.stringContaining('98.260000')] });
    expect((await published(t.app)).from).toEqual(['FEED:india_p2p']);
  });

  it('lets neither the books’ own jump nor a price outside their band through with it', async () => {
    const back = await database('market_back_guard');
    await refresh(back.worker, ['98.19', '98.25'], silent);
    // The books fell 6% in five minutes: the market above them is not confirmed by them.
    const jumped = await refresh(back.worker, ['92.20', '92.26'], market(['96.00', '96.10']));
    expect(jumped).toMatchObject({ feed: 'P2P', recorded: [], skipped: [expect.stringContaining('SELL_USDT: the books at 92.200000 moved more than 500 bps from 98.190000'), expect.stringContaining('BUY_USDT: the books at 92.260000')] });
    // A price seven percent above the books, handed over as the market: the reading refuses it, and so does the record.
    const sides = { bidMicro: r('98.19'), askMicro: r('98.25') };
    const outside = await runMarketReferenceRefresh(back.worker, async () => ({ bidMicro: r('105.10'), askMicro: r('105.20'), source: 'far from the books', feed: 'P2P', books: sides }));
    expect(outside).toMatchObject({ recorded: [], skipped: [expect.stringContaining('SELL_USDT: 105.100000 is outside the band of the books at 98.190000'), expect.stringContaining('BUY_USDT: 105.200000')] });
    expect((await published(back.app)).from).toEqual(['FEED:indian_books']);
  });
});

describe('a P2P market that drifts away from the books', () => {
  const books: Pair = ['98.00', '98.10'];
  let t: TestDatabase;
  beforeAll(async () => {
    t = await database('market_drift');
  });

  it('stays the reference past 6% above them, day after day: what was recorded yesterday says how it got there', async () => {
    // 5%, 7%, 9% above the books, which stand still.
    for (const [bid, ask] of [['102.90', '103.00'], ['104.86', '104.97'], ['106.82', '106.93']] as const) {
      const out = await refresh(t.worker, books, market([bid, ask]));
      expect({ ...out, recorded: [...out.recorded].sort() }, bid).toMatchObject({ feed: 'P2P', recorded: both, skipped: [] });
      expect(await published(t.app)).toEqual({ sell: `${bid}0000`, buy: `${ask}0000`, from: ['FEED:india_p2p'] });
      await pass(t, 24);
    }
  });

  it('is still a broken read when it jumps, or stands past 12%: the rate keeps the market’s last level', async () => {
    for (const odd of [['110.00', '110.10'], ['111.00', '111.10']] as const) {
      expect(await refresh(t.worker, books, market(odd)), odd[0]).toMatchObject({ feed: 'CARRIED', skipped: [] });
      expect(await published(t.app)).toEqual({ sell: '106.820000', buy: '106.930000', from: ['FEED:india_p2p_carried'] });
    }
  });
});

describe('a worker restarted while the P2P market cannot be read', () => {
  let t: TestDatabase;
  const logged: string[] = [];
  const helpers = { logger: { info: (m: string) => logged.push(m), warn: (m: string) => logged.push(m) } } as unknown as Parameters<NonNullable<ReturnType<typeof buildTaskList>[string]>>[1];
  /** WazirX and CoinDCX as they answer, both at one pair. */
  const exchanges = ([bid, ask]: Pair) => vi.stubGlobal('fetch', async (url: string | URL) => Response.json(
    String(url).includes('wazirx') ? { bidPrice: bid, askPrice: ask } : [{ market: 'USDTINR', bid, ask }],
  ));
  beforeAll(async () => {
    t = await database('market_restart');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    logged.splice(0);
  });

  it('carries the market’s last level from what was recorded: the release forgets nothing', async () => {
    exchanges(['98.20', '98.30']);
    await buildTaskList(t.worker, [], { p2pRelay: market(['102.85', '102.145']) }).reference_rate_refresh!({}, helpers);
    expect(await published(t.app)).toEqual({ sell: '102.490000', buy: '102.500000', from: ['FEED:india_p2p'] });
    expect(logged).toEqual(['reference_rate_refresh: p2p: binance p2p upi ₹10000 102.85/102.145 from ap-south-1, the middle 102.49/102.5; books 98.2/98.3']);
    logged.splice(0);

    // The release: a new process, its own task list, and a relay that does not answer it. The books have moved up.
    exchanges(['98.70', '98.80']);
    await buildTaskList(t.worker, [], { p2pRelay: silent }).reference_rate_refresh!({}, helpers);
    // As far above the books as it last stood: up with them, not down to them.
    expect(await published(t.app)).toEqual({ sell: '103.011843', buy: '103.021364', from: ['FEED:india_p2p_carried'] });
    expect(logged).toEqual([
      'reference_rate_refresh: the P2P relay did not answer: carried on the books at the last P2P premium (+437 bps/+427 bps, 0 min old)',
      expect.stringMatching(/^reference_rate_refresh: p2p carried: books at the last p2p premium \+437 bps\/\+427 bps/),
    ]);
  });

  it('counts the three days from the last reading of the market, however many were carried since', async () => {
    const quiet = () => refresh(t.worker, ['98.70', '98.80'], silent);
    let hours = 0;
    for (const more of [1, 29, P2P_CARRY_HOURS - 31]) {
      await pass(t, more);
      hours += more;
      expect(await lastP2pReading(t.worker), `${hours} h`).toMatchObject({ bidMicro: r('102.49'), askMicro: r('102.5'), books: { bidMicro: r('98.2'), askMicro: r('98.3') } });
      expect((await lastP2pReading(t.worker))!.ageMs / 3_600_000, `${hours} h`).toBeCloseTo(hours, 1);
      expect(await quiet(), `${hours} h`).toMatchObject({ feed: 'CARRIED', skipped: [] });
    }
    await pass(t, 2);
    expect(await lastP2pReading(t.worker)).toBeNull();
    expect(await quiet()).toMatchObject({ feed: 'BOOKS', skipped: [] });
    expect(await published(t.app)).toEqual({ sell: '98.700000', buy: '98.800000', from: ['FEED:indian_books'] });
  });

  it('has nothing to carry from a reading recorded without its books, as readings were before', async () => {
    const old = await database('market_old_rows');
    await runMarketReferenceRefresh(old.worker, async () => ({ bidMicro: r('102.00'), askMicro: r('102.10'), source: 'binance p2p, before', feed: 'P2P' }));
    expect(await lastP2pReading(old.app)).toBeNull();
    expect((await refresh(old.worker, ['98.70', '98.80'], silent)).feed).toBe('BOOKS');
  });
});

describe('what the owner is told', () => {
  it('the desk’s signal: how long ago the P2P market itself was read — a look after an hour, an alarm after six', async () => {
    const t = await database('market_signal');
    const signal = async () => {
      const c = (await systemHealth(t.app)).checks.find((x) => x.id === 'p2p_market_age_seconds')!;
      return [Math.round(c.value / 360) / 10, c.state];
    };
    // Where it was never read there is nothing to lose: a developer’s machine, a database before the relay.
    await refresh(t.worker, ['98.19', '98.25'], silent);
    await pass(t, 48);
    expect(await signal()).toEqual([0, 'ok']);

    await refresh(t.worker, ['98.19', '98.25'], market(['102.60', '102.80']));
    expect(await signal()).toEqual([0, 'ok']);
    // A carried reading is not a reading: the rate is published every time, and the signal still grows.
    for (const [hours, state] of [[0.9, 'ok'], [2, 'warn'], [5.9, 'warn'], [6.1, 'alarm']] as const) {
      await pass(t, hours - ((await signal())[0] as number));
      expect(await refresh(t.worker, ['98.19', '98.25'], silent)).toMatchObject({ feed: 'CARRIED', skipped: [] });
      expect(await signal()).toEqual([hours, state]);
    }
    // Long before that level is given up: the owner has days to mend it.
    expect(HEALTH_CHECKS.find((c) => c.id === 'p2p_market_age_seconds')!.alarm).toBeLessThan((P2P_CARRY_HOURS * 3600) / 2);

    // The market is read again: the signal is gone at once.
    await refresh(t.worker, ['98.19', '98.25'], market(['102.60', '102.80']));
    expect(await signal()).toEqual([0, 'ok']);
  });
});

describe('the market’s days, as the rate pages list them', () => {
  it('are one market’s each: a day the P2P market was read leaves the books out, a day of the books alone is theirs', async () => {
    const t = await database('market_days');
    // Yesterday the books alone answered; today they did for a while, then the P2P market, then its carried level.
    expect(await refresh(t.worker, ['98.19', '98.25'], silent)).toMatchObject({ feed: 'BOOKS' });
    await pass(t, 24);
    expect(await refresh(t.worker, ['98.19', '98.25'], silent)).toMatchObject({ feed: 'BOOKS' });
    expect(await refresh(t.worker, ['98.19', '98.25'], market(['102.30', '102.40']))).toMatchObject({ feed: 'P2P' });
    expect(await refresh(t.worker, ['98.19', '98.25'], silent)).toMatchObject({ feed: 'CARRIED' });
    // Today's three readings averaged together would have made 100.97, a price of neither market.
    expect((await marketDays(t.app)).map((d) => d.mid)).toEqual(['98.220000', '102.350000']);
  });
});

describe('India’s two markets, as the premium page shows them side by side', () => {
  const nowhere = { SELL_USDT: null, BUY_USDT: null };
  /** Rewrites what the readings said of themselves, as the append-only log's owner alone can. */
  const retell = (t: TestDatabase, after: ReturnType<typeof sql>) => t.owner.transaction().execute(async (tx) => {
    await sql`set local session_replication_role = replica`.execute(tx);
    await sql`update audit_event set after = ${after} where action = 'rate.market_reference_read'`.execute(tx);
  });

  it('are the P2P market and the books it was read against, now and as a day’s averages; the books alone are no P2P price', async () => {
    const t = await database('two_markets');
    expect(await marketsNow(t.app)).toEqual({ p2p: nowhere, exchanges: nowhere });
    expect(await marketsDays(t.app, { days: 90 })).toEqual([]);

    // Yesterday the books alone answered.
    await refresh(t.worker, ['98.19', '98.25'], silent);
    expect(await marketsNow(t.app)).toEqual({ p2p: nowhere, exchanges: { SELL_USDT: '98.190000', BUY_USDT: '98.250000' } });
    await pass(t, 24);
    expect(await marketsNow(t.app), 'a day-old reading is nobody’s price now').toEqual({ p2p: nowhere, exchanges: nowhere });

    // Today they did for a while, then the P2P market was read, then its level was carried while the books fell.
    await refresh(t.worker, ['98.00', '98.10'], silent);
    await refresh(t.worker, ['98.20', '98.30'], market(['102.30', '102.40']));
    expect(await marketsNow(t.app)).toEqual({ p2p: { SELL_USDT: '102.300000', BUY_USDT: '102.400000' }, exchanges: { SELL_USDT: '98.200000', BUY_USDT: '98.300000' } });
    await refresh(t.worker, ['97.80', '97.90'], silent);
    const carried = await marketsNow(t.app);
    expect(carried.exchanges).toEqual({ SELL_USDT: '97.800000', BUY_USDT: '97.900000' });
    expect(carried.p2p).toMatchObject(await publicMarketRates(t.app));

    const [yesterday, today, ...more] = await marketsDays(t.app, { days: 90 });
    expect(more).toEqual([]);
    expect(yesterday).toMatchObject({ p2p: null, exchanges: '98.220000' });
    // The books of all three readings, whichever feed they were recorded under: (98.05 + 98.25 + 97.85) / 3.
    expect(today).toMatchObject({ exchanges: '98.050000' });
    // The P2P market's own two readings: 102.35 as read, and that level on the later books.
    const level = [carried.p2p.SELL_USDT, carried.p2p.BUY_USDT].map((rate) => Number(rate));
    expect(Number(today!.p2p)).toBeCloseTo((102.35 + (level[0]! + level[1]!) / 2) / 2, 5);
    // The same day as the rate pages have it: the P2P market's, wherever it was read.
    expect((await marketDays(t.app)).map((d) => d.mid)).toEqual([yesterday!.exchanges, today!.p2p]);
  });

  it('are given as whole days in India’s time: from a day on, or the last so many', async () => {
    const t = await database('two_markets_days');
    for (let i = 0; i < 4; i++) {
      await refresh(t.worker, ['98.19', '98.25'], market(['102.30', '102.40']));
      await pass(t, 24);
    }
    const all = await marketsDays(t.app, { days: 90 });
    expect(all).toHaveLength(4);
    expect(all.map((d) => d.day)).toEqual([...all.map((d) => d.day)].sort());
    // Every reading is a whole number of days old, so the last three days are yesterday and the day before it, and today has none.
    expect(await marketsDays(t.app, { days: 3 })).toEqual(all.slice(-2));
    expect(await marketsDays(t.app, { from: all[2]!.day })).toEqual(all.slice(2));
    expect(await marketsDays(t.app, { from: 'not a day' })).toEqual([]);
  });

  it('are given as a whole month, from its first midnight in India to its last, back to the first on record', async () => {
    const t = await database('two_markets_months');
    expect(await marketsFirst(t.app)).toBeNull();
    for (let i = 0; i < 4; i++) {
      await refresh(t.worker, ['98.19', '98.25'], market(['102.30', '102.40']));
      await pass(t, 24);
    }
    // India is five and a half hours ahead: these are the last second and the first of its days at both ends of November.
    const edges = ['2026-10-31T18:29:59Z', '2026-10-31T18:30:00Z', '2026-11-30T18:29:59Z', '2026-11-30T18:30:00Z'];
    await t.owner.transaction().execute(async (tx) => {
      await sql`set local session_replication_role = replica`.execute(tx);
      await sql`update rate_snapshot s set effective_at = (${edges}::timestamptz[])[n.at]
                  from (select id, row_number() over (partition by direction order by effective_at) as at from rate_snapshot) n where n.id = s.id`.execute(tx);
    });
    const of = async (month: string) => (await marketsDays(t.app, { month })).map((d) => d.day);
    expect(await of('2026-11')).toEqual(['2026-11-01', '2026-11-30']);
    expect(await of('2026-10')).toEqual(['2026-10-31']);
    expect(await of('2026-12')).toEqual(['2026-12-01']);
    for (const none of ['2026-09', '2026-13', '2026-1', 'no month']) expect(await of(none), none).toEqual([]);
    const first = await sql<{ id: string }>`select id::text as id from rate_snapshot where direction = 'SELL_USDT' order by effective_at limit 1`.execute(t.app);
    expect(await marketsFirst(t.app)).toEqual({ id: first.rows[0]!.id, day: '2026-10-31' });
  });

  it('take the books from the words of a reading made before they were recorded as figures, and from nothing that is not a price', async () => {
    const t = await database('two_markets_words');
    await refresh(t.worker, ['98.19', '98.25'], market(['102.30', '102.40']));
    const read = { p2p: { SELL_USDT: '102.300000', BUY_USDT: '102.400000' }, exchanges: { SELL_USDT: '98.190000', BUY_USDT: '98.250000' } };
    expect(await marketsNow(t.app)).toEqual(read);

    await retell(t, sql`after - 'books'`);
    expect(await marketsNow(t.app)).toEqual(read);
    expect(await marketsDays(t.app, { days: 1 })).toMatchObject([{ p2p: '102.350000', exchanges: '98.220000' }]);

    // Neither words nor figures: the P2P market is still there, and the exchanges are not known.
    await retell(t, sql`(after - 'read_from') || '{"books": {"rate": "NaN"}}'::jsonb`);
    expect(await marketsNow(t.app)).toEqual({ ...read, exchanges: nowhere });
    expect(await marketsDays(t.app, { days: 1 })).toMatchObject([{ p2p: '102.350000', exchanges: null }]);
  });
});
