import { sql } from 'kysely';
import {
  DomainError, type LastP2pReading, type MarketReferences, type MarketSides, P2P_CARRY_HOURS, Rate, requireText, requireUuid, withinP2pBand,
} from '@inrp2p/kernel';
import type { DirectionValue, Executor, TxContext } from '@inrp2p/db';
import { appendAudit } from '@inrp2p/audit';
import type { OperatorActor } from '@inrp2p/identity';
import { actorLabel, operatorCommand } from '@inrp2p/identity/command';
import { type ReferenceRateSnapshot, currentReferenceRate, recordReferenceRate } from './rates.ts';

/**
 * The pricing policy of the INRP2P exchange (ADR 0025): whether its clients get a firm price at once, and the guard-rails
 * of the automatic choice. None of it is a mark-up — the price comes from the traders' rates, the deal's costs and what
 * clients accepted; the policy only says how fresh the market reference must be, how far past it a price may go, how
 * acceptance is counted, and how price requests run. Append-only: its latest row is the policy (migration 0045).
 */
export interface PricingPolicy {
  readonly id: string;
  readonly autoQuote: boolean;
  readonly rfq: boolean;
  readonly referenceMaxAgeSeconds: number;
  readonly maxPremiumBps: number;
  readonly binBps: number;
  readonly learningDays: number;
  readonly rfqWindowSeconds: number;
  readonly rfqMaxTraders: number;
  readonly reason: string;
  readonly setBy: string;
  readonly setAt: Date;
}

export async function currentPricingPolicy(ex: Executor): Promise<PricingPolicy> {
  const r = await ex.selectFrom('pricing_policy').selectAll().orderBy('set_at', 'desc').orderBy('id', 'desc').limit(1).executeTakeFirst();
  if (!r) throw new DomainError('NOT_FOUND', 'no pricing policy is recorded');
  return {
    id: r.id, autoQuote: r.auto_quote, rfq: r.rfq, referenceMaxAgeSeconds: r.reference_max_age_seconds, maxPremiumBps: r.max_premium_bps, binBps: r.bin_bps,
    learningDays: r.learning_days, rfqWindowSeconds: r.rfq_window_seconds, rfqMaxTraders: r.rfq_max_traders, reason: r.reason, setBy: r.set_by, setAt: r.set_at,
  };
}

/**
 * The market reference of a direction when it is fresh enough for the policy to price on; null otherwise. Its age is
 * judged by the business clock (`inrp2p_now()`), the clock every quote's validity and every deadline is judged by.
 */
export async function freshReference(ex: Executor, direction: DirectionValue, policy: Pick<PricingPolicy, 'referenceMaxAgeSeconds'>): Promise<ReferenceRateSnapshot | null> {
  const ref = await currentReferenceRate(ex, direction);
  if (!ref) return null;
  const r = await sql<{ age: string }>`select floor(extract(epoch from (inrp2p_now() - ${ref.effectiveAt}::timestamptz)))::bigint::text as age`.execute(ex);
  const ageSeconds = Number.parseInt(r.rows[0]!.age, 10);
  return ageSeconds >= 0 && ageSeconds <= policy.referenceMaxAgeSeconds ? { ...ref, ageSeconds } : null;
}

/**
 * ADR 0028: the market references a trader's market rate may be derived from — each direction's while it is fresh enough
 * for the policy to price on, null otherwise. A side at a market rate has no rate without its own.
 */
export async function marketReferences(ex: Executor, policy?: Pick<PricingPolicy, 'referenceMaxAgeSeconds'>): Promise<MarketReferences> {
  const p = policy ?? (await currentPricingPolicy(ex));
  const [sell, buy] = await Promise.all([freshReference(ex, 'SELL_USDT', p), freshReference(ex, 'BUY_USDT', p)]);
  return {
    SELL_USDT: sell ? { snapshotId: sell.id, micro: sell.rate.micro } : null,
    BUY_USDT: buy ? { snapshotId: buy.id, micro: buy.rate.micro } : null,
  };
}

/**
 * The market reference as the public site may show it: the rate of each direction while it is fresh enough for the policy
 * to price on, and nothing else — no source, no time, no figure of INRP2P's own. It is the market's rate, not a price: the
 * page says so, and a client's firm price still comes from a quote.
 */
export interface PublicMarketRates {
  readonly SELL_USDT: string | null;
  readonly BUY_USDT: string | null;
}

export async function publicMarketRates(ex: Executor): Promise<PublicMarketRates> {
  const policy = await currentPricingPolicy(ex);
  const sell = await freshReference(ex, 'SELL_USDT', policy);
  const buy = await freshReference(ex, 'BUY_USDT', policy);
  return { SELL_USDT: sell?.rate.toDecimalString() ?? null, BUY_USDT: buy?.rate.toDecimalString() ?? null };
}

