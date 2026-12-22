import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import {
  BAZAAR_INVITE_MINUTES, BAZAAR_REMIND_MINUTES, BAZAAR_WINDOW_MINUTES, DomainError, type DomainErrorCode, type MarketReferences, Rate, bazaarFor, bazaarOpenAt, nextBazaar, requireUuid, seatBoundMicro,
} from '@inrp2p/kernel';
import type { Db, DirectionValue, Executor, TxContext } from '@inrp2p/db';
import { appendAudit } from '@inrp2p/audit';
import { enqueueOutbox } from '@inrp2p/outbox';
import { executeCommand } from '@inrp2p/commands';
import type { ClientActor } from '@inrp2p/identity';
import { newBusinessState } from '@inrp2p/trades';
import { currentPricingPolicy, marketReferences } from '@inrp2p/pricing';
import { lockRow, requireQuoteDecider } from './actors.ts';
import { memberClientCommand } from './desk-deals.ts';
import {
  type BookRequest, PEER_STRIKES_OUT, bestPeerFor, bookContext, completePeerStart, currentPeerPolicy, liveMatchOf, makerDestinationsOf, openMeetingInTx,
  readBookRequest, startMeetingInTx, strikesOf,
} from './peer.ts';
import { businessNow } from './security.ts';

/**
 * Bhai ka Bazaar (ADR 0054): the minute of the deal, twice a day. A waiting request takes a seat — its client's yes,
 * given in advance, to one deal at a session's rate and never past its own bound. At 13:00 and 22:00 IST, for an hour,
 * every seated buyer meets the best seated seller it crosses, and the deal starts on the two seats: nobody is asked a
 * second time. Outside a session the book is as it was (ADR 0033).
 *
 * A Bazaar meeting is an ordinary meeting of the book — its bounds, its fee, its newcomer limits, its standing acceptance
 * and its P2P deal — made and started in one step. The buyer is always its taker: the seller's personal side serves one
 * deal at a time, so a seller with several buyers deals them one after another, and the buyer's own acceptance needs no
 * deposit address of the exchange's.
 */

const SYSTEM = { type: 'SYSTEM' as const, id: null, surface: 'SYSTEM' as const };
const MINUTE = 60_000;
/** Who is invited to a session: a client whose request on the other side ended unserved this many days back. */
export const BAZAAR_INVITE_LOOKBACK_DAYS = 14;
/** …and never twice within this many hours. */
export const BAZAAR_INVITE_QUIET_HOURS = 20;

const decimal = (micro: bigint): string => Rate.ofMicro(micro, 'CLIENT').toDecimalString();
const other = (d: DirectionValue): DirectionValue => (d === 'BUY_USDT' ? 'SELL_USDT' : 'BUY_USDT');

async function step<R>(db: Db, name: string, payload: Record<string, unknown>, fn: (ctx: TxContext) => Promise<R>): Promise<R> {
  const key = randomUUID();
  const out = await executeCommand(db, { authorize: async () => {}, handle: fn }, { name, actor: SYSTEM, payload: { ...payload, run: key }, idempotencyKey: key, financial: true });
  return out.result;
}

function failureOf(id: string, e: unknown): { id: string; code: string; message: string } {
  return { id, code: e instanceof DomainError ? e.code : 'UNEXPECTED', message: (e instanceof Error ? e.message : String(e)).slice(0, 300) };
}

// ---- the seat ---------------------------------------------------------------------------------------------------------

/** Why a waiting request cannot take a seat — the book's own rules (ADR 0033 §2.3), said before the session, not in it. */
export type SeatBlock = 'OFF' | 'NOT_WAITING' | 'PAUSED' | 'STRIKES' | 'INACTIVE' | 'TRADER' | 'NO_BANK' | 'NO_WALLET';

