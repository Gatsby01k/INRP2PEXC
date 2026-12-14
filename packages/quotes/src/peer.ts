import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import {
  DomainError, type MarketReferences, Money, type PeerEconomics, type PeerMeeting, type PeerMiddle, Rate, addAwakeMinutes, computePeerEconomics, fitPeerDeal, inrToUsdt, peerLimitInrMinor,
  peerMeeting, peerMiddle, requireUuid,
} from '@inrp2p/kernel';
import type { Db, DirectionValue, Executor, FixedSideValue, PeerMatchEndReason, TraderSide, TxContext } from '@inrp2p/db';
import { appendAudit } from '@inrp2p/audit';
import { enqueueOutbox } from '@inrp2p/outbox';
import { executeCommand } from '@inrp2p/commands';
import { type ClientActor, type OperatorActor, operatorCommand } from '@inrp2p/identity';
import { assertNewBusinessOpen, newBusinessState } from '@inrp2p/trades';
import { currentPricingPolicy, marketReferences, publishTraderRate } from '@inrp2p/pricing';
import { createTraderRoute, updateTraderRouteRegistration } from '@inrp2p/routes';
import { type OrderRow, closeUnstartedOrder, lockBlock, lockOrder, lockTrader } from '@inrp2p/trader-core';
import { type UsdtPath, networkFeePolicy, pricingOfUsdtTerms, recordQuoteNetworkFee, usdtNetworkTerms } from '@inrp2p/network';
import { lockRow, requireQuoteDecider } from './actors.ts';
import { memberClientCommand } from './desk-deals.ts';
import type { QuoteDeps } from './policy.ts';
import { businessNow } from './security.ts';

/**
 * One book (ADR 0033): a client waiting for a price is also a price for the other side. Two waiting requests meet; the one
 * that says yes first is the taker — its request is the trade's, it gets the quote — and the other is the maker: its
 * client acts as the route of that one deal through a personal trader profile (`status = 'PERSONAL'`), so the trade, the
 * escrow, the time to pay, the chat, a dispute, an unwind and every journal are the ordinary P2P code (ADR 0019).
 *
 * The taker's yes stands for an hour (`peer_match.taker_yes_until`); the maker's is "Start the deal". When the maker
 * starts, its order is accepted and the taker's quote is made in that transaction; the taker's standing yes accepts it in
 * the next (`peer.accept_standing`). Nothing touches the chain until both said yes.
 */

/**
 * How long a taker's yes stands — and so how long the maker has to start. Minutes of India's waking day (ADR 0047): the
 * night, 23:00 to 08:00 IST, is not counted, so a meeting made at midnight is still there in the morning.
 */
export const PEER_YES_MINUTES = 60;
/** A meeting's quote when the taker must say yes again (its standing yes could not be used): held like a waiting price. */
export const PEER_HELD_SECONDS = 600;
/** Strikes in this many days take a client out of the book… */
export const PEER_STRIKE_DAYS = 7;
/** …at this many. */
export const PEER_STRIKES_OUT = 3;
/** A price this close (basis points of the client's own) is worth telling the client about. */
export const PEER_NEARBY_BPS = 500;
/** And it is told about one at most this often, unless the price moved. */
export const PEER_TOLD_MINUTES = 60;
/** The other side of the book a meeting looks through, best price for the taker first. */
const BOOK_DEPTH = 50;
const SYSTEM = { type: 'SYSTEM' as const, id: null, surface: 'SYSTEM' as const };

// ---- the policy -------------------------------------------------------------------------------------------------------

export interface PeerPolicy {
  readonly id: string;
  readonly enabled: boolean;
  readonly feeBps: number;
  readonly minDealUsdtMinor: bigint;
  /** ADR 0054: Bazaar runs — sessions at 13:00 and 22:00 IST. Only while clients meet clients. */
  readonly bazaar: boolean;
  readonly setAt: string;
}

export async function currentPeerPolicy(ex: Executor): Promise<PeerPolicy> {
  const r = await ex.selectFrom('peer_policy').selectAll().orderBy('set_at', 'desc').orderBy('id', 'desc').limit(1).executeTakeFirst();
  if (!r) throw new DomainError('NOT_FOUND', 'no peer policy is recorded');
  return { id: r.id, enabled: r.enabled, feeBps: r.fee_bps, minDealUsdtMinor: r.min_deal_usdt_minor, bazaar: r.enabled && r.bazaar, setAt: r.set_at.toISOString() };
}

export interface SetPeerPolicyPayload {
  readonly enabled: boolean;
  /** Why, in the person's words — kept with the change. */
  readonly reason?: string;
  readonly feeBps?: number;
  /** Decimal USDT. */
  readonly minDealUsdt?: string;
  /** ADR 0054: Bazaar on or off; kept as it was when not said. Off whenever clients do not meet. */
  readonly bazaar?: boolean;
}

/**
 * `peer_policy.set` — whether waiting clients meet, INRP2P's fee on a meeting and its smallest deal, and whether Bazaar
 * runs (`pricing:configure`).
 */
export function setPeerPolicy(actor: OperatorActor) {
  return operatorCommand(actor, 'pricing:configure', async (ctx, p: SetPeerPolicyPayload) => {
    const before = await currentPeerPolicy(ctx.tx);
    const feeBps = p.feeBps ?? before.feeBps;
    if (!Number.isInteger(feeBps) || feeBps < 0 || feeBps > 100) throw new DomainError('INVALID_ARGUMENT', 'the fee is 0 to 100 basis points', { field: 'feeBps' });
    const min = p.minDealUsdt === undefined ? before.minDealUsdtMinor : Money.parse(p.minDealUsdt, 'USDT').minor;
    if (min < 1_000_000n || min > 100_000_000_000n) throw new DomainError('INVALID_ARGUMENT', 'the smallest meeting is 1 to 100,000 USDT', { field: 'minDealUsdt' });
    const enabled = p.enabled === true;
    if (p.bazaar === true && !enabled) throw new DomainError('INVALID_ARGUMENT', 'Bazaar needs clients meeting clients switched on', { field: 'bazaar' });
    const bazaar = enabled && (p.bazaar ?? before.bazaar);
    const row = await ctx.tx.insertInto('peer_policy')
      .values({ enabled, fee_bps: feeBps, min_deal_usdt_minor: min, bazaar, set_by: actor.userId })
      .returning(['id'])
      .executeTakeFirstOrThrow();
    await appendAudit(ctx, {
      action: 'peer_policy.set', entityType: 'peer_policy', entityId: row.id,
      before: { enabled: before.enabled, fee_bps: before.feeBps, min_deal_usdt: Money.ofMinor(before.minDealUsdtMinor, 'USDT'), bazaar: before.bazaar },
      after: { enabled, fee_bps: feeBps, min_deal_usdt: Money.ofMinor(min, 'USDT'), bazaar, reason: typeof p.reason === 'string' ? p.reason.trim().slice(0, 500) : null },
    });
    if (p.enabled && !before.enabled) await lookNow(ctx, null);
    return { id: row.id };
  });
}

// ---- the book ---------------------------------------------------------------------------------------------------------

export interface BookRequest {
  readonly id: string;
  readonly ref: string;
  readonly client_id: string;
  readonly direction: DirectionValue;
  readonly fixed_side: FixedSideValue;
  readonly requested_base_minor: bigint | null;
  readonly requested_quote_minor: bigint | null;
  readonly target_rate_micro: bigint | null;
  readonly bank_account_id: string | null;
  readonly crypto_wallet_id: string | null;
  readonly source_wallet_id: string | null;
  readonly status: string;
  readonly desk_id: string | null;
  readonly waiting_since: Date | null;
  readonly waiting_until: Date | null;
  readonly wait_hours: number | null;
  readonly peer_paused_at: Date | null;
  readonly peer_told_at: Date | null;
  readonly peer_told_rate_micro: bigint | null;
  /** ADR 0054: a seat in Bazaar — whose standing yes, since when (the queue's order). */
  readonly bazaar_seat_by: string | null;
  readonly bazaar_seat_at: Date | null;
  readonly created_by: string;
  readonly version: number;
}

const BOOK_COLUMNS = [
  'id', 'ref', 'client_id', 'direction', 'fixed_side', 'requested_base_minor', 'requested_quote_minor', 'target_rate_micro', 'bank_account_id', 'crypto_wallet_id',
  'source_wallet_id', 'status', 'desk_id', 'waiting_since', 'waiting_until', 'wait_hours', 'peer_paused_at', 'peer_told_at', 'peer_told_rate_micro', 'bazaar_seat_by', 'bazaar_seat_at',
  'created_by', 'version',
] as const;

export async function readBookRequest(ex: Executor, requestId: string): Promise<BookRequest> {
  const r = await ex.selectFrom('trade_request').select(BOOK_COLUMNS).where('id', '=', requireUuid(requestId, 'requestId')).executeTakeFirst();
  if (!r) throw new DomainError('NOT_FOUND', 'request not found');
  return r;
}

const amountOf = (r: BookRequest): bigint => (r.fixed_side === 'BASE' ? r.requested_base_minor : r.requested_quote_minor)!;
/** The side a client's request is as a route: a client selling USDT sells it to the taker; one buying buys it. */
const makerSideOf = (direction: DirectionValue): TraderSide => (direction === 'SELL_USDT' ? 'SELL_USDT' : 'BUY_USDT');

/** Where a maker's rupees and USDT come from and go back to — its own, active. */
export interface MakerDestinations {
  readonly bankAccountId: string;
  readonly walletId: string;
  readonly walletAddress: string;
  readonly bankName: string;
  readonly last4: string;
}

/** Strikes of a client in the last `PEER_STRIKE_DAYS`. */
export async function strikesOf(ex: Executor, clientId: string): Promise<number> {
  const r = await ex.selectFrom('peer_strike').select(({ fn }) => fn.countAll<string>().as('n'))
    .where('client_id', '=', clientId).where('created_at', '>', sql<Date>`inrp2p_now() - make_interval(days => ${PEER_STRIKE_DAYS})`)
    .executeTakeFirstOrThrow();
  return Number.parseInt(r.n, 10);
}

/** Deals a client completed, as a client or as a meeting's maker: what its peer limit grows with. */
export async function completedDealsOf(ex: Executor, clientId: string): Promise<number> {
  const r = await sql<{ n: string }>`
    select (select count(*) from trade where client_id = ${clientId} and lifecycle_state = 'COMPLETED')
         + (select count(*) from trader_order o join trader_profile t on t.id = o.trader_id
             where t.client_id = ${clientId} and t.status = 'PERSONAL' and o.status = 'COMPLETED') as n`.execute(ex);
  return Number.parseInt(r.rows[0]!.n, 10);
}

/**
 * Whether a waiting request's client can be the other side of a meeting now, and with what: an active client of the
 * exchange that is not a trader of the programme, with fewer strikes than take it out, no peer pause, and an active bank
 * account and wallet of its own — the rupees and the USDT go to and come back from them. A personal side serves one deal
 * at a time.
 */
export async function makerDestinationsOf(ex: Executor, r: BookRequest): Promise<MakerDestinations | null> {
  if (r.status !== 'OPEN' || r.desk_id !== null || r.waiting_until === null || r.peer_paused_at !== null) return null;
  const client = await ex.selectFrom('client').select(['status', 'exchange_access']).where('id', '=', r.client_id).executeTakeFirst();
  if (!client || client.status !== 'ACTIVE' || !client.exchange_access) return null;
  const profile = await ex.selectFrom('trader_profile').select(['id', 'status']).where('client_id', '=', r.client_id).executeTakeFirst();
  if (profile && profile.status !== 'PERSONAL') return null;
  if (profile) {
    const live = await ex.selectFrom('trader_order').select('id').where('trader_id', '=', profile.id).where('status', 'in', ['OFFERED', 'ACCEPTED', 'IN_PROGRESS']).executeTakeFirst();
    if (live) return null;
  }
  if ((await strikesOf(ex, r.client_id)) >= PEER_STRIKES_OUT) return null;
  const bank = await ex.selectFrom('bank_account').select(['id', 'bank_name', 'account_last4'])
    .where('client_id', '=', r.client_id).where('status', '=', 'ACTIVE')
    .$if(r.direction === 'SELL_USDT', (q) => q.where('id', '=', r.bank_account_id!))
    .orderBy('created_at').orderBy('id').executeTakeFirst();
  const wallet = await ex.selectFrom('crypto_wallet').select(['id', 'address'])
    .where('client_id', '=', r.client_id).where('status', '=', 'ACTIVE').where('purpose', '<>', 'SOURCE')
    .$if(r.direction === 'BUY_USDT', (q) => q.where('id', '=', r.crypto_wallet_id!))
    .orderBy(sql`id = ${r.source_wallet_id ?? r.crypto_wallet_id}`, 'desc').orderBy('created_at').orderBy('id').executeTakeFirst();
  if (!bank || !wallet) return null;
  return { bankAccountId: bank.id, walletId: wallet.id, walletAddress: wallet.address, bankName: bank.bank_name, last4: bank.account_last4 };
}

