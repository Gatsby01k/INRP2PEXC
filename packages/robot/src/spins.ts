import { randomInt } from 'node:crypto';
import { sql } from 'kysely';
import { DomainError, Money, requireUuid } from '@inrp2p/kernel';
import type { Db, Executor, SpinOutcome, TxContext } from '@inrp2p/db';
import { appendAudit } from '@inrp2p/audit';
import { type ClientActor, type DomainCommand, type OperatorActor, operatorCommand } from '@inrp2p/identity';
import { mayContact } from './contact.ts';
import { istHour } from './format.ts';
import { personFacts } from './facts.ts';
import { currentRobotPolicy } from './policy.ts';
import { recordTouch } from './sweep.ts';

/**
 * Bhai Pot (ADR 0037): Bhai's visor is a slot machine. A completed deal earns its client one spin, and every person one
 * more each day in India; a spin is never sold and nothing is staked, so nobody can lose money on it — only win. The
 * server draws the reels when the spin is played (the page only shows them turning to that result) and keeps what they
 * paid: coins every time, money sometimes — a prize in USDT for three sixes or three rupees, and the whole Bhai Pot for
 * three Bhai. The pot is a ledger of its own: money a person puts in, a share of INRP2P's take on each completed deal,
 * and the jackpots paid out of it. Prizes are paid by INRP2P to the client's own wallet as transfers of their own, and
 * recorded here; nothing in this file touches a deal, its escrow or the exchange's books.
 */

export type ReelSymbol = 'BHAI' | 'SIX' | 'RUPEE' | 'HEART' | 'STAR' | 'USDT';
export const REEL_SYMBOLS: readonly ReelSymbol[] = Object.freeze(['BHAI', 'SIX', 'RUPEE', 'HEART', 'STAR', 'USDT']);

/**
 * The odds, out of a million spins — published to the person as they are here. Every spin pays coins at the least.
 * Three Bhai: 1 in 2,000. Three sixes: 1 in 100. Three rupees: 3 in 100. Any other three: 4 in 100. A pair: 30 in 100.
 */
export const ODDS_PER_MILLION = Object.freeze({ JACKPOT: 500, SIX: 10_000, RUPEES: 30_000, TRIPLE: 40_000, PAIR: 300_000 });
const SCALE = 1_000_000;
export const COINS = Object.freeze({ TRIPLE: 100, PAIR: 50, SPIN: 10 });

export interface Draw {
  readonly outcome: SpinOutcome;
  readonly reels: readonly [ReelSymbol, ReelSymbol, ReelSymbol];
}

/**
 * The reels for one spin. `pick(n)` is an integer from 0 to n − 1 (the server's `randomInt`; a test's script): the first
 * decides what the spin pays, the rest only which symbols show it — a pair or a miss never shows three alike, and a miss
 * never shows a pair.
 */
export function drawSpin(pick: (n: number) => number): Draw {
  const r = pick(SCALE);
  const o = ODDS_PER_MILLION;
  const three = (s: ReelSymbol): Draw['reels'] => [s, s, s];
  if (r < o.JACKPOT) return { outcome: 'JACKPOT', reels: three('BHAI') };
  if (r < o.JACKPOT + o.SIX) return { outcome: 'SIX', reels: three('SIX') };
  if (r < o.JACKPOT + o.SIX + o.RUPEES) return { outcome: 'RUPEES', reels: three('RUPEE') };
  if (r < o.JACKPOT + o.SIX + o.RUPEES + o.TRIPLE) {
    const plain: ReelSymbol[] = ['HEART', 'STAR', 'USDT'];
    return { outcome: 'TRIPLE', reels: three(plain[pick(plain.length)]!) };
  }
  if (r < o.JACKPOT + o.SIX + o.RUPEES + o.TRIPLE + o.PAIR) {
    const s = REEL_SYMBOLS[pick(REEL_SYMBOLS.length)]!;
    const others = REEL_SYMBOLS.filter((x) => x !== s);
    const odd = others[pick(others.length)]!;
    const at = pick(3);
    const reels: ReelSymbol[] = [s, s, s];
    reels[at] = odd;
    return { outcome: 'PAIR', reels: reels as unknown as Draw['reels'] };
  }
  const pool = [...REEL_SYMBOLS];
  const a = pool.splice(pick(pool.length), 1)[0]!;
  const b = pool.splice(pick(pool.length), 1)[0]!;
  const c = pool.splice(pick(pool.length), 1)[0]!;
  return { outcome: 'SPIN', reels: [a, b, c] };
}

