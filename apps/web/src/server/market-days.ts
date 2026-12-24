import { sql } from 'kysely';
import { Rate } from '@inrp2p/kernel';
import type { DirectionValue, Executor } from '@inrp2p/db';
import { MARKET_FEED_SOURCES, currentPricingPolicy, freshReference } from '@inrp2p/pricing';

/**
 * USDT in rupees on India's two markets, apart: its P2P market and its exchanges' books (ADR 0053 §8), for the public
 * premium page and its data file. Both come from what every five-minute reading left behind: the reference itself, under
 * the feed it was read from, and the books it was read against, which its audit event names. Only the site reads them.
 */

/** The feeds of the P2P market: as it was read, and its level carried over a gap in the read. Every other is the books. */
const P2P_FEEDS = sql`array[${MARKET_FEED_SOURCES.P2P}, ${MARKET_FEED_SOURCES.CARRIED}]::text[]`;

/**
 * The books a reading of the P2P market was made against, its own side of them, in micro-rupees. Its audit event has
 * them as figures since 2026-12-22 and before that in its text (`…; books 98.19/98.25`: the bid, then the ask). Only a
 * plain decimal is a price: a reading that names none has none, and does not take the other days down with it.
 */
const BOOKS_MICRO = sql`round(coalesce(
  substring(read.after #>> '{books,rate}' from '^[0-9]+(?:[.][0-9]+)?$'),
  substring(read.after ->> 'read_from' from case s.direction when 'SELL_USDT' then '; books ([0-9]+(?:[.][0-9]+)?)/' else '; books [0-9.]+/([0-9]+(?:[.][0-9]+)?)' end)
)::numeric * 1000000)`;

/** One day in India's time, and each market's average over it; null for a market no reading of that day has. */
export interface MarketsDay {
  /** `YYYY-MM-DD`. */
  readonly day: string;
  readonly p2p: string | null;
  readonly exchanges: string | null;
}

/** A price in micro-rupees, as the database adds it up, in the form a reference is written in. */
const decimal = (micro: string | null): string | null => (micro === null ? null : Rate.ofMicro(BigInt(micro), 'REFERENCE').toDecimalString());

/**
 * Each market's average, day by day, oldest first, today so far included: whole days in India's time, from `from` on or
 * the last `days` of them. Both directions count, so a day is the middle of buying and selling, as `marketDays` has it.
 * The books' average is over every reading of the day, whether they were the reference themselves or what it was checked
 * against; the P2P market's is over its own. A day nothing was read is not there.
 */
export async function marketsDays(ex: Executor, span: { readonly days: number } | { readonly from: string }): Promise<readonly MarketsDay[]> {
  const since = 'from' in span
    ? sql`${/^\d{4}-\d{2}-\d{2}$/.test(span.from) ? span.from : null}::date`
    : sql`(inrp2p_now() at time zone 'Asia/Kolkata')::date - (${Number.isInteger(span.days) && span.days >= 1 && span.days <= 400 ? span.days : 30}::int - 1)`;
  const rows = await sql<{ day: string; p2p: string | null; exchanges: string | null }>`
    select to_char(d.day, 'YYYY-MM-DD') as day, round(d.p2p)::bigint::text as p2p, round(d.exchanges)::bigint::text as exchanges
      from (
        select (s.effective_at at time zone 'Asia/Kolkata')::date as day,
               avg(s.rate_micro) filter (where s.source = any(${P2P_FEEDS})) as p2p,
               avg(case when s.source = any(${P2P_FEEDS}) then ${BOOKS_MICRO} else s.rate_micro end) as exchanges
          from rate_snapshot s
          -- One look-up a reading, by the audit's own index: a join would have the planner read the whole log for one day.
          left join lateral (
            select a.after from audit_event a
             where a.entity_type = 'rate_snapshot' and a.entity_id = s.id::text and a.action = 'rate.market_reference_read'
               and s.source = any(${P2P_FEEDS})
             limit 1) read on true
         where s.kind = 'REFERENCE' and s.direction in ('SELL_USDT', 'BUY_USDT')
           and s.effective_at >= (${since})::timestamp at time zone 'Asia/Kolkata' and s.effective_at <= inrp2p_now()
         group by 1) d
     order by d.day`.execute(ex);
  return rows.rows.map((r) => ({ day: r.day, p2p: decimal(r.p2p), exchanges: decimal(r.exchanges) }));
}

/** Both markets now, a price a direction; null where there is none fresh enough to show. */
export interface MarketsNow {
  readonly p2p: Readonly<Record<DirectionValue, string | null>>;
  readonly exchanges: Readonly<Record<DirectionValue, string | null>>;
}

/**
 * Both markets as the last reading has them, each direction only while it is fresh enough for the policy to price on
 * (`publicMarketRates`). While the reference stands on the books alone there is no P2P price to show, and it says so
 * rather than call theirs one.
 */
export async function marketsNow(ex: Executor): Promise<MarketsNow> {
  const policy = await currentPricingPolicy(ex);
  const read = async (direction: DirectionValue): Promise<{ p2p: string | null; exchanges: string | null }> => {
    const now = await freshReference(ex, direction, policy);
    if (!now) return { p2p: null, exchanges: null };
    const rate = now.rate.toDecimalString();
    if (now.source !== MARKET_FEED_SOURCES.P2P && now.source !== MARKET_FEED_SOURCES.CARRIED) return { p2p: null, exchanges: rate };
    const books = await sql<{ micro: string | null }>`
      select ${BOOKS_MICRO}::bigint::text as micro
        from audit_event read, rate_snapshot s
       where s.id = ${now.id} and read.entity_type = 'rate_snapshot' and read.entity_id = ${now.id}::text and read.action = 'rate.market_reference_read'
       limit 1`.execute(ex);
    return { p2p: rate, exchanges: decimal(books.rows[0]?.micro ?? null) };
  };
  const [sell, buy] = await Promise.all([read('SELL_USDT'), read('BUY_USDT')]);
  return { p2p: { SELL_USDT: sell.p2p, BUY_USDT: buy.p2p }, exchanges: { SELL_USDT: sell.exchanges, BUY_USDT: buy.exchanges } };
}