/**
 * The market's last day as a line for a glance (the workspace's ticker): the reference's mid — both directions averaged
 * — hour by hour, oldest first. It is the same append-only history the references are read from, nothing more; an hour
 * the feed did not report is simply missing. Empty when there is no history, and then no line is drawn.
 */
export async function marketTrail(ex: Executor, hours = 24): Promise<readonly string[]> {
  // Hours as a whole number within a week; anything else reads the default day.
  const span = Number.isInteger(hours) && hours >= 1 && hours <= 168 ? hours : 24;
  const rows = await sql<{ r: string }>`
    select (avg(rate_micro))::bigint::text as r
      from rate_snapshot
     where kind = 'REFERENCE'
       and effective_at > inrp2p_now() - make_interval(hours => ${span})
       and effective_at <= inrp2p_now()
     group by date_bin('1 hour', effective_at, timestamptz '2000-01-01')
     order by date_bin('1 hour', effective_at, timestamptz '2000-01-01')`.execute(ex);
  return rows.rows.map((x) => Rate.ofMicro(BigInt(x.r), 'REFERENCE').toDecimalString());
}

/** One day of the market as the public premium page shows it: the date in India and that day's mid. */
export interface MarketDay {
  /** `YYYY-MM-DD`, the day in India's time (IST). */
  readonly day: string;
  readonly mid: string;
}

/**
 * The market's days for the public USDT premium page: the reference's mid — both directions averaged — over each whole
 * day in India's time, oldest first, for the last `days` days (today so far included). Read from the same append-only
 * history as `marketTrail`; a day the feed did not report is simply missing.
 *
 * A day is one market's. On a day India's P2P market was read (ADR 0053), its average is of that market's readings alone,
 * the carried ones included: the exchanges' books stand some percent under it, and hours of them would make a day of
 * neither. A day with the books alone is theirs.
 */
export async function marketDays(ex: Executor, days = 30): Promise<readonly MarketDay[]> {
  // Days as a whole number within a year; anything else reads the default month.
  const span = Number.isInteger(days) && days >= 1 && days <= 366 ? days : 30;
  const rows = await sql<{ day: string; r: string }>`
    select to_char((effective_at at time zone 'Asia/Kolkata')::date, 'YYYY-MM-DD') as day,
           coalesce(avg(rate_micro) filter (where source in (${MARKET_FEED_SOURCES.P2P}, ${MARKET_FEED_SOURCES.CARRIED})), avg(rate_micro))::bigint::text as r
      from rate_snapshot
     where kind = 'REFERENCE'
       and effective_at > inrp2p_now() - make_interval(days => ${span})
       and effective_at <= inrp2p_now()
     group by 1
     order by 1`.execute(ex);
  return rows.rows.map((x) => ({ day: x.day, mid: Rate.ofMicro(BigInt(x.r), 'REFERENCE').toDecimalString() }));
}

export interface SetPricingPolicyPayload {
  /** The policy the person was looking at: a change made meanwhile is not overwritten. */
  readonly expectedPolicyId: string;
  readonly autoQuote?: boolean;
  readonly rfq?: boolean;
  readonly referenceMaxAgeSeconds?: number;
  readonly maxPremiumBps?: number;
  readonly binBps?: number;
  readonly learningDays?: number;
  readonly rfqWindowSeconds?: number;
  readonly rfqMaxTraders?: number;
  readonly reason: string;
}

const whole = (value: unknown, field: string, min: number, max: number): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new DomainError('INVALID_ARGUMENT', `${field} must be a whole number from ${min} to ${max}`, { field });
  }
  return value;
};

/**
 * `pricing.set_policy` — `pricing:configure` (⧗). A new row of the policy; prices already given keep the decision they
 * were made with (`auto_quote.policy_id`). Switching automatic prices on is refused while the market reference of either
 * direction is missing or older than the policy allows — a policy that could not price anything is not switched on
 * blind. Switching off is never refused: from then on every request waits for a person, as before.
 */
