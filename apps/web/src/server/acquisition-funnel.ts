import { sql } from 'kysely';
import type { Executor } from '@inrp2p/db';

/**
 * Where traders come from, for the desk (migration 0053): the visitors who first reached the public site with a campaign
 * behind them — or the trader page or the partner page with or without one — in a period, grouped by where they came
 * from, and how far each got: tried a desk name, chose a side, tried the earnings example, pressed a call to action,
 * reached the trader sign-in, signed in, applied, were approved, hold a Security Reserve, put a desk live, completed a
 * deal, completed another (ADR 0052 added the name, the live desk and the repeat deal — the last is the one that pays).
 *
 * The first six are what the pages recorded. Everything after signing in is read from where it already is — the
 * application (`trader_profile.applied_by`), its review, the reserve on the ledger, the trader's completed orders — so the
 * funnel never disagrees with the business and nothing about the business is copied into analytics.
 *
 * A visitor is counted in the period its first touch fell in (a cohort), and in exactly one group, so a group's figures
 * add up to the total.
 */

export type FunnelGrouping = 'campaign' | 'ref' | 'segment';

export const FUNNEL_STAGES = ['visitors', 'named', 'chose', 'estimated', 'clicked', 'entered', 'signedIn', 'applied', 'approved', 'reserved', 'live', 'active', 'repeat'] as const;
export type FunnelStage = (typeof FUNNEL_STAGES)[number];
export type FunnelCounts = Record<FunnelStage, number>;

export interface FunnelRow extends FunnelCounts {
  /** The group's words: `[source, medium, campaign]`, `[ref]` or `[segment]`; null where the visitor had none. */
  readonly key: readonly (string | null)[];
}

export interface FunnelApplicant {
  readonly traderId: string;
  readonly ref: string;
  readonly name: string;
  readonly status: string;
  readonly appliedAt: Date;
  readonly source: string | null;
  readonly medium: string | null;
  readonly campaign: string | null;
  readonly referral: string | null;
  readonly segment: string | null;
  readonly reserved: boolean;
  readonly active: boolean;
}

/** Requests written on the partner page (`LEAD`), by what the request said and where its visitor came from. */
export interface PartnerLeads {
  readonly kind: string;
  readonly tier: string;
  readonly source: string | null;
  readonly medium: string | null;
  readonly campaign: string | null;
  readonly count: number;
  readonly lastAt: Date;
}

/**
 * The supply the exchange can actually use, of real accounts only: the campaign's one measure. Volume and INRP2P's fee
 * are of the deals completed in the period, in USDT minor units.
 */
export interface LiquidityNow {
  readonly verified: number;
  readonly online: number;
  readonly liveDesks: number;
  readonly deals: number;
  readonly volumeMinor: bigint;
  readonly feeMinor: bigint;
}

export interface TraderFunnel {
  readonly days: number;
  readonly by: FunnelGrouping;
  readonly total: FunnelCounts;
  readonly rows: readonly FunnelRow[];
  readonly applicants: readonly FunnelApplicant[];
  readonly leads: readonly PartnerLeads[];
  readonly liquidity: LiquidityNow;
}

const zero = (): FunnelCounts => Object.fromEntries(FUNNEL_STAGES.map((s) => [s, 0])) as FunnelCounts;

interface Raw {
  k1: string | null;
  k2: string | null;
  k3: string | null;
  visitors: number;
  named: number;
  chose: number;
  estimated: number;
  clicked: number;
  entered: number;
  signed_in: number;
  applied: number;
  approved: number;
  reserved: number;
  live: number;
  active: number;
  repeat: number;
}

