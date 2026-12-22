import { sql } from 'kysely';
import { P2P_CARRY_HOURS } from '@inrp2p/kernel';
import type { Executor } from '@inrp2p/db';
import type { HealthCheck, HealthState, SystemHealth } from './health.ts';

/**
 * The owner's Pult (ADR 0045): the top of the desk home, read from live state. What waits for the owner, the system's
 * health in four lamps, how far the real business has come — test accounts left out — and what is being built.
 *
 * This module reads what the database knows that the desk's other reads do not already carry, and turns it, with them,
 * into the Pult's words. GitHub's half is `github-pulse.ts`.
 */
export interface PultFacts {
  /** Questions Bhai passed to a person, not yet answered (ADR 0034). */
  readonly bhai: { readonly open: number; readonly oldest: { readonly ref: string; readonly who: string; readonly at: string } | null };
  /** People who applied to be a trader and wait for the desk. */
  readonly applications: { readonly open: number; readonly oldest: { readonly id: string; readonly who: string; readonly at: string; readonly test: boolean } | null };
  /** Bank accounts and wallets an approved trader asked to change to. */
  readonly traderChanges: number;
  /** Real business: test accounts and accounts in the trash (ADR 0046) left out everywhere. */
  readonly real: {
    /** Approved traders that are not test accounts. */
    readonly traders: number;
    /** Deals completed in the last 7 days with no test account on either side; and ever. */
    readonly dealsWeek: number;
    readonly dealsEver: number;
    /** Clients, not test accounts, that asked for a price in the last 7 days. */
    readonly askingWeek: number;
  };
  /**
   * Accounts marked as test accounts (not in the trash), and the approved traders among them; and the accounts in the
   * trash (ADR 0046) — left out of the queue and of every figure above.
   */
  readonly test: { readonly accounts: number; readonly traders: number; readonly trashed: number };
  /** The worker's newest heartbeat: what it runs and when it last beat. */
  readonly worker: { readonly release: string | null; readonly beatAt: string } | null;
}