export function setPricingPolicy(actor: OperatorActor) {
  return operatorCommand(actor, 'pricing:configure', async (ctx, p: SetPricingPolicyPayload) => {
    const reason = requireText(p.reason, 'reason', 500);
    await sql`select pg_advisory_xact_lock(hashtext('inrp2p.pricing_policy'))`.execute(ctx.tx);
    const before = await currentPricingPolicy(ctx.tx);
    if (before.id !== requireUuid(p.expectedPolicyId, 'expectedPolicyId')) throw new DomainError('STALE_VERSION', 'the pricing policy changed since you opened it; reload and try again');
    const next = {
      autoQuote: p.autoQuote === undefined ? before.autoQuote : p.autoQuote === true,
      rfq: p.rfq === undefined ? before.rfq : p.rfq === true,
      referenceMaxAgeSeconds: p.referenceMaxAgeSeconds === undefined ? before.referenceMaxAgeSeconds : whole(p.referenceMaxAgeSeconds, 'referenceMaxAgeSeconds', 60, 3600),
      maxPremiumBps: p.maxPremiumBps === undefined ? before.maxPremiumBps : whole(p.maxPremiumBps, 'maxPremiumBps', 0, 500),
      binBps: p.binBps === undefined ? before.binBps : whole(p.binBps, 'binBps', 1, 100),
      learningDays: p.learningDays === undefined ? before.learningDays : whole(p.learningDays, 'learningDays', 1, 365),
      rfqWindowSeconds: p.rfqWindowSeconds === undefined ? before.rfqWindowSeconds : whole(p.rfqWindowSeconds, 'rfqWindowSeconds', 30, 900),
      rfqMaxTraders: p.rfqMaxTraders === undefined ? before.rfqMaxTraders : whole(p.rfqMaxTraders, 'rfqMaxTraders', 1, 20),
    };
    if (next.autoQuote && !before.autoQuote) {
      for (const direction of ['SELL_USDT', 'BUY_USDT'] as const) {
        if (!(await freshReference(ctx.tx, direction, next))) {
          throw new DomainError('MARKET_REFERENCE_STALE', `there is no market reference for ${direction === 'SELL_USDT' ? 'selling' : 'buying'} USDT within the last ${next.referenceMaxAgeSeconds} seconds: automatic prices would have nothing to be bounded by`);
        }
      }
    }
    const row = await ctx.tx
      .insertInto('pricing_policy')
      .values({
        auto_quote: next.autoQuote, rfq: next.rfq, reference_max_age_seconds: next.referenceMaxAgeSeconds, max_premium_bps: next.maxPremiumBps, bin_bps: next.binBps,
        learning_days: next.learningDays, rfq_window_seconds: next.rfqWindowSeconds, rfq_max_traders: next.rfqMaxTraders, reason, set_by: actorLabel(ctx),
      })
      .returning(['id'])
      .executeTakeFirstOrThrow();
    await appendAudit(ctx, {
      action: 'pricing.policy_set', entityType: 'pricing_policy', entityId: row.id,
      before: { policy_id: before.id, auto_quote: before.autoQuote, rfq: before.rfq, reference_max_age_seconds: before.referenceMaxAgeSeconds, max_premium_bps: before.maxPremiumBps, bin_bps: before.binBps, learning_days: before.learningDays, rfq_window_seconds: before.rfqWindowSeconds, rfq_max_traders: before.rfqMaxTraders },
      after: {
        auto_quote: next.autoQuote, rfq: next.rfq, reference_max_age_seconds: next.referenceMaxAgeSeconds, max_premium_bps: next.maxPremiumBps, bin_bps: next.binBps,
        learning_days: next.learningDays, rfq_window_seconds: next.rfqWindowSeconds, rfq_max_traders: next.rfqMaxTraders, reason,
      },
    });
    return { policyId: row.id };
  });
}

/**
 * The feeds a market reference is recorded under (`rate_snapshot.source`): India's P2P market as it was read (ADR 0053);
 * its last level carried on the exchanges' books while it cannot be read; and the books alone (ADR 0025 §2.6). The two
 * P2P feeds are apart so that "when was the P2P market last read" has one answer: a carried reading never renews the
 * reading it was carried from. What each source said goes into the audit event.
 */
export const MARKET_FEED_SOURCES = { P2P: 'FEED:india_p2p', CARRIED: 'FEED:india_p2p_carried', BOOKS: 'FEED:indian_books' } as const;
export type MarketFeed = keyof typeof MARKET_FEED_SOURCES;

/** A market reading to record: its two sides, what each source said, the feed it came from and the books it was read against. */
export interface MarketReferenceReading extends MarketSides {
  readonly source: string;
  /** The books, when the reading names none. */
  readonly feed?: MarketFeed;
  readonly books?: MarketSides;
}

const movedMoreThan = (from: bigint, to: bigint, bps: bigint): boolean => (to > from ? to - from : from - to) * 10_000n > from * bps;