/** Whether two clients are one owner: a bank account or a wallet address on both files. They never meet. */
async function sameOwner(ex: Executor, a: string, b: string): Promise<boolean> {
  const r = await sql<{ shared: boolean }>`
    select exists (select 1 from bank_account x join bank_account y on y.account_hmac = x.account_hmac
                    where x.client_id = ${a} and y.client_id = ${b} and x.status <> 'ARCHIVED' and y.status <> 'ARCHIVED')
        or exists (select 1 from crypto_wallet x join crypto_wallet y on y.address = x.address
                    where x.client_id = ${a} and y.client_id = ${b} and x.status <> 'ARCHIVED' and y.status <> 'ARCHIVED') as shared`.execute(ex);
  return r.rows[0]!.shared;
}

/** What a meeting is priced on now: the policy, the market, and the network's allowance (GasFree), or why nothing. */
export interface BookContext {
  readonly policy: PeerPolicy;
  readonly market: MarketReferences;
  readonly allowanceMinor: bigint;
  /** ADR 0038: the path that allowance is — a meeting made now keeps it, and the account it counts on, until it starts. */
  readonly path: UsdtPath;
}

/** ADR 0034: read by the robot too — the book it points clients at is the book they will meet in. */
export async function bookContext(ex: Executor): Promise<BookContext | null> {
  const policy = await currentPeerPolicy(ex);
  if (!policy.enabled) return null;
  try {
    if ((await networkFeePolicy(ex)).resourceMode !== 'GASFREE') return null;
    const terms = await usdtNetworkTerms(ex, { funderTraderId: null });
    const market = await marketReferences(ex, await currentPricingPolicy(ex));
    return { policy, market, allowanceMinor: terms.allowanceUsdtMinor, path: terms.path };
  } catch (e) {
    if (e instanceof DomainError && (e.code === 'NETWORK_FEES_UNKNOWN' || e.code === 'NOT_FOUND')) return null;
    throw e;
  }
}

export interface PeerOffer {
  readonly maker: BookRequest;
  readonly meeting: Extract<PeerMeeting, { kind: 'CROSS' | 'GAP' }>;
  /** For a crossing: the meeting's economics at the largest size both allow; null for a gap. */
  readonly economics: PeerEconomics | null;
}

/** Whether rate `a` is better than `b` for a taker of this direction: a buyer pays less, a seller gets more. */
const betterFor = (direction: DirectionValue, a: bigint, b: bigint): boolean => (direction === 'BUY_USDT' ? a < b : a > b);

/**
 * The other client a taker would meet now, or the nearest one it does not cross — or null. Among those it crosses: the
 * best rate for the taker; at the same rate, the one that takes most of what the taker asked (each meeting is a deal of
 * its own, with its own network — fewer, larger ones cost both sides less); then the one that has waited longest.
 *
 * The other side is read best price first — a seller's lowest bound for a buyer, a buyer's highest for a seller, a request
 * with none at the market's reference — so a deep book never hides its best prices behind its oldest requests.
 * Read without locks: the meeting itself re-reads both under them.
 */
export async function bestPeerFor(ex: Executor, taker: BookRequest, book: BookContext, opts: { seatedOnly?: boolean } = {}): Promise<PeerOffer | null> {
  const prices = { bidMicro: book.market.SELL_USDT?.micro ?? null, askMicro: book.market.BUY_USDT?.micro ?? null };
  const takerBuys = taker.direction === 'BUY_USDT';
  // The others' own reference when they named no price: sellers the bid, buyers the ask.
  const reference = takerBuys ? prices.bidMicro : prices.askMicro;
  const others: BookRequest[] = await ex.selectFrom('trade_request as r').select(['r.id', 'r.ref', 'r.client_id', 'r.direction', 'r.fixed_side', 'r.requested_base_minor', 'r.requested_quote_minor',
    'r.target_rate_micro', 'r.bank_account_id', 'r.crypto_wallet_id', 'r.source_wallet_id', 'r.status', 'r.desk_id', 'r.waiting_since', 'r.waiting_until', 'r.wait_hours',
    'r.peer_paused_at', 'r.peer_told_at', 'r.peer_told_rate_micro', 'r.bazaar_seat_by', 'r.bazaar_seat_at', 'r.created_by', 'r.version'])
    .where('r.status', '=', 'OPEN').where('r.waiting_until', 'is not', null).where('r.desk_id', 'is', null).where('r.peer_paused_at', 'is', null)
    // ADR 0054: in a Bazaar session only a seat meets a seat — both yeses are given.
    .$if(opts.seatedOnly === true, (q) => q.where('r.bazaar_seat_at', 'is not', null))
    .where('r.direction', '<>', taker.direction).where('r.client_id', '<>', taker.client_id)
    .where(({ not, exists, selectFrom }) => not(exists(selectFrom('peer_match as pm').select('pm.id').where('pm.status', '=', 'WAITING_MAKER')
      .where((w) => w.or([w('pm.maker_request_id', '=', w.ref('r.id')), w('pm.taker_request_id', '=', w.ref('r.id'))])))))
    .orderBy(sql`coalesce(r.target_rate_micro, ${reference}::bigint) ${sql.raw(takerBuys ? 'asc' : 'desc')} nulls last`)
    .orderBy('r.waiting_since').orderBy('r.id').limit(BOOK_DEPTH).execute();
  if (others.length === 0) return null;
  const takerCap = peerLimitInrMinor(await completedDealsOf(ex, taker.client_id));
  const older = (a: BookRequest, b: BookRequest): boolean => {
    const at = a.waiting_since?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const bt = b.waiting_since?.getTime() ?? Number.MAX_SAFE_INTEGER;
    return at !== bt ? at < bt : a.id < b.id;
  };
  let cross: { maker: BookRequest; meeting: Extract<PeerMeeting, { kind: 'CROSS' }>; economics: PeerEconomics } | null = null;
  let gap: PeerOffer | null = null;
  for (const m of others) {
    const meeting = peerMeeting({ direction: taker.direction, limitMicro: taker.target_rate_micro }, { direction: m.direction, limitMicro: m.target_rate_micro }, prices, book.policy.feeBps);
    if (meeting.kind === 'NO_MARKET') continue;
    if (!(await makerDestinationsOf(ex, m)) || (await sameOwner(ex, taker.client_id, m.client_id))) continue;
    if (meeting.kind === 'CROSS') {
      // A worse rate than the one already found is never taken, whatever its size.
      if (cross && betterFor(taker.direction, cross.meeting.takerRateMicro, meeting.takerRateMicro)) continue;
      const makerCap = peerLimitInrMinor(await completedDealsOf(ex, m.client_id));
      const economics = fitPeerDeal({
        direction: taker.direction, fixedSide: taker.fixed_side, takerRateMicro: meeting.takerRateMicro, makerRateMicro: meeting.makerRateMicro,
        allowance: Money.ofMinor(book.allowanceMinor, 'USDT'),
        limits: { takerAmountMinor: amountOf(taker), maker: { fixedSide: m.fixed_side, amountMinor: amountOf(m) }, maxInrMinor: takerCap < makerCap ? takerCap : makerCap, minBaseMinor: book.policy.minDealUsdtMinor },
      });
      if (!economics) continue;
      const better = !cross
        || betterFor(taker.direction, meeting.takerRateMicro, cross.meeting.takerRateMicro)
        || economics.base.minor > cross.economics.base.minor
        || (economics.base.minor === cross.economics.base.minor && older(m, cross.maker));
      if (better) cross = { maker: m, meeting, economics };
    } else if (!gap || betterFor(taker.direction, meeting.takerMeetsAtMicro, (gap.meeting as Extract<PeerMeeting, { kind: 'GAP' }>).takerMeetsAtMicro)) {
      gap = { maker: m, meeting, economics: null };
    }
  }
  return cross ?? gap;
}

/** A meeting in the middle a taker could make now: the other client, both rates, and the deal at them. */
export interface PeerMiddleOffer {
  readonly maker: BookRequest;
  readonly middle: PeerMiddle;
  readonly economics: PeerEconomics;
}

/**
 * Whether the middle asks no more of either client than a price this close to its own (`PEER_NEARBY_BPS`): the buyer pays
 * at most that much over its bound, the seller gets at most that much under its own.
 */
function withinReach(mid: PeerMiddle, takerBuys: boolean): boolean {
  const buy = takerBuys ? mid.takerRateMicro : mid.makerRateMicro;
  const sell = takerBuys ? mid.makerRateMicro : mid.takerRateMicro;
  return (buy - mid.buyerBoundMicro) * 10_000n <= mid.buyerBoundMicro * BigInt(PEER_NEARBY_BPS)
    && (mid.sellerBoundMicro - sell) * 10_000n <= mid.sellerBoundMicro * BigInt(PEER_NEARBY_BPS);
}

/** Whether two requests already met in the middle once, either way round — then they are not offered it again (IX148). */
async function metInMiddle(ex: Executor, a: string, b: string): Promise<boolean> {
  const r = await ex.selectFrom('peer_match').select('id').where('halfway', '=', true)
    .where((w) => w.or([w.and([w('taker_request_id', '=', a), w('maker_request_id', '=', b)]), w.and([w('taker_request_id', '=', b), w('maker_request_id', '=', a)])]))
    .executeTakeFirst();
  return r !== undefined;
}

/**
 * ADR 0033 addendum (2026-12-01): the meeting in the middle a taker could make with the client its book shows nearest,
 * when their own prices do not cross — each gives up half the gap, INRP2P's fee split as in any meeting (`peerMiddle`).
 * Offered only when it asks neither side for more than a price this close to its own, the two have not met in the middle
 * before, and a deal of at least the smallest size fits both requests and both clients' limits.
 */
export async function middleFor(ex: Executor, taker: BookRequest, best: PeerOffer | null, book: BookContext): Promise<PeerMiddleOffer | null> {
  if (!best || best.meeting.kind !== 'GAP') return null;
  const m = best.maker;
  const prices = { bidMicro: book.market.SELL_USDT?.micro ?? null, askMicro: book.market.BUY_USDT?.micro ?? null };
  const middle = peerMiddle({ direction: taker.direction, limitMicro: taker.target_rate_micro }, { direction: m.direction, limitMicro: m.target_rate_micro }, prices, book.policy.feeBps);
  if (!middle || !withinReach(middle, taker.direction === 'BUY_USDT') || (await metInMiddle(ex, taker.id, m.id))) return null;
  const takerCap = peerLimitInrMinor(await completedDealsOf(ex, taker.client_id));
  const makerCap = peerLimitInrMinor(await completedDealsOf(ex, m.client_id));
  const economics = fitPeerDeal({
    direction: taker.direction, fixedSide: taker.fixed_side, takerRateMicro: middle.takerRateMicro, makerRateMicro: middle.makerRateMicro,
    allowance: Money.ofMinor(book.allowanceMinor, 'USDT'),
    limits: { takerAmountMinor: amountOf(taker), maker: { fixedSide: m.fixed_side, amountMinor: amountOf(m) }, maxInrMinor: takerCap < makerCap ? takerCap : makerCap, minBaseMinor: book.policy.minDealUsdtMinor },
  });
  return economics ? { maker: m, middle, economics } : null;
}