async function seatBlockOf(ex: Executor, r: BookRequest, on: boolean): Promise<SeatBlock | null> {
  if (!on) return 'OFF';
  if (r.status !== 'OPEN' || r.desk_id !== null || r.waiting_until === null) return 'NOT_WAITING';
  if (r.peer_paused_at !== null) return 'PAUSED';
  const client = await ex.selectFrom('client').select(['status', 'exchange_access']).where('id', '=', r.client_id).executeTakeFirst();
  if (!client || client.status !== 'ACTIVE' || !client.exchange_access) return 'INACTIVE';
  const profile = await ex.selectFrom('trader_profile').select('status').where('client_id', '=', r.client_id).executeTakeFirst();
  if (profile && profile.status !== 'PERSONAL') return 'TRADER';
  if ((await strikesOf(ex, r.client_id)) >= PEER_STRIKES_OUT) return 'STRIKES';
  // A seller is the deal's route: its rupees come to its own bank account and its USDT back to its own wallet.
  if (r.direction === 'SELL_USDT') {
    const bank = await ex.selectFrom('bank_account').select('id').where('id', '=', r.bank_account_id!).where('status', '=', 'ACTIVE').executeTakeFirst();
    if (!bank) return 'NO_BANK';
    const wallet = await ex.selectFrom('crypto_wallet').select('id').where('client_id', '=', r.client_id).where('status', '=', 'ACTIVE').where('purpose', '<>', 'SOURCE').executeTakeFirst();
    if (!wallet) return 'NO_WALLET';
  } else {
    const wallet = await ex.selectFrom('crypto_wallet').select('id').where('id', '=', r.crypto_wallet_id!).where('status', '=', 'ACTIVE').executeTakeFirst();
    if (!wallet) return 'NO_WALLET';
  }
  return null;
}

/** The market for each side while it is fresh (ADR 0053), or null: what a seat's bound and the other side's USDT are read at. */
async function marketNow(ex: Executor): Promise<MarketReferences | null> {
  return marketReferences(ex, await currentPricingPolicy(ex));
}

/** The bound a seat taken now would have: the request's own price, or the market's for its side, 1% to the worse. */
function seatBoundFor(r: BookRequest, market: MarketReferences | null): { micro: bigint; own: boolean } | null {
  if (r.target_rate_micro !== null) return { micro: r.target_rate_micro, own: true };
  const ref = (r.direction === 'BUY_USDT' ? market?.BUY_USDT : market?.SELL_USDT)?.micro ?? null;
  return ref === null ? null : { micro: seatBoundMicro(r.direction, ref), own: false };
}

/** Who is seated on one side now: how many clients, and the USDT they bring (a rupee amount at the market's rate). */
async function seatedSide(ex: Executor, direction: DirectionValue, market: MarketReferences | null, opts: { exceptClient?: string; until?: Date } = {}): Promise<{ clients: number; usdtMinor: bigint }> {
  const rows = await ex.selectFrom('trade_request').select(['client_id', 'fixed_side', 'requested_base_minor', 'requested_quote_minor', 'target_rate_micro'])
    .where('status', '=', 'OPEN').where('direction', '=', direction).where('bazaar_seat_at', 'is not', null).where('desk_id', 'is', null)
    .where('peer_paused_at', 'is', null).where('waiting_until', '>', opts.until ?? sql<Date>`inrp2p_now()`)
    .$if(opts.exceptClient !== undefined, (q) => q.where('client_id', '<>', opts.exceptClient!))
    .execute();
  const ref = (direction === 'BUY_USDT' ? market?.BUY_USDT : market?.SELL_USDT)?.micro ?? null;
  let usdtMinor = 0n;
  for (const r of rows) {
    if (r.fixed_side === 'BASE') usdtMinor += r.requested_base_minor!;
    else {
      const rate = ref ?? r.target_rate_micro;
      if (rate !== null && rate > 0n) usdtMinor += (r.requested_quote_minor! * 10_000_000_000n) / rate;
    }
  }
  return { clients: new Set(rows.map((r) => r.client_id)).size, usdtMinor };
}

const wholeUsdt = (minor: bigint): string => (minor / 1_000_000n).toString();