/**
 * Publishes the market reference (`reference_rate_refresh`), under the system actor: the market's bid as the reference of
 * a client selling USDT, its ask as that of a client buying, under the feed it was read from (the books when the reading
 * names none). A direction whose price moved more than `maxJumpBps` from its last reference is not published — it may be a
 * broken feed; it waits for a reading that is near it again. A reference only bounds prices (FI-01, FI-108): it is never a
 * client's or a trader's rate.
 *
 * The way back from the books alone to the P2P market is not a jump of the market: the P2P market stands above the books
 * by itself. So it is judged like against like: the books now against the books last published, and the P2P price against
 * the books now, within its band (`withinP2pBand`). The way down, from the P2P market to the books, has no such pass:
 * past `maxJumpBps` no reference at all is better than one that far from the market.
 */
export async function recordMarketReference(ctx: TxContext, reading: MarketReferenceReading, maxJumpBps = 500n): Promise<{ recorded: DirectionValue[]; skipped: string[] }> {
  const recorded: DirectionValue[] = [];
  const skipped: string[] = [];
  const detail = requireText(reading.source, 'source', 200);
  const feed = MARKET_FEED_SOURCES[reading.feed ?? 'BOOKS'];
  for (const [direction, side] of [['SELL_USDT', 'bidMicro'], ['BUY_USDT', 'askMicro']] as const) {
    const micro = reading[side];
    if (micro <= 0n || micro > 100_000_000_000n) throw new DomainError('INVALID_RATE', 'a USDT price in rupees is a positive number');
    const rate = Rate.ofMicro(micro, 'REFERENCE');
    const books = reading.books ? Rate.ofMicro(reading.books[side], 'REFERENCE') : null;
    const last = await currentReferenceRate(ctx.tx, direction);
    if (last) {
      const back = books !== null && last.source === MARKET_FEED_SOURCES.BOOKS && feed !== MARKET_FEED_SOURCES.BOOKS ? books : null;
      const seen = back ?? rate;
      if (movedMoreThan(last.rate.micro, seen.micro, maxJumpBps)) {
        skipped.push(`${direction}: ${back ? 'the books at ' : ''}${seen.toDecimalString()} moved more than ${maxJumpBps} bps from ${last.rate.toDecimalString()}`);
        continue;
      }
      if (back && !withinP2pBand(micro, back.micro)) {
        skipped.push(`${direction}: ${rate.toDecimalString()} is outside the band of the books at ${back.toDecimalString()}`);
        continue;
      }
    }
    const { snapshotId } = await recordReferenceRate(ctx, { direction, rate, source: feed });
    // `books` is what the market's level is counted from once it cannot be read (`lastP2pReading`).
    await appendAudit(ctx, { action: 'rate.market_reference_read', entityType: 'rate_snapshot', entityId: snapshotId, after: { direction, rate, feed, read_from: detail, ...(books ? { books } : {}) } });
    recorded.push(direction);
  }
  return { recorded, skipped };
}

/**
 * The last time India's P2P market was read, from what was recorded then: each direction's last `FEED:india_p2p`
 * reference, and the books its audit event says it was read against. Nothing of it is kept in a process, so a release or
 * a restart forgets nothing. Null when it was not read within `P2P_CARRY_HOURS`, past which nothing is carried, or was
 * recorded without its books.
 */
export async function lastP2pReading(ex: Executor): Promise<LastP2pReading | null> {
  const r = await sql<{ direction: DirectionValue; rate_micro: bigint; books: string | null; age_ms: string }>`
    select d.direction, s.rate_micro, a.after #>> '{books,rate}' as books,
           floor(extract(epoch from (inrp2p_now() - s.effective_at)) * 1000)::bigint::text as age_ms
      from (values ('SELL_USDT'), ('BUY_USDT')) as d(direction)
     cross join lateral (
       select id, rate_micro, effective_at from rate_snapshot
        where kind = 'REFERENCE' and direction = d.direction and source = ${MARKET_FEED_SOURCES.P2P}
          and effective_at > inrp2p_now() - make_interval(hours => ${P2P_CARRY_HOURS})
        order by effective_at desc, id desc limit 1) s
      join audit_event a on a.entity_type = 'rate_snapshot' and a.entity_id = s.id::text and a.action = 'rate.market_reference_read'`.execute(ex);
  const sell = r.rows.find((x) => x.direction === 'SELL_USDT');
  const buy = r.rows.find((x) => x.direction === 'BUY_USDT');
  if (!sell?.books || !buy?.books) return null;
  return {
    bidMicro: sell.rate_micro, askMicro: buy.rate_micro,
    books: { bidMicro: Rate.parse(sell.books, 'REFERENCE').micro, askMicro: Rate.parse(buy.books, 'REFERENCE').micro },
    // The two are recorded together, unless one's own jump was refused: the older says how old the reading is.
    ageMs: Math.max(Number.parseInt(sell.age_ms, 10), Number.parseInt(buy.age_ms, 10)),
  };
}
