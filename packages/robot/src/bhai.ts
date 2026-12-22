import { randomInt } from 'node:crypto';
import { sql } from 'kysely';
import { DomainError, Money, requireUuid } from '@inrp2p/kernel';
import { type Db, type Executor, type TxContext, isUniqueViolation } from '@inrp2p/db';
import { appendAudit } from '@inrp2p/audit';
import { type ClientActor, type DomainCommand, type OperatorActor, operatorCommand } from '@inrp2p/identity';

/**
 * Bring a bhai (ADR 0039). Every person with an account has a link of their own, `inrp2p.com/b/{code}`. Someone who
 * arrives through it and opens an account becomes their bhai; for the months the programme says, every deal that bhai
 * completes — as a client, or as the trader on the other side — earns the one who invited them a share of INRP2P's own
 * take on it, in USDT. Nothing is paid that INRP2P did not earn first, so the programme costs nothing up front and
 * cannot be farmed: a deal always pays INRP2P more than it pays back. Rewards add up here; a person withdraws them to
 * their own wallet, and INRP2P sends the transfer and records it. Nothing in this file touches a deal, its escrow or the
 * exchange's books.
 */

export interface BhaiPolicy {
  readonly id: string;
  readonly programme: 'OFF' | 'ON';
  readonly shareBps: number;
  readonly months: number;
  readonly minPayoutMinor: bigint;
  readonly setAt: string;
  /** When the current run of ON began: deals completed before it earn nothing. Null while OFF. */
  readonly onSince: string | null;
}

export async function currentBhaiPolicy(ex: Executor): Promise<BhaiPolicy> {
  const rows = await ex.selectFrom('bhai_policy').selectAll().orderBy('set_at', 'desc').orderBy('id', 'desc').limit(50).execute();
  const r = rows[0];
  if (!r) throw new DomainError('NOT_FOUND', 'no Bring a bhai policy is recorded');
  let onSince: Date | null = null;
  for (const x of rows) {
    if (x.programme !== 'ON') break;
    onSince = x.set_at;
  }
  return {
    id: r.id, programme: r.programme, shareBps: r.share_bps, months: r.months, minPayoutMinor: r.min_payout_minor,
    setAt: r.set_at.toISOString(), onSince: onSince?.toISOString() ?? null,
  };
}

export interface SetBhaiPolicyPayload {
  readonly expectedPolicyId: string;
  readonly reason: string;
  readonly programme?: 'OFF' | 'ON';
  readonly shareBps?: number;
  readonly months?: number;
  /** Decimal USDT, "10" or "2.5". */
  readonly minPayout?: string;
}

/** The owner switches the programme and sets its terms, with a reason. */
export function setBhaiPolicy(actor: OperatorActor) {
  return operatorCommand(actor, 'robot:configure', async (ctx, p: SetBhaiPolicyPayload) => {
    const before = await currentBhaiPolicy(ctx.tx);
    if (p.expectedPolicyId !== before.id) throw new DomainError('STALE_VERSION', 'the terms changed since you opened them; reload and try again');
    const reason = typeof p.reason === 'string' ? p.reason.trim() : '';
    if (reason.length < 3) throw new DomainError('INVALID_ARGUMENT', 'say why', { field: 'reason' });
    const programme = p.programme ?? before.programme;
    if (programme !== 'ON' && programme !== 'OFF') throw new DomainError('INVALID_ARGUMENT', 'the programme is ON or OFF', { field: 'programme' });
    const share = p.shareBps ?? before.shareBps;
    if (!Number.isInteger(share) || share < 0 || share > 5000) throw new DomainError('INVALID_ARGUMENT', 'the share is 0 to 5,000 basis points', { field: 'shareBps' });
    const months = p.months ?? before.months;
    if (!Number.isInteger(months) || months < 1 || months > 36) throw new DomainError('INVALID_ARGUMENT', 'from 1 to 36 months', { field: 'months' });
    const min = p.minPayout === undefined ? before.minPayoutMinor : usdtMinor(p.minPayout, 'minPayout');
    if (min < 1_000_000n || min > 1_000_000_000n) throw new DomainError('INVALID_ARGUMENT', 'the least withdrawal is 1 to 1,000 USDT', { field: 'minPayout' });
    const row = await ctx.tx.insertInto('bhai_policy')
      .values({ programme, share_bps: share, months, min_payout_minor: min, reason: reason.slice(0, 500), set_by: actor.userId })
      .returning(['id'])
      .executeTakeFirstOrThrow();
    await appendAudit(ctx, {
      action: 'bhai_policy.set', entityType: 'bhai_policy', entityId: row.id,
      before: { programme: before.programme, share_bps: before.shareBps, months: before.months, min_payout_minor: before.minPayoutMinor.toString() },
      after: { programme, share_bps: share, months, min_payout_minor: min.toString(), reason },
    });
    return { id: row.id };
  });
}