/** What a waiting request's page shows of Bazaar: the session, its seat or the seat it could take, the other side now. */
export interface BazaarView {
  readonly on: boolean;
  /** The session a seat is for now — open now, or the next — and whether it is open. */
  readonly at: string;
  readonly openNow: boolean;
  readonly seat: { readonly since: string; readonly bound: string } | null;
  /** A seat taken now: its bound, and whether that is the request's own price or the market's, 1% to the worse. */
  readonly offer: { readonly bound: string; readonly own: boolean } | null;
  readonly blocked: SeatBlock | null;
  /** Who is seated on the other side now: clients, and the USDT they bring (whole). */
  readonly others: { readonly clients: number; readonly usdt: string };
}

export async function bazaarViewOf(ex: Executor, requestId: string): Promise<BazaarView> {
  const r = await readBookRequest(ex, requestId);
  const policy = await currentPeerPolicy(ex);
  const now = await businessNow(ex);
  const open = bazaarOpenAt(now);
  const at = (open ?? nextBazaar(now)).toISOString();
  const market = policy.bazaar ? await marketNow(ex) : null;
  const blocked = await seatBlockOf(ex, r, policy.bazaar);
  const seated = r.bazaar_seat_at !== null && r.status === 'OPEN';
  const offer = !seated && blocked === null ? seatBoundFor(r, market) : null;
  const others = policy.bazaar ? await seatedSide(ex, other(r.direction), market, { exceptClient: r.client_id }) : { clients: 0, usdtMinor: 0n };
  return {
    on: policy.bazaar, at, openNow: open !== null,
    seat: seated ? { since: r.bazaar_seat_at!.toISOString(), bound: decimal(r.target_rate_micro!) } : null,
    offer: offer ? { bound: decimal(offer.micro), own: offer.own } : null,
    blocked: seated ? null : blocked,
    others: { clients: others.clients, usdt: wholeUsdt(others.usdtMinor) },
  };
}

export interface TakeSeatPayload {
  readonly requestId: string;
  /** The bound the client was shown and said yes to, when its request had none (decimal rupees per USDT). */
  readonly bound?: string;
}

const SEAT_REFUSAL: Record<SeatBlock, [DomainErrorCode, string]> = {
  OFF: ['BAZAAR_OFF', 'Bazaar is not open right now'],
  NOT_WAITING: ['REQUEST_NOT_OPEN', 'this request is not waiting for a price'],
  PAUSED: ['PEER_PAUSED', 'your request is paused: tap “I’m still looking” first'],
  STRIKES: ['PEER_STRIKES', 'deals that did not start this week keep you out of Bazaar for now'],
  INACTIVE: ['CLIENT_NOT_ACTIVE', 'this account cannot deal right now'],
  TRADER: ['PEER_NOT_AVAILABLE', 'a trader deals through its own prices'],
  NO_BANK: ['DESTINATION_CHANGED', 'add the bank account your rupees come to first'],
  NO_WALLET: ['DESTINATION_CHANGED', 'add your USDT wallet first'],
};

/**
 * `bazaar.take_seat` — a waiting request takes a seat (ADR 0054 §2.2): its decider's yes to one deal in a session while
 * it lives, at the session's rate, never past its own bound. A request with no bound gets the one it was shown — the
 * market for its side, 1% to the worse — as its own act. It waits a week from when it began waiting.
 */