// ---- what a client sees -----------------------------------------------------------------------------------------------

/** Another client's price, as the client of `requestId` would deal at it — all-in for it. */
export interface PeerPriceView {
  /** READY: the two cross, it can meet at once; NEAR: the other client is that far from its own price. */
  readonly kind: 'READY' | 'NEAR';
  /** The rate this client would deal at, all-in. */
  readonly rate: string;
  /** For READY: what the meeting would be, in this client's terms. */
  readonly deal: { readonly base: string; readonly inr: string; readonly network: string } | null;
  /** About how much the other client wants, in whole USDT. */
  readonly otherAmountUsdt: string | null;
  /**
   * NEAR: the deal half way between the two clients (ADR 0033 addendum), when they may meet there — this client's rate,
   * all-in, and the deal at it. The other client is offered the same deal at its own middle rate.
   */
  readonly middle: { readonly rate: string; readonly deal: { readonly base: string; readonly inr: string; readonly network: string } } | null;
}

export interface LiveMeetingView {
  readonly ref: string;
  readonly role: 'TAKER' | 'MAKER';
  /** A meeting in the middle: the maker's start is its yes to a price half way between the two. */
  readonly halfway: boolean;
  readonly status: 'WAITING_MAKER' | 'STARTED' | 'ENDED';
  /** This client's own rate, all-in. */
  readonly rate: string;
  /** This client's own USDT (received or sent), the rupees, and its share of the network. */
  readonly base: string;
  readonly inr: string;
  readonly network: string;
  /** When the taker said yes, and until when that yes stands: the maker's time to start, less the night (ADR 0047). */
  readonly yesAt: string;
  readonly yesUntil: string;
  readonly orderRef: string | null;
  readonly tradeRef: string | null;
}

export interface PeerFacts {
  readonly enabled: boolean;
  readonly offer: PeerPriceView | null;
  readonly meeting: LiveMeetingView | null;
  /** A maker that stayed silent: not a price for others until it says it is still looking. */
  readonly paused: boolean;
}

const decimal = (micro: bigint): string => Rate.ofMicro(micro, 'CLIENT').toDecimalString();

async function meetingView(ex: Executor, pm: { id: string }, clientId: string): Promise<LiveMeetingView> {
  const m = await ex.selectFrom('peer_match as pm')
    .leftJoin('trader_order as o', 'o.id', 'pm.order_id')
    .leftJoin('trade as t', 't.id', 'pm.trade_id')
    .select(['pm.ref', 'pm.status', 'pm.taker_client_id', 'pm.taker_rate_micro', 'pm.maker_rate_micro', 'pm.base_minor', 'pm.inr_minor', 'pm.route_base_minor',
      'pm.network_allowance_minor', 'pm.taker_yes_at', 'pm.taker_yes_until', 'pm.halfway', 'o.ref as order_ref', 't.ref as trade_ref'])
    .where('pm.id', '=', pm.id).executeTakeFirstOrThrow();
  const taker = m.taker_client_id === clientId;
  const takerNet = m.network_allowance_minor / 2n;
  return {
    ref: m.ref, role: taker ? 'TAKER' : 'MAKER', halfway: m.halfway, status: m.status,
    rate: decimal(taker ? m.taker_rate_micro : m.maker_rate_micro),
    base: Money.ofMinor(taker ? m.base_minor : m.route_base_minor, 'USDT').toDecimalString(),
    inr: Money.ofMinor(m.inr_minor, 'INR').toDecimalString(),
    network: Money.ofMinor(taker ? takerNet : m.network_allowance_minor - takerNet, 'USDT').toDecimalString(),
    yesAt: m.taker_yes_at.toISOString(), yesUntil: m.taker_yes_until.toISOString(),
    orderRef: m.order_ref ?? null, tradeRef: m.trade_ref ?? null,
  };
}

/** ADR 0033: the book as a waiting client sees it — another client's best price, a meeting it is in, a pause. */
export async function peerFactsOf(ex: Executor, requestId: string): Promise<PeerFacts> {
  const r = await readBookRequest(ex, requestId);
  const live = await ex.selectFrom('peer_match').select(['id']).where('status', '=', 'WAITING_MAKER')
    .where((w) => w.or([w('taker_request_id', '=', r.id), w('maker_request_id', '=', r.id)])).executeTakeFirst();
  const book = r.status === 'OPEN' && r.desk_id === null ? await bookContext(ex) : null;
  const meeting = live ? await meetingView(ex, live, r.client_id) : null;
  if (!book || meeting || r.waiting_until === null) return { enabled: book !== null, offer: null, meeting, paused: r.peer_paused_at !== null };
  const best = await bestPeerFor(ex, r, book);
  const otherUsdt = (m: BookRequest): string | null => {
    const ref = (m.direction === 'SELL_USDT' ? book.market.SELL_USDT : book.market.BUY_USDT)?.micro ?? m.target_rate_micro;
    const usdt = m.fixed_side === 'BASE' ? m.requested_base_minor! : ref ? (m.requested_quote_minor! * 10_000_000_000n) / ref : null;
    return usdt === null ? null : (usdt / 1_000_000n).toString();
  };
  let offer: PeerPriceView | null = null;
  if (best?.meeting.kind === 'CROSS' && best.economics) {
    const e = best.economics;
    offer = {
      kind: 'READY', rate: decimal(best.meeting.takerRateMicro), otherAmountUsdt: otherUsdt(best.maker),
      deal: { base: e.base.toDecimalString(), inr: e.clientInr.toDecimalString(), network: e.clientNetworkBase.toDecimalString() }, middle: null,
    };
  } else if (best?.meeting.kind === 'GAP') {
    const own = r.target_rate_micro;
    const at = best.meeting.takerMeetsAtMicro;
    const near = own === null || (at > own ? at - own : own - at) * 10_000n <= own * BigInt(PEER_NEARBY_BPS);
    // The middle is offered even where the other's whole price is too far to be: it asks each side for half.
    const mid = await middleFor(ex, r, best, book);
    if (near || mid) {
      offer = {
        kind: 'NEAR', rate: decimal(at), deal: null, otherAmountUsdt: otherUsdt(best.maker),
        middle: mid
          ? { rate: decimal(mid.middle.takerRateMicro), deal: { base: mid.economics.base.toDecimalString(), inr: mid.economics.clientInr.toDecimalString(), network: mid.economics.clientNetworkBase.toDecimalString() } }
          : null,
      };
    }
  }
  return { enabled: true, offer, meeting, paused: r.peer_paused_at !== null };
}

// ---- what the desk sees -----------------------------------------------------------------------------------------------

/** Why the best price on the other side is no price for anyone now: the rules of `makerDestinationsOf`, in its order. */
export type DeskPeerBlock = 'PAUSED' | 'INACTIVE' | 'TRADER' | 'BUSY' | 'STRIKES' | 'NO_BANK' | 'NO_WALLET' | 'SAME_OWNER';

/**
 * A waiting request's place in the book, as the desk reads it: the other client it would meet now, the nearest one it
 * does not cross, or the meeting it is in; and when the best price on the other side cannot meet anyone, why. Rates are
 * decimal rupees per USDT, all-in for this request's client — what its own screen shows it.
 */
export type DeskPeerView =
  | { readonly kind: 'READY'; readonly otherRef: string; readonly rate: string }
  | {
    readonly kind: 'GAP';
    readonly otherRef: string;
    /** The other client's own price: its bound, or the market's when it named none (`otherAtMarket`). */
    readonly otherRate: string;
    readonly otherAtMarket: boolean;
    /** What this client would deal at to meet it. */
    readonly meetsAt: string;
    /** How far apart the two clients' prices are, in percent of the buyer's, to a tenth ("2.3"). */
    readonly gapPercent: string;
    /** The client's screen offers a meeting: the other's price within `PEER_NEARBY_BPS` of its own, or the middle. */
    readonly shown: boolean;
    /** This client's rate half way to the other (`middleFor`), offered to both; null where the middle is not offered. */
    readonly middleAt: string | null;
  }
  | { readonly kind: 'MEETING'; readonly otherRef: string; readonly role: 'TAKER' | 'MAKER'; readonly rate: string; readonly until: string; readonly halfway: boolean }
  | { readonly kind: 'BLOCKED'; readonly otherRef: string; readonly reason: DeskPeerBlock };

export interface DeskPeerBook {
  /** Clients meet clients is on, with a market and a network to price a meeting on. */
  readonly enabled: boolean;
  /** By request id. A waiting request with nobody on the other side has no entry. */
  readonly byRequest: Readonly<Record<string, DeskPeerView>>;
}

/** The waiting requests the desk's book reads at most, oldest wait first. */
const DESK_BOOK_LIMIT = 200;

/** Whether `a` has waited longer than `b` — the book's order at one price, as `bestPeerFor` keeps it. */
function waitedLonger(a: BookRequest, b: BookRequest): boolean {
  const at = a.waiting_since?.getTime() ?? Number.MAX_SAFE_INTEGER;
  const bt = b.waiting_since?.getTime() ?? Number.MAX_SAFE_INTEGER;
  return at !== bt ? at < bt : a.id < b.id;
}

/**
 * The book for the desk queue, every waiting request at once: the choice `bestPeerFor` makes for each (and the price
 * `peerFactsOf` shows its client), read in a fixed number of queries rather than a few per pair. Nothing is locked or
 * written; a meeting re-reads everything under its locks.
 */