export async function pultFacts(ex: Executor): Promise<PultFacts> {
  const r = await sql<{
    bhai_open: string;
    bhai_ref: string | null;
    bhai_who: string | null;
    bhai_at: Date | null;
    applications: string;
    app_id: string | null;
    app_who: string | null;
    app_at: Date | null;
    app_test: boolean | null;
    changes: string;
    real_traders: string;
    deals_week: string;
    deals_ever: string;
    asking_week: string;
    test_accounts: string;
    test_traders: string;
    trashed: string;
    worker_release: string | null;
    worker_beat: Date | null;
  }>`
    with oldest_case as (
      select rc.ref, rc.created_at, coalesce(c.display_name, u.name, 'Someone') as who
        from robot_case rc
        left join client c on c.id = rc.client_id
        left join auth_user u on u.id = rc.user_id
       where rc.status = 'OPEN' and c.status is distinct from 'TRASHED'
       order by rc.created_at, rc.id
       limit 1
    ),
    oldest_application as (
      select t.id, t.applied_at, c.display_name as who, c.test_account
        from trader_profile t join client c on c.id = t.client_id
       where t.status = 'UNDER_REVIEW' and c.status <> 'TRASHED'
       order by t.applied_at, t.id
       limit 1
    ),
    real_trade as (
      select t.completed_at
        from trade t join client c on c.id = t.client_id
       where t.lifecycle_state = 'COMPLETED' and not c.test_account and c.status <> 'TRASHED'
         and not exists (select 1 from trader_order o join trader_profile p on p.id = o.trader_id join client pc on pc.id = p.client_id
                          where o.trade_id = t.id and (pc.test_account or pc.status = 'TRASHED'))
    ),
    beat as (select release, beat_at from worker_heartbeat order by beat_at desc limit 1)
    select (select count(*) from robot_case rc left join client c on c.id = rc.client_id
             where rc.status = 'OPEN' and c.status is distinct from 'TRASHED')::text as bhai_open,
           (select ref from oldest_case) as bhai_ref, (select who from oldest_case) as bhai_who, (select created_at from oldest_case) as bhai_at,
           (select count(*) from trader_profile t join client c on c.id = t.client_id
             where t.status = 'UNDER_REVIEW' and c.status <> 'TRASHED')::text as applications,
           (select id from oldest_application) as app_id, (select who from oldest_application) as app_who,
           (select applied_at from oldest_application) as app_at, (select test_account from oldest_application) as app_test,
           (select count(*) from trader_profile t join client c on c.id = t.client_id
             where t.status = 'APPROVED' and c.status <> 'TRASHED'
               and ((t.proposed_bank_account_id is not null and exists (select 1 from bank_account b where b.id = t.proposed_bank_account_id and b.status = 'PENDING_REVIEW'))
                 or (t.proposed_wallet_id is not null and exists (select 1 from crypto_wallet w where w.id = t.proposed_wallet_id and w.status = 'PENDING_REVIEW'))))::text as changes,
           (select count(*) from trader_profile t join client c on c.id = t.client_id
             where t.status = 'APPROVED' and not c.test_account and c.status <> 'TRASHED')::text as real_traders,
           (select count(*) from real_trade where completed_at >= inrp2p_now() - make_interval(days => 7))::text as deals_week,
           (select count(*) from real_trade)::text as deals_ever,
           (select count(distinct r.client_id) from trade_request r join client c on c.id = r.client_id
             where r.created_at >= inrp2p_now() - make_interval(days => 7) and not c.test_account and c.status <> 'TRASHED')::text as asking_week,
           (select count(*) from client where test_account and status <> 'TRASHED')::text as test_accounts,
           (select count(*) from trader_profile t join client c on c.id = t.client_id
             where t.status = 'APPROVED' and c.test_account and c.status <> 'TRASHED')::text as test_traders,
           (select count(*) from client where status = 'TRASHED')::text as trashed,
           (select release from beat) as worker_release, (select beat_at from beat) as worker_beat`.execute(ex);
  const x = r.rows[0]!;
  const n = (s: string) => Number.parseInt(s, 10);
  return {
    bhai: { open: n(x.bhai_open), oldest: x.bhai_ref && x.bhai_at ? { ref: x.bhai_ref, who: x.bhai_who ?? 'Someone', at: x.bhai_at.toISOString() } : null },
    applications: {
      open: n(x.applications),
      oldest: x.app_id && x.app_at ? { id: x.app_id, who: x.app_who ?? 'Someone', at: x.app_at.toISOString(), test: x.app_test === true } : null,
    },
    traderChanges: n(x.changes),
    real: { traders: n(x.real_traders), dealsWeek: n(x.deals_week), dealsEver: n(x.deals_ever), askingWeek: n(x.asking_week) },
    test: { accounts: n(x.test_accounts), traders: n(x.test_traders), trashed: n(x.trashed) },
    worker: x.worker_beat ? { release: x.worker_release, beatAt: x.worker_beat.toISOString() } : null,
  };
}

/* ------------------------------------------------------------------ *
 * The four lamps                                                       *
 * ------------------------------------------------------------------ */

export type LampId = 'site' | 'worker' | 'tron' | 'money';

/**
 * Which lamp each health signal lights. The site is what serves people (its database and the mail it sends), the worker
 * what runs behind it (the outbox, the sweeps, the seals), TRON the chain (the scanner, its providers, the addresses and
 * the sends), and money the books and what is owed. Liquidity is not a lamp: whether traders are online is the business,
 * not the system's health (D-16).
 */
export const LAMP_OF: Readonly<Record<string, LampId>> = Object.freeze({
  db_connections_percent: 'site',
  email_deliveries_failing: 'site',
  acceptance_codes_undelivered: 'site',
  worker_heartbeat_age_seconds: 'worker',
  outbox_failed: 'worker',
  outbox_oldest_pending_seconds: 'worker',
  trader_orders_overdue: 'worker',
  audit_seal_age_seconds: 'worker',
  audit_seal_export_age_seconds: 'worker',
  audit_archive_failures: 'worker',
  restore_drill_age_days: 'worker',
  scanner_lag_seconds: 'tron',
  scanner_block_lag: 'tron',
  chain_providers_degraded: 'tron',
  chain_quorum_waiting: 'tron',
  deposit_pool_free: 'tron',
  chain_sends_stuck: 'tron',
  gasfree_fees_stale: 'tron',
  gasfree_permits_stuck: 'tron',
  trx_price_age_seconds: 'tron',
  custody_outflows_unobserved: 'tron',
  ledger_imbalance: 'money',
  reconciliation_mismatches: 'money',
  payouts_held: 'money',
  blocking_exceptions: 'money',
  overdue_route_obligations: 'money',
  p2p_market_age_seconds: 'money',
  fee_sweeps_waiting: 'money',
});