export async function traderFunnel(ex: Executor, opts: { days: number; by: FunnelGrouping }): Promise<TraderFunnel> {
  const days = Number.isInteger(opts.days) && opts.days >= 1 && opts.days <= 365 ? opts.days : 30;
  const key =
    opts.by === 'ref'
      ? sql`v.ref as k1, null::text as k2, null::text as k3`
      : opts.by === 'segment'
        ? sql`coalesce(e.segment, v.segment) as k1, null::text as k2, null::text as k3`
        : sql`coalesce(v.source, case when v.referrer_host is not null then 'via ' || v.referrer_host end) as k1, v.medium as k2, v.campaign as k3`;
  const rows = await sql<Raw>`
    with v as (
      select id, source, medium, campaign, ref, segment, referrer_host
        from acquisition_visitor
       where first_at >= inrp2p_now() - make_interval(days => ${days})
    ),
    e as (
      select visitor_id,
             bool_or(kind = 'NAME') as named,
             bool_or(kind = 'SEGMENT') as chose,
             bool_or(kind = 'ESTIMATE') as estimated,
             bool_or(kind = 'CTA') as clicked,
             bool_or(kind = 'ENTRY') as entered,
             (array_agg(segment order by at desc) filter (where segment is not null))[1] as segment
        from acquisition_event
       where visitor_id in (select id from v)
       group by visitor_id
    ),
    p as (
      select l.visitor_id,
             bool_or(tp.id is not null) as applied,
             bool_or(tp.status in ('APPROVED', 'PAUSED')) as approved,
             bool_or(coalesce(b.dr_minus_cr_minor, 0) < 0) as reserved,
             bool_or(exists (select 1 from desk d where d.trader_id = tp.id and d.desk_no is not null)) as live,
             bool_or(exists (select 1 from trader_order o where o.trader_id = tp.id and o.status = 'COMPLETED')) as active,
             bool_or((select count(*) from trader_order o where o.trader_id = tp.id and o.status = 'COMPLETED') >= 2) as repeat
        from acquisition_link l
        left join trader_profile tp on tp.applied_by = l.user_id
        left join ledger_account_balance b on b.code = 'LIAB:TRADER_RESERVE:' || tp.id::text and b.currency = 'USDT'
       where l.visitor_id in (select id from v)
       group by l.visitor_id
    )
    select ${key},
           count(*)::int as visitors,
           (count(*) filter (where e.named))::int as named,
           (count(*) filter (where e.chose))::int as chose,
           (count(*) filter (where e.estimated))::int as estimated,
           (count(*) filter (where e.clicked))::int as clicked,
           (count(*) filter (where e.entered))::int as entered,
           (count(p.visitor_id))::int as signed_in,
           (count(*) filter (where p.applied))::int as applied,
           (count(*) filter (where p.approved))::int as approved,
           (count(*) filter (where p.reserved))::int as reserved,
           (count(*) filter (where p.live))::int as live,
           (count(*) filter (where p.active))::int as active,
           (count(*) filter (where p.repeat))::int as repeat
      from v
      left join e on e.visitor_id = v.id
      left join p on p.visitor_id = v.id
     group by 1, 2, 3
     order by visitors desc, applied desc
     limit 100`.execute(ex);

  const total = zero();
  const out: FunnelRow[] = rows.rows.map((r) => {
    const counts: FunnelCounts = {
      visitors: r.visitors, named: r.named, chose: r.chose, estimated: r.estimated, clicked: r.clicked, entered: r.entered,
      signedIn: r.signed_in, applied: r.applied, approved: r.approved, reserved: r.reserved, live: r.live, active: r.active, repeat: r.repeat,
    };
    for (const s of FUNNEL_STAGES) total[s] += counts[s];
    return { key: opts.by === 'campaign' ? [r.k1, r.k2, r.k3] : [r.k1], ...counts };
  });

  // The latest applications that came through the page, with where each came from (its first touch).
  const applicants = await sql<{
    trader_id: string; ref: string; name: string; status: string; applied_at: Date; source: string | null; medium: string | null; campaign: string | null;
    referral: string | null; segment: string | null; reserved: boolean; active: boolean;
  }>`
    select distinct on (tp.id)
           tp.id as trader_id, tp.ref, c.display_name as name, tp.status, tp.applied_at,
           v.source, v.medium, v.campaign, v.ref as referral, v.segment,
           coalesce(b.dr_minus_cr_minor, 0) < 0 as reserved,
           exists (select 1 from trader_order o where o.trader_id = tp.id and o.status = 'COMPLETED') as active
      from acquisition_link l
      join acquisition_visitor v on v.id = l.visitor_id
      join trader_profile tp on tp.applied_by = l.user_id
      join client c on c.id = tp.client_id
      left join ledger_account_balance b on b.code = 'LIAB:TRADER_RESERVE:' || tp.id::text and b.currency = 'USDT'
     where tp.applied_at >= inrp2p_now() - make_interval(days => ${days})
     order by tp.id, v.first_at asc`.execute(ex);

  // Requests written on the partner page: the placement is the ticket's own tag — `<kind>_<tier>`.
  const leads = await sql<{ placement: string | null; source: string | null; medium: string | null; campaign: string | null; n: number; last_at: Date }>`
    select e.placement,
           coalesce(v.source, case when v.referrer_host is not null then 'via ' || v.referrer_host end) as source, v.medium, v.campaign,
           count(*)::int as n, max(e.at) as last_at
      from acquisition_event e
      join acquisition_visitor v on v.id = e.visitor_id
     where e.kind = 'LEAD' and e.page = 'PARTNERS' and e.at >= inrp2p_now() - make_interval(days => ${days})
     group by 1, 2, 3, 4
     order by last_at desc
     limit 50`.execute(ex);

  // The supply itself, of real accounts only — a test account's or a trashed account's is not liquidity.
  const real = sql`not c.test_account and c.status <> 'TRASHED'`;
  const liquidity = await sql<{ verified: number; online: number; live_desks: number; deals: number; volume_minor: string; fee_minor: string }>`
    select
      (select count(*)::int from trader_profile tp join client c on c.id = tp.client_id where tp.status = 'APPROVED' and ${real}) as verified,
      (select count(*)::int from trader_profile tp join client c on c.id = tp.client_id where tp.status = 'APPROVED' and tp.available and ${real}) as online,
      (select count(*)::int from desk where status = 'LIVE' and desk_no is not null) as live_desks,
      d.deals, d.volume_minor, d.fee_minor
      from (
        select count(*)::int as deals, coalesce(sum(o.base_minor), 0)::text as volume_minor, coalesce(sum(te.platform_fee_base_minor), 0)::text as fee_minor
          from trader_order o
          join trader_profile tp on tp.id = o.trader_id
          join client c on c.id = tp.client_id
          left join trade_economics te on te.trade_id = o.trade_id
         where o.status = 'COMPLETED' and o.completed_at >= inrp2p_now() - make_interval(days => ${days}) and ${real}
      ) d`.execute(ex);
  const now = liquidity.rows[0]!;

  return {
    days,
    by: opts.by,
    total,
    rows: out,
    leads: leads.rows.map((l) => {
      const [kind = '', tier = ''] = (l.placement ?? '').split('_');
      return { kind, tier: tier.toUpperCase(), source: l.source, medium: l.medium, campaign: l.campaign, count: l.n, lastAt: l.last_at };
    }),
    liquidity: { verified: now.verified, online: now.online, liveDesks: now.live_desks, deals: now.deals, volumeMinor: BigInt(now.volume_minor), feeMinor: BigInt(now.fee_minor) },
    applicants: applicants.rows
      .map((a) => ({
        traderId: a.trader_id, ref: a.ref, name: a.name, status: a.status, appliedAt: a.applied_at, source: a.source, medium: a.medium, campaign: a.campaign,
        referral: a.referral, segment: a.segment, reserved: a.reserved, active: a.active,
      }))
      .sort((x, y) => y.appliedAt.getTime() - x.appliedAt.getTime())
      .slice(0, 25),
  };
}
