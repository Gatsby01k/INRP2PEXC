import { sql } from 'kysely';
import { Money, Rate } from '@inrp2p/kernel';
import type { Executor } from '@inrp2p/db';
import { clientSafe } from './access.ts';

/**
 * What a client has done with us (UX_FLOWS, Validation/Client "History").
 *
 * Every row is a trade of theirs, with the figures that trade was written with. There is no aggregate across
 * clients here and no figure the desk keeps to itself; a client's history is their own record, which is exactly
 * what makes it worth showing.
 */
export interface HistoryRow {
  readonly ref: string;
  readonly direction: 'SELL_USDT' | 'BUY_USDT';
  readonly status: string;
  readonly base: string;
  readonly inr: string;
  readonly clientRate: string;
  readonly openedAt: string;
  readonly closedAt: string | null;
  readonly onHold: boolean;
  /** True once a settlement receipt has been issued for this trade and can be downloaded. */
  readonly receipt: boolean;
  /**
   * ADR 0033: a deal where this client was the other side of a meeting — another client took its price. `ref` is then the
   * deal's own reference and it opens at `/deals/<ref>`; its figures are this client's.
   */
  readonly peerDeal?: boolean;
}

export interface HistoryQuery {
  readonly limit?: number;
  /** `open` is everything still in flight; `completed` is the archive. Omitted means both, newest first. */
  readonly filter?: 'open' | 'completed';
  /** For the passbook's file: more than a page shows. */
  readonly whole?: boolean;
}

export async function clientHistory(ex: Executor, clientId: string, query: HistoryQuery = {}): Promise<readonly HistoryRow[]> {
  const most = Math.min(query.limit ?? 50, query.whole ? PASSBOOK_FILE_ROWS : 200);
  let q = ex
    .selectFrom('trade as t')
    .innerJoin('trade_economics as e', 'e.trade_id', 't.id')
    .select(['t.ref', 't.direction', 't.lifecycle_state', 't.hold', 't.opened_at', 't.completed_at', 't.cancelled_at', 'e.base_minor', 'e.quote_inr_minor', 'e.client_rate_micro'])
    // A trade may hold more than one receipt version, so this asks whether one exists rather than joining to it:
    // a join would return the same trade once per version.
    .select((eb) => eb.exists(eb.selectFrom('receipt').select('receipt.id').whereRef('receipt.trade_id', '=', 't.id')).as('has_receipt'))
    .where('t.client_id', '=', clientId)
    .orderBy('t.opened_at', 'desc')
    // Trades opened in the same instant still have to come back in one stable order.
    .orderBy('t.id', 'desc')
    .limit(most);
  if (query.filter === 'open') q = q.where('t.lifecycle_state', 'not in', ['COMPLETED', 'CANCELLED']);
  if (query.filter === 'completed') q = q.where('t.lifecycle_state', '=', 'COMPLETED');

  const rows = await q.execute();
  // ADR 0033: the deals this client was the other side of — its own amounts and rate, at its personal side's order.
  let peer = ex
    .selectFrom('trader_order as o')
    .innerJoin('trader_profile as p', 'p.id', 'o.trader_id')
    .innerJoin('trade as t', 't.id', 'o.trade_id')
    .select(['o.ref', 'o.side', 'o.base_minor', 'o.inr_minor', 'o.rate_micro', 't.lifecycle_state', 't.hold', 't.opened_at', 't.completed_at', 't.cancelled_at'])
    .where('p.client_id', '=', clientId)
    .where('p.status', '=', 'PERSONAL')
    .orderBy('t.opened_at', 'desc')
    .limit(most);
  if (query.filter === 'open') peer = peer.where('t.lifecycle_state', 'not in', ['COMPLETED', 'CANCELLED']);
  if (query.filter === 'completed') peer = peer.where('t.lifecycle_state', '=', 'COMPLETED');
  const peerRows = (await peer.execute()).map((r) => ({
    ref: r.ref,
    direction: r.side === 'SELL_USDT' ? ('SELL_USDT' as const) : ('BUY_USDT' as const),
    status: r.lifecycle_state,
    base: Money.ofMinor(r.base_minor, 'USDT').toDecimalString(),
    inr: Money.ofMinor(r.inr_minor, 'INR').toDecimalString(),
    clientRate: Rate.ofMicro(r.rate_micro, 'CLIENT').toDecimalString(),
    openedAt: r.opened_at.toISOString(),
    closedAt: (r.completed_at ?? r.cancelled_at)?.toISOString() ?? null,
    onHold: r.hold,
    receipt: false,
    peerDeal: true,
  }));
  return clientSafe(
    [...rows.map((r) => ({
      ref: r.ref,
      direction: r.direction,
      status: r.lifecycle_state,
      base: Money.ofMinor(r.base_minor, 'USDT').toDecimalString(),
      inr: Money.ofMinor(r.quote_inr_minor, 'INR').toDecimalString(),
      clientRate: Rate.ofMicro(r.client_rate_micro, 'CLIENT').toDecimalString(),
      openedAt: r.opened_at.toISOString(),
      closedAt: (r.completed_at ?? r.cancelled_at)?.toISOString() ?? null,
      onHold: r.hold,
      receipt: r.has_receipt === true,
    })), ...peerRows]
      .sort((a, b) => (a.openedAt < b.openedAt ? 1 : a.openedAt > b.openedAt ? -1 : 0))
      .slice(0, most),
  );
}