export interface SpinPrize {
  readonly outcome: SpinOutcome;
  readonly coins: number;
  /** Micro-USDT INRP2P owes the client for this spin; zero for coins alone. */
  readonly prizeMinor: bigint;
}

/**
 * What a draw pays under the policy and the pot as they are. A money combination whose prize is not set (zero), or a
 * jackpot on an empty pot, pays as any other three alike: coins, never nothing.
 */
export function payFor(draw: Draw, policy: Pick<SpinPolicy, 'prizeSixMinor' | 'prizeRupeesMinor'>, potMinor: bigint): SpinPrize {
  const triple: SpinPrize = { outcome: 'TRIPLE', coins: COINS.TRIPLE, prizeMinor: 0n };
  switch (draw.outcome) {
    case 'JACKPOT':
      return potMinor > 0n ? { outcome: 'JACKPOT', coins: 0, prizeMinor: potMinor } : triple;
    case 'SIX':
      return policy.prizeSixMinor > 0n ? { outcome: 'SIX', coins: 0, prizeMinor: policy.prizeSixMinor } : triple;
    case 'RUPEES':
      return policy.prizeRupeesMinor > 0n ? { outcome: 'RUPEES', coins: 0, prizeMinor: policy.prizeRupeesMinor } : triple;
    case 'TRIPLE':
      return triple;
    case 'PAIR':
      return { outcome: 'PAIR', coins: COINS.PAIR, prizeMinor: 0n };
    default:
      return { outcome: 'SPIN', coins: COINS.SPIN, prizeMinor: 0n };
  }
}