export function takeSeat(actor: ClientActor) {
  return memberClientCommand(actor, async (ctx, p: TakeSeatPayload, clientId) => {
    await requireQuoteDecider(ctx.tx, actor.userId, clientId, { requireVerifiedEmail: false });
    const requestId = requireUuid(p.requestId, 'requestId');
    await lockRow(ctx.tx, 'trade_request', 'trade_request', requestId);
    let r = await readBookRequest(ctx.tx, requestId);
    if (r.client_id !== clientId) throw new DomainError('NOT_FOUND', 'request not found');
    const policy = await currentPeerPolicy(ctx.tx);
    const now = await businessNow(ctx.tx);
    const at = bazaarFor(now);
    if (r.bazaar_seat_at !== null && r.status === 'OPEN') {
      return { requestRef: r.ref, at: at.toISOString(), bound: decimal(r.target_rate_micro!), waitingUntil: r.waiting_until!.toISOString(), already: true };
    }
    const blocked = await seatBlockOf(ctx.tx, r, policy.bazaar);
    if (blocked) {
      const [code, message] = SEAT_REFUSAL[blocked];
      throw new DomainError(code, message);
    }
    let version = r.version;
    if (r.target_rate_micro === null) {
      // The market's bound now; the one the client was shown only where it is no worse for it — a page held open while the
      // market moved, or a bound typed by hand, never seats a buyer above (or a seller below) the market's 1%.
      const market = seatBoundFor(r, await marketNow(ctx.tx))?.micro ?? null;
      if (market === null) throw new DomainError('MARKET_UNAVAILABLE', 'there is no market rate to keep your seat to right now — try again in a few minutes');
      const shown = p.bound === undefined ? null : Rate.parse(p.bound, 'CLIENT').micro;
      const bound = shown === null ? market : r.direction === 'BUY_USDT' ? (shown < market ? shown : market) : (shown > market ? shown : market);
      await ctx.tx.updateTable('trade_request').set({ target_rate_micro: bound, last_activity_at: sql<Date>`inrp2p_now()`, version: version + 1 }).where('id', '=', r.id).execute();
      version += 1;
      await appendAudit(ctx, { action: 'request.bound_moved', entityType: 'trade_request', entityId: r.id, before: { target_rate: null }, after: { target_rate: Rate.ofMicro(bound, 'CLIENT'), for_seat: true } });
    }
    // A week from when it began waiting — never shorter than the wait it already had.
    const week = new Date(r.waiting_since!.getTime() + 168 * 3_600_000);
    const until = week > r.waiting_until! ? week : r.waiting_until!;
    await ctx.tx.updateTable('trade_request')
      .set({ bazaar_seat_by: actor.userId, bazaar_seat_at: now, wait_hours: 168, waiting_until: until, last_activity_at: sql<Date>`inrp2p_now()`, version: version + 1 })
      .where('id', '=', r.id).execute();
    r = await readBookRequest(ctx.tx, r.id);
    await appendAudit(ctx, {
      action: 'bazaar.seat_taken', entityType: 'trade_request', entityId: r.id,
      after: { ref: r.ref, by: actor.userId, bound: Rate.ofMicro(r.target_rate_micro!, 'CLIENT'), first_session: at, waiting_until: until },
    });
    return { requestRef: r.ref, at: at.toISOString(), bound: decimal(r.target_rate_micro!), waitingUntil: until.toISOString(), already: false };
  });
}

/** `bazaar.leave_seat` — the seat goes; the request, its price and its wait stay as they are. */
export function leaveSeat(actor: ClientActor) {
  return memberClientCommand(actor, async (ctx, p: { requestId: string }, clientId) => {
    await requireQuoteDecider(ctx.tx, actor.userId, clientId, { requireVerifiedEmail: false });
    const requestId = requireUuid(p.requestId, 'requestId');
    await lockRow(ctx.tx, 'trade_request', 'trade_request', requestId);
    const r = await readBookRequest(ctx.tx, requestId);
    if (r.client_id !== clientId) throw new DomainError('NOT_FOUND', 'request not found');
    if (r.bazaar_seat_at === null) return { left: false };
    await dropSeatInTx(ctx, r, 'LEFT', actor.userId);
    return { left: true };
  });
}

async function dropSeatInTx(ctx: TxContext, r: BookRequest, why: 'LEFT' | 'NOT_A_DECIDER', by: string | null): Promise<void> {
  await ctx.tx.updateTable('trade_request').set({ bazaar_seat_by: null, bazaar_seat_at: null, last_activity_at: sql<Date>`inrp2p_now()`, version: r.version + 1 }).where('id', '=', r.id).execute();
  await appendAudit(ctx, { action: 'bazaar.seat_left', entityType: 'trade_request', entityId: r.id, before: { seat_by: r.bazaar_seat_by, seat_at: r.bazaar_seat_at }, after: { why, by } });
}