export interface HistoryCounts {
  readonly all: number;
  /** Still in flight — the `open` filter. */
  readonly open: number;
  /** Settled — the `completed` filter. Cancelled trades are counted in `all` only, as the filters list them. */
  readonly completed: number;
}

/** How many of the client's trades each filter holds, over all of them rather than the page a list shows. */
export async function historyCounts(ex: Executor, clientId: string): Promise<HistoryCounts> {
  const r = await sql<{ all: number; open: number; completed: number }>`
    select count(*)::int as "all",
           count(*) filter (where lifecycle_state not in ('COMPLETED', 'CANCELLED'))::int as "open",
           count(*) filter (where lifecycle_state = 'COMPLETED')::int as "completed"
    from (select lifecycle_state from trade where client_id = ${clientId}
          union all
          -- ADR 0033: the deals this client was the other side of.
          select t.lifecycle_state from trader_order o join trader_profile p on p.id = o.trader_id join trade t on t.id = o.trade_id
           where p.client_id = ${clientId} and p.status = 'PERSONAL') deals
  `.execute(ex);
  const row = r.rows[0]!;
  return clientSafe({ all: row.all, open: row.open, completed: row.completed });
}

/** One month of a client's finished deals, in India's calendar: what came to their bank, and what came to their wallet. */
export interface HistoryMonth {
  /** `2026-12`. */
  readonly month: string;
  readonly sold: number;
  readonly inr: string;
  readonly bought: number;
  readonly usdt: string;
}

/** The client's finished deals added up by the month they finished in, newest first. A month with none is not listed. */
export async function historyMonths(ex: Executor, clientId: string, limit = 12): Promise<readonly HistoryMonth[]> {
  const r = await sql<{ month: string; sold: number; inr_minor: string; bought: number; base_minor: string }>`
    select to_char(closed at time zone 'Asia/Kolkata', 'YYYY-MM') as month,
           count(*) filter (where side = 'SELL_USDT')::int as sold,
           coalesce(sum(inr_minor) filter (where side = 'SELL_USDT'), 0)::text as inr_minor,
           count(*) filter (where side = 'BUY_USDT')::int as bought,
           coalesce(sum(base_minor) filter (where side = 'BUY_USDT'), 0)::text as base_minor
      from (select t.direction::text as side, t.completed_at as closed, e.quote_inr_minor as inr_minor, e.base_minor
              from trade t join trade_economics e on e.trade_id = t.id
             where t.client_id = ${clientId} and t.lifecycle_state = 'COMPLETED'
            union all
            -- ADR 0033: the deals this client was the other side of, at their own amounts.
            select o.side::text, t.completed_at, o.inr_minor, o.base_minor
              from trader_order o join trader_profile p on p.id = o.trader_id join trade t on t.id = o.trade_id
             where p.client_id = ${clientId} and p.status = 'PERSONAL' and t.lifecycle_state = 'COMPLETED') deals
     where closed is not null
     group by 1
     order by 1 desc
     limit ${limit}`.execute(ex);
  return clientSafe(
    r.rows.map((m) => ({
      month: m.month,
      sold: m.sold,
      inr: Money.ofMinor(BigInt(m.inr_minor), 'INR').toDecimalString(),
      bought: m.bought,
      usdt: Money.ofMinor(BigInt(m.base_minor), 'USDT').toDecimalString(),
    })),
  );
}

/** The most deals one file carries: years of trading for a person, and still one answer. */
export const PASSBOOK_FILE_ROWS = 5000;

/** Every finished deal of the client, newest first, for the file they keep or hand to their accountant. */
export async function passbookRows(ex: Executor, clientId: string): Promise<readonly HistoryRow[]> {
  return clientHistory(ex, clientId, { filter: 'completed', limit: PASSBOOK_FILE_ROWS, whole: true });
}
