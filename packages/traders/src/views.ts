import { sql } from 'kysely';
import { DomainError, type MarketReferences, Money, Rate, referenceDirectionOf, requireText } from '@inrp2p/kernel';
import type { DestinationStatus, Executor, InrRailValue, P2pExperience, TraderOrderStatus, TraderSide, TraderStatus } from '@inrp2p/db';
import type { FieldProtector } from '@inrp2p/adapters';
import { TELEGRAM_PROVIDER, signInLabel } from '@inrp2p/identity';
import { type P2pDeal, obligationRemaining, p2pDeal } from '@inrp2p/settlement';
import { deskOfTrader, traderApplicant, traderMembership, traderProgram } from '@inrp2p/trader-core';
import { CLIENT_FUNDED_STATES } from './delivery.ts';
import { type BlockIssue, type StandingIssue, blockIssues, freeCapacity, standingIssues } from '@inrp2p/trader-core';
import { type OrderStage, type OrderStep, orderStage, orderSteps, p2pOrderStage, p2pOrderSteps } from './progress.ts';
import { sharedReserveAddress } from './reserve.ts';
import { type PriceAskView, priceAsksFor } from './rfq.ts';
import { type RiskLimits, type RiskPolicy, TIER_NAMES, type TierName, readBlocks, readStanding, startsWithoutReserve } from '@inrp2p/trader-core';
import { marketReferences } from '@inrp2p/pricing';
import { PERSON_FLAGS } from './auto-review.ts';

/**
 * What a trader sees, and nothing else.
 *
 * A trader is the other side of a client's trade, and must never learn who that client is, what they were quoted,
 * or what INRP2P keeps. Every projection here is built from the trader's own rows — its order at its own rate, its
 * own payments, INRP2P's payments to it — and passes through `traderSafe`, which refuses any key that belongs to
 * the client side or the desk, in production as well as in tests.
 */
export const FORBIDDEN_TRADER_KEY = /client|margin|quote|request|dealer|obligation|snapshot|operator|created_?by|closed_?by|hmac|enc$|sealed|kyc|screening|legal|planned|route/i;

export function assertTraderSafe(value: unknown, path = '$'): void {
  if (value === null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertTraderSafe(v, `${path}[${i}]`));
    return;
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_TRADER_KEY.test(k)) throw new Error(`trader projection leaks key ${path}.${k}`);
    assertTraderSafe(v, `${path}.${k}`);
  }
}

function traderSafe<T>(value: T): T {
  assertTraderSafe(value);
  return value;
}