/** Whether the person whose seat it is still decides for its client; a seat whose person no longer does is gone. */
async function stillDecides(ctx: TxContext, r: BookRequest): Promise<boolean> {
  try {
    await requireQuoteDecider(ctx.tx, r.bazaar_seat_by!, r.client_id, { requireVerifiedEmail: false });
    return true;
  } catch (e) {
    if (e instanceof DomainError) return false;
    throw e;
  }
}

// ---- the session ------------------------------------------------------------------------------------------------------

export interface BazaarDeps {
  /** Accepts a meeting's quote on its taker's standing yes: `acceptQuoteStandingInTx` with the caller's dependencies. */
  readonly accept: (ctx: TxContext, quoteId: string, userId: string) => Promise<unknown>;
}

export interface BazaarReport {
  /** The session open now, if one is. */
  readonly session: string | null;
  readonly invited: number;
  readonly reminded: number;
  /** Meetings made and started on two seats, and how many of them opened a deal. */
  readonly met: number;
  readonly dealt: number;
  readonly closed: number;
  readonly carried: number;
  readonly failures: readonly { readonly id: string; readonly code: string; readonly message: string }[];
}

/**
 * `bazaar_sweep` (cron, every minute, while Bazaar is on): a session's hour is spent matching its seats; an hour before
 * one, clients whose request on the other side ended unserved are invited; a quarter of an hour before, seats are told
 * — only where the other side has one; and when its hour is over, the session is closed and each seat it did not deal is
 * told, once, that it is kept.
 */
export async function runBazaar(db: Db, deps: BazaarDeps, limit = 50): Promise<BazaarReport> {
  const failures: { id: string; code: string; message: string }[] = [];
  const report = { session: null as string | null, invited: 0, reminded: 0, met: 0, dealt: 0, closed: 0, carried: 0 };
  const policy = await currentPeerPolicy(db);
  if (!policy.bazaar) return { ...report, failures };
  const now = await businessNow(db);

  // Sessions whose hour is over: closed, and their seats told — once each.
  const due = await db.selectFrom('bazaar_session').select('opens_at').where('closed_at', 'is', null)
    .where('opens_at', '<=', new Date(now.getTime() - BAZAAR_WINDOW_MINUTES * MINUTE)).orderBy('opens_at').limit(4).execute();
  for (const s of due) {
    try {
      const out = await closeSession(db, s.opens_at);
      report.closed += 1;
      report.carried += out.carried;
    } catch (e) {
      failures.push(failureOf(`close:${s.opens_at.toISOString()}`, e));
    }
  }

  const next = nextBazaar(now);
  const ahead = next.getTime() - now.getTime();
  if (ahead <= BAZAAR_INVITE_MINUTES * MINUTE) {
    try {
      report.invited += await inviteTo(db, next);
    } catch (e) {
      failures.push(failureOf(`invite:${next.toISOString()}`, e));
    }
  }
  if (ahead <= BAZAAR_REMIND_MINUTES * MINUTE) {
    try {
      report.reminded += await remindOf(db, next);
    } catch (e) {
      failures.push(failureOf(`remind:${next.toISOString()}`, e));
    }
  }

  const open = bazaarOpenAt(now);
  if (open) {
    report.session = open.toISOString();
    await db.insertInto('bazaar_session').values({ opens_at: open }).onConflict((oc) => oc.column('opens_at').doNothing()).execute();
    if (!(await newBusinessState(db)).paused) {
      const out = await matchSession(db, open, deps, limit);
      report.met += out.met;
      report.dealt += out.dealt;
      failures.push(...out.failures);
    }
  }
  return { ...report, failures };
}

/**
 * The session's matching: seated buyers in the order they sat, each met with the best seated seller it crosses and
 * started at once on both seats; its standing yes then accepts the quote (`peer.accept_standing`), and the deal is on.
 * A buyer deals once a session; a seller whose side is in a deal is not offered until it is done.
 */