// People ----------------------------------------------------------------------------------------------------------------

interface Member {
  readonly clientId: string;
  readonly clientName: string;
  readonly clientCreatedAt: Date;
}

async function memberOf(ex: Executor, userId: string): Promise<Member | null> {
  const r = await ex.selectFrom('client_user as cu').innerJoin('client as c', 'c.id', 'cu.client_id')
    .innerJoin('auth_user as u', 'u.id', 'cu.user_id')
    .select(['cu.client_id', 'c.display_name', 'c.created_at'])
    .where('cu.user_id', '=', requireUuid(userId, 'userId')).where('cu.status', '=', 'ACTIVE')
    .where('c.status', '=', 'ACTIVE').where('u.kind', '=', 'CLIENT').where('u.status', '=', 'ACTIVE')
    .orderBy('c.created_at')
    .executeTakeFirst();
  return r ? { clientId: r.client_id, clientName: r.display_name, clientCreatedAt: r.created_at } : null;
}

/** The first word of an account's name, as a person would be addressed: "Ravi" of "Ravi Capital". */
export function firstName(displayName: string): string {
  const w = displayName.trim().split(/\s+/)[0] ?? '';
  return w.length > 0 ? w.slice(0, 24) : 'A friend';
}

// Codes -----------------------------------------------------------------------------------------------------------------

/** Letters a code is made of after the name: no 0/o, 1/l/i, so one read aloud is typed right. */
const TAIL = 'abcdefghjkmnpqrstuvwxyz23456789';

/** A code for a link: the name's first letters (up to 6) and three random ones — `ravi7kq`. */
export function newCode(displayName: string, pick: (n: number) => number = randomInt): string {
  const base = displayName.toLowerCase().normalize('NFKD').replace(/[^a-z]/g, '').slice(0, 6) || 'bhai';
  let tail = '';
  for (let i = 0; i < 3; i++) tail += TAIL[pick(TAIL.length)];
  return `${base}${tail}`;
}

export const isBhaiCode = (v: unknown): v is string => typeof v === 'string' && /^[a-z0-9]{4,16}$/.test(v);

/** This person's code, made the first time they ask for it. */
async function codeOf(ex: Executor, userId: string, displayName: string): Promise<string> {
  const have = await ex.selectFrom('bhai_code').select('code').where('user_id', '=', userId).executeTakeFirst();
  if (have) return have.code;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      const r = await ex.insertInto('bhai_code').values({ user_id: userId, code: newCode(displayName) })
        .onConflict((oc) => oc.column('user_id').doNothing()).returning('code').executeTakeFirst();
      if (r) return r.code;
      const again = await ex.selectFrom('bhai_code').select('code').where('user_id', '=', userId).executeTakeFirst();
      if (again) return again.code;
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
    }
  }
  throw new DomainError('INVALID_TRANSITION', 'no code could be made; try again');
}

// Joining ---------------------------------------------------------------------------------------------------------------

/** Who a link belongs to, for its page: the inviter's first name, while the programme runs and their account is open. */
export async function bhaiInvite(ex: Executor, code: string): Promise<{ readonly name: string; readonly shareBps: number; readonly months: number } | null> {
  if (!isBhaiCode(code)) return null;
  const policy = await currentBhaiPolicy(ex);
  if (policy.programme !== 'ON') return null;
  const c = await ex.selectFrom('bhai_code').select('user_id').where('code', '=', code).executeTakeFirst();
  if (!c) return null;
  const m = await memberOf(ex, c.user_id);
  return m ? { name: firstName(m.clientName), shareBps: policy.shareBps, months: policy.months } : null;
}