const usdt = (minor: bigint) => Money.ofMinor(minor, 'USDT').toDecimalString();
const inr = (minor: bigint) => Money.ofMinor(minor, 'INR').toDecimalString();
const rate = (micro: bigint) => Rate.ofMicro(micro, 'ROUTE').toDecimalString();
const iso = (d: Date | null) => (d ? d.toISOString() : null);
export const maskWallet = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`;

/** ADR 0032: demand nothing priced, on one of the trader's sides. */
export interface WaitingDemand {
  readonly side: TraderSide;
  readonly count: number;
  /** About how much USDT, the rupee amounts at the market; null when the market is not known. */
  readonly aboutUsdt: string | null;
}

/**
 * ADR 0032: the demand waiting for a trader on the sides this trader has — every open request the exchange is still
 * looking for a trader for, but the trader's own client's.
 */
async function waitingDemand(ex: Executor, sides: readonly TraderSide[], ownClientId: string | null, market: MarketReferences): Promise<WaitingDemand[]> {
  if (sides.length === 0) return [];
  const rows = await ex.selectFrom('trade_request')
    .select((eb) => [
      'direction',
      eb.fn.countAll<string>().as('n'),
      sql<string | null>`sum(requested_base_minor) filter (where fixed_side = 'BASE')`.as('base'),
      sql<string | null>`sum(requested_quote_minor) filter (where fixed_side = 'QUOTE')`.as('inr'),
    ])
    .where('status', '=', 'OPEN')
    .where('waiting_until', 'is not', null)
    .$if(ownClientId !== null, (q) => q.where('client_id', '<>', ownClientId!))
    .groupBy('direction')
    .execute();
  const out: WaitingDemand[] = [];
  for (const side of sides) {
    const direction = referenceDirectionOf(side);
    const row = rows.find((r) => r.direction === direction);
    if (!row) continue;
    const ref = market[direction];
    const base = BigInt(row.base ?? '0');
    const rupees = BigInt(row.inr ?? '0');
    const total = rupees === 0n ? base : ref ? base + (rupees * 10_000_000_000n) / ref.micro : null;
    out.push({ side, count: Number.parseInt(row.n, 10), aboutUsdt: total === null ? null : usdt(total) });
  }
  return out;
}

export interface OrderSummary {
  readonly ref: string;
  readonly side: TraderSide;
  readonly status: TraderOrderStatus;
  readonly stage: OrderStage;
  readonly usdt: string;
  readonly inr: string;
  readonly rate: string;
  readonly offeredAt: string;
  readonly offerExpiresAt: string;
  readonly holdUntil: string | null;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
  readonly closedAt: string | null;
  readonly closeNote: string | null;
  /** What the trader has still to send, in its side's currency: what it owes, less what the chain already shows on its way. */
  readonly youOwe: string | null;
  /** ADR 0019: the step of a P2P order's deal (escrow, payment, confirmation, release); null otherwise. */
  readonly p2pStep: P2pDeal['step'] | null;
  /** When the current step of a P2P deal runs out; null when nothing is timed. */
  readonly dueBy: string | null;
}

interface OrderRowFull {
  id: string;
  ref: string;
  side: TraderSide;
  status: TraderOrderStatus;
  base_minor: bigint;
  inr_minor: bigint;
  rate_micro: bigint;
  offered_at: Date;
  offer_expires_at: Date;
  hold_until: Date | null;
  started_at: Date | null;
  completed_at: Date | null;
  closed_at: Date | null;
  close_reason: string | null;
  trade_id: string | null;
  route_obligation_id: string | null;
  route_id: string;
}

const ORDER_SELECT = ['o.id', 'o.ref', 'o.side', 'o.status', 'o.base_minor', 'o.inr_minor', 'o.rate_micro', 'o.offered_at', 'o.offer_expires_at', 'o.hold_until', 'o.started_at', 'o.completed_at', 'o.closed_at', 'o.close_reason', 'o.trade_id', 'o.route_obligation_id', 'o.route_id'] as const;

interface OrderProgressFacts {
  readonly stage: OrderStage;
  /** Still to be sent: a transfer already seen on chain is not asked for a second time. */
  readonly traderOwed: bigint;
  readonly inrp2pOwed: bigint;
  readonly deliveryAddress: string | null;
  /** USDT at the order's own address that is not counted to it: more than it owed, or from a wallet on someone else's file. */
  readonly uncounted: bigint;
  /** ADR 0019: the step of a P2P order's deal; null for an order through INRP2P's account. */
  readonly p2pStep: P2pDeal['step'] | null;
  readonly dueBy: string | null;
}

/** A trader's completed orders and their volume, in USDT and in INR at its own rates. */
export async function completedVolume(ex: Executor, traderId: string): Promise<EarningsView> {
  const r = await sql<{ completed: string; usdt: string; inr: string }>`
    select count(*)::text as completed, coalesce(sum(base_minor), 0)::text as usdt, coalesce(sum(inr_minor), 0)::text as inr
      from trader_order where trader_id = ${traderId} and status = 'COMPLETED'`.execute(ex);
  const row = r.rows[0]!;
  return { completedOrders: Number.parseInt(row.completed, 10), completedUsdt: usdt(BigInt(row.usdt)), completedInr: inr(BigInt(row.inr)) };
}

/** The facts behind an order's stage, from the trade, the obligation's allocations and its settlements. */
async function progressFacts(ex: Executor, o: OrderRowFull): Promise<OrderProgressFacts> {
  if (o.status !== 'IN_PROGRESS' || !o.trade_id || !o.route_obligation_id) {
    return { stage: orderStage({ status: o.status, counterpartyFunded: false, traderOwedMinor: 0n, traderPaymentPending: false, inrp2pOwedMinor: 0n, inrp2pPaymentPending: false, needsReview: false }), traderOwed: 0n, inrp2pOwed: 0n, deliveryAddress: null, uncounted: 0n, p2pStep: null, dueBy: null };
  }
  const trade = await ex.selectFrom('trade').select('lifecycle_state').where('id', '=', o.trade_id).executeTakeFirstOrThrow();
  const remaining = await obligationRemaining(ex, o.route_obligation_id);
  const pending = await ex
    .selectFrom('route_settlement')
    .select(['obligation_side', 'amount_minor'])
    .where('route_obligation_id', '=', o.route_obligation_id)
    .where('status', '=', 'RECORDED')
    .execute();
  const delivery = await ex
    .selectFrom('deposit_assignment as a')
    .innerJoin('deposit_address as d', 'd.id', 'a.deposit_address_id')
    .select(['d.address'])
    .where('a.route_obligation_id', '=', o.route_obligation_id)
    .executeTakeFirst();
  let uncounted = 0n;
  if (delivery) {
    const stray = await sql<{ n: string }>`
      select coalesce(sum(c.amount_minor), 0)::text as n from crypto_transfer c
      where c.to_address = ${delivery.address} and c.state in ('DETECTED', 'CONFIRMED')
        and not exists (select 1 from transfer_allocation a where a.crypto_transfer_id = c.id and a.dimension = 'ROUTE' and a.voided_at is null)`.execute(ex);
    uncounted = BigInt(stray.rows[0]!.n);
  }
  const onItsWay = pending.filter((p) => p.obligation_side === 'ROUTE_DELIVERS').reduce((sum, p) => sum + p.amount_minor, 0n);
  const owed = remaining.routeDelivers.minor;
  const traderOwed = owed > onItsWay ? owed - onItsWay : 0n;
  const inrp2pOwed = remaining.exchangeDelivers.minor;
  const deal = await p2pDeal(ex, null, { tradeId: o.trade_id, viewer: 'TRADER' });
  if (deal) {
    // INRP2P has the deal: a payment disputed, a hold, the USDT going back. A transfer it did not count is looked at beside
    // the deal and never takes the trader's own move away: the deal goes on without it.
    const theirs = deal.turn === 'INRP2P' && deal.step !== 'RELEASE';
    // All of the trader's USDT is on the chain, and only its last confirmations are awaited.
    const landing = o.side === 'SELL_USDT' && deal.step === 'ESCROW' && deal.turn === null;
    return {
      stage: theirs ? 'REVIEW' : landing ? 'CHECKING_YOURS' : p2pOrderStage(o.side, o.status, deal.step),
      traderOwed, inrp2pOwed, deliveryAddress: delivery?.address ?? null, uncounted, p2pStep: deal.step, dueBy: deal.dueBy,
    };
  }
  return {
    stage: orderStage({
      status: o.status,
      counterpartyFunded: CLIENT_FUNDED_STATES.has(trade.lifecycle_state),
      traderOwedMinor: owed,
      traderPaymentPending: onItsWay > 0n,
      inrp2pOwedMinor: inrp2pOwed,
      inrp2pPaymentPending: pending.some((p) => p.obligation_side === 'EXCHANGE_DELIVERS'),
      needsReview: uncounted > 0n,
    }),
    traderOwed,
    inrp2pOwed,
    deliveryAddress: delivery?.address ?? null,
    uncounted,
    p2pStep: null,
    dueBy: null,
  };
}

function summarize(o: OrderRowFull, facts: OrderProgressFacts): OrderSummary {
  const buy = o.side === 'BUY_USDT';
  return {
    ref: o.ref,
    side: o.side,
    status: o.status,
    stage: facts.stage,
    usdt: usdt(o.base_minor),
    inr: inr(o.inr_minor),
    rate: rate(o.rate_micro),
    offeredAt: o.offered_at.toISOString(),
    offerExpiresAt: o.offer_expires_at.toISOString(),
    holdUntil: iso(o.hold_until),
    startedAt: iso(o.started_at),
    completedAt: iso(o.completed_at),
    closedAt: iso(o.closed_at),
    closeNote: o.close_reason,
    youOwe: o.status === 'IN_PROGRESS' && facts.traderOwed > 0n ? (buy ? inr(facts.traderOwed) : usdt(facts.traderOwed)) : null,
    p2pStep: facts.p2pStep,
    dueBy: facts.dueBy,
  };
}

/**
 * Orders of one trader by id, summarized as its trader sees them — for the trader's desk, whose deals are its own orders
 * (docs/adr/0020-desks.md). Ids of another trader's orders are simply absent.
 */
export async function orderSummariesOf(ex: Executor, traderId: string, orderIds: readonly string[]): Promise<Map<string, OrderSummary>> {
  const out = new Map<string, OrderSummary>();
  if (orderIds.length === 0) return out;
  const rows = await ex.selectFrom('trader_order as o').select(ORDER_SELECT).where('o.trader_id', '=', traderId).where('o.id', 'in', [...orderIds]).execute();
  for (const o of rows) out.set(o.id, summarize(o, await progressFacts(ex, o)));
  return out;
}

export interface BlockView {
  readonly side: TraderSide;
  readonly currency: 'INR' | 'USDT';
  readonly status: 'ACTIVE' | 'PAUSED';
  readonly capacity: string;
  readonly held: string;
  readonly available: string;
  readonly rate: string | null;
  readonly minOrder: string | null;
  readonly maxOrder: string | null;
  /** INRP2P's ceilings, when set; the lower of these and the trader's own figures applies. */
  readonly limitMaxOrder: string | null;
  readonly limitMaxCapacity: string | null;
  readonly issues: readonly BlockIssue[];
  readonly version: number;
  /** ADR 0025: until when this side's offer is firm — INRP2P fills orders at its rate within its limits without asking — or null. */
  readonly firmUntil: string | null;
  /** ADR 0028: firm until the trader turns it off — a market rate's offer needs no end of its own. */
  readonly firmOpenEnded: boolean;
  /** The INR rails this side pays or is paid by. */
  readonly rails: readonly InrRailValue[];
  /**
   * ADR 0028: the rate is the trader's own number (`fixedRate`) or set against the market — `marketOffsetBps` from the market
   * of the deals the side fills, never past `rateLimit`. `rate` is what it comes to now; `market` is that market now (the
   * bid for a side buying USDT, the ask for one selling), null while no reference is fresh enough to price on.
   */
  readonly rateBasis: 'FIXED' | 'MARKET';
  readonly fixedRate: string | null;
  readonly marketOffsetBps: number | null;
  readonly rateLimit: string | null;
  readonly market: string | null;
}

export interface ReserveView {
  readonly balance: string;
  readonly required: string | null;
  readonly locked: string;
  readonly available: string;
  readonly pendingRelease: string;
  /**
   * Reserve the desk is applying to an order of yours whose USDT did not arrive, or holding against one whose INR did
   * not (TD-21): not withdrawable until it is applied, released or the order ends.
   */
  readonly applying: string;
  readonly shortfall: string;
  readonly engaged: boolean;
  readonly depositAddress: string | null;
  readonly withdrawal: { readonly ref: string; readonly amount: string; readonly status: 'REQUESTED' | 'SENT'; readonly askedAt: string } | null;
  readonly history: readonly {
    readonly kind: 'DEPOSIT' | 'WITHDRAWAL' | 'HELD';
    readonly amount: string;
    readonly status: string;
    readonly at: string;
    readonly txHash: string | null;
    /** For `HELD`: the order of yours the reserve was held against. */
    readonly orderRef?: string;
  }[];
}

/** What a trader has done with INRP2P: its completed volume at its own rates. INRP2P pays a trader nothing (ADR 0019). */
export interface EarningsView {
  readonly completedOrders: number;
  readonly completedUsdt: string;
  readonly completedInr: string;
}

/**
 * A bank account or wallet as its trader sees it: what it is, and where the desk's review of it stands. `VERIFIED`
 * is the only state anything settles through.
 */
export type ReviewState = 'PENDING_REVIEW' | 'VERIFIED' | 'REJECTED' | 'ARCHIVED';

export interface DestinationView {
  readonly label: string;
  readonly state: ReviewState;
  /** The desk's note when it rejected it. */
  readonly note: string | null;
}

export const reviewState = (status: DestinationStatus): ReviewState => (status === 'ACTIVE' ? 'VERIFIED' : status);

/**
 * ADR 0024: how far the trader's reserve stretches at its level, and what it takes to grow. All in USDT, all from the
 * books: deposit more and the limits grow at once; complete deals and they grow by level.
 */
export interface LimitsView {
  readonly level: TierName;
  /** A deal it failed recently holds it at the first level for now. */
  readonly heldBack: boolean;
  readonly maxDeal: string;
  readonly maxOpen: string;
  /** ADR 0040: what of `maxDeal` the level allows before any reserve — zero while a failed deal holds the trader back. */
  readonly baseDeal: string;
  /** What is open on it now: offers, holds and deals not yet finished. */
  readonly open: string;
  /** What of its reserve backs the open deals — locked while they are. */
  readonly backing: string;
  readonly completedDeals: number;
  /** The next level, and how many more deals and days it asks for. */
  readonly next: { readonly level: TierName; readonly deals: number; readonly days: number } | null;
}

export function limitsView(l: RiskLimits): LimitsView {
  return {
    level: l.tier.name, heldBack: l.tier.heldBack, maxDeal: usdt(l.maxDealMinor), maxOpen: usdt(l.maxOpenMinor), baseDeal: usdt(l.baseDealMinor), open: usdt(l.exposure.totalMinor),
    backing: usdt(l.backingMinor), completedDeals: l.track.completedDeals,
    next: l.tier.next ? { level: l.tier.next.name, deals: l.tier.next.deals, days: l.tier.next.days } : null,
  };
}

/**
 * ADR 0040: the programme's levels as a trader reads them — what each asks for and what it allows, before any reserve
 * and for each USDT of one. The first level is where every approved trader starts.
 */
export interface LevelView {
  readonly level: TierName;
  /** Completed deals and days since approval the level asks for. */
  readonly deals: number;
  readonly days: number;
  /** One deal, and open deals together, the level allows with no reserve at all, in USDT; zero when it allows none. */
  readonly baseDeal: string;
  readonly baseOpen: string;
  /** What each USDT of free reserve adds: to one deal, and to open deals together. */
  readonly dealX: number;
  readonly openX: number;
}

export function levelsView(policy: RiskPolicy | null): readonly LevelView[] | null {
  if (policy === null) return null;
  const whole = (n: number | undefined) => usdt(BigInt(n ?? 0) * 1_000_000n);
  return policy.tiers.map((t, i) => ({ level: TIER_NAMES[i]!, deals: t.minDeals, days: t.minDays, baseDeal: whole(t.baseDeal), baseOpen: whole(t.baseOpen), dealX: t.dealX, openX: t.openX }));
}

/**
 * ADR 0040: whether the programme, as it stands, lets a new trader start with no Security Reserve — none asked for, and a
 * first level with a limit of its own. The public page says so; nothing else about the programme leaves through here.
 */
export async function programmeStartsOpen(ex: Executor): Promise<boolean> {
  const p = await traderProgram(ex);
  return p.defaultRequiredReserve !== null && p.defaultRequiredReserve.isZero() && startsWithoutReserve(p.riskPolicy);
}

/**
 * ADR 0024: what an application waits for. `RESERVE` — the trader: the reserve, sent from its registered wallet, which
 * also proves the wallet is its own; the programme approves the moment it lands. `DESK` — a person at INRP2P. `RULES`
 * (ADR 0040) — nobody: the programme asks for no reserve to start, nothing needs a person, and its rules are reading the
 * application now.
 */
export interface ApplicationReview {
  readonly automatic: boolean;
  readonly waitingOn: 'RESERVE' | 'DESK' | 'RULES';
  /** USDT still to send for the programme's reserve; null when the programme has none set yet. */
  readonly reserveToSend: string | null;
}

export interface TraderHome {
  readonly state: 'NONE' | TraderStatus;
  readonly ref: string | null;
  /** This user may apply (a person with no client yet, or a CLIENT_ADMIN) / act for the trader (can accept quotes). */
  readonly canApply: boolean;
  readonly canAct: boolean;
  readonly application: {
    readonly fullName: string;
    readonly entityType: 'INDIVIDUAL' | 'COMPANY';
    readonly offersBuy: boolean;
    readonly offersSell: boolean;
    readonly typicalInr: string | null;
    readonly typicalUsdt: string | null;
    readonly dailyInr: string | null;
    readonly dailyUsdt: string | null;
    readonly experience: P2pExperience | null;
    readonly profileLink: string | null;
    readonly telegram: string | null;
    readonly phoneLast4: string | null;
    readonly bank: DestinationView;
    readonly wallet: DestinationView;
    readonly appliedAt: string;
    readonly reviewNote: string | null;
  } | null;
  readonly available: boolean;
  /** INRP2P's own hold, with the reason it gave: paused, or new assignments stopped. */
  readonly controlNote: string | null;
  readonly assignmentsEnabled: boolean;
  readonly issues: readonly StandingIssue[];
  readonly blocks: readonly BlockView[];
  readonly reserve: ReserveView | null;
  readonly offers: readonly OrderSummary[];
  /** ADR 0025: the prices this trader was asked for (price requests to several traders) that are still open. */
  readonly priceAsks: readonly PriceAskView[];
  readonly active: readonly OrderSummary[];
  readonly recentlyCompleted: OrderSummary | null;
  readonly earnings: EarningsView | null;
  readonly registered: { readonly bank: string; readonly wallet: string; readonly walletAddress: string } | null;
  /**
   * A replacement bank account or wallet the trader submitted (TD-24): waiting for the desk, or refused with its note.
   * The registered details above keep settling every order until the desk approves it.
   */
  readonly proposal: {
    readonly bank: DestinationView | null;
    readonly wallet: DestinationView | null;
    /** ADR 0024: from when it can take effect — every member was told, and an administrator can stop it until then. */
    readonly effectiveAt: string | null;
    /** What it waits for once that time has come: open orders to finish, or a person at INRP2P. */
    readonly waitingOn: 'HOLD' | 'ORDERS' | 'DESK' | null;
  };
  /** ADR 0024: the application's own review — null once decided. */
  readonly review: ApplicationReview | null;
  /** The Security Reserve the programme asks a new trader for, before any is set on this one; null when none is set. */
  readonly programmeReserve: string | null;
  /** ADR 0020: the trader's own desk (its page, prices and clients) in any state: its name and its number; null until it opens one. */
  readonly desk: { readonly name: string; readonly no: number | null } | null;
  /** ADR 0029: the trader has a verified UPI ID — without one, its deals are not paid by UPI whatever its sides say. */
  readonly upiReady: boolean;
  /** ADR 0024: the deals the reserve allows at the trader's level; null when the programme sets none. */
  readonly limits: LimitsView | null;
  /** ADR 0040: the programme's levels — for a visitor, an applicant and a trader alike; null when it sets none. */
  readonly levels: readonly LevelView[] | null;
  /** Orders accepted or in progress — the desk changes settlement details only once there are none. */
  readonly openOrders: number;
  /**
   * ADR 0032: on each side this trader has, how many people wait for a trader's price now — nothing priced what they
   * asked — and about how much USDT that is, at the market. Counts and sums only: never who, never one of them.
   */
  readonly waiting: readonly WaitingDemand[];
  /** Database time, so a countdown on the page starts from the server's clock. */
  readonly now: string;
}

async function nowOf(ex: Executor): Promise<Date> {
  const r = await sql<{ now: Date }>`select inrp2p_now() as now`.execute(ex);
  return r.rows[0]!.now;
}

async function reserveView(ex: Executor, traderId: string, programmeRequired: bigint | null = null): Promise<ReserveView> {
  const { reserve } = await readStanding(ex, traderId);
  // One address for every trader (D-17): what makes a deposit this trader's is the wallet it came from.
  const address = await sharedReserveAddress(ex);
  const open = await ex
    .selectFrom('trader_reserve_withdrawal')
    .select(['ref', 'amount_minor', 'status', 'requested_at'])
    .where('trader_id', '=', traderId)
    .where('status', 'in', ['REQUESTED', 'SENT'])
    .executeTakeFirst();
  const deposits = await ex
    .selectFrom('crypto_transfer')
    .select(['amount_minor', 'state', 'detected_at', 'confirmed_at', 'tx_hash'])
    .where('payer_type', '=', 'TRADER')
    .where('payer_id', '=', traderId)
    .orderBy('detected_at', 'desc')
    .limit(20)
    .execute();
  const withdrawals = await ex
    .selectFrom('trader_reserve_withdrawal as w')
    .leftJoin('crypto_transfer as c', 'c.id', 'w.crypto_transfer_id')
    .select(['w.amount_minor', 'w.status', 'w.requested_at', 'w.completed_at', 'c.tx_hash'])
    .where('w.trader_id', '=', traderId)
    .orderBy('w.requested_at', 'desc')
    .limit(20)
    .execute();
  // What the desk decided about the reserve (never its deliberations before that): the trader's own order and the amount.
  const applied = await ex
    .selectFrom('trader_reserve_application as a')
    .innerJoin('trader_order as o', 'o.id', 'a.trader_order_id')
    .select(['a.amount_minor', 'a.status', 'a.decided_at', 'a.closed_at', 'o.ref as order_ref'])
    .where('a.trader_id', '=', traderId)
    .where('a.decided_at', 'is not', null)
    .where('a.status', 'in', ['APPROVED', 'CANCELLED'])
    .orderBy('a.requested_at', 'desc')
    .limit(20)
    .execute();
  const history = [
    ...deposits.map((d) => ({ kind: 'DEPOSIT' as const, amount: usdt(d.amount_minor), status: d.state === 'CONFIRMED' ? 'CREDITED' : d.state === 'DETECTED' ? 'CONFIRMING' : d.state, at: (d.confirmed_at ?? d.detected_at).toISOString(), txHash: d.tx_hash })),
    ...withdrawals.map((w) => ({ kind: 'WITHDRAWAL' as const, amount: usdt(w.amount_minor), status: w.status, at: (w.completed_at ?? w.requested_at).toISOString(), txHash: w.tx_hash })),
    ...applied.map((a) => ({
      kind: 'HELD' as const,
      amount: usdt(a.amount_minor),
      status: a.status === 'APPROVED' ? 'HELD' : 'RELEASED',
      at: (a.closed_at ?? a.decided_at ?? new Date(0)).toISOString(), txHash: null, orderRef: a.order_ref,
    })),
  ].sort((a, b) => (a.at < b.at ? 1 : -1));
  return {
    balance: reserve.balance.toDecimalString(),
    // Before a reserve is set on the trader (at approval), the programme's is the one it is asked for.
    required: reserve.required?.toDecimalString() ?? (programmeRequired === null ? null : Money.ofMinor(programmeRequired, 'USDT').toDecimalString()),
    locked: reserve.locked.toDecimalString(),
    available: reserve.available.toDecimalString(),
    pendingRelease: reserve.pendingRelease.toDecimalString(),
    applying: reserve.applying.toDecimalString(),
    shortfall: reserve.shortfall.toDecimalString(),
    engaged: reserve.engaged,
    depositAddress: address?.address ?? null,
    withdrawal: open ? { ref: open.ref, amount: usdt(open.amount_minor), status: open.status as 'REQUESTED' | 'SENT', askedAt: open.requested_at.toISOString() } : null,
    history,
  };
}

/** The Security Reserve the programme asks of a new trader, as a decimal; null when the programme sets none. */
async function programmeReserveOf(ex: Executor): Promise<string | null> {
  const r = (await traderProgram(ex)).defaultRequiredReserve;
  return r ? usdt(r.minor) : null;
}

const bankText = (name: string, digits: string) => `${name} ••••${digits}`;

async function bankView(ex: Executor, id: string | null): Promise<DestinationView | null> {
  if (!id) return null;
  const b = await ex.selectFrom('bank_account').select(['bank_name', 'account_last4', 'status', 'review_note']).where('id', '=', id).executeTakeFirstOrThrow();
  return { label: bankText(b.bank_name, b.account_last4), state: reviewState(b.status), note: b.status === 'REJECTED' ? b.review_note : null };
}

async function walletView(ex: Executor, id: string | null): Promise<DestinationView | null> {
  if (!id) return null;
  const w = await ex.selectFrom('crypto_wallet').select(['address', 'status', 'review_note']).where('id', '=', id).executeTakeFirstOrThrow();
  return { label: `TRC20 · ${maskWallet(w.address)}`, state: reviewState(w.status), note: w.status === 'REJECTED' ? w.review_note : null };
}

const NO_PROPOSAL = { bank: null, wallet: null, effectiveAt: null, waitingOn: null } as const;

/**
 * A change still waiting: within its hold; past it, on the trader's open orders or on a person — or, past it with
 * nothing in the way, on the next minute's sweep, which the trader reads as the hold ending.
 */
function proposalWaitingOn(effectiveAt: Date | null, now: Date, automatic: boolean, flags: readonly string[]): 'HOLD' | 'ORDERS' | 'DESK' {
  if (effectiveAt && effectiveAt > now) return 'HOLD';
  if (!automatic || !effectiveAt) return 'DESK';
  if (flags.includes('ORDERS_OPEN')) return 'ORDERS';
  return flags.some((f) => (PERSON_FLAGS as readonly string[]).includes(f)) ? 'DESK' : 'HOLD';
}

/**
 * The trader's working screen: standing, capacity, reserve, offers, active orders and earnings — or, before that,
 * the application and where the desk's review of each part of it stands. A person who verified their email but has
 * not applied yet has no client, and sees the way to apply.
 */
export async function traderHome(ex: Executor, userId: string): Promise<TraderHome> {
  const { member } = await traderApplicant(ex, userId);
  const now = await nowOf(ex);
  const profile = member
    ? await ex
        .selectFrom('trader_profile as t')
        .innerJoin('client as c', 'c.id', 't.client_id')
        .innerJoin('bank_account as b', 'b.id', 't.bank_account_id')
        .innerJoin('crypto_wallet as w', 'w.id', 't.wallet_id')
        .select([
          't.id', 't.ref', 't.status', 't.available', 't.assignments_enabled', 't.control_note', 't.offers_buy', 't.offers_sell', 't.typical_inr_minor', 't.typical_usdt_minor',
          't.daily_capacity_inr_minor', 't.daily_capacity_usdt_minor', 't.p2p_experience', 't.profile_link', 't.telegram_handle', 't.phone_last4',
          't.applied_at', 't.review_note', 't.bank_account_id', 't.wallet_id', 't.proposed_bank_account_id', 't.proposed_wallet_id',
          't.auto_review_flags', 't.proposal_effective_at',
          'c.display_name', 'c.type', 'b.bank_name', 'b.account_last4', 'w.address',
        ])
        .where('t.client_id', '=', member.clientId)
        // ADR 0033: a client's personal side of a meeting is not a trader of the programme — its Traders screen is the
        // way in, as for anyone who never applied.
        .where('t.status', '<>', 'PERSONAL')
        .executeTakeFirst()
    : undefined;
  const base = { canApply: member === null || member.role === 'CLIENT_ADMIN', canAct: member?.canCommit ?? false, now: now.toISOString() };
  if (!profile) {
    return traderSafe({
      state: 'NONE' as const, ref: null, ...base, application: null, available: false, controlNote: null, assignmentsEnabled: true, issues: [], blocks: [], reserve: null,
      offers: [], priceAsks: [], active: [], recentlyCompleted: null, earnings: null, registered: null, proposal: NO_PROPOSAL, openOrders: 0, waiting: [],
      review: null, limits: null, levels: levelsView((await traderProgram(ex)).riskPolicy), programmeReserve: await programmeReserveOf(ex), desk: null, upiReady: false,
    });
  }
  const bank = bankText(profile.bank_name, profile.account_last4);
  const application = {
    fullName: profile.display_name,
    entityType: profile.type,
    offersBuy: profile.offers_buy,
    offersSell: profile.offers_sell,
    typicalInr: profile.typical_inr_minor === null ? null : inr(profile.typical_inr_minor),
    typicalUsdt: profile.typical_usdt_minor === null ? null : usdt(profile.typical_usdt_minor),
    dailyInr: profile.daily_capacity_inr_minor === null ? null : inr(profile.daily_capacity_inr_minor),
    dailyUsdt: profile.daily_capacity_usdt_minor === null ? null : usdt(profile.daily_capacity_usdt_minor),
    experience: profile.p2p_experience,
    profileLink: profile.profile_link,
    telegram: profile.telegram_handle,
    phoneLast4: profile.phone_last4,
    bank: (await bankView(ex, profile.bank_account_id))!,
    wallet: (await walletView(ex, profile.wallet_id))!,
    appliedAt: profile.applied_at.toISOString(),
    reviewNote: profile.review_note,
  };
  const registered = { bank, wallet: maskWallet(profile.address), walletAddress: profile.address };
  if (profile.status === 'UNDER_REVIEW' || profile.status === 'REJECTED') {
    // The reserve is shown from the first day: topping it up is not admission to trading (D-17), and money sent
    // during the review stays visible whatever the review decides.
    const program = await traderProgram(ex);
    const figures = (await readStanding(ex, profile.id)).reserve;
    const free = figures.balance.minor - figures.pendingRelease.minor - figures.applying.minor;
    const required = program.defaultRequiredReserve?.minor ?? null;
    // The trader's move is the reserve — from its own wallet, which is the proof — unless something only a person can
    // settle is in the way (or nobody reviews by rule).
    const personNeeded = !program.autoReview || profile.auto_review_flags.some((f) => PERSON_FLAGS.includes(f) || f === 'REJECTED_BEFORE');
    const toSend = required === null ? null : required > free ? required - free : 0n;
    const walletOwed = profile.auto_review_flags.includes('WALLET_NOT_PROVEN') || (toSend !== null && toSend > 0n);
    // ADR 0040: with no reserve to start there is nothing for the trader to send and nobody to wait for — the rules are
    // about to read the application (a minute, the worker's next pass).
    const rulesOnly = program.autoReview && !personNeeded && !walletOwed && required !== null && profile.auto_review_flags.length === 0;
    const review: ApplicationReview | null = profile.status === 'UNDER_REVIEW'
      ? { automatic: program.autoReview, waitingOn: !personNeeded && walletOwed ? 'RESERVE' : rulesOnly ? 'RULES' : 'DESK', reserveToSend: toSend === null ? null : usdt(toSend) }
      : null;
    return traderSafe({
      state: profile.status, ref: profile.ref, ...base, application, available: false, controlNote: null, assignmentsEnabled: profile.assignments_enabled, issues: [], blocks: [],
      reserve: await reserveView(ex, profile.id, required), offers: [], priceAsks: [], active: [], recentlyCompleted: null, earnings: null, registered, proposal: NO_PROPOSAL, openOrders: 0, waiting: [],
      review, limits: null, levels: levelsView(program.riskPolicy), programmeReserve: required === null ? null : usdt(required), desk: null, upiReady: false,
    });
  }
  const bankProposal = await bankView(ex, profile.proposed_bank_account_id);
  const walletProposal = await walletView(ex, profile.proposed_wallet_id);
  const live = [bankProposal, walletProposal].some((d) => d !== null && (d.state === 'PENDING_REVIEW' || d.state === 'VERIFIED'));

  const { standing, reserve } = await readStanding(ex, profile.id);
  const market = await marketReferences(ex);
  const blocks = await readBlocks(ex, profile.id, market);
  const program = await traderProgram(ex);
  const effectiveAt = live ? profile.proposal_effective_at : null;
  const proposal = {
    bank: bankProposal,
    wallet: walletProposal,
    effectiveAt: effectiveAt?.toISOString() ?? null,
    waitingOn: live ? proposalWaitingOn(effectiveAt, now, program.autoReview, profile.auto_review_flags) : null,
  };
  const orders = await ex
    .selectFrom('trader_order as o')
    .select(ORDER_SELECT)
    .where('o.trader_id', '=', profile.id)
    .where((eb) => eb.or([eb('o.status', 'in', ['OFFERED', 'ACCEPTED', 'IN_PROGRESS']), eb('o.completed_at', '>', sql<Date>`inrp2p_now() - interval '10 minutes'`)]))
    .orderBy('o.offered_at', 'desc')
    .execute();
  const summaries: OrderSummary[] = [];
  for (const o of orders) summaries.push(summarize(o, await progressFacts(ex, o)));
  const e = await completedVolume(ex, profile.id);
  const own = await deskOfTrader(ex, profile.id);

  return traderSafe({
    state: profile.status,
    ref: profile.ref,
    ...base,
    application,
    available: profile.available,
    controlNote: profile.control_note,
    assignmentsEnabled: profile.assignments_enabled,
    issues: standingIssues(standing),
    blocks: blocks.map((b): BlockView => {
      const currency = b.side === 'BUY_USDT' ? 'INR' : 'USDT';
      const fmt = (m: bigint | null) => (m === null ? null : Money.ofMinor(m, currency).toDecimalString());
      return {
        side: b.side,
        currency,
        status: b.status,
        capacity: fmt(b.capacityMinor)!,
        held: fmt(b.reservedMinor)!,
        available: fmt(freeCapacity({ ...b, offeredMinor: 0n }))!,
        rate: b.rateMicro === null ? null : rate(b.rateMicro),
        minOrder: fmt(b.minOrderMinor),
        maxOrder: fmt(b.maxOrderMinor),
        limitMaxOrder: fmt(b.operatorMaxOrderMinor),
        limitMaxCapacity: fmt(b.operatorMaxCapacityMinor),
        issues: blockIssues({ ...b, offeredMinor: 0n }),
        version: b.version,
        firmUntil: b.firm && b.instantUntil ? b.instantUntil.toISOString() : null,
        firmOpenEnded: b.instantOpenEnded,
        rails: b.rails,
        rateBasis: b.rateBasis,
        fixedRate: b.fixedRateMicro === null ? null : rate(b.fixedRateMicro),
        marketOffsetBps: b.marketOffsetBps,
        rateLimit: b.rateLimitMicro === null ? null : rate(b.rateLimitMicro),
        market: (() => {
          const ref = market[referenceDirectionOf(b.side)];
          return ref ? rate(ref.micro) : null;
        })(),
      };
    }),
    reserve: await reserveView(ex, profile.id),
    offers: summaries.filter((s) => s.status === 'OFFERED' && Date.parse(s.offerExpiresAt) > now.getTime()),
    priceAsks: await priceAsksFor(ex, profile.id),
    active: summaries.filter((s) => s.status === 'ACCEPTED' || s.status === 'IN_PROGRESS'),
    recentlyCompleted: summaries.find((s) => s.status === 'COMPLETED') ?? null,
    earnings: e,
    registered,
    proposal,
    openOrders: summaries.filter((x) => x.status === 'ACCEPTED' || x.status === 'IN_PROGRESS').length,
    review: null,
    limits: reserve.limits ? limitsView(reserve.limits) : null,
    levels: levelsView(program.riskPolicy),
    programmeReserve: await programmeReserveOf(ex),
    desk: own ? { name: own.displayName, no: own.no } : null,
    upiReady: member !== null && (await ex.selectFrom('upi_id').select('id').where('client_id', '=', member.clientId).where('status', '=', 'ACTIVE').executeTakeFirst()) !== undefined,
    waiting: profile.status === 'APPROVED' ? await waitingDemand(ex, blocks.map((b) => b.side), member?.clientId ?? null, market) : [],
  });
}

/** Both tabs of the Orders list. Active: offered, held and in progress. Completed: finished, newest first. */
export async function traderOrders(ex: Executor, userId: string, tab: 'active' | 'completed', limit = 100): Promise<{ rows: readonly OrderSummary[]; counts: { active: number; completed: number }; now: string }> {
  const member = await traderMembership(ex, userId);
  const trader = await ex.selectFrom('trader_profile').select('id').where('client_id', '=', member.clientId).where('status', '<>', 'PERSONAL').executeTakeFirst();
  const now = (await nowOf(ex)).toISOString();
  if (!trader) return { rows: [], counts: { active: 0, completed: 0 }, now };
  const activeStatuses: TraderOrderStatus[] = ['OFFERED', 'ACCEPTED', 'IN_PROGRESS'];
  const rows = await ex
    .selectFrom('trader_order as o')
    .select(ORDER_SELECT)
    .where('o.trader_id', '=', trader.id)
    .where('o.status', tab === 'active' ? 'in' : 'not in', activeStatuses)
    .orderBy(tab === 'active' ? 'o.offered_at' : 'o.closed_at', 'desc')
    .limit(Math.min(limit, 200))
    .execute();
  const counts = await sql<{ active: string; completed: string }>`
    select count(*) filter (where status in ('OFFERED', 'ACCEPTED', 'IN_PROGRESS'))::text as active,
           count(*) filter (where status not in ('OFFERED', 'ACCEPTED', 'IN_PROGRESS'))::text as completed
    from trader_order where trader_id = ${trader.id}`.execute(ex);
  const out: OrderSummary[] = [];
  for (const o of rows) out.push(summarize(o, await progressFacts(ex, o)));
  return traderSafe({ rows: out, counts: { active: Number.parseInt(counts.rows[0]!.active, 10), completed: Number.parseInt(counts.rows[0]!.completed, 10) }, now });
}

export interface PaymentRow {
  readonly amount: string;
  readonly currency: 'INR' | 'USDT';
  readonly status: 'CHECKING' | 'CONFIRMED' | 'FAILED';
  readonly reference: string | null;
  readonly at: string;
}

export interface TraderOrderDetail {
  readonly order: OrderSummary;
  /** ADR 0033: a client's own side of a meeting, not a trader's order: it lives at `/deals/<ref>`. */
  readonly personal: boolean;
  readonly steps: readonly OrderStep[];
  /** How the trader settles this order, in plain terms. */
  readonly method: string;
  /** Where the trader receives: its own registered destination. */
  readonly youReceiveAt: string;
  /** The trader's payments on this order, and INRP2P's payments to it. */
  readonly yourPayments: readonly PaymentRow[];
  readonly inrp2pPayments: readonly PaymentRow[];
  /** INR still to be paid by the trader (Buy USDT) or USDT to be sent (Sell USDT); what INRP2P's side still owes. */
  readonly youOwe: string | null;
  readonly inrp2pOwes: string | null;
  /** Sell USDT: this order's own address, once issued. */
  readonly sendTo: string | null;
  /** Sell USDT: what reached that address and is not counted to the order; the desk looks at it, and the deal goes on. */
  readonly uncounted: string | null;
  /**
   * ADR 0019: a P2P order's deal — its step, whose move it is and until when, and, when the trader pays the rupees, the
   * account it pays into. Null for an order through INRP2P's account.
   */
  readonly p2p: P2pDeal | null;
  /**
   * Buy USDT, paying a client: what the trader may say it paid from — its registered bank account, and (ADR 0029) its own
   * verified UPI IDs. A single entry when it has no UPI ID: the registered account, as always.
   */
  readonly payFrom: readonly { readonly id: string; readonly kind: 'BANK' | 'UPI'; readonly label: string; readonly holderName: string; readonly bankName: string; readonly last4: string }[];
  readonly now: string;
}

/** One order, as its trader sees it. Another trader's reference is "not found". */
export async function traderOrderDetail(ex: Executor, userId: string, ref: string, protector: FieldProtector): Promise<TraderOrderDetail> {
  const member = await traderMembership(ex, userId);
  const o = await ex
    .selectFrom('trader_order as o')
    .innerJoin('trader_profile as t', 't.id', 'o.trader_id')
    .innerJoin('bank_account as b', 'b.id', 't.bank_account_id')
    .innerJoin('crypto_wallet as w', 'w.id', 't.wallet_id')
    .select([...ORDER_SELECT, 'b.bank_name', 'b.account_last4', 'w.address', 't.bank_account_id', 't.status as trader_status'])
    .where('o.ref', '=', requireText(ref, 'ref', 32))
    .where('t.client_id', '=', member.clientId)
    .executeTakeFirst();
  if (!o) throw new DomainError('NOT_FOUND', 'order not found');
  const facts = await progressFacts(ex, o);
  const summary = summarize(o, facts);
  const buy = o.side === 'BUY_USDT';
  const now = await nowOf(ex);

  const payments = o.route_obligation_id
    ? await ex
        .selectFrom('route_settlement as s')
        .leftJoin('fiat_transfer as f', 'f.id', 's.fiat_transfer_id')
        .leftJoin('crypto_transfer as c', 'c.id', 's.crypto_transfer_id')
        .select(['s.obligation_side', 's.asset', 's.amount_minor', 's.status', 's.recorded_at', 's.confirmed_at', 'f.utr', 'c.tx_hash'])
        .where('s.route_obligation_id', '=', o.route_obligation_id)
        .orderBy('s.recorded_at')
        .execute()
    : [];
  const row = (p: (typeof payments)[number]): PaymentRow => ({
    amount: Money.ofMinor(p.amount_minor, p.asset).toDecimalString(),
    currency: p.asset,
    status: p.status === 'CONFIRMED' ? 'CONFIRMED' : p.status === 'FAILED' ? 'FAILED' : 'CHECKING',
    reference: p.utr ?? p.tx_hash ?? null,
    at: (p.confirmed_at ?? p.recorded_at).toISOString(),
  });

  const p2p = o.trade_id ? await p2pDeal(ex, protector, { tradeId: o.trade_id, viewer: 'TRADER' }) : null;
  // ADR 0029: a trader buying USDT pays its client from its registered account or one of its own verified UPI IDs.
  const payFrom = buy
    ? [
        { id: o.bank_account_id, kind: 'BANK' as const, label: `${o.bank_name} ••${o.account_last4}`, holderName: '', bankName: o.bank_name, last4: o.account_last4 },
        ...(await ex.selectFrom('upi_id').select(['id', 'vpa', 'verified_name', 'holder_name']).where('client_id', '=', member.clientId).where('status', '=', 'ACTIVE').orderBy('created_at').execute())
          .map((u) => ({ id: u.id, kind: 'UPI' as const, label: `UPI ID ${u.vpa}`, holderName: u.verified_name ?? u.holder_name, bankName: 'UPI', last4: '' })),
      ]
    : [];
  return traderSafe({
    order: summary,
    personal: o.trader_status === 'PERSONAL',
    steps: o.status === 'OFFERED' || o.status === 'ACCEPTED' || o.status === 'IN_PROGRESS' || o.status === 'COMPLETED'
      ? p2p && o.status !== 'ACCEPTED' ? p2pOrderSteps(o.side, o.status, p2p.step, p2p.dispute?.status === 'OPEN') : orderSteps(o.side, facts.stage)
      : [],
    method: p2p
      ? buy
        ? 'The seller’s USDT is held in escrow by INRP2P. You pay INR straight to the seller’s bank account from your registered account; once the seller confirms it, INRP2P releases the USDT to your registered wallet.'
        : 'You put the USDT in escrow — this order’s own address. The buyer pays INR straight to your registered bank account; once you confirm it arrived, INRP2P releases the USDT to the buyer.'
      : buy
        ? 'You pay INR straight to the seller’s bank account from your registered account. INRP2P sends the USDT from escrow to your registered wallet.'
        : 'You put the USDT in escrow from your registered wallet. The buyer pays INR straight to your registered bank account.',
    youReceiveAt: buy ? `TRC20 · ${maskWallet(o.address)}` : `${o.bank_name} ••••${o.account_last4}`,
    yourPayments: payments.filter((p) => p.obligation_side === 'ROUTE_DELIVERS').map(row),
    inrp2pPayments: payments.filter((p) => p.obligation_side === 'EXCHANGE_DELIVERS').map(row),
    youOwe: summary.youOwe,
    inrp2pOwes: o.status === 'IN_PROGRESS' && facts.inrp2pOwed > 0n ? (buy ? usdt(facts.inrp2pOwed) : inr(facts.inrp2pOwed)) : null,
    sendTo: facts.deliveryAddress,
    uncounted: facts.uncounted > 0n ? usdt(facts.uncounted) : null,
    p2p,
    payFrom,
    now: now.toISOString(),
  });
}

/**
 * What the application form starts from: the applicant's name and type (an existing client's are its record with the
 * desk and are shown, not asked), the bank accounts and wallets already verified on its file that it may use as they
 * are, and the reserve the desk requires. A new applicant has nothing on file and types everything.
 */
export interface TraderApplicationOptions {
  readonly banks: readonly { id: string; label: string; holder: string }[];
  readonly wallets: readonly { id: string; label: string; address: string; usable: boolean }[];
  readonly reserveRequired: string | null;
  /** ADR 0040: the programme's levels — with a reserve of zero, the first one's own limit is what a new trader starts on. */
  readonly levels: readonly LevelView[] | null;
  readonly canApply: boolean;
  readonly profile: {
    readonly fullName: string | null;
    readonly entityType: 'INDIVIDUAL' | 'COMPANY' | null;
    /** The name is the desk's record for a client it onboarded; a trader-only client may correct its own. */
    readonly nameFixed: boolean;
    readonly typeFixed: boolean;
    readonly telegram: string | null;
    readonly email: string;
  };
}

export async function traderApplicationOptions(ex: Executor, userId: string): Promise<TraderApplicationOptions> {
  const { member } = await traderApplicant(ex, userId);
  const program = await traderProgram(ex);
  const user = await ex
    .selectFrom('auth_user as u')
    .leftJoin('auth_account as tg', (j) => j.onRef('tg.user_id', '=', 'u.id').on('tg.provider_id', '=', TELEGRAM_PROVIDER))
    .select(['u.email', 'tg.telegram_username'])
    .where('u.id', '=', userId)
    .executeTakeFirstOrThrow();
  // Someone who signed in with Telegram is reached there: their handle is already known, and they are shown by it.
  const email = signInLabel(user.email, user.telegram_username);
  const handle = user.telegram_username ? `@${user.telegram_username}` : null;
  if (!member) {
    return traderSafe({
      banks: [], wallets: [], reserveRequired: program.defaultRequiredReserve?.toDecimalString() ?? null, levels: levelsView(program.riskPolicy), canApply: true,
      profile: { fullName: null, entityType: null, nameFixed: false, typeFixed: false, telegram: handle, email },
    });
  }
  const client = await ex.selectFrom('client').select(['display_name', 'type', 'exchange_access']).where('id', '=', member.clientId).executeTakeFirstOrThrow();
  const previous = await ex.selectFrom('trader_profile').select('telegram_handle').where('client_id', '=', member.clientId).executeTakeFirst();
  const banks = await ex.selectFrom('bank_account').select(['id', 'bank_name', 'account_last4', 'holder_name']).where('client_id', '=', member.clientId).where('status', '=', 'ACTIVE').orderBy('created_at').execute();
  const wallets = await ex.selectFrom('crypto_wallet').select(['id', 'label', 'address', 'purpose']).where('client_id', '=', member.clientId).where('status', '=', 'ACTIVE').where('network', '=', 'TRON').orderBy('created_at').execute();
  return traderSafe({
    banks: banks.map((b) => ({ id: b.id, label: `${b.bank_name} ••••${b.account_last4}`, holder: b.holder_name })),
    wallets: wallets.map((w) => ({ id: w.id, label: w.label, address: w.address, usable: w.purpose === 'BOTH' })),
    reserveRequired: program.defaultRequiredReserve?.toDecimalString() ?? null,
    levels: levelsView(program.riskPolicy),
    canApply: member.role === 'CLIENT_ADMIN',
    profile: { fullName: client.display_name, entityType: client.type, nameFixed: client.exchange_access, typeFixed: true, telegram: previous?.telegram_handle ?? handle, email },
  });
}