async function matchSession(db: Db, open: Date, deps: BazaarDeps, limit: number): Promise<{ met: number; dealt: number; failures: { id: string; code: string; message: string }[] }> {
  const failures: { id: string; code: string; message: string }[] = [];
  let met = 0;
  let dealt = 0;
  const buyers = await db.selectFrom('trade_request as r').select(['r.id'])
    .where('r.status', '=', 'OPEN').where('r.direction', '=', 'BUY_USDT').where('r.bazaar_seat_at', 'is not', null).where('r.desk_id', 'is', null)
    .where('r.peer_paused_at', 'is', null).where('r.waiting_until', '>', sql<Date>`inrp2p_now()`)
    .where(({ not, exists, selectFrom }) => not(exists(selectFrom('peer_match as pm').select('pm.id').where('pm.bazaar_at', '=', open)
      .where('pm.taker_client_id', '=', sql.ref<string>('r.client_id')).where('pm.status', '=', 'STARTED'))))
    .orderBy('r.bazaar_seat_at').orderBy('r.id').limit(limit).execute();
  for (const { id } of buyers) {
    try {
      const start = await meetSeat(db, open, id);
      if (!start) continue;
      met += 1;
      if (start.standing && (await completePeerStart(db, deps.accept, start.matchId)) === 'ACCEPTED') dealt += 1;
    } catch (e) {
      failures.push(failureOf(id, e));
    }
  }
  return { met, dealt, failures };
}

/** One seated buyer's meeting in a session: made with the best seated seller it crosses and started on that seller's seat. */
async function meetSeat(db: Db, open: Date, requestId: string) {
  return step(db, 'bazaar.meet', { requestId, session: open.toISOString() }, async (ctx) => {
    if ((await newBusinessState(ctx.tx)).paused) return null;
    await lockRow(ctx.tx, 'trade_request', 'trade_request', requestId);
    const taker = await readBookRequest(ctx.tx, requestId);
    if (taker.status !== 'OPEN' || taker.direction !== 'BUY_USDT' || taker.bazaar_seat_by === null || taker.desk_id !== null || taker.waiting_until === null || taker.peer_paused_at !== null) return null;
    if (await liveMatchOf(ctx.tx, taker.id)) return null;
    const dealtHere = await ctx.tx.selectFrom('peer_match').select('id').where('bazaar_at', '=', open).where('taker_client_id', '=', taker.client_id).where('status', '=', 'STARTED').executeTakeFirst();
    if (dealtHere) return null;
    if (!(await stillDecides(ctx, taker))) {
      await dropSeatInTx(ctx, taker, 'NOT_A_DECIDER', null);
      return null;
    }
    const book = await bookContext(ctx.tx);
    if (!book) return null;
    const best = await bestPeerFor(ctx.tx, taker, book, { seatedOnly: true });
    if (!best || best.meeting.kind !== 'CROSS' || !best.economics) return null;
    await lockRow(ctx.tx, 'trade_request', 'trade_request', best.maker.id);
    const maker = await readBookRequest(ctx.tx, best.maker.id);
    if (maker.bazaar_seat_by === null || maker.target_rate_micro !== best.maker.target_rate_micro || (await liveMatchOf(ctx.tx, maker.id))) return null;
    const dest = await makerDestinationsOf(ctx.tx, maker);
    if (!dest) return null;
    if (!(await stillDecides(ctx, maker))) {
      await dropSeatInTx(ctx, maker, 'NOT_A_DECIDER', null);
      return null;
    }
    const meeting = best.meeting;
    const opened = await openMeetingInTx(ctx, taker.bazaar_seat_by, book, taker, maker, dest, {
      takerRateMicro: meeting.takerRateMicro, makerRateMicro: meeting.makerRateMicro, midMicro: meeting.midMicro, economics: best.economics, halfway: false,
    }, { bazaarAt: open });
    const start = await startMeetingInTx(ctx, opened.matchId, maker.bazaar_seat_by);
    await appendAudit(ctx, {
      action: 'bazaar.met', entityType: 'peer_match', entityId: opened.matchId,
      after: { ref: opened.matchRef, session: open, buyer: taker.ref, seller: maker.ref, buyer_seat_by: taker.bazaar_seat_by, seller_seat_by: maker.bazaar_seat_by, standing: start.standing, over: start.over },
    });
    return start;
  });
}