export async function deskPeerBook(ex: Executor): Promise<DeskPeerBook> {
  const book = await bookContext(ex);
  if (!book) return { enabled: false, byRequest: {} };
  const waiting: BookRequest[] = await ex.selectFrom('trade_request').select(BOOK_COLUMNS)
    .where('status', '=', 'OPEN').where('waiting_until', 'is not', null).where('desk_id', 'is', null)
    .orderBy('waiting_since').orderBy('id').limit(DESK_BOOK_LIMIT).execute();
  if (waiting.length === 0) return { enabled: true, byRequest: {} };
  const ids = waiting.map((r) => r.id);
  const clientIds = [...new Set(waiting.map((r) => r.client_id))];

  const [meetings, makers, deals, owners, middles] = await Promise.all([
    ex.selectFrom('peer_match as pm')
      .innerJoin('trade_request as t', 't.id', 'pm.taker_request_id')
      .innerJoin('trade_request as m', 'm.id', 'pm.maker_request_id')
      .select(['pm.taker_request_id', 'pm.maker_request_id', 'pm.taker_rate_micro', 'pm.maker_rate_micro', 'pm.taker_yes_until', 'pm.halfway', 't.ref as taker_ref', 'm.ref as maker_ref'])
      .where('pm.status', '=', 'WAITING_MAKER')
      .where((w) => w.or([w('pm.taker_request_id', 'in', ids), w('pm.maker_request_id', 'in', ids)]))
      .execute(),
    // Each request as the other side of a meeting: the facts `makerDestinationsOf` reads one request at a time.
    sql<{ id: string; active: boolean; profile_status: string | null; busy: boolean; strikes: number; bank: boolean; wallet: boolean }>`
      select r.id,
             (c.status = 'ACTIVE' and c.exchange_access) as active,
             tp.status as profile_status,
             exists (select 1 from trader_order o where o.trader_id = tp.id and o.status in ('OFFERED', 'ACCEPTED', 'IN_PROGRESS')) as busy,
             (select count(*) from peer_strike s
               where s.client_id = r.client_id and s.created_at > inrp2p_now() - make_interval(days => ${PEER_STRIKE_DAYS}))::int as strikes,
             exists (select 1 from bank_account b where b.client_id = r.client_id and b.status = 'ACTIVE'
                      and (r.direction <> 'SELL_USDT' or b.id = r.bank_account_id)) as bank,
             exists (select 1 from crypto_wallet w where w.client_id = r.client_id and w.status = 'ACTIVE' and w.purpose <> 'SOURCE'
                      and (r.direction <> 'BUY_USDT' or w.id = r.crypto_wallet_id)) as wallet
        from trade_request r
        join client c on c.id = r.client_id
        left join trader_profile tp on tp.client_id = r.client_id
       where r.id = any(${ids}::uuid[])`.execute(ex),
    sql<{ client_id: string; n: number }>`
      select c.id as client_id,
             ((select count(*) from trade t where t.client_id = c.id and t.lifecycle_state = 'COMPLETED')
            + (select count(*) from trader_order o join trader_profile p on p.id = o.trader_id
                where p.client_id = c.id and p.status = 'PERSONAL' and o.status = 'COMPLETED'))::int as n
        from client c
       where c.id = any(${clientIds}::uuid[])`.execute(ex),
    // Two clients with a bank account or a wallet address in common are one owner (`sameOwner`): they never meet.
    sql<{ a: string; b: string }>`
      select x.client_id as a, y.client_id as b from bank_account x join bank_account y on y.account_hmac = x.account_hmac
       where x.client_id = any(${clientIds}::uuid[]) and y.client_id = any(${clientIds}::uuid[]) and x.client_id <> y.client_id
         and x.status <> 'ARCHIVED' and y.status <> 'ARCHIVED'
      union
      select x.client_id, y.client_id from crypto_wallet x join crypto_wallet y on y.address = x.address
       where x.client_id = any(${clientIds}::uuid[]) and y.client_id = any(${clientIds}::uuid[]) and x.client_id <> y.client_id
         and x.status <> 'ARCHIVED' and y.status <> 'ARCHIVED'`.execute(ex),
    // Two requests that met in the middle once are not offered it again (`metInMiddle`).
    ex.selectFrom('peer_match').select(['taker_request_id', 'maker_request_id']).where('halfway', '=', true)
      .where((w) => w.or([w('taker_request_id', 'in', ids), w('maker_request_id', 'in', ids)]))
      .execute(),
  ]);

  const byRequest: Record<string, DeskPeerView> = {};
  const inMeeting = new Set<string>();
  for (const m of meetings) {
    inMeeting.add(m.taker_request_id);
    inMeeting.add(m.maker_request_id);
    const until = m.taker_yes_until.toISOString();
    byRequest[m.taker_request_id] = { kind: 'MEETING', otherRef: m.maker_ref, role: 'TAKER', rate: decimal(m.taker_rate_micro), until, halfway: m.halfway };
    byRequest[m.maker_request_id] = { kind: 'MEETING', otherRef: m.taker_ref, role: 'MAKER', rate: decimal(m.maker_rate_micro), until, halfway: m.halfway };
  }
  const blockOf = new Map<string, DeskPeerBlock | null>();
  const pausedAt = new Map(waiting.map((r) => [r.id, r.peer_paused_at]));
  for (const f of makers.rows) {
    blockOf.set(f.id,
      pausedAt.get(f.id) ? 'PAUSED'
        : !f.active ? 'INACTIVE'
          : f.profile_status !== null && f.profile_status !== 'PERSONAL' ? 'TRADER'
            : f.profile_status !== null && f.busy ? 'BUSY'
              : f.strikes >= PEER_STRIKES_OUT ? 'STRIKES'
                : !f.bank ? 'NO_BANK'
                  : !f.wallet ? 'NO_WALLET'
                    : null);
  }
  const capOf = new Map(deals.rows.map((d) => [d.client_id, peerLimitInrMinor(d.n)]));
  const shared = new Set(owners.rows.map((o) => `${o.a}:${o.b}`));
  const metMiddle = new Set(middles.flatMap((x) => [`${x.taker_request_id}:${x.maker_request_id}`, `${x.maker_request_id}:${x.taker_request_id}`]));
  const prices = { bidMicro: book.market.SELL_USDT?.micro ?? null, askMicro: book.market.BUY_USDT?.micro ?? null };

  for (const taker of waiting) {
    if (inMeeting.has(taker.id)) continue;
    const takerBuys = taker.direction === 'BUY_USDT';
    // The other side best price first, then longest waiting — the order `bestPeerFor` reads it in.
    const reference = takerBuys ? prices.bidMicro : prices.askMicro;
    const keyOf = (m: BookRequest): bigint | null => m.target_rate_micro ?? reference;
    const others = waiting
      .filter((m) => m.direction !== taker.direction && m.client_id !== taker.client_id && !inMeeting.has(m.id))
      .sort((a, b) => {
        const ka = keyOf(a);
        const kb = keyOf(b);
        if (ka !== kb) {
          if (ka === null) return 1;
          if (kb === null) return -1;
          return (takerBuys ? ka < kb : ka > kb) ? -1 : 1;
        }
        return waitedLonger(a, b) ? -1 : 1;
      })
      .slice(0, BOOK_DEPTH);
    const takerCap = capOf.get(taker.client_id) ?? peerLimitInrMinor(0);
    let cross: { maker: BookRequest; rate: bigint; base: bigint } | null = null;
    let gap: { maker: BookRequest; at: bigint } | null = null;
    let blocked: { maker: BookRequest; reason: DeskPeerBlock } | null = null;
    for (const m of others) {
      const meeting = peerMeeting({ direction: taker.direction, limitMicro: taker.target_rate_micro }, { direction: m.direction, limitMicro: m.target_rate_micro }, prices, book.policy.feeBps);
      if (meeting.kind === 'NO_MARKET') continue;
      const fact = blockOf.get(m.id);
      const reason: DeskPeerBlock | null = fact === undefined ? 'INACTIVE' : fact ?? (shared.has(`${taker.client_id}:${m.client_id}`) ? 'SAME_OWNER' : null);
      if (reason) {
        blocked ??= { maker: m, reason };
        continue;
      }
      if (meeting.kind === 'CROSS') {
        if (cross && betterFor(taker.direction, cross.rate, meeting.takerRateMicro)) continue;
        const makerCap = capOf.get(m.client_id) ?? peerLimitInrMinor(0);
        const economics = fitPeerDeal({
          direction: taker.direction, fixedSide: taker.fixed_side, takerRateMicro: meeting.takerRateMicro, makerRateMicro: meeting.makerRateMicro,
          allowance: Money.ofMinor(book.allowanceMinor, 'USDT'),
          limits: { takerAmountMinor: amountOf(taker), maker: { fixedSide: m.fixed_side, amountMinor: amountOf(m) }, maxInrMinor: takerCap < makerCap ? takerCap : makerCap, minBaseMinor: book.policy.minDealUsdtMinor },
        });
        if (!economics) continue;
        const better = !cross
          || betterFor(taker.direction, meeting.takerRateMicro, cross.rate)
          || economics.base.minor > cross.base
          || (economics.base.minor === cross.base && waitedLonger(m, cross.maker));
        if (better) cross = { maker: m, rate: meeting.takerRateMicro, base: economics.base.minor };
      } else if (!gap || betterFor(taker.direction, meeting.takerMeetsAtMicro, gap.at)) {
        gap = { maker: m, at: meeting.takerMeetsAtMicro };
      }
    }
    if (cross) {
      byRequest[taker.id] = { kind: 'READY', otherRef: cross.maker.ref, rate: decimal(cross.rate) };
    } else if (gap) {
      const m = gap.maker;
      const own = taker.target_rate_micro;
      const ownBound = own ?? (takerBuys ? prices.askMicro : prices.bidMicro);
      const otherBound = m.target_rate_micro ?? (takerBuys ? prices.bidMicro : prices.askMicro);
      const buyer = takerBuys ? ownBound : otherBound;
      const seller = takerBuys ? otherBound : ownBound;
      const tenths = buyer !== null && seller !== null && buyer > 0n ? ((seller - buyer) * 1_000n + buyer / 2n) / buyer : 0n;
      const gapPercent = `${tenths / 10n}.${tenths % 10n}`;
      const near = own === null || (gap.at > own ? gap.at - own : own - gap.at) * 10_000n <= own * BigInt(PEER_NEARBY_BPS);
      // The middle, as `middleFor` offers it: within reach of both, the first time for these two, a deal that fits.
      const middle = peerMiddle({ direction: taker.direction, limitMicro: taker.target_rate_micro }, { direction: m.direction, limitMicro: m.target_rate_micro }, prices, book.policy.feeBps);
      const makerCap = capOf.get(m.client_id) ?? peerLimitInrMinor(0);
      const middleFits = middle !== null && withinReach(middle, takerBuys) && !metMiddle.has(`${taker.id}:${m.id}`) && fitPeerDeal({
        direction: taker.direction, fixedSide: taker.fixed_side, takerRateMicro: middle.takerRateMicro, makerRateMicro: middle.makerRateMicro,
        allowance: Money.ofMinor(book.allowanceMinor, 'USDT'),
        limits: { takerAmountMinor: amountOf(taker), maker: { fixedSide: m.fixed_side, amountMinor: amountOf(m) }, maxInrMinor: takerCap < makerCap ? takerCap : makerCap, minBaseMinor: book.policy.minDealUsdtMinor },
      }) !== null;
      byRequest[taker.id] = {
        // A gap has both bounds: a side with none is priced at its market, and with no market there is no meeting at all.
        kind: 'GAP', otherRef: m.ref, otherRate: decimal(otherBound!), otherAtMarket: m.target_rate_micro === null,
        meetsAt: decimal(gap.at), gapPercent, shown: near || middleFits, middleAt: middleFits ? decimal(middle.takerRateMicro) : null,
      };
    } else if (blocked) {
      byRequest[taker.id] = { kind: 'BLOCKED', otherRef: blocked.maker.ref, reason: blocked.reason };
    }
  }
  return { enabled: true, byRequest };
}

// ---- the maker's personal side ----------------------------------------------------------------------------------------

/**
 * The client's personal side for a meeting's direction: its PERSONAL profile (created the first time), the route of that
 * side and its block — kept on the client's own bank account and wallet of this request. Never a programme trader: no
 * approval, reserve, availability or price of its own. The caller holds the requests' locks; the profile is locked here.
 */
async function personalSideInTx(ctx: TxContext, maker: BookRequest, dest: MakerDestinations): Promise<{ traderId: string; routeId: string; blockId: string }> {
  const side = makerSideOf(maker.direction);
  let profile = await ctx.tx.selectFrom('trader_profile').select(['id', 'status', 'bank_account_id', 'wallet_id', 'offers_buy', 'offers_sell']).where('client_id', '=', maker.client_id).executeTakeFirst();
  const appliedBy = requireUuid(maker.created_by, 'maker');
  if (!profile) {
    const typicalUsdt = maker.fixed_side === 'BASE' ? maker.requested_base_minor! : 1_000_000n;
    const typicalInr = maker.fixed_side === 'QUOTE' ? maker.requested_quote_minor! : 100n;
    const created = await ctx.tx.insertInto('trader_profile')
      .values({
        client_id: maker.client_id, status: 'PERSONAL', offers_buy: side === 'BUY_USDT', offers_sell: side === 'SELL_USDT',
        typical_inr_minor: side === 'BUY_USDT' ? typicalInr : null, typical_usdt_minor: side === 'SELL_USDT' ? typicalUsdt : null,
        bank_account_id: dest.bankAccountId, wallet_id: dest.walletId, applied_by: appliedBy,
      })
      .returning(['id'])
      .executeTakeFirstOrThrow();
    await appendAudit(ctx, { action: 'peer.personal_side_opened', entityType: 'trader_profile', entityId: created.id, after: { client_id: maker.client_id, side, status: 'PERSONAL' } });
    profile = { id: created.id, status: 'PERSONAL', bank_account_id: dest.bankAccountId, wallet_id: dest.walletId, offers_buy: side === 'BUY_USDT', offers_sell: side === 'SELL_USDT' };
  }
  if (profile.status !== 'PERSONAL') throw new DomainError('PEER_NOT_AVAILABLE', 'this client trades as a trader: it meets clients through its own prices');
  await lockTrader(ctx, profile.id);
  const needsOffer = side === 'BUY_USDT' ? !profile.offers_buy : !profile.offers_sell;
  if (profile.bank_account_id !== dest.bankAccountId || profile.wallet_id !== dest.walletId || needsOffer) {
    await ctx.tx.updateTable('trader_profile')
      .set({
        bank_account_id: dest.bankAccountId, wallet_id: dest.walletId,
        ...(side === 'BUY_USDT' ? { offers_buy: true, typical_inr_minor: sql<bigint>`coalesce(typical_inr_minor, 100)` } : { offers_sell: true, typical_usdt_minor: sql<bigint>`coalesce(typical_usdt_minor, 1000000)` }),
        updated_at: sql<Date>`inrp2p_now()`, version: sql<number>`version + 1`,
      })
      .where('id', '=', profile.id).execute();
    await updateTraderRouteRegistration(ctx, { traderId: profile.id, registeredRouteAddress: dest.walletAddress, registeredPayoutIdentity: `${dest.bankName} ••••${dest.last4}`, reason: 'the client’s own details for this meeting' });
  }
  const block = await ctx.tx.selectFrom('trader_block').select(['id', 'route_id']).where('trader_id', '=', profile.id).where('side', '=', side).executeTakeFirst();
  if (block) return { traderId: profile.id, routeId: block.route_id, blockId: block.id };
  const route = await createTraderRoute(ctx, {
    traderId: profile.id,
    name: `Client ${maker.ref.slice(0, 40)} · ${side === 'BUY_USDT' ? 'Buy USDT' : 'Sell USDT'}`,
    direction: side === 'BUY_USDT' ? 'SELL_USDT' : 'BUY_USDT',
    registeredRouteAddress: dest.walletAddress,
    registeredPayoutIdentity: `${dest.bankName} ••••${dest.last4}`,
  });
  const created = await ctx.tx.insertInto('trader_block').values({ trader_id: profile.id, side, route_id: route.routeId }).returning(['id']).executeTakeFirstOrThrow();
  return { traderId: profile.id, routeId: route.routeId, blockId: created.id };
}