export interface ClaimBhaiPayload {
  readonly code: string;
  /** When the person arrived through the link (ms since the epoch, from the link's cookie). */
  readonly arrivedAt: number;
}

export type ClaimBhaiResult = { readonly joined: true; readonly inviter: string } | { readonly joined: false; readonly why: string };

/** How long before arriving an account may have opened and still count as new — a clock's slack, no more. */
const SLACK_MS = 10 * 60_000;
/** How long after arriving through a link an account may open and still be that link's. */
const WINDOW_MS = 30 * 86_400_000;

/**
 * A new account claims the link its person arrived through. It counts once, for an account opened after they arrived
 * (within thirty days), never for one's own link or one's own account, and only while the programme runs. Anything
 * else is answered, not refused: the page forgets the link either way.
 */
export function claimBhai(actor: ClientActor): DomainCommand<ClaimBhaiPayload, ClaimBhaiResult> {
  return {
    authorize: async (ctx: TxContext) => {
      if (ctx.actor.surface !== 'CLIENT') throw new DomainError('SESSION_SURFACE_MISMATCH');
    },
    handle: async (ctx, p) => {
      const no = (why: string): ClaimBhaiResult => ({ joined: false, why });
      if (!isBhaiCode(p.code) || !Number.isInteger(p.arrivedAt)) return no('not a link');
      const policy = await currentBhaiPolicy(ctx.tx);
      if (policy.programme !== 'ON') return no('the programme is off');
      const me = await memberOf(ctx.tx, actor.userId);
      if (!me) return no('no account yet');
      // Wall-clock time: the link's arrival and an account's opening are both stamped by the clock on the wall.
      const now = (await sql<{ now: Date }>`select statement_timestamp() as now`.execute(ctx.tx)).rows[0]!.now.getTime();
      const opened = me.clientCreatedAt.getTime();
      if (opened < p.arrivedAt - SLACK_MS || opened > p.arrivedAt + WINDOW_MS || p.arrivedAt > now + SLACK_MS) return no('the account was not opened through this link');
      const code = await ctx.tx.selectFrom('bhai_code').select('user_id').where('code', '=', p.code).executeTakeFirst();
      if (!code || code.user_id === actor.userId) return no('not someone else’s link');
      const inviter = await memberOf(ctx.tx, code.user_id);
      if (!inviter || inviter.clientId === me.clientId) return no('not someone else’s link');
      const months = policy.months;
      const row = await ctx.tx.insertInto('bhai_referral')
        .values({
          referrer_user_id: code.user_id, referrer_client_id: inviter.clientId, invitee_user_id: actor.userId, invitee_client_id: me.clientId,
          code: p.code, ends_at: sql<Date>`inrp2p_now() + make_interval(months => ${months})`,
        })
        .onConflict((oc) => oc.doNothing())
        .returning('id')
        .executeTakeFirst();
      if (!row) return no('already someone’s bhai');
      await appendAudit(ctx, { action: 'bhai.joined', entityType: 'bhai_referral', entityId: row.id, after: { referrer_user_id: code.user_id, invitee_client_id: me.clientId, months } });
      return { joined: true, inviter: firstName(inviter.clientName) };
    },
  };
}

// Rewards ---------------------------------------------------------------------------------------------------------------

/**
 * Adds what each newly completed deal earned: for every invitation still running, each completed deal of the invited
 * account — as the client, or as the trader on the other side — pays its inviter `share_bps` of INRP2P's take on it
 * (the platform's fee; on a deal through the exchange, its USDT margin less the network). Once a deal and invitation;
 * only deals completed while the programme runs. Returns how many were added.
 */