/** The day in India a moment falls on, as the daily spin is keyed: "2026-11-29". */
export function istDay(d: Date): string {
  return new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

// ── The policy ─────────────────────────────────────────────────────────────────────────────────────────────────────

export interface SpinPolicy {
  readonly id: string;
  readonly spins: 'OFF' | 'ON';
  readonly potShareBps: number;
  readonly prizeSixMinor: bigint;
  readonly prizeRupeesMinor: bigint;
  readonly reason: string | null;
  readonly setBy: string;
  readonly setAt: string;
  /** When the current run of ON began: deals completed before it earn no spin. Null while OFF. */
  readonly onSince: string | null;
}

export async function currentSpinPolicy(ex: Executor): Promise<SpinPolicy> {
  const rows = await ex.selectFrom('spin_policy').selectAll().orderBy('set_at', 'desc').orderBy('id', 'desc').limit(50).execute();
  const r = rows[0];
  if (!r) throw new DomainError('NOT_FOUND', 'no spin policy is recorded');
  let onSince: Date | null = null;
  for (const x of rows) {
    if (x.spins !== 'ON') break;
    onSince = x.set_at;
  }
  return {
    id: r.id, spins: r.spins, potShareBps: r.pot_share_bps, prizeSixMinor: r.prize_six_minor, prizeRupeesMinor: r.prize_rupees_minor,
    reason: r.reason, setBy: r.set_by, setAt: r.set_at.toISOString(), onSince: onSince?.toISOString() ?? null,
  };
}

export interface SetSpinPolicyPayload {
  readonly expectedPolicyId: string;
  readonly reason: string;
  readonly spins?: 'OFF' | 'ON';
  readonly potShareBps?: number;
  /** Decimal USDT, "500" or "2.5"; "0" pays coins instead. */
  readonly prizeSix?: string;
  readonly prizeRupees?: string;
}

const usdtMinor = (v: unknown, field: string): bigint => {
  if (typeof v !== 'string' || !/^\d{1,5}(\.\d{1,6})?$/.test(v.trim())) throw new DomainError('INVALID_ARGUMENT', 'an amount in USDT, up to 10,000', { field });
  const m = Money.parse(v.trim(), 'USDT').minor;
  if (m > 10_000_000_000n) throw new DomainError('INVALID_ARGUMENT', 'at most 10,000 USDT', { field });
  return m;
};

/** `spin_policy.set` (`robot:configure`, step-up): switch spins on or off, the pot's share, the prizes. */
export function setSpinPolicy(actor: OperatorActor) {
  return operatorCommand(actor, 'robot:configure', async (ctx, p: SetSpinPolicyPayload) => {
    const before = await currentSpinPolicy(ctx.tx);
    if (p.expectedPolicyId !== before.id) throw new DomainError('STALE_VERSION', 'the spin policy changed since you opened it; reload and try again');
    const reason = typeof p.reason === 'string' ? p.reason.trim() : '';
    if (reason.length < 3) throw new DomainError('INVALID_ARGUMENT', 'say why', { field: 'reason' });
    const spins = p.spins ?? before.spins;
    if (spins !== 'ON' && spins !== 'OFF') throw new DomainError('INVALID_ARGUMENT', 'spins are ON or OFF', { field: 'spins' });
    const share = p.potShareBps ?? before.potShareBps;
    if (!Number.isInteger(share) || share < 0 || share > 5000) throw new DomainError('INVALID_ARGUMENT', 'the share is 0 to 5,000 basis points', { field: 'potShareBps' });
    const six = p.prizeSix === undefined ? before.prizeSixMinor : usdtMinor(p.prizeSix, 'prizeSix');
    const rupees = p.prizeRupees === undefined ? before.prizeRupeesMinor : usdtMinor(p.prizeRupees, 'prizeRupees');
    const row = await ctx.tx.insertInto('spin_policy')
      .values({ spins, pot_share_bps: share, prize_six_minor: six, prize_rupees_minor: rupees, reason: reason.slice(0, 500), set_by: actor.userId })
      .returning(['id'])
      .executeTakeFirstOrThrow();
    await appendAudit(ctx, {
      action: 'spin_policy.set', entityType: 'spin_policy', entityId: row.id,
      before: { spins: before.spins, pot_share_bps: before.potShareBps, prize_six_minor: before.prizeSixMinor.toString(), prize_rupees_minor: before.prizeRupeesMinor.toString() },
      after: { spins, pot_share_bps: share, prize_six_minor: six.toString(), prize_rupees_minor: rupees.toString(), reason },
    });
    return { id: row.id };
  });
}

// ── The pot ────────────────────────────────────────────────────────────────────────────────────────────────────────

export async function potMinor(ex: Executor): Promise<bigint> {
  const r = await ex.selectFrom('spin_pot_entry').select(sql<string>`coalesce(sum(amount_minor), 0)::text`.as('sum')).executeTakeFirstOrThrow();
  return BigInt(r.sum);
}

/** `spin_pot.add` (`robot:pay`, step-up): a person puts money into the Bhai Pot — to start it, or to make it news. */
export function addToSpinPot(actor: OperatorActor) {
  return operatorCommand(actor, 'robot:pay', async (ctx, p: { amount: string; reason: string }) => {
    const amount = usdtMinor(p.amount, 'amount');
    if (amount <= 0n) throw new DomainError('INVALID_ARGUMENT', 'more than zero', { field: 'amount' });
    const reason = typeof p.reason === 'string' ? p.reason.trim() : '';
    if (reason.length < 3) throw new DomainError('INVALID_ARGUMENT', 'say why', { field: 'reason' });
    const row = await ctx.tx.insertInto('spin_pot_entry').values({ kind: 'SEED', amount_minor: amount, note: reason.slice(0, 500), set_by: actor.userId }).returning('id').executeTakeFirstOrThrow();
    await appendAudit(ctx, { action: 'spin_pot.add', entityType: 'spin_pot_entry', entityId: row.id, after: { amount_minor: amount.toString(), reason } });
    return { id: row.id };
  });
}

/**
 * The pot's share of each deal completed while spins are on, once per deal: of INRP2P's take on it — the platform's fee
 * on a desk's deal, or on INRP2P's own the USDT margin less the network allowance it carries.
 */
export async function sweepSpinPot(db: Db): Promise<number> {
  const policy = await currentSpinPolicy(db);
  if (policy.spins !== 'ON' || policy.potShareBps <= 0 || !policy.onSince) return 0;
  const r = await sql`
    insert into spin_pot_entry (kind, amount_minor, trade_id)
    select 'FEE_SHARE', share, trade_id from (
      select t.id as trade_id,
             (greatest(coalesce(e.platform_fee_base_minor, coalesce(e.gross_margin_base_minor, 0) - coalesce(e.network_fee_base_minor, 0)), 0) * ${policy.potShareBps}) / 10000 as share
        from trade t
        join trade_economics e on e.trade_id = t.id
       where t.lifecycle_state = 'COMPLETED' and t.completed_at >= ${policy.onSince}::timestamptz
         and not exists (select 1 from spin_pot_entry p where p.trade_id = t.id)
       order by t.completed_at
       limit 500) s
     where share > 0
    on conflict (trade_id) do nothing`.execute(db);
  return Number.parseInt(String(r.numAffectedRows ?? 0n), 10);
}

// ── A person's spins ───────────────────────────────────────────────────────────────────────────────────────────────

interface Member {
  readonly clientId: string;
}

async function memberOf(ex: Executor, userId: string): Promise<Member | null> {
  const r = await ex.selectFrom('client_user as cu').innerJoin('client as c', 'c.id', 'cu.client_id')
    .innerJoin('auth_user as u', 'u.id', 'cu.user_id')
    .select(['cu.client_id'])
    .where('cu.user_id', '=', requireUuid(userId, 'userId')).where('cu.status', '=', 'ACTIVE')
    .where('c.status', '=', 'ACTIVE').where('c.exchange_access', '=', true)
    .where('u.kind', '=', 'CLIENT').where('u.status', '=', 'ACTIVE')
    .executeTakeFirst();
  return r ? { clientId: r.client_id } : null;
}

/** The client's completed deals that earned a spin and have not been spun, oldest first. */
async function unspunDeals(ex: Executor, clientId: string, onSince: string, tradeRef?: string) {
  let q = ex.selectFrom('trade as t').select(['t.id', 't.ref', 't.completed_at'])
    .where('t.client_id', '=', clientId).where('t.lifecycle_state', '=', 'COMPLETED')
    .where('t.completed_at', '>=', new Date(onSince))
    .where((eb) => eb.not(eb.exists(eb.selectFrom('spin as s').select('s.id').where('s.source', '=', 'DEAL').whereRef('s.trade_id', '=', 't.id'))))
    .orderBy('t.completed_at').orderBy('t.id');
  if (tradeRef) q = q.where('t.ref', '=', tradeRef);
  return q.limit(50).execute();
}

export interface SpinResult {
  readonly id: string;
  readonly source: 'DEAL' | 'DAILY';
  readonly tradeRef: string | null;
  readonly reels: readonly string[];
  readonly outcome: SpinOutcome;
  readonly coins: number;
  /** Decimal USDT won, "0" for coins alone. */
  readonly prize: string;
  readonly payout: 'NONE' | 'DUE' | 'PAID';
}

/** USDT as a person reads it and the page shows it: "500", "2.5", "0" — no trailing zeros. */
const usdt = (minor: bigint): string => {
  const d = Money.ofMinor(minor, 'USDT').toDecimalString();
  return d.includes('.') ? d.replace(/0+$/, '').replace(/\.$/, '') : d;
};

export interface SpinState {
  readonly enabled: boolean;
  /** Deals of the client's that earned a spin and are not spun yet. */
  readonly dealSpins: number;
  readonly daily: boolean;
  readonly coins: number;
  /** Decimal USDT. */
  readonly pot: string;
  readonly prizes: { readonly six: string | null; readonly rupees: string | null };
  readonly odds: typeof ODDS_PER_MILLION;
  /** When a deal was asked about: whether its spin is ready, already played (and what it paid), or not earned. */
  readonly deal: { readonly status: 'READY' | 'SPUN' | 'NONE'; readonly result: SpinResult | null } | null;
  /** Money won and not yet paid, and whether the client has a wallet to pay it to. */
  readonly due: string;
  readonly hasWallet: boolean;
}

const toResult = (s: { id: string; source: 'DEAL' | 'DAILY'; reels: string[]; outcome: SpinOutcome; coins: number; prize_minor: bigint; payout: 'NONE' | 'DUE' | 'PAID' }, tradeRef: string | null): SpinResult => ({
  id: s.id, source: s.source, tradeRef, reels: s.reels, outcome: s.outcome, coins: s.coins, prize: usdt(s.prize_minor), payout: s.payout,
});

/** What a person sees of Bhai Pot now: whether it is on, their spins, coins, the pot, the prizes and the odds. */
export async function spinState(ex: Executor, userId: string, opts: { tradeRef?: string; now?: Date } = {}): Promise<SpinState | null> {
  const policy = await currentSpinPolicy(ex);
  const m = await memberOf(ex, userId);
  if (!m) return null;
  const on = policy.spins === 'ON' && policy.onSince !== null;
  if (!on) {
    // Off, as it is until the owner switches it on: nothing to spin and no pot to show — read only a prize still owed.
    const owed = await ex.selectFrom('spin').select(sql<string>`coalesce(sum(prize_minor), 0)::text`.as('sum')).where('client_id', '=', m.clientId).where('payout', '=', 'DUE').executeTakeFirstOrThrow();
    const wallet = owed.sum === '0' ? undefined : await ex.selectFrom('crypto_wallet').select('id').where('client_id', '=', m.clientId).where('status', '=', 'ACTIVE').where('purpose', '!=', 'SOURCE').executeTakeFirst();
    return {
      enabled: false, dealSpins: 0, daily: false, coins: 0, pot: '0', prizes: { six: null, rupees: null }, odds: ODDS_PER_MILLION,
      deal: opts.tradeRef ? { status: 'NONE', result: null } : null, due: usdt(BigInt(owed.sum)), hasWallet: wallet !== undefined,
    };
  }
  const now = opts.now ?? (await sql<{ now: Date }>`select inrp2p_now() as now`.execute(ex)).rows[0]!.now;
  const [pot, coins, due, wallet] = await Promise.all([
    potMinor(ex),
    ex.selectFrom('spin').select(sql<string>`coalesce(sum(coins), 0)::text`.as('sum')).where('client_id', '=', m.clientId).executeTakeFirstOrThrow(),
    ex.selectFrom('spin').select(sql<string>`coalesce(sum(prize_minor), 0)::text`.as('sum')).where('client_id', '=', m.clientId).where('payout', '=', 'DUE').executeTakeFirstOrThrow(),
    ex.selectFrom('crypto_wallet').select('id').where('client_id', '=', m.clientId).where('status', '=', 'ACTIVE').where('purpose', '!=', 'SOURCE').executeTakeFirst(),
  ]);
  const deals = await unspunDeals(ex, m.clientId, policy.onSince!);
  const dailyTaken = await ex.selectFrom('spin').select('id').where('source', '=', 'DAILY').where('source_key', '=', `${userId}:${istDay(now)}`).executeTakeFirst();
  let deal: SpinState['deal'] = null;
  if (opts.tradeRef) {
    const t = await ex.selectFrom('trade').select(['id', 'ref']).where('ref', '=', opts.tradeRef).where('client_id', '=', m.clientId).executeTakeFirst();
    const spun = t ? await ex.selectFrom('spin').select(['id', 'source', 'reels', 'outcome', 'coins', 'prize_minor', 'payout']).where('source', '=', 'DEAL').where('trade_id', '=', t.id).executeTakeFirst() : undefined;
    deal = spun ? { status: 'SPUN', result: toResult(spun, t!.ref) } : { status: t && deals.some((d) => d.id === t.id) ? 'READY' : 'NONE', result: null };
  }
  return {
    enabled: true,
    dealSpins: deals.length,
    daily: !dailyTaken,
    coins: Number.parseInt(coins.sum, 10),
    pot: usdt(pot),
    prizes: { six: policy.prizeSixMinor > 0n ? usdt(policy.prizeSixMinor) : null, rupees: policy.prizeRupeesMinor > 0n ? usdt(policy.prizeRupeesMinor) : null },
    odds: ODDS_PER_MILLION,
    deal,
    due: usdt(BigInt(due.sum)),
    hasWallet: wallet !== undefined,
  };
}

function selfMember(actor: ClientActor): (ctx: TxContext) => Promise<void> {
  return async (ctx) => {
    if (ctx.actor.surface !== 'CLIENT') throw new DomainError('SESSION_SURFACE_MISMATCH');
    if (!(await memberOf(ctx.tx, actor.userId))) throw new DomainError('FORBIDDEN', 'spins are for an active account with the Exchange');
  };
}

/**
 * `spin.play` — one spin: the deal named (`tradeRef`) if it earned one and it is not played, else the client's oldest
 * unplayed deal, else the person's spin of the day. Refused while spins are off and when there is none left. A jackpot
 * takes the whole pot in the same transaction, under a lock, so two can never both take it.
 */
export function playSpin(actor: ClientActor, pick: (n: number) => number = randomInt): DomainCommand<{ tradeRef?: string }, SpinResult> {
  return {
    authorize: selfMember(actor),
    handle: async (ctx, p) => {
      const policy = await currentSpinPolicy(ctx.tx);
      if (policy.spins !== 'ON' || !policy.onSince) throw new DomainError('FORBIDDEN', 'Bhai Pot is not on right now');
      const m = (await memberOf(ctx.tx, actor.userId))!;
      const tradeRef = typeof p.tradeRef === 'string' && /^[A-Z]{1,4}-[0-9A-Z-]{1,30}$/.test(p.tradeRef) ? p.tradeRef : undefined;
      const now = (await sql<{ now: Date }>`select inrp2p_now() as now`.execute(ctx.tx)).rows[0]!.now;
      const deal = (await unspunDeals(ctx.tx, m.clientId, policy.onSince, tradeRef))[0];
      let source: 'DEAL' | 'DAILY';
      let sourceKey: string;
      let tradeId: string | null = null;
      let ref: string | null = null;
      if (deal) {
        source = 'DEAL'; sourceKey = deal.id; tradeId = deal.id; ref = deal.ref;
      } else {
        if (tradeRef) throw new DomainError('NOT_DUE', 'this deal’s spin is played already');
        source = 'DAILY'; sourceKey = `${actor.userId}:${istDay(now)}`;
        const taken = await ctx.tx.selectFrom('spin').select('id').where('source', '=', 'DAILY').where('source_key', '=', sourceKey).executeTakeFirst();
        if (taken) throw new DomainError('NOT_DUE', 'no spin left — a deal earns one, and tomorrow brings another');
      }
      const draw = drawSpin(pick);
      if (draw.outcome === 'JACKPOT') await sql`select pg_advisory_xact_lock(hashtext('spin_pot'))`.execute(ctx.tx);
      const pot = draw.outcome === 'JACKPOT' ? await potMinor(ctx.tx) : 0n;
      const pay = payFor(draw, policy, pot);
      const row = await ctx.tx.insertInto('spin')
        .values({
          client_id: m.clientId, user_id: actor.userId, source, source_key: sourceKey, trade_id: tradeId, reels: [...draw.reels],
          outcome: pay.outcome, coins: pay.coins, prize_minor: pay.prizeMinor, payout: pay.prizeMinor > 0n ? 'DUE' : 'NONE', policy_id: policy.id,
        })
        .returning(['id', 'source', 'reels', 'outcome', 'coins', 'prize_minor', 'payout'])
        .executeTakeFirstOrThrow();
      if (pay.outcome === 'JACKPOT') {
        await ctx.tx.insertInto('spin_pot_entry').values({ kind: 'JACKPOT', amount_minor: -pay.prizeMinor, spin_id: row.id }).execute();
      }
      await appendAudit(ctx, {
        action: 'spin.played', entityType: 'spin', entityId: row.id,
        after: { source, trade_ref: ref, reels: draw.reels, outcome: pay.outcome, coins: pay.coins, prize_minor: pay.prizeMinor.toString() },
      });
      return toResult(row, ref);
    },
  };
}

/** `spin.paid` (`robot:pay`, step-up): INRP2P sent a won prize to the client's wallet — the transfer's hash, kept. */
export function markSpinPaid(actor: OperatorActor) {
  return operatorCommand(actor, 'robot:pay', async (ctx, p: { spinId: string; txHash: string }) => {
    const hash = typeof p.txHash === 'string' ? p.txHash.trim().toLowerCase() : '';
    if (!/^[0-9a-f]{64}$/.test(hash)) throw new DomainError('INVALID_ARGUMENT', 'a TRON transaction hash: 64 hex characters', { field: 'txHash' });
    const r = await ctx.tx.updateTable('spin').set({ payout: 'PAID', payout_tx_hash: hash, paid_by: actor.userId, paid_at: sql<Date>`inrp2p_now()` })
      .where('id', '=', requireUuid(p.spinId, 'spinId')).where('payout', '=', 'DUE').returning(['id', 'prize_minor', 'client_id']).executeTakeFirst();
    if (!r) throw new DomainError('INVALID_TRANSITION', 'this prize is not due — paid already, or never won');
    await appendAudit(ctx, { action: 'spin.paid', entityType: 'spin', entityId: r.id, after: { tx_hash: hash, prize_minor: r.prize_minor.toString(), client_id: r.client_id } });
    return { id: r.id };
  });
}

// ── The desk's view ────────────────────────────────────────────────────────────────────────────────────────────────

export interface SpinDesk {
  readonly policy: SpinPolicy;
  readonly pot: string;
  readonly spinsToday: number;
  readonly paidOut: string;
  readonly due: readonly { readonly spinId: string; readonly client: string; readonly outcome: SpinOutcome; readonly prize: string; readonly wonAt: string; readonly wallet: string | null }[];
}

export async function spinDesk(ex: Executor, now: Date): Promise<SpinDesk> {
  const [policy, pot, today, paid, due] = await Promise.all([
    currentSpinPolicy(ex),
    potMinor(ex),
    ex.selectFrom('spin').select(sql<string>`count(*)::text`.as('n')).where('created_at', '>=', new Date(`${istDay(now)}T00:00:00+05:30`)).executeTakeFirstOrThrow(),
    ex.selectFrom('spin').select(sql<string>`coalesce(sum(prize_minor), 0)::text`.as('sum')).where('payout', '=', 'PAID').executeTakeFirstOrThrow(),
    ex.selectFrom('spin as s').innerJoin('client as c', 'c.id', 's.client_id')
      .select(['s.id', 'c.display_name', 's.outcome', 's.prize_minor', 's.created_at'])
      .select((eb) => eb.selectFrom('crypto_wallet as w').select('w.address').whereRef('w.client_id', '=', 's.client_id').where('w.status', '=', 'ACTIVE').where('w.purpose', '!=', 'SOURCE').orderBy('w.created_at').limit(1).as('wallet'))
      .where('s.payout', '=', 'DUE').orderBy('s.created_at').limit(100).execute(),
  ]);
  return {
    policy, pot: usdt(pot), spinsToday: Number.parseInt(today.n, 10), paidOut: usdt(BigInt(paid.sum)),
    due: due.map((d) => ({ spinId: d.id, client: d.display_name, outcome: d.outcome, prize: usdt(d.prize_minor), wonAt: d.created_at.toISOString(), wallet: d.wallet ?? null })),
  };
}

// ── Bhai's morning message ─────────────────────────────────────────────────────────────────────────────────────────

/** The hours in India the morning message may go, from the first to before the second. */
const MORNING = [10, 12] as const;

/**
 * "Your daily spin is ready": once a day, in India's late morning, to someone who asked to hear everything (`ALL`) and
 * has not taken today's spin — under every contact rule the robot keeps (its outreach switch, quiet hours, one message a
 * day, not while they are in the app). In the robot's dry run it is recorded and not sent, as every other message is.
 */
export async function sweepSpinMorning(db: Db, now: Date, limit = 200): Promise<number> {
  const policy = await currentSpinPolicy(db);
  const hour = istHour(now);
  if (policy.spins !== 'ON' || hour < MORNING[0] || hour >= MORNING[1]) return 0;
  const robot = await currentRobotPolicy(db);
  if (robot.outreach === 'OFF' || robot.playbooksOff.includes('spin_ready')) return 0;
  const day = istDay(now);
  const mode = robot.outreach === 'ON' ? 'LIVE' : 'DRY_RUN';
  const who = await sql<{ id: string; client_id: string }>`
    select u.id, cu.client_id
      from auth_user u
      join client_user cu on cu.user_id = u.id and cu.status = 'ACTIVE'
      join client c on c.id = cu.client_id and c.status = 'ACTIVE' and c.exchange_access
      join robot_preference p on p.user_id = u.id and p.outreach = 'ALL'
     where u.kind = 'CLIENT' and u.status = 'ACTIVE'
       and not exists (select 1 from spin s where s.source = 'DAILY' and s.source_key = u.id::text || ':' || ${day})
       and not exists (select 1 from robot_touch t where t.user_id = u.id and t.playbook = 'spin_ready' and t.subject = ${day} and t.mode = ${mode})
     order by u.id
     limit ${limit}`.execute(db);
  const pot = await potMinor(db);
  let sent = 0;
  for (const w of who.rows) {
    const f = await personFacts(db, w.id);
    if (!f) continue;
    const gate = mayContact(f, { key: 'spin_ready', kind: 'OPPORTUNITY' }, robot, now);
    if (!gate.ok) continue;
    const potLine = pot > 0n ? ` The Bhai Pot is at ${usdt(pot - (pot % 1_000_000n))} USDT.` : '';
    const touch = await recordTouch(db, {
      userId: w.id, clientId: w.client_id, playbook: 'spin_ready', subject: day, attempt: 1, mode, channel: gate.channel,
      draft: { title: 'Your daily spin is ready', body: `Pull my antenna — every spin pays something, and three Bhai take the pot.${potLine}`, href: '/robot' },
    });
    if (touch) sent += 1;
  }
  return sent;
}