// ---- the taker says yes -----------------------------------------------------------------------------------------------

export interface MeetPayload {
  readonly requestId: string;
  /** The rate the client was shown and said yes to, all-in for it (decimal rupees per USDT). */
  readonly rate: string;
}

/** Locks two requests in id order (the global order within one table). */
export async function lockRequests(ctx: TxContext, ids: readonly string[]): Promise<void> {
  for (const id of [...new Set(ids)].sort()) await lockRow(ctx.tx, 'trade_request', 'trade_request', id);
}

/** A live meeting of a request, as taker or maker. */
export async function liveMatchOf(ex: Executor, requestId: string) {
  return ex.selectFrom('peer_match').selectAll().where('status', '=', 'WAITING_MAKER')
    .where((w) => w.or([w('taker_request_id', '=', requestId), w('maker_request_id', '=', requestId)])).executeTakeFirst();
}

/**
 * `peer.meet` — a waiting client meets another client's price it was shown. Its own bound moves to that price if it has
 * to (its own act, audited); the other client is offered the deal and has an hour to start it; this client's yes stands
 * that long. Refused when the price moved — the client is shown the new one.
 */
export function meetPeer(actor: ClientActor) {
  return memberClientCommand(actor, async (ctx, p: MeetPayload, clientId) => {
    await requireQuoteDecider(ctx.tx, actor.userId, clientId, { requireVerifiedEmail: false });
    await assertNewBusinessOpen(ctx.tx);
    const requestId = requireUuid(p.requestId, 'requestId');
    const shown = Rate.parse(p.rate, 'CLIENT').micro;
    await lockRow(ctx.tx, 'trade_request', 'trade_request', requestId);
    let taker = await readBookRequest(ctx.tx, requestId);
    if (taker.client_id !== clientId) throw new DomainError('NOT_FOUND', 'request not found');
    if (taker.status !== 'OPEN' || taker.desk_id !== null) throw new DomainError('REQUEST_NOT_OPEN', `request is ${taker.status}`);
    if (await liveMatchOf(ctx.tx, taker.id)) throw new DomainError('PEER_MATCH_LIVE', 'this request is already meeting another client');
    const book = await bookContext(ctx.tx);
    if (!book) throw new DomainError('PEER_OFF', 'meeting other clients is not open right now');

    // The client's own bound moves to the price it said yes to, if it has to — never the other way.
    const buy = taker.direction === 'BUY_USDT';
    const bound = taker.target_rate_micro;
    if (bound === null || (buy ? bound < shown : bound > shown)) {
      await ctx.tx.updateTable('trade_request').set({ target_rate_micro: shown, last_activity_at: sql<Date>`inrp2p_now()`, version: taker.version + 1 }).where('id', '=', taker.id).execute();
      await appendAudit(ctx, { action: 'request.bound_moved', entityType: 'trade_request', entityId: taker.id, before: { target_rate: bound === null ? null : Rate.ofMicro(bound, 'CLIENT') }, after: { target_rate: Rate.ofMicro(shown, 'CLIENT'), to_meet: true } });
      taker = await readBookRequest(ctx.tx, taker.id);
    }
    // A request that never waited starts waiting now: it stays open, and the search goes on, while the other side decides.
    if (taker.waiting_until === null) {
      const now = await businessNow(ctx.tx);
      const until = new Date(now.getTime() + (taker.wait_hours ?? 24) * 3_600_000);
      await ctx.tx.updateTable('trade_request').set({ waiting_since: now, waiting_until: until, no_price_reason: 'NO_OFFER', version: taker.version + 1 }).where('id', '=', taker.id).execute();
      taker = await readBookRequest(ctx.tx, taker.id);
    }

    const best = await bestPeerFor(ctx.tx, taker, book);
    if (!best || best.meeting.kind !== 'CROSS' || !best.economics) throw new DomainError('PEER_PRICE_MOVED', 'that price is not there any more');
    await lockRow(ctx.tx, 'trade_request', 'trade_request', best.maker.id);
    const maker = await readBookRequest(ctx.tx, best.maker.id);
    const dest = await makerDestinationsOf(ctx.tx, maker);
    if (!dest || (await liveMatchOf(ctx.tx, maker.id))) throw new DomainError('PEER_PRICE_MOVED', 'that price is not there any more');
    const meeting = best.meeting;
    if (betterFor(taker.direction, shown, meeting.takerRateMicro)) throw new DomainError('PEER_PRICE_MOVED', `the price is now ₹${decimal(meeting.takerRateMicro)}`, { rate: decimal(meeting.takerRateMicro) });
    const { matchRef, yesUntil } = await openMeetingInTx(ctx, actor.userId, book, taker, maker, dest, {
      takerRateMicro: meeting.takerRateMicro, makerRateMicro: meeting.makerRateMicro, midMicro: meeting.midMicro, economics: best.economics, halfway: false,
    });
    return { matchRef, yesUntil };
  });
}

/**
 * `peer.meet_middle` — ADR 0033 addendum: a waiting client says yes to the deal half way between its own price and the
 * nearest other client's (`middleFor`), as it was shown. Neither client's own price moves: this client's yes stands an
 * hour, and the other is offered the same deal at its own middle rate — its "Start the deal" is its yes. Should it not
 * start, both keep looking at their own prices, nobody is struck, and the two are not offered the middle again.
 */
export function meetMiddle(actor: ClientActor) {
  return memberClientCommand(actor, async (ctx, p: MeetPayload, clientId) => {
    await requireQuoteDecider(ctx.tx, actor.userId, clientId, { requireVerifiedEmail: false });
    await assertNewBusinessOpen(ctx.tx);
    const requestId = requireUuid(p.requestId, 'requestId');
    const shown = Rate.parse(p.rate, 'CLIENT').micro;
    await lockRow(ctx.tx, 'trade_request', 'trade_request', requestId);
    let taker = await readBookRequest(ctx.tx, requestId);
    if (taker.client_id !== clientId) throw new DomainError('NOT_FOUND', 'request not found');
    if (taker.status !== 'OPEN' || taker.desk_id !== null) throw new DomainError('REQUEST_NOT_OPEN', `request is ${taker.status}`);
    if (await liveMatchOf(ctx.tx, taker.id)) throw new DomainError('PEER_MATCH_LIVE', 'this request is already meeting another client');
    const book = await bookContext(ctx.tx);
    if (!book) throw new DomainError('PEER_OFF', 'meeting other clients is not open right now');
    if (taker.waiting_until === null) {
      const now = await businessNow(ctx.tx);
      const until = new Date(now.getTime() + (taker.wait_hours ?? 24) * 3_600_000);
      await ctx.tx.updateTable('trade_request').set({ waiting_since: now, waiting_until: until, no_price_reason: 'NO_OFFER', version: taker.version + 1 }).where('id', '=', taker.id).execute();
      taker = await readBookRequest(ctx.tx, taker.id);
    }

    const offer = await middleFor(ctx.tx, taker, await bestPeerFor(ctx.tx, taker, book), book);
    if (!offer) throw new DomainError('PEER_PRICE_MOVED', 'that price is not there any more');
    const rate = offer.middle.takerRateMicro;
    if (betterFor(taker.direction, shown, rate)) throw new DomainError('PEER_PRICE_MOVED', `the middle is now ₹${decimal(rate)}`, { rate: decimal(rate) });
    await lockRow(ctx.tx, 'trade_request', 'trade_request', offer.maker.id);
    const maker = await readBookRequest(ctx.tx, offer.maker.id);
    const dest = await makerDestinationsOf(ctx.tx, maker);
    if (!dest || (await liveMatchOf(ctx.tx, maker.id)) || maker.target_rate_micro !== offer.maker.target_rate_micro) {
      throw new DomainError('PEER_PRICE_MOVED', 'that price is not there any more');
    }
    const mid = book.market.SELL_USDT && book.market.BUY_USDT ? (book.market.SELL_USDT.micro + book.market.BUY_USDT.micro) / 2n : null;
    const { matchRef, yesUntil } = await openMeetingInTx(ctx, actor.userId, book, taker, maker, dest, {
      takerRateMicro: rate, makerRateMicro: offer.middle.makerRateMicro, midMicro: mid, economics: offer.economics, halfway: true,
    });
    return { matchRef, yesUntil };
  });
}

/**
 * A meeting made: the maker's personal side offered the deal at its rate, the taker's yes — `takerUserId`'s — standing for
 * an hour (or until the maker's wait ends), both told. The rates and the economics are the caller's — a crossing's or a
 * middle's. A Bazaar meeting (ADR 0054) names its session and tells nobody here: its maker's seat starts it at once.
 */