/** Opens a session's record, or reads it; `field` is set once, by the first caller that finds it empty. */
async function claimOnce(ctx: TxContext, at: Date, field: 'invited_at' | 'reminded_at'): Promise<boolean> {
  await ctx.tx.insertInto('bazaar_session').values({ opens_at: at }).onConflict((oc) => oc.column('opens_at').doNothing()).execute();
  const row = await ctx.tx.updateTable('bazaar_session').set({ [field]: sql<Date>`inrp2p_now()` }).where('opens_at', '=', at).where(field, 'is', null).returning('opens_at').executeTakeFirst();
  return row !== undefined;
}

/**
 * An hour before a session: for each side that has seats, the clients of the other side whose request ended unserved in
 * the last two weeks — its wait over with no price (DECLINED), or let go — with nothing open now, never one who turned
 * Bhai's messages off, not again within the day, are told what is waiting for them (ADR 0054 §2.4).
 */
async function inviteTo(db: Db, at: Date): Promise<number> {
  return step(db, 'bazaar.invite', { session: at.toISOString() }, async (ctx) => {
    if (!(await claimOnce(ctx, at, 'invited_at'))) return 0;
    const market = await marketNow(ctx.tx);
    let told = 0;
    for (const seatedSideOf of ['BUY_USDT', 'SELL_USDT'] as const) {
      const seats = await seatedSide(ctx.tx, seatedSideOf, market, { until: at });
      if (seats.clients === 0) continue;
      const theirs = other(seatedSideOf);
      const rows = await sql<{ client_id: string; created_by: string }>`
        select distinct on (r.client_id) r.client_id, r.created_by
          from trade_request r
          join client c on c.id = r.client_id and c.status = 'ACTIVE' and c.exchange_access
         where r.direction = ${theirs} and r.desk_id is null and r.status in ('DECLINED', 'EXPIRED', 'WITHDRAWN')
           and r.closed_at > inrp2p_now() - make_interval(days => ${BAZAAR_INVITE_LOOKBACK_DAYS})
           and not exists (select 1 from trade_request o where o.client_id = r.client_id and o.desk_id is null and o.status in ('OPEN', 'QUOTED'))
           and not exists (select 1 from trader_profile t where t.client_id = r.client_id and t.status <> 'PERSONAL')
           and not exists (select 1 from robot_preference p where p.user_id::text = r.created_by and p.outreach = 'NONE')
           and not exists (select 1 from outbox_event e where e.type = 'bazaar.invite' and e.aggregate_id = r.client_id::text
                            and (e.payload->>'at')::timestamptz > ${at}::timestamptz - make_interval(hours => ${BAZAAR_INVITE_QUIET_HOURS}))
         order by r.client_id, r.closed_at desc
         limit 200`.execute(ctx.tx);
      for (const row of rows.rows) {
        await enqueueOutbox(ctx, {
          type: 'bazaar.invite', aggregateType: 'client', aggregateId: row.client_id,
          payload: { clientId: row.client_id, direction: theirs, at: at.toISOString(), others: seats.clients, usdt: wholeUsdt(seats.usdtMinor) },
        });
        told += 1;
      }
    }
    return told;
  });
}

/** A quarter of an hour before a session: each seat is told — when the other side has a seat of another client's. */
async function remindOf(db: Db, at: Date): Promise<number> {
  return step(db, 'bazaar.remind', { session: at.toISOString() }, async (ctx) => {
    if (!(await claimOnce(ctx, at, 'reminded_at'))) return 0;
    const seats = await ctx.tx.selectFrom('trade_request').select(['id', 'client_id', 'direction'])
      .where('status', '=', 'OPEN').where('bazaar_seat_at', 'is not', null).where('desk_id', 'is', null).where('peer_paused_at', 'is', null)
      .where('waiting_until', '>', at).orderBy('bazaar_seat_at').limit(500).execute();
    let told = 0;
    for (const s of seats) {
      if (!seats.some((o) => o.direction !== s.direction && o.client_id !== s.client_id)) continue;
      await enqueueOutbox(ctx, { type: 'bazaar.soon', aggregateType: 'trade_request', aggregateId: s.id, payload: { requestId: s.id, clientId: s.client_id, at: at.toISOString() } });
      told += 1;
    }
    return told;
  });
}