/** Within a lamp, the order its signals matter in, worst first: a worker that does not beat before a seal that is late. */
const WEIGHT: ReadonlyMap<string, number> = new Map(Object.keys(LAMP_OF).map((id, i) => [id, i]));

const NEVER = 999_999;
/** Whole units of `by` in `n` (readings are whole numbers): plain integer division, no rounding. */
const whole = (n: number, by: number) => (n - (n % by)) / by;
const span = (seconds: number): string => {
  if (seconds < 60) return `${seconds} s`;
  const m = whole(seconds, 60);
  if (m < 60) return `${m} min`;
  const h = whole(m, 60);
  return h < 48 ? `${h} h` : `${whole(h, 24)} days`;
};
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What a signal that is not fine says to the owner: a few plain words with its reading, not the System page's title. */
const SAYS: Readonly<Record<string, (v: number) => string>> = Object.freeze({
  db_connections_percent: (v: number) => `${v}% of database connections in use`,
  email_deliveries_failing: (v: number) => `${count(v, 'email', 'emails')} not delivered today`,
  acceptance_codes_undelivered: (v: number) => `${count(v, 'acceptance code', 'acceptance codes')} not delivered`,
  worker_heartbeat_age_seconds: (v: number) => (v >= NEVER ? 'no beat from it at all' : `no beat for ${span(v)}`),
  outbox_failed: (v: number) => `${count(v, 'message', 'messages')} gave up after retries`,
  outbox_oldest_pending_seconds: (v: number) => `a message has waited ${span(v)} to go out`,
  trader_orders_overdue: (v: number) => `${count(v, 'trader order', 'trader orders')} not moved on time`,
  audit_seal_age_seconds: (v: number) => (v >= NEVER ? 'the audit trail was never sealed' : `the audit trail not sealed for ${span(v)}`),
  audit_seal_export_age_seconds: (v: number) => `a seal has waited ${span(v)} to be exported`,
  audit_archive_failures: (v: number) => `${count(v, 'finding', 'findings')} in the audit archive`,
  restore_drill_age_days: (v: number) => (v >= 9999 ? 'a backup restore was never tested' : `a backup restore last tested ${v} days ago`),
  scanner_lag_seconds: (v: number) => (v >= NEVER ? 'the scanner never ran' : `the scanner quiet for ${span(v)}`),
  scanner_block_lag: (v: number) => `${count(v, 'block', 'blocks')} behind the chain`,
  chain_providers_degraded: (v: number) => `${count(v, 'chain provider', 'chain providers')} failing`,
  chain_quorum_waiting: (v: number) => `${count(v, 'transfer waits', 'transfers wait')} for the providers to agree`,
  deposit_pool_free: (v: number) => (v === 0 ? 'no deposit address free' : `only ${count(v, 'deposit address', 'deposit addresses')} free`),
  chain_sends_stuck: (v: number) => `${count(v, 'USDT send', 'USDT sends')} stuck`,
  gasfree_fees_stale: () => 'GasFree fees not read for an hour',
  gasfree_permits_stuck: (v: number) => `${count(v, 'GasFree permit', 'GasFree permits')} stuck`,
  trx_price_age_seconds: (v: number) => (v >= NEVER ? 'no TRX price published' : `the TRX price is ${span(v)} old`),
  custody_outflows_unobserved: (v: number) => `${count(v, 'address', 'addresses')} to send from, not read lately`,
  ledger_imbalance: (v: number) => `${count(v, 'ledger entry does', 'ledger entries do')} not balance`,
  reconciliation_mismatches: (v: number) => `${count(v, 'mismatch', 'mismatches')} with the bank or the chain`,
  payouts_held: (v: number) => `${count(v, 'payout', 'payouts')} held after a database change`,
  blocking_exceptions: (v: number) => `${count(v, 'blocking case', 'blocking cases')} open`,
  overdue_route_obligations: (v: number) => `${count(v, 'settlement', 'settlements')} overdue`,
  // Within the carry the rate still stands at the P2P market's last level; past it, it is the exchanges' own, or none.
  p2p_market_age_seconds: (v: number) => (v > P2P_CARRY_HOURS * 3600 ? `the rate is off the P2P market, last read ${span(v)} ago` : `P2P market not read for ${span(v)}`),
  fee_sweeps_waiting: (v: number) => count(v, 'fee sweep waits', 'fee sweeps wait'),
});