export async function sweepBhaiRewards(db: Db): Promise<number> {
  const policy = await currentBhaiPolicy(db);
  if (policy.programme !== 'ON' || policy.shareBps <= 0 || !policy.onSince) return 0;
  const r = await sql`
    insert into bhai_reward (referral_id, trade_id, referrer_user_id, amount_minor, share_bps)
    select referral_id, trade_id, referrer_user_id, amount, ${policy.shareBps} from (
      select r.id as referral_id, t.id as trade_id, r.referrer_user_id,
             (greatest(coalesce(e.platform_fee_base_minor, coalesce(e.gross_margin_base_minor, 0) - coalesce(e.network_fee_base_minor, 0)), 0) * ${policy.shareBps}) / 10000 as amount
        from trade t
        join trade_economics e on e.trade_id = t.id
        left join liquidity_route lr on lr.id = e.route_id
        left join trader_profile tp on tp.id = lr.trader_id
        join bhai_referral r on r.invitee_client_id in (t.client_id, tp.client_id)
       where t.lifecycle_state = 'COMPLETED'
         and t.completed_at >= ${policy.onSince}::timestamptz
         and t.completed_at >= r.joined_at and t.completed_at < r.ends_at
         and not exists (select 1 from bhai_reward w where w.referral_id = r.id and w.trade_id = t.id)
       order by t.completed_at
       limit 500) s
     where amount > 0
    on conflict (referral_id, trade_id) do nothing`.execute(db);
  return Number.parseInt(String(r.numAffectedRows ?? 0n), 10);
}

// A person's view -------------------------------------------------------------------------------------------------------

export interface BhaiFriend {
  readonly name: string;
  readonly joinedAt: string;
  readonly endsAt: string;
  readonly deals: number;
  readonly earned: string;
}

export interface BhaiState {
  readonly enabled: boolean;
  readonly code: string | null;
  readonly shareBps: number;
  readonly months: number;
  readonly minPayout: string;
  readonly friends: readonly BhaiFriend[];
  readonly earned: string;
  readonly paid: string;
  /** Asked for and not yet sent. */
  readonly pending: string;
  readonly available: string;
  readonly canWithdraw: boolean;
  /** The wallet a withdrawal goes to: the account's own, newest first. */
  readonly wallet: { readonly id: string; readonly address: string } | null;
  readonly payouts: readonly { readonly amount: string; readonly status: 'REQUESTED' | 'PAID'; readonly at: string; readonly txHash: string | null }[];
}

async function payoutWallet(ex: Executor, clientId: string) {
  return ex.selectFrom('crypto_wallet').select(['id', 'address'])
    .where('client_id', '=', clientId).where('status', '=', 'ACTIVE').where('purpose', '!=', 'SOURCE')
    .orderBy('created_at', 'desc').executeTakeFirst();
}

async function balances(ex: Executor, userId: string) {
  const [earned, out] = await Promise.all([
    ex.selectFrom('bhai_reward').select(sql<string>`coalesce(sum(amount_minor), 0)::text`.as('s')).where('referrer_user_id', '=', userId).executeTakeFirstOrThrow(),
    ex.selectFrom('bhai_payout').select([
      sql<string>`coalesce(sum(amount_minor) filter (where status = 'PAID'), 0)::text`.as('paid'),
      sql<string>`coalesce(sum(amount_minor) filter (where status = 'REQUESTED'), 0)::text`.as('pending'),
    ]).where('referrer_user_id', '=', userId).executeTakeFirstOrThrow(),
  ]);
  const e = BigInt(earned.s);
  const paid = BigInt(out.paid);
  const pending = BigInt(out.pending);
  return { earned: e, paid, pending, available: e - paid - pending };
}

/**
 * Bring a bhai for the signed-in person: their link (made the first time), the terms, the people who joined through
 * it and what each one's deals earned, and what can be withdrawn. Null without an account.
 */