export async function openMeetingInTx(
  ctx: TxContext,
  takerUserId: string,
  book: BookContext,
  taker: BookRequest,
  maker: BookRequest,
  dest: MakerDestinations,
  deal: { takerRateMicro: bigint; makerRateMicro: bigint; midMicro: bigint | null; economics: PeerEconomics; halfway: boolean },
  opts: { bazaarAt?: Date } = {},
): Promise<{ matchId: string; matchRef: string; yesUntil: string }> {
  const e = deal.economics;
  const sideOf = await personalSideInTx(ctx, maker, dest);
  const now = await businessNow(ctx.tx);
  // The maker's hour runs while India is awake (ADR 0047): one given in the night starts at 08:00 IST.
  const until = addAwakeMinutes(now, PEER_YES_MINUTES);
  const yesUntil = maker.waiting_until! < until ? maker.waiting_until! : until;
  const order = await ctx.tx.insertInto('trader_order')
    .values({
      trader_id: sideOf.traderId, block_id: sideOf.blockId, route_id: sideOf.routeId, trade_request_id: taker.id, side: makerSideOf(maker.direction),
      base_minor: e.routeBase.minor, inr_minor: e.clientInr.minor, rate_micro: deal.makerRateMicro,
      capacity_minor: taker.direction === 'SELL_USDT' ? e.clientInr.minor : e.routeBase.minor,
      planned_client_rate_micro: deal.takerRateMicro, offered_by: `PEER:${taker.ref}`, offer_expires_at: yesUntil,
    })
    .returning(['id', 'ref'])
    .executeTakeFirstOrThrow();
  const pm = await ctx.tx.insertInto('peer_match')
    .values({
      policy_id: book.policy.id, taker_request_id: taker.id, maker_request_id: maker.id, taker_client_id: taker.client_id, maker_client_id: maker.client_id,
      maker_trader_id: sideOf.traderId, direction: taker.direction, fixed_side: taker.fixed_side,
      amount_minor: taker.fixed_side === 'BASE' ? e.base.minor : e.clientInr.minor,
      taker_rate_micro: deal.takerRateMicro, maker_rate_micro: deal.makerRateMicro, reference_mid_micro: deal.midMicro, fee_bps: book.policy.feeBps,
      base_minor: e.base.minor, inr_minor: e.clientInr.minor, route_base_minor: e.routeBase.minor, network_allowance_minor: e.networkFeeBase.minor,
      usdt_path: book.path, halfway: deal.halfway, bazaar_at: opts.bazaarAt ?? null,
      taker_yes_by: takerUserId, taker_yes_at: now, taker_yes_until: yesUntil, order_id: order.id,
    })
    .returning(['id', 'ref'])
    .executeTakeFirstOrThrow();
  await ctx.tx.updateTable('trade_request').set({ last_activity_at: sql<Date>`inrp2p_now()` }).where('id', 'in', [taker.id, maker.id]).execute();
  await appendAudit(ctx, {
    action: 'peer.met', entityType: 'peer_match', entityId: pm.id,
    after: {
      ref: pm.ref, taker_request_id: taker.id, maker_request_id: maker.id, order_id: order.id, direction: taker.direction, halfway: deal.halfway,
      taker_rate: Rate.ofMicro(deal.takerRateMicro, 'CLIENT'), maker_rate: Rate.ofMicro(deal.makerRateMicro, 'ROUTE'),
      base: e.base, inr: e.clientInr, maker_base: e.routeBase, network: e.networkFeeBase, taker_network: e.clientNetworkBase, net_margin: e.netMarginBase,
      fee_bps: book.policy.feeBps, yes_until: yesUntil, by: takerUserId, ...(opts.bazaarAt ? { bazaar_at: opts.bazaarAt } : {}),
    },
  });
  if (!opts.bazaarAt) {
    // One event per person told (an inbox row is one event's): the maker is asked to start, the taker told its yes stands.
    await enqueueOutbox(ctx, { type: 'peer.offered', aggregateType: 'peer_match', aggregateId: pm.id, payload: { matchId: pm.id, clientId: maker.client_id, role: 'MAKER' } });
    await enqueueOutbox(ctx, { type: 'peer.waiting', aggregateType: 'peer_match', aggregateId: pm.id, payload: { matchId: pm.id, clientId: taker.client_id, role: 'TAKER' } });
  }
  return { matchId: pm.id, matchRef: pm.ref, yesUntil: yesUntil.toISOString() };
}

// ---- the maker starts -------------------------------------------------------------------------------------------------

async function matchByRef(ex: Executor, ref: unknown) {
  if (typeof ref !== 'string' || !/^PM-[0-9A-Za-z-]{1,40}$/.test(ref)) throw new DomainError('NOT_FOUND', 'meeting not found');
  const m = await ex.selectFrom('peer_match').selectAll().where('ref', '=', ref).executeTakeFirst();
  if (!m) throw new DomainError('NOT_FOUND', 'meeting not found');
  return m;
}

/**
 * `peer.start` — the maker says yes. Its order is accepted at the meeting's rate, its side holds the deal, and the
 * taker's quote is made at once; the taker's standing yes accepts it in the next step (`peer.accept_standing`). The
 * network is priced on the path the meeting was made on (ADR 0038) at the fees read now. If those fees were read anew
 * and only the taker's amounts moved, the taker is asked again instead, its quote held ten minutes. If the maker's own
 * amounts moved, nobody said yes to this deal: the meeting ends here (`over`) with no strike — its maker did start —
 * and both are looked at again.
 */
export function startPeer(actor: ClientActor) {
  return memberClientCommand(actor, async (ctx, p: { matchRef: string }, clientId) => {
    await requireQuoteDecider(ctx.tx, actor.userId, clientId, { requireVerifiedEmail: false });
    await assertNewBusinessOpen(ctx.tx);
    const m0 = await matchByRef(ctx.tx, p.matchRef);
    if (m0.maker_client_id !== clientId) throw new DomainError('NOT_FOUND', 'meeting not found');
    await lockRequests(ctx, [m0.taker_request_id, m0.maker_request_id]);
    return startMeetingInTx(ctx, m0.id, actor.userId);
  });
}

export interface MeetingStart {
  readonly matchId: string;
  readonly matchRef: string;
  readonly quoteRef: string | null;
  /** The taker's standing yes may accept the quote now (`completePeerStart`). */
  readonly standing: boolean;
  /** The maker's own amounts moved: the meeting ended here, with no strike. */
  readonly over: boolean;
}

/**
 * A meeting started by its maker's yes — `makerUserId`'s, said now (`peer.start`) or given in advance as a Bazaar seat
 * (ADR 0054). The caller holds both requests' locks and has checked who may say it.
 */
export async function startMeetingInTx(ctx: TxContext, matchId: string, makerUserId: string): Promise<MeetingStart> {
  const m = await ctx.tx.selectFrom('peer_match').selectAll().where('id', '=', matchId).executeTakeFirstOrThrow();
  const now = await businessNow(ctx.tx);
  if (m.status !== 'WAITING_MAKER' || m.taker_yes_until <= now) throw new DomainError('PEER_MATCH_OVER', 'this meeting is over: the other client is no longer waiting for you');
  const taker = await readBookRequest(ctx.tx, m.taker_request_id);
  const maker = await readBookRequest(ctx.tx, m.maker_request_id);
  if (taker.status !== 'OPEN' || maker.status !== 'OPEN') throw new DomainError('PEER_MATCH_OVER', 'this meeting is over');

  await lockTrader(ctx, m.maker_trader_id);
  const order = await lockOrder(ctx, m.order_id!);
  if (order.status !== 'OFFERED' || order.offer_expires_at <= now) throw new DomainError('PEER_MATCH_OVER', 'this meeting is over');

  // The deal as it stands now: the network at the fees read now, on the path the meeting counted (and the account it
  // kept for itself); a different allowance moves the amounts, and the taker is asked again.
  const terms = await usdtNetworkTerms(ctx.tx, { funderTraderId: null, path: m.usdt_path });
  const e = computePeerEconomics(m.fixed_side === 'BASE'
    ? { direction: m.direction, fixedSide: 'BASE', amount: Money.ofMinor(m.amount_minor, 'USDT'), takerRateMicro: m.taker_rate_micro, makerRateMicro: m.maker_rate_micro, allowance: Money.ofMinor(terms.allowanceUsdtMinor, 'USDT') }
    : { direction: m.direction, fixedSide: 'QUOTE', amount: Money.ofMinor(m.amount_minor, 'INR'), takerRateMicro: m.taker_rate_micro, makerRateMicro: m.maker_rate_micro, allowance: Money.ofMinor(terms.allowanceUsdtMinor, 'USDT') });
  const same = e.base.minor === m.base_minor && e.clientInr.minor === m.inr_minor && e.routeBase.minor === m.route_base_minor;
  if (!same && (e.routeBase.minor !== order.base_minor || e.clientInr.minor !== order.inr_minor)) {
    // Ended in this transaction, not refused: a refusal would leave the meeting waiting for a start that can never
    // succeed, and its maker struck for a silence it did not keep. Its offered order, locked above, closes with it.
    await closeUnstartedOrder(ctx, order, 'WITHDRAWN', 'REQUEST_CLOSED', peerCloseNote('TERMS_CHANGED'));
    await endMeetingInTx(ctx, m.id, 'TERMS_CHANGED', { closeOrder: false });
    return { matchId: m.id, matchRef: m.ref, quoteRef: null, standing: false, over: true };
  }

  const snapshot = await publishTraderRate(ctx, { routeId: order.route_id, direction: m.direction, rate: Rate.ofMicro(m.maker_rate_micro, 'ROUTE') });
  const expiresAt = new Date(now.getTime() + PEER_HELD_SECONDS * 1000);
  const holdUntil = new Date(expiresAt.getTime() + 60_000);
  const block = await lockBlock(ctx, order.block_id);
  const reserved = block.reserved_minor + order.capacity_minor;
  await ctx.tx.updateTable('trader_block')
    .set({ capacity_minor: block.capacity_minor > reserved ? block.capacity_minor : reserved, reserved_minor: reserved, updated_at: sql<Date>`inrp2p_now()`, version: block.version + 1 })
    .where('id', '=', block.id).execute();
  await ctx.tx.updateTable('trader_order')
    .set({ status: 'ACCEPTED', accepted_at: now, accepted_by: makerUserId, route_rate_snapshot_id: snapshot.snapshotId, hold_until: holdUntil, version: order.version + 1 })
    .where('id', '=', order.id).execute();

  const quote = await ctx.tx.insertInto('quote')
    .values({
      trade_request_id: taker.id, client_id: taker.client_id, direction: m.direction, fixed_side: m.fixed_side,
      base_minor: e.base.minor, quote_inr_minor: e.clientInr.minor, client_rate_micro: m.taker_rate_micro, route_rate_micro: m.maker_rate_micro,
      route_rate_snapshot_id: snapshot.snapshotId, route_id: order.route_id, route_value_inr_minor: e.routeInr.minor, gross_margin_inr_minor: e.grossMargin.minor,
      route_base_minor: e.routeBase.minor, gross_margin_base_minor: e.grossMarginBase.minor, network_fee_base_minor: e.networkFeeBase.minor,
      client_network_base_minor: e.clientNetworkBase.minor, network: 'TRON', bank_account_id: taker.bank_account_id, crypto_wallet_id: taker.crypto_wallet_id,
      valid_for_seconds: PEER_HELD_SECONDS, is_counter: false, negative_margin_reason: null, created_by: 'SYSTEM:peer_match',
    })
    .returning(['id', 'ref'])
    .executeTakeFirstOrThrow();
  // A meeting keeps INRP2P's fee, not the policy's minimum margin: its terms say so (the network is the clients').
  const network = pricingOfUsdtTerms({ ...terms, minNetMarginInrMinor: 0n }, { direction: m.direction, clientRateMicro: m.taker_rate_micro, grossMarginBaseMinor: e.grossMarginBase.minor, traderOrderId: order.id });
  await recordQuoteNetworkFee(ctx, quote.id, network);
  await ctx.tx.updateTable('quote').set({ status: 'SENT', sent_at: now, expires_at: expiresAt, sent_by: 'SYSTEM:peer_match' }).where('id', '=', quote.id).execute();
  await ctx.tx.updateTable('trade_request').set({ status: 'QUOTED', waiting_until: null, last_activity_at: sql<Date>`inrp2p_now()`, version: taker.version + 1 }).where('id', '=', taker.id).execute();
  await ctx.tx.updateTable('peer_match').set({ maker_yes_by: makerUserId, maker_yes_at: now, quote_id: quote.id }).where('id', '=', m.id).execute();
  await appendAudit(ctx, {
    action: 'peer.started', entityType: 'peer_match', entityId: m.id,
    after: { ref: m.ref, order_id: order.id, quote_id: quote.id, quote_ref: quote.ref, by: makerUserId, terms_held: same, expires_at: expiresAt, ...(m.bazaar_at ? { bazaar_at: m.bazaar_at } : {}) },
  });
  if (!same) {
    await endMatchRow(ctx, m.id, 'TERMS_CHANGED');
    await enqueueOutbox(ctx, { type: 'quote.sent', aggregateType: 'quote', aggregateId: quote.id, payload: { quoteId: quote.id, expiresAt: expiresAt.toISOString(), clientId: taker.client_id, held: true } });
  }
  return { matchId: m.id, matchRef: m.ref, quoteRef: quote.ref as string | null, standing: same, over: false };
}