/** A session's hour is over: what it dealt is recorded, and each seat it did not deal is told — once — that it is kept. */
async function closeSession(db: Db, opensAt: Date): Promise<{ carried: number }> {
  return step(db, 'bazaar.close', { session: opensAt.toISOString() }, async (ctx) => {
    const s = await ctx.tx.selectFrom('bazaar_session').select(['closed_at']).where('opens_at', '=', opensAt).forUpdate().executeTakeFirstOrThrow();
    if (s.closed_at !== null) return { carried: 0 };
    const ends = new Date(opensAt.getTime() + BAZAAR_WINDOW_MINUTES * MINUTE);
    const deals = await ctx.tx.selectFrom('peer_match').select([sql<string>`count(*)`.as('n'), sql<string>`coalesce(sum(base_minor), 0)`.as('usdt')])
      .where('bazaar_at', '=', opensAt).where('status', '=', 'STARTED').executeTakeFirstOrThrow();
    const kept = await ctx.tx.selectFrom('trade_request as r').select(['r.id', 'r.client_id'])
      .where('r.status', '=', 'OPEN').where('r.bazaar_seat_at', 'is not', null).where('r.bazaar_seat_at', '<', ends).where('r.desk_id', 'is', null)
      .where('r.waiting_until', '>', sql<Date>`inrp2p_now()`)
      .orderBy('r.bazaar_seat_at').limit(500).execute();
    const next = nextBazaar(ends.getTime() - 1);
    let carried = 0;
    for (const r of kept) {
      const told = await ctx.tx.selectFrom('outbox_event').select('id').where('type', '=', 'bazaar.carried').where('aggregate_id', '=', r.id).executeTakeFirst();
      if (told) continue;
      await enqueueOutbox(ctx, { type: 'bazaar.carried', aggregateType: 'trade_request', aggregateId: r.id, payload: { requestId: r.id, clientId: r.client_id, at: next.toISOString() } });
      carried += 1;
    }
    await ctx.tx.updateTable('bazaar_session')
      .set({ closed_at: sql<Date>`inrp2p_now()`, seats: kept.length, deals: Number.parseInt(deals.n, 10), usdt_minor: BigInt(deals.usdt) })
      .where('opens_at', '=', opensAt).execute();
    await appendAudit(ctx, { action: 'bazaar.closed', entityType: 'bazaar_session', entityId: opensAt.toISOString(), after: { seats_kept: kept.length, deals: Number.parseInt(deals.n, 10), usdt_minor: deals.usdt } });
    return { carried };
  });
}

/** For the desk's Rates page: the switch, the next session, who is seated, and the last sessions' results. */
export async function bazaarSummary(ex: Executor): Promise<{
  readonly on: boolean;
  readonly next: string;
  readonly seats: { readonly buyers: number; readonly sellers: number; readonly buyersUsdt: string; readonly sellersUsdt: string };
  readonly recent: readonly { readonly at: string; readonly deals: number; readonly usdt: string; readonly kept: number }[];
}> {
  const policy = await currentPeerPolicy(ex);
  const now = await businessNow(ex);
  const market = policy.bazaar ? await marketNow(ex) : null;
  const buyers = await seatedSide(ex, 'BUY_USDT', market);
  const sellers = await seatedSide(ex, 'SELL_USDT', market);
  const recent = await ex.selectFrom('bazaar_session').select(['opens_at', 'deals', 'usdt_minor', 'seats']).where('closed_at', 'is not', null).orderBy('opens_at', 'desc').limit(6).execute();
  return {
    on: policy.bazaar, next: bazaarFor(now).toISOString(),
    seats: { buyers: buyers.clients, sellers: sellers.clients, buyersUsdt: wholeUsdt(buyers.usdtMinor), sellersUsdt: wholeUsdt(sellers.usdtMinor) },
    recent: recent.map((s) => ({ at: s.opens_at.toISOString(), deals: s.deals ?? 0, usdt: wholeUsdt(s.usdt_minor ?? 0n), kept: s.seats ?? 0 })),
  };
}