export async function bhaiState(ex: Executor, userId: string): Promise<BhaiState | null> {
  const me = await memberOf(ex, userId);
  if (!me) return null;
  const policy = await currentBhaiPolicy(ex);
  const enabled = policy.programme === 'ON';
  const code = enabled ? await codeOf(ex, userId, me.clientName) : ((await ex.selectFrom('bhai_code').select('code').where('user_id', '=', userId).executeTakeFirst())?.code ?? null);
  const [friends, money, wallet, payouts] = await Promise.all([
    ex.selectFrom('bhai_referral as r').innerJoin('client as c', 'c.id', 'r.invitee_client_id')
      .leftJoin('bhai_reward as w', 'w.referral_id', 'r.id')
      .select(['r.id', 'c.display_name', 'r.joined_at', 'r.ends_at',
        sql<string>`count(w.id)::text`.as('deals'), sql<string>`coalesce(sum(w.amount_minor), 0)::text`.as('earned')])
      .where('r.referrer_user_id', '=', userId)
      .groupBy(['r.id', 'c.display_name', 'r.joined_at', 'r.ends_at'])
      .orderBy('r.joined_at', 'desc').limit(50).execute(),
    balances(ex, userId),
    payoutWallet(ex, me.clientId),
    ex.selectFrom('bhai_payout').select(['amount_minor', 'status', 'requested_at', 'paid_at', 'tx_hash'])
      .where('referrer_user_id', '=', userId).orderBy('requested_at', 'desc').limit(10).execute(),
  ]);
  return {
    enabled,
    code,
    shareBps: policy.shareBps,
    months: policy.months,
    minPayout: usdt(policy.minPayoutMinor),
    friends: friends.map((f) => ({
      name: firstName(f.display_name), joinedAt: f.joined_at.toISOString(), endsAt: f.ends_at.toISOString(),
      deals: Number.parseInt(f.deals, 10), earned: usdt(BigInt(f.earned)),
    })),
    earned: usdt(money.earned),
    paid: usdt(money.paid),
    pending: usdt(money.pending),
    available: usdt(money.available),
    canWithdraw: money.available >= policy.minPayoutMinor && money.pending === 0n && wallet !== undefined,
    wallet: wallet ? { id: wallet.id, address: wallet.address } : null,
    payouts: payouts.map((x) => ({ amount: usdt(x.amount_minor), status: x.status, at: (x.paid_at ?? x.requested_at).toISOString(), txHash: x.tx_hash })),
  };
}

/** The person asks for everything they have earned and not yet withdrawn, to their account's own wallet. */
export function requestBhaiPayout(actor: ClientActor): DomainCommand<Record<string, never>, { readonly id: string; readonly amount: string; readonly address: string }> {
  return {
    authorize: async (ctx: TxContext) => {
      if (ctx.actor.surface !== 'CLIENT') throw new DomainError('SESSION_SURFACE_MISMATCH');
      if (!(await memberOf(ctx.tx, actor.userId))) throw new DomainError('FORBIDDEN', 'withdrawals are for an open account');
    },
    handle: async (ctx) => {
      await sql`select pg_advisory_xact_lock(hashtext(${`bhai_payout:${actor.userId}`}))`.execute(ctx.tx);
      const me = (await memberOf(ctx.tx, actor.userId))!;
      const policy = await currentBhaiPolicy(ctx.tx);
      const money = await balances(ctx.tx, actor.userId);
      if (money.pending > 0n) throw new DomainError('INVALID_TRANSITION', 'a withdrawal is on its way already');
      if (money.available < policy.minPayoutMinor) throw new DomainError('INVALID_ARGUMENT', `withdrawals start at ${usdt(policy.minPayoutMinor)} USDT`);
      const wallet = await payoutWallet(ctx.tx, me.clientId);
      if (!wallet) throw new DomainError('INVALID_ARGUMENT', 'add a TRC20 wallet under Bank and wallet first');
      const row = await ctx.tx.insertInto('bhai_payout')
        .values({ referrer_user_id: actor.userId, client_id: me.clientId, amount_minor: money.available, wallet_id: wallet.id, address: wallet.address })
        .returning('id').executeTakeFirstOrThrow();
      await appendAudit(ctx, { action: 'bhai.payout_requested', entityType: 'bhai_payout', entityId: row.id, after: { amount_minor: money.available.toString(), wallet_id: wallet.id } });
      return { id: row.id, amount: usdt(money.available), address: wallet.address };
    },
  };
}

/** Owner or finance record a withdrawal sent, with its TRON transaction. */
export function markBhaiPayoutPaid(actor: OperatorActor) {
  return operatorCommand(actor, 'referral:pay', async (ctx, p: { payoutId: string; txHash: string }) => {
    const hash = typeof p.txHash === 'string' ? p.txHash.trim().toLowerCase() : '';
    if (!/^[0-9a-f]{64}$/.test(hash)) throw new DomainError('INVALID_ARGUMENT', 'a TRON transaction hash: 64 hex characters', { field: 'txHash' });
    const r = await ctx.tx.updateTable('bhai_payout').set({ status: 'PAID', tx_hash: hash, paid_by: actor.userId, paid_at: sql<Date>`inrp2p_now()` })
      .where('id', '=', requireUuid(p.payoutId, 'payoutId')).where('status', '=', 'REQUESTED')
      .returning(['id', 'amount_minor', 'client_id']).executeTakeFirst();
    if (!r) throw new DomainError('INVALID_TRANSITION', 'this withdrawal is not waiting — sent already');
    await appendAudit(ctx, { action: 'bhai.payout_paid', entityType: 'bhai_payout', entityId: r.id, after: { tx_hash: hash, amount_minor: r.amount_minor.toString(), client_id: r.client_id } });
    return { id: r.id };
  });
}