/** A signal in the owner's words, with its reading. One the Pult has no words for yet says its title and value. */
export const checkSays = (c: HealthCheck): string => SAYS[c.id]?.(c.value) ?? `${c.title}: ${c.value}`;

/** Whether the Pult has its own words for a signal (a test keeps every signal covered). */
export const hasWords = (id: string): boolean => id in SAYS;

export interface Lamp {
  readonly id: LampId;
  readonly state: HealthState;
  /** The signals behind it that are not fine, worst first. */
  readonly problems: readonly HealthCheck[];
}

const RANK: Record<HealthState, number> = { alarm: 2, warn: 1, ok: 0 };

/** The four lamps from a health reading. A signal with no lamp of its own (a new one) lights the worker's. */
export function lampsOf(health: SystemHealth): readonly Lamp[] {
  const ids: LampId[] = ['site', 'worker', 'tron', 'money'];
  return ids.map((id) => {
    const problems = health.checks
      .filter((c) => c.group !== 'liquidity' && (LAMP_OF[c.id] ?? 'worker') === id && c.state !== 'ok')
      .sort((a, b) => RANK[b.state] - RANK[a.state] || (WEIGHT.get(a.id) ?? WEIGHT.size) - (WEIGHT.get(b.id) ?? WEIGHT.size));
    const state: HealthState = problems.some((c) => c.state === 'alarm') ? 'alarm' : problems.length > 0 ? 'warn' : 'ok';
    return { id, state, problems };
  });
}

/* ------------------------------------------------------------------ *
 * What waits for the owner                                             *
 * ------------------------------------------------------------------ */

export type WaitKind = 'alarm' | 'release' | 'stuck' | 'price' | 'bhai' | 'approve' | 'send' | 'trader' | 'trader_change' | 'desk' | 'merge' | 'release_red' | 'ci_red';

export interface WaitItem {
  readonly kind: WaitKind;
  /** What to do, as a person would say it. */
  readonly title: string;
  /** The one line under it: who, what, how many more. */
  readonly detail: string;
  readonly href: string;
  /** Off the desk (GitHub): opened in a new tab. */
  readonly external: boolean;
  /** Since when it has waited, when that is known. */
  readonly since: string | null;
  readonly tone: 'alert' | 'action';
}

export interface WaitInput {
  readonly lamps: readonly Lamp[] | null;
  readonly queue: { readonly price: number; readonly stuck: number; readonly first: { readonly href: string; readonly who: string } | null };
  readonly badges: { readonly approvals: number; readonly sendsWaiting: number; readonly sendsBlocked: number; readonly desksToReview: number } | null;
  readonly facts: Pick<PultFacts, 'bhai' | 'applications' | 'traderChanges'> | null;
  /** The owner's half: GitHub, as its pulse last said. */
  readonly github: {
    readonly waiting: { readonly title: string; readonly url: string; readonly at: string } | null;
    readonly red: { readonly title: string; readonly url: string; readonly at: string } | null;
    readonly ready: readonly { readonly number: number; readonly title: string; readonly url: string; readonly at: string }[];
    readonly mainRed: { readonly url: string | null; readonly failed: readonly string[] } | null;
  } | null;
}

const LAMP_WORD: Record<LampId, string> = { site: 'The site', worker: 'The worker', tron: 'TRON', money: 'Money' };
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Everything that waits for the owner, most urgent first: an alarm, then a release waiting for the Approve, a deal on
 * hold, a request to price, a question Bhai passed on, a refund or adjustment to approve, a send to approve, a trader to
 * review, a desk to look at, pull requests ready to merge, a release or main that went red. The Pult shows the first
 * three; the rest is counted.
 */