/** The trade a meeting's quote opened: the maker's request closes MATCHED and the meeting is STARTED. Called by acceptance. */
export async function peerTradeOpenedInTx(ctx: TxContext, input: { quoteId: string; tradeId: string; tradeRef: string; routeId: string }): Promise<void> {
  const personal = await ctx.tx.selectFrom('liquidity_route as r').innerJoin('trader_profile as t', 't.id', 'r.trader_id').select('t.id')
    .where('r.id', '=', input.routeId).where('t.status', '=', 'PERSONAL').executeTakeFirst();
  if (!personal) return;
  const m = await ctx.tx.selectFrom('peer_match').selectAll().where('quote_id', '=', input.quoteId).executeTakeFirst();
  if (!m) throw new DomainError('INVALID_ARGUMENT', 'a quote on a client’s personal side belongs to a meeting');
  if (m.status === 'WAITING_MAKER') {
    await ctx.tx.updateTable('peer_match').set({ status: 'STARTED', trade_id: input.tradeId }).where('id', '=', m.id).execute();
  }
  // The maker's request is done: its client is the other side of this trade. Updated in place — the request lock was taken
  // by the meeting's start; acceptance comes after it in the global order.
  const maker = await ctx.tx.selectFrom('trade_request').select(['status', 'version']).where('id', '=', m.maker_request_id).executeTakeFirstOrThrow();
  if (maker.status === 'OPEN') {
    await ctx.tx.updateTable('trade_request')
      .set({ status: 'MATCHED', status_reason: `the other side of ${input.tradeRef}`, waiting_until: null, closed_at: sql<Date>`inrp2p_now()`, last_activity_at: sql<Date>`inrp2p_now()`, version: maker.version + 1 })
      .where('id', '=', m.maker_request_id).execute();
    await appendAudit(ctx, { action: 'request.matched', entityType: 'trade_request', entityId: m.maker_request_id, before: { status: 'OPEN' }, after: { status: 'MATCHED', trade_id: input.tradeId, match: m.ref } });
  }
  // What the meeting did not take of either request keeps looking, in its place in line.
  const dealt = await ctx.tx.selectFrom('quote').select(['base_minor', 'quote_inr_minor', 'route_base_minor']).where('id', '=', input.quoteId).executeTakeFirstOrThrow();
  for (const role of ['TAKER', 'MAKER'] as const) await continueRestInTx(ctx, m, role, dealt);
  await appendAudit(ctx, { action: 'peer.deal_started', entityType: 'peer_match', entityId: m.id, after: { ref: m.ref, trade_id: input.tradeId, trade_ref: input.tradeRef } });
  await enqueueOutbox(ctx, { type: 'peer.deal_started', aggregateType: 'peer_match', aggregateId: m.id, payload: { matchId: m.id, tradeId: input.tradeId, clientId: m.maker_client_id, role: 'MAKER' } });
  // ADR 0054: a Bazaar's buyer said its yes hours ago, as a seat — it is told its deal started too.
  if (m.bazaar_at) {
    await enqueueOutbox(ctx, { type: 'peer.deal_started', aggregateType: 'peer_match', aggregateId: m.id, payload: { matchId: m.id, tradeId: input.tradeId, clientId: m.taker_client_id, role: 'TAKER' } });
  }
}

/**
 * What a meeting did not take of a request keeps looking (ADR 0033 §2.3, amended 2026-11-30): a request of its own for the
 * rest — the same client, terms, bound, destination, place in line and end — that names the one it continues. A seller of
 * 1,000 USDT met for 300 still sells its 700 without asking again, and without going to the back of the line.
 *
 * Only what can still be a deal is carried: at least the smallest meeting, with time left of its wait, while new business
 * is open, and never beside another request its client already has open. The amount a side dealt is the accepted quote's:
 * the taker's own USDT or rupees, the maker's USDT (its share of the network in it) or the deal's rupees.
 */
async function continueRestInTx(
  ctx: TxContext,
  m: { id: string; ref: string; policy_id: string; taker_request_id: string; maker_request_id: string; taker_rate_micro: bigint; maker_rate_micro: bigint },
  role: 'TAKER' | 'MAKER',
  dealt: { base_minor: bigint; quote_inr_minor: bigint; route_base_minor: bigint | null },
): Promise<void> {
  const r = await ctx.tx.selectFrom('trade_request').selectAll().where('id', '=', role === 'TAKER' ? m.taker_request_id : m.maker_request_id).executeTakeFirstOrThrow();
  if (r.desk_id !== null || r.waiting_since === null) return;
  const asked = (r.fixed_side === 'BASE' ? r.requested_base_minor : r.requested_quote_minor)!;
  const took = r.fixed_side === 'QUOTE' ? dealt.quote_inr_minor : role === 'TAKER' ? dealt.base_minor : (dealt.route_base_minor ?? dealt.base_minor);
  const rest = asked - took;
  if (rest <= 0n) return;
  const policy = await ctx.tx.selectFrom('peer_policy').select('min_deal_usdt_minor').where('id', '=', m.policy_id).executeTakeFirstOrThrow();
  const ownRate = Rate.ofMicro(role === 'TAKER' ? m.taker_rate_micro : m.maker_rate_micro, 'CLIENT');
  const restUsdt = r.fixed_side === 'BASE' ? rest : inrToUsdt(Money.ofMinor(rest, 'INR'), ownRate, 'DOWN').minor;
  if (restUsdt < policy.min_deal_usdt_minor) return;
  const now = await businessNow(ctx.tx);
  const until = new Date(r.waiting_since.getTime() + (r.wait_hours ?? 24) * 3_600_000);
  if (until <= now || (await newBusinessState(ctx.tx)).paused) return;
  const open = await ctx.tx.selectFrom('trade_request').select('id').where('client_id', '=', r.client_id).where('desk_id', 'is', null)
    .where('status', 'in', ['OPEN', 'QUOTED']).where('id', '<>', r.id).executeTakeFirst();
  const carried = await ctx.tx.selectFrom('trade_request').select('id').where('continues_request_id', '=', r.id).executeTakeFirst();
  if (open || carried) return;
  const row = await ctx.tx.insertInto('trade_request')
    .values({
      client_id: r.client_id, direction: r.direction, fixed_side: r.fixed_side,
      requested_base_minor: r.fixed_side === 'BASE' ? rest : null, requested_quote_minor: r.fixed_side === 'QUOTE' ? rest : null,
      target_rate_micro: r.target_rate_micro, bank_account_id: r.bank_account_id, crypto_wallet_id: r.crypto_wallet_id, source_wallet_id: r.source_wallet_id,
      desk_id: null, desk_deal_link_id: null, channel: r.channel, created_by: r.created_by, continues_request_id: r.id,
      waiting_since: r.waiting_since, waiting_until: until, wait_hours: r.wait_hours, no_price_reason: 'NO_OFFER',
      // ADR 0054: a seated request's rest keeps the seat — the same yes, and its place in the session's line.
      bazaar_seat_by: r.bazaar_seat_by, bazaar_seat_at: r.bazaar_seat_at,
    })
    .returning(['id', 'ref'])
    .executeTakeFirstOrThrow();
  const amount = r.fixed_side === 'BASE' ? Money.ofMinor(rest, 'USDT') : Money.ofMinor(rest, 'INR');
  await appendAudit(ctx, {
    action: 'request.continued', entityType: 'trade_request', entityId: row.id,
    after: { ref: row.ref, continues: r.ref, match: m.ref, role, client_id: r.client_id, direction: r.direction, fixed_side: r.fixed_side, amount, waiting_since: r.waiting_since, waiting_until: until },
  });
  await enqueueOutbox(ctx, { type: 'client.request_continued', aggregateType: 'trade_request', aggregateId: row.id, payload: { requestId: row.id, clientId: r.client_id, continues: r.id } });
  await lookNow(ctx, r.direction);
}

// ---- endings ----------------------------------------------------------------------------------------------------------

/** Ends a live meeting's row; the caller has settled its order. */
async function endMatchRow(ctx: TxContext, matchId: string, reason: PeerMatchEndReason): Promise<void> {
  await ctx.tx.updateTable('peer_match').set({ status: 'ENDED', end_reason: reason, ended_at: sql<Date>`inrp2p_now()` }).where('id', '=', matchId).execute();
}

/**
 * Ends a live meeting: a silent maker gets a strike and its request a pause, both clients are told, and both requests are
 * looked at again. With `closeOrder`, its maker's offered order is closed here too — for a caller that has locked nothing
 * past the two requests; otherwise the request's own closing takes it (the taker's), or the peer sweep does (`closeEndedOffers`).
 * The caller holds the locks of the requests whose state it changes.
 */
export async function endMeetingInTx(ctx: TxContext, matchId: string, reason: PeerMatchEndReason, opts: { closeOrder?: boolean } = {}): Promise<void> {
  const m = await ctx.tx.selectFrom('peer_match').selectAll().where('id', '=', matchId).executeTakeFirstOrThrow();
  if (m.status !== 'WAITING_MAKER') return;
  if (m.order_id && opts.closeOrder !== false) {
    await lockTrader(ctx, m.maker_trader_id);
    const order: OrderRow = await lockOrder(ctx, m.order_id);
    if (order.status === 'OFFERED') await closeUnstartedOrder(ctx, order, reason === 'MAKER_DECLINED' ? 'DECLINED' : reason === 'MAKER_SILENT' ? 'EXPIRED' : 'WITHDRAWN', 'REQUEST_CLOSED', peerCloseNote(reason));
  }
  await endMatchRow(ctx, m.id, reason);
  // A maker silent on its own price is struck and paused; one silent on a middle it never asked for only lets it pass.
  if (reason === 'MAKER_SILENT' && !m.halfway) {
    await ctx.tx.insertInto('peer_strike').values({ client_id: m.maker_client_id, kind: 'MAKER_SILENT', peer_match_id: m.id }).onConflict((oc) => oc.doNothing()).execute();
    await ctx.tx.updateTable('trade_request').set({ peer_paused_at: sql<Date>`inrp2p_now()` }).where('id', '=', m.maker_request_id).where('status', '=', 'OPEN').execute();
  }
  await appendAudit(ctx, { action: 'peer.ended', entityType: 'peer_match', entityId: m.id, before: { status: 'WAITING_MAKER' }, after: { status: 'ENDED', reason } });
  // Each side is told what it did not do itself.
  if (reason !== 'MAKER_DECLINED' && reason !== 'MAKER_WITHDREW') {
    await enqueueOutbox(ctx, { type: 'peer.ended', aggregateType: 'peer_match', aggregateId: m.id, payload: { matchId: m.id, reason, clientId: m.maker_client_id, role: 'MAKER' } });
  }
  if (reason !== 'TAKER_WITHDREW') {
    await enqueueOutbox(ctx, { type: 'peer.ended', aggregateType: 'peer_match', aggregateId: m.id, payload: { matchId: m.id, reason, clientId: m.taker_client_id, role: 'TAKER' } });
  }
  await lookNow(ctx, null);
}

const peerCloseNote = (reason: PeerMatchEndReason): string =>
  reason === 'MAKER_DECLINED' ? 'You did not start this deal.'
    : reason === 'MAKER_SILENT' ? 'The hour to start this deal passed.'
      : reason === 'TERMS_CHANGED' ? 'The network’s fee changed before this deal started. We are looking again.'
        : 'The other client is no longer waiting.';

/**
 * A request that closes or changes ends its live meeting first — as taker or as maker. Called by every path that closes a
 * request (withdraw, replace, decline, expire, the end of a wait) while it holds that request's lock.
 */
export async function endMeetingsOfRequestInTx(ctx: TxContext, requestId: string, reason: 'TAKER_WITHDREW' | 'MAKER_WITHDREW' | 'CLOSED'): Promise<void> {
  const m = await liveMatchOf(ctx.tx, requestId);
  if (!m) return;
  // Only the meeting's own row and its notes: no lock is taken here, so any closing path may call it right after locking
  // its request — the taker's offered order closes with the taker's request, the maker's with the peer sweep.
  await endMeetingInTx(ctx, m.id, reason === 'CLOSED' ? 'CLOSED' : m.taker_request_id === requestId ? 'TAKER_WITHDREW' : 'MAKER_WITHDREW', { closeOrder: false });
}