// The desk --------------------------------------------------------------------------------------------------------------

export interface BhaiDesk {
  readonly policy: BhaiPolicy;
  readonly joined: number;
  readonly withDeals: number;
  readonly earned: string;
  readonly paid: string;
  readonly owed: string;
  readonly top: readonly { readonly client: string; readonly joined: number; readonly earned: string }[];
  readonly payouts: readonly { readonly payoutId: string; readonly client: string; readonly amount: string; readonly address: string; readonly requestedAt: string }[];
}

export async function bhaiDesk(ex: Executor): Promise<BhaiDesk> {
  const [policy, joined, money, top, payouts] = await Promise.all([
    currentBhaiPolicy(ex),
    ex.selectFrom('bhai_referral as r').select([
      sql<string>`count(*)::text`.as('n'),
      sql<string>`count(*) filter (where exists (select 1 from bhai_reward w where w.referral_id = r.id))::text`.as('active'),
    ]).executeTakeFirstOrThrow(),
    ex.selectFrom('bhai_reward').select(sql<string>`coalesce(sum(amount_minor), 0)::text`.as('earned'))
      .executeTakeFirstOrThrow().then(async (e) => ({
        earned: BigInt(e.earned),
        paid: BigInt((await ex.selectFrom('bhai_payout').select(sql<string>`coalesce(sum(amount_minor), 0)::text`.as('s')).where('status', '=', 'PAID').executeTakeFirstOrThrow()).s),
      })),
    ex.selectFrom('bhai_referral as r').innerJoin('client as c', 'c.id', 'r.referrer_client_id')
      .select(['c.display_name', sql<string>`count(distinct r.id)::text`.as('joined'),
        sql<string>`coalesce((select sum(w.amount_minor) from bhai_reward w where w.referrer_user_id = r.referrer_user_id), 0)::text`.as('earned')])
      .groupBy(['c.display_name', 'r.referrer_user_id'])
      .orderBy(sql`count(distinct r.id)`, 'desc').limit(5).execute(),
    ex.selectFrom('bhai_payout as p').innerJoin('client as c', 'c.id', 'p.client_id')
      .select(['p.id', 'c.display_name', 'p.amount_minor', 'p.address', 'p.requested_at'])
      .where('p.status', '=', 'REQUESTED').orderBy('p.requested_at').limit(100).execute(),
  ]);
  return {
    policy,
    joined: Number.parseInt(joined.n, 10),
    withDeals: Number.parseInt(joined.active, 10),
    earned: usdt(money.earned),
    paid: usdt(money.paid),
    owed: usdt(money.earned - money.paid),
    top: top.map((t) => ({ client: t.display_name, joined: Number.parseInt(t.joined, 10), earned: usdt(BigInt(t.earned)) })),
    payouts: payouts.map((p) => ({ payoutId: p.id, client: p.display_name, amount: usdt(p.amount_minor), address: p.address, requestedAt: p.requested_at.toISOString() })),
  };
}

// Money -----------------------------------------------------------------------------------------------------------------

const usdtMinor = (v: unknown, field: string): bigint => {
  if (typeof v !== 'string' || !/^\d{1,4}(\.\d{1,6})?$/.test(v.trim())) throw new DomainError('INVALID_ARGUMENT', 'an amount in USDT', { field });
  return Money.parse(v.trim(), 'USDT').minor;
};

/** Micro-USDT as a person reads it: "12.5", "0.034". */
export const usdt = (minor: bigint): string => {
  const d = Money.ofMinor(minor, 'USDT').toDecimalString();
  return d.includes('.') ? d.replace(/0+$/, '').replace(/\.$/, '') : d;
};