export function waitingFor(input: WaitInput): WaitItem[] {
  const out: WaitItem[] = [];
  for (const l of input.lamps ?? []) {
    if (l.state !== 'alarm') continue;
    const first = l.problems[0]!;
    out.push({ kind: 'alarm', title: `${LAMP_WORD[l.id]} is in alarm`, detail: l.problems.length > 1 ? `${checkSays(first)} · ${l.problems.length - 1} more` : checkSays(first), href: '/system', external: false, since: null, tone: 'alert' });
  }
  const gh = input.github;
  if (gh?.waiting) out.push({ kind: 'release', title: 'Approve the release', detail: gh.waiting.title, href: gh.waiting.url, external: true, since: gh.waiting.at, tone: 'action' });
  if (input.queue.stuck > 0) out.push({ kind: 'stuck', title: input.queue.stuck === 1 ? 'A deal is on hold' : `${input.queue.stuck} deals are on hold`, detail: 'it waits until a person rules', href: '/?view=exception', external: false, since: null, tone: 'alert' });
  if (input.queue.price > 0) {
    const who = input.queue.first?.who;
    out.push({
      kind: 'price',
      title: who ? `Price ${who.endsWith('s') ? `${who}’` : `${who}’s`} request` : 'Price a request',
      detail: input.queue.price > 1 ? `${plural(input.queue.price - 1, 'more request waits', 'more requests wait')} after it` : 'the client is waiting for a price',
      href: input.queue.first?.href ?? '/?view=needs_action',
      external: false,
      since: null,
      tone: 'action',
    });
  }
  const f = input.facts;
  if (f && f.bhai.open > 0 && f.bhai.oldest) {
    out.push({ kind: 'bhai', title: `Answer ${f.bhai.oldest.who}`, detail: f.bhai.open > 1 ? `Bhai passed on ${plural(f.bhai.open, 'question', 'questions')}` : 'Bhai passed on a question', href: '/robot-desk', external: false, since: f.bhai.oldest.at, tone: 'action' });
  }
  const b = input.badges;
  if (b && b.approvals > 0) out.push({ kind: 'approve', title: b.approvals === 1 ? 'Approve a refund or adjustment' : `Approve ${b.approvals} refunds or adjustments`, detail: 'a second person must say yes', href: '/exceptions', external: false, since: null, tone: 'action' });
  if (b && b.sendsWaiting > 0) out.push({ kind: 'send', title: b.sendsBlocked > 0 ? 'A USDT send is blocked' : b.sendsWaiting === 1 ? 'Approve a USDT send' : `Approve ${b.sendsWaiting} USDT sends`, detail: b.sendsBlocked > 0 ? 'the signer refused it' : 'it waits for your yes', href: '/network', external: false, since: null, tone: b.sendsBlocked > 0 ? 'alert' : 'action' });
  if (f && f.applications.open > 0 && f.applications.oldest) {
    const a = f.applications.oldest;
    out.push({
      kind: 'trader',
      title: `Review ${a.who}`,
      detail: `${f.applications.open > 1 ? `${plural(f.applications.open, 'application', 'applications')} to be a trader` : 'applied to be a trader'}${a.test ? ' · a test account' : ''}`,
      href: `/trader-desk/${encodeURIComponent(a.id)}`,
      external: false,
      since: a.at,
      tone: 'action',
    });
  }
  if (f && f.traderChanges > 0) out.push({ kind: 'trader_change', title: f.traderChanges === 1 ? 'A trader changed its payout details' : `${f.traderChanges} traders changed payout details`, detail: 'the new account waits for your review', href: '/trader-desk', external: false, since: null, tone: 'action' });
  if (b && b.desksToReview > 0) out.push({ kind: 'desk', title: b.desksToReview === 1 ? 'A desk waits for you' : `${b.desksToReview} desks wait for you`, detail: 'a page changed since it was hidden, or a fee to decide', href: '/desk-ops', external: false, since: null, tone: 'action' });
  if (gh && gh.ready.length > 0) {
    const [first, ...rest] = gh.ready;
    out.push({ kind: 'merge', title: `Merge #${first!.number}`, detail: rest.length > 0 ? `${first!.title} · ${plural(rest.length, 'more is', 'more are')} ready` : first!.title, href: first!.url, external: true, since: first!.at, tone: 'action' });
  }
  if (gh?.red) out.push({ kind: 'release_red', title: 'A release stopped', detail: gh.red.title, href: gh.red.url, external: true, since: gh.red.at, tone: 'alert' });
  if (gh?.mainRed) out.push({ kind: 'ci_red', title: 'main is red', detail: gh.mainRed.failed.length > 0 ? gh.mainRed.failed.slice(0, 3).join(', ') : 'a required check failed', href: gh.mainRed.url ?? '/', external: gh.mainRed.url !== null, since: null, tone: 'alert' });
  return out;
}