/** Offered orders of meetings that ended without closing them (a maker's request withdrawn): closed, one step each. */
async function closeEndedOffers(db: Db, limit: number): Promise<number> {
  const due = await db.selectFrom('peer_match as pm').innerJoin('trader_order as o', 'o.id', 'pm.order_id').select(['o.id', 'pm.maker_trader_id', 'pm.end_reason'])
    .where('pm.status', '=', 'ENDED').where('o.status', '=', 'OFFERED').limit(limit).execute();
  for (const d of due) {
    await step(db, 'peer.close_offer', { orderId: d.id }, async (ctx) => {
      await lockTrader(ctx, d.maker_trader_id);
      const order = await lockOrder(ctx, d.id);
      if (order.status === 'OFFERED') await closeUnstartedOrder(ctx, order, 'WITHDRAWN', 'REQUEST_CLOSED', peerCloseNote(d.end_reason ?? 'CLOSED'));
    });
  }
  return due.length;
}

/** `peer.decline` — the maker does not start this one. No strike: it said so. */
export function declinePeer(actor: ClientActor) {
  return memberClientCommand(actor, async (ctx, p: { matchRef: string }, clientId) => {
    const m = await matchByRef(ctx.tx, p.matchRef);
    if (m.maker_client_id !== clientId) throw new DomainError('NOT_FOUND', 'meeting not found');
    await lockRequests(ctx, [m.taker_request_id, m.maker_request_id]);
    const live = await ctx.tx.selectFrom('peer_match').select('status').where('id', '=', m.id).executeTakeFirstOrThrow();
    if (live.status !== 'WAITING_MAKER') throw new DomainError('PEER_MATCH_OVER', 'this meeting is over');
    await endMeetingInTx(ctx, m.id, 'MAKER_DECLINED');
    return { status: 'DECLINED' as const };
  });
}

/** `peer.still_looking` — a maker that stayed silent says it is still looking: its request is a price for others again. */
export function stillLooking(actor: ClientActor) {
  return memberClientCommand(actor, async (ctx, p: { requestId: string }, clientId) => {
    const id = requireUuid(p.requestId, 'requestId');
    await lockRow(ctx.tx, 'trade_request', 'trade_request', id);
    const r = await readBookRequest(ctx.tx, id);
    if (r.client_id !== clientId) throw new DomainError('NOT_FOUND', 'request not found');
    if (r.status !== 'OPEN' || r.waiting_until === null) throw new DomainError('REQUEST_NOT_OPEN', 'this request is not waiting');
    if (r.peer_paused_at === null) return { paused: false };
    await ctx.tx.updateTable('trade_request').set({ peer_paused_at: null, last_activity_at: sql<Date>`inrp2p_now()`, version: r.version + 1 }).where('id', '=', id).execute();
    await appendAudit(ctx, { action: 'request.still_looking', entityType: 'trade_request', entityId: id, after: { peer_paused: false } });
    await lookNow(ctx, null);
    return { paused: false };
  });
}

// ---- the standing yes, in its own step ---------------------------------------------------------------------------------

export type StandingResult = 'ACCEPTED' | 'GONE';

/**
 * The step after a maker started (`peer.start`), in its own transaction: the taker's quote is accepted on its standing
 * yes, by the user who said it, while it stands. Run right after the start by the same request (the app holds the custody
 * adapter a selling taker's escrow address comes from); if it cannot be done that way — the taker's rights changed, its
 * hour passed — the quote stays held for the taker to accept itself, the meeting ends, and the taker is told its price is
 * ready. The peer sweep does the same for a start whose second step never ran.
 */
export async function completePeerStart(db: Db, accept: (ctx: TxContext, quoteId: string, userId: string) => Promise<unknown>, matchId: string): Promise<StandingResult> {
  try {
    const out = await executeCommand(db, {
      authorize: async () => {},
      handle: async (ctx): Promise<StandingResult> => {
        const m = await ctx.tx.selectFrom('peer_match').selectAll().where('id', '=', requireUuid(matchId, 'matchId')).executeTakeFirstOrThrow();
        if (m.status !== 'WAITING_MAKER' || !m.quote_id) return 'GONE';
        await lockRequests(ctx, [m.taker_request_id, m.maker_request_id]);
        await accept(ctx, m.quote_id, m.taker_yes_by);
        return 'ACCEPTED';
      },
    }, { name: 'peer.accept_standing', actor: SYSTEM, payload: { matchId }, idempotencyKey: `peer_standing:${matchId}`, financial: true });
    return out.result;
  } catch (e) {
    if (!(e instanceof DomainError)) throw e;
    await askTakerAgain(db, matchId, e.code);
    return 'GONE';
  }
}

/** The taker's standing yes could not be used: the meeting ends and its quote, held, is the taker's to accept. */
async function askTakerAgain(db: Db, matchId: string, why: string): Promise<void> {
  await step(db, 'peer.standing_refused', { matchId }, async (ctx) => {
    const m = await ctx.tx.selectFrom('peer_match').selectAll().where('id', '=', matchId).executeTakeFirstOrThrow();
    if (m.status !== 'WAITING_MAKER' || !m.quote_id) return;
    await lockRequests(ctx, [m.taker_request_id, m.maker_request_id]);
    await endMatchRow(ctx, m.id, 'TAKER_SILENT');
    await appendAudit(ctx, { action: 'peer.standing_refused', entityType: 'peer_match', entityId: m.id, after: { code: why.slice(0, 80), quote_id: m.quote_id } });
    const q = await ctx.tx.selectFrom('quote').select(['expires_at', 'client_id', 'status']).where('id', '=', m.quote_id).executeTakeFirstOrThrow();
    if (q.status === 'SENT') {
      await enqueueOutbox(ctx, { type: 'quote.sent', aggregateType: 'quote', aggregateId: m.quote_id, payload: { quoteId: m.quote_id, expiresAt: q.expires_at!.toISOString(), clientId: q.client_id, held: true } });
    }
  });
}

// ---- the sweep: silent makers and prices near yours -------------------------------------------------------------------

export interface PeerSweepReport {
  readonly ended: number;
  readonly told: number;
  readonly failures: readonly { readonly id: string; readonly code: string; readonly message: string }[];
}

/**
 * `peer_sweep` (cron, every minute): a meeting whose hour passed with no start ends — its maker gets a strike and a pause —
 * and waiting clients near another client's price are told once (an hour apart, unless it moved).
 */
export async function runPeerSweep(db: Db, limit = 100): Promise<PeerSweepReport> {
  const failures: { id: string; code: string; message: string }[] = [];
  let ended = 0;
  let told = 0;
  const due = await db.selectFrom('peer_match').select(['id', 'taker_request_id', 'maker_request_id']).where('status', '=', 'WAITING_MAKER').where('quote_id', 'is', null)
    .where('taker_yes_until', '<=', sql<Date>`inrp2p_now()`).orderBy('taker_yes_until').limit(limit).execute();
  for (const m of due) {
    try {
      await step(db, 'peer.end_silent', { matchId: m.id }, async (ctx) => {
        await lockRequests(ctx, [m.taker_request_id, m.maker_request_id]);
        await endMeetingInTx(ctx, m.id, 'MAKER_SILENT');
      });
      ended += 1;
    } catch (e) {
      failures.push({ id: m.id, code: e instanceof DomainError ? e.code : 'UNEXPECTED', message: (e instanceof Error ? e.message : String(e)).slice(0, 300) });
    }
  }
  await closeEndedOffers(db, limit).catch((e: unknown) => failures.push({ id: 'close_offers', code: e instanceof DomainError ? e.code : 'UNEXPECTED', message: (e instanceof Error ? e.message : String(e)).slice(0, 300) }));
  // A start whose second step never ran (the app went away between them): the taker is asked to accept its held price.
  const stranded = await db.selectFrom('peer_match').select('id').where('status', '=', 'WAITING_MAKER').where('quote_id', 'is not', null)
    .where('maker_yes_at', '<=', sql<Date>`inrp2p_now() - interval '2 minutes'`).limit(limit).execute();
  for (const m of stranded) {
    try {
      await askTakerAgain(db, m.id, 'STEP_NOT_RUN');
    } catch (e) {
      failures.push({ id: m.id, code: e instanceof DomainError ? e.code : 'UNEXPECTED', message: (e instanceof Error ? e.message : String(e)).slice(0, 300) });
    }
  }
  if ((await newBusinessState(db)).paused) return { ended, told, failures };
  const book = await bookContext(db);
  if (!book) return { ended, told, failures };
  const waiting = await db.selectFrom('trade_request').select('id').where('status', '=', 'OPEN').where('waiting_until', 'is not', null).where('desk_id', 'is', null)
    .where((w) => w.or([w('peer_told_at', 'is', null), w('peer_told_at', '<=', sql<Date>`inrp2p_now() - make_interval(mins => ${PEER_TOLD_MINUTES})`)]))
    .orderBy('waiting_since').limit(limit).execute();
  for (const { id } of waiting) {
    try {
      if (await tellNearby(db, id)) told += 1;
    } catch (e) {
      failures.push({ id, code: e instanceof DomainError ? e.code : 'UNEXPECTED', message: (e instanceof Error ? e.message : String(e)).slice(0, 300) });
    }
  }
  return { ended, told, failures };
}

/** One waiting client told of another client's price near its own — once per price, an hour apart. */
async function tellNearby(db: Db, requestId: string): Promise<boolean> {
  return step(db, 'peer.tell_nearby', { requestId }, async (ctx) => {
    await lockRow(ctx.tx, 'trade_request', 'trade_request', requestId);
    const r = await readBookRequest(ctx.tx, requestId);
    if (r.status !== 'OPEN' || r.waiting_until === null || (await liveMatchOf(ctx.tx, r.id))) return false;
    const facts = await peerFactsOf(ctx.tx, r.id);
    if (!facts.offer) return false;
    // The price that leads the client's screen is the one it is told about: the middle, where there is one.
    const lead = facts.offer.middle?.rate ?? facts.offer.rate;
    const rate = Rate.parse(lead, 'CLIENT').micro;
    if (r.peer_told_rate_micro === rate) return false;
    await ctx.tx.updateTable('trade_request').set({ peer_told_at: sql<Date>`inrp2p_now()`, peer_told_rate_micro: rate }).where('id', '=', r.id).execute();
    await enqueueOutbox(ctx, {
      type: 'client.peer_nearby', aggregateType: 'trade_request', aggregateId: r.id,
      payload: { requestId: r.id, clientId: r.client_id, kind: facts.offer.kind, rate: facts.offer.rate, middle: facts.offer.middle?.rate ?? null, direction: r.direction },
    });
    return true;
  });
}

async function step<R>(db: Db, name: string, payload: Record<string, unknown>, fn: (ctx: TxContext) => Promise<R>): Promise<R> {
  const key = randomUUID();
  const out = await executeCommand(db, { authorize: async () => {}, handle: fn }, { name, actor: SYSTEM, payload: { ...payload, run: key }, idempotencyKey: key, financial: true });
  return out.result;
}

/**
 * ADR 0033 §2.7: something changed that could price a waiting request — the waiting sweep runs for it now
 * (`waiting.look_now`), not only on its minute.
 */
export async function lookNow(ctx: TxContext, direction: DirectionValue | null): Promise<void> {
  await enqueueOutbox(ctx, { type: 'waiting.look_now', aggregateType: 'trade_request', aggregateId: randomUUID(), payload: { direction } });
}

/** For the operator's Rates page and the deployment notes. */
export async function peerBookSummary(ex: Executor): Promise<{ readonly policy: PeerPolicy; readonly live: number; readonly started7d: number; readonly ended7d: number }> {
  const policy = await currentPeerPolicy(ex);
  const r = await sql<{ live: string; started: string; ended: string }>`
    select count(*) filter (where status = 'WAITING_MAKER') as live,
           count(*) filter (where status = 'STARTED' and created_at > inrp2p_now() - interval '7 days') as started,
           count(*) filter (where status = 'ENDED' and created_at > inrp2p_now() - interval '7 days') as ended
      from peer_match`.execute(ex);
  const row = r.rows[0]!;
  return { policy, live: Number.parseInt(row.live, 10), started7d: Number.parseInt(row.started, 10), ended7d: Number.parseInt(row.ended, 10) };
}

export type { QuoteDeps };
