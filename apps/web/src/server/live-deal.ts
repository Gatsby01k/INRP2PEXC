import 'server-only';
import type { Db } from '@inrp2p/db';
import { type HistoryRow, type PortalAccess, clientHistory } from '@inrp2p/portal';
import { type P2pDeal, dealNow, p2pDeal } from '@inrp2p/settlement';
import { traderOrders } from '@inrp2p/traders';

/**
 * The one deal that is waiting for this person right now, for the workspace's bar: its reference, where it is, what
 * the move is, and until when — or null when nothing waits on them. "Waiting on them" is the deal's own word for it
 * (`P2pDeal.turn`, a trader order's `YOUR_TURN` or `OFFER` stage, a desk-priced trade still waiting for the client's
 * first leg), never a guess from the page.
 *
 * Read after the page has drawn, by the bar itself (`/api/client/live`): the frame stays at its four statements
 * (ADR 0021), and a slower read here never holds a page back.
 */
export interface LiveDeal {
  readonly ref: string;
  readonly href: string;
  /** The move, in a few words: "send USDT", "pay INR", "confirm the INR", "new order". */
  readonly move: string;
  /** When the move's time runs out; null when nothing is timed. */
  readonly dueBy: string | null;
  /** Other deals also waiting on them. */
  readonly more: number;
  /** The server's clock when this was read: what a countdown counts from. */
  readonly now: string;
}

/** A client has few deals open at once; past this many, the bar names the most urgent of the first ones. */
const OPEN_LIMIT = 8;

interface Waiting {
  readonly ref: string;
  readonly href: string;
  readonly move: string;
  readonly dueBy: string | null;
}

/** The move a P2P deal waits for, in the bar's few words. */
const moveOf = (step: P2pDeal['step']): string => (step === 'ESCROW' ? 'send USDT' : step === 'PAY' ? 'pay INR' : 'confirm the INR');

/**
 * The client's deals that wait for it now: its own, and the meetings it is the other side of (ADR 0033) — with the trader
 * it is, when it is one, whose orders are read apart. The bar names one of them, and the passbook marks each on its line.
 * Each deal is asked for its own turn, and all of them at once: a passbook waits for this.
 */
export async function clientMoves(db: Db, clientId: string): Promise<{ readonly moves: readonly Waiting[]; readonly trades: boolean }> {
  // The client's own trades still in flight and not paused.
  const open = await db
    .selectFrom('trade')
    .select(['id', 'ref', 'direction', 'lifecycle_state'])
    .where('client_id', '=', clientId)
    .where('lifecycle_state', 'not in', ['COMPLETED', 'CANCELLED'])
    .where('hold', '=', false)
    .orderBy('opened_at', 'desc')
    .limit(OPEN_LIMIT)
    .execute();
  const own = await Promise.all(
    open.map(async (t): Promise<Waiting | null> => {
      const sell = t.direction === 'SELL_USDT';
      const at = { ref: t.ref, href: `/trades/${t.ref}` };
      const deal = await p2pDeal(db, null, { tradeId: t.id, viewer: 'CLIENT' });
      // The client is the seller of a SELL and the buyer of a BUY; a dispute is INRP2P's turn, not theirs.
      if (deal) return deal.turn === (sell ? 'SELLER' : 'BUYER') ? { ...at, move: moveOf(deal.step), dueBy: deal.dueBy } : null;
      return t.lifecycle_state === 'AWAITING_FIRST_LEG' ? { ...at, move: sell ? 'send USDT' : 'pay INR', dueBy: null } : null;
    }),
  );

  const trader = await db.selectFrom('trader_profile').select(['id', 'status']).where('client_id', '=', clientId).executeTakeFirst();
  const met: (Waiting | null)[] = [];
  if (trader?.status === 'PERSONAL') {
    // The deal of a meeting is the client's own, on its own page, and waits on it alike.
    const peer = await db
      .selectFrom('trader_order as o')
      .innerJoin('trade as t', 't.id', 'o.trade_id')
      .select(['o.ref', 'o.side', 't.id as trade_id'])
      .where('o.trader_id', '=', trader.id)
      .where('t.lifecycle_state', 'not in', ['COMPLETED', 'CANCELLED'])
      .where('t.hold', '=', false)
      .orderBy('t.opened_at', 'desc')
      .limit(OPEN_LIMIT)
      .execute();
    met.push(...(await Promise.all(
      peer.map(async (o): Promise<Waiting | null> => {
        const deal = await p2pDeal(db, null, { tradeId: o.trade_id, viewer: 'TRADER' });
        return deal?.turn === (o.side === 'SELL_USDT' ? 'SELLER' : 'BUYER') ? { ref: o.ref, href: `/deals/${o.ref}`, move: moveOf(deal.step), dueBy: deal.dueBy } : null;
      }),
    )));
  }
  return { moves: [...own, ...met].filter((m) => m !== null), trades: trader !== undefined && trader.status !== 'PERSONAL' };
}

/** The passbook beside a slip (`_window/Passbook.tsx`): the latest deals, and the ones of them that wait on this client now. */
export interface Recent {
  readonly rows: readonly HistoryRow[];
  readonly yours: readonly string[];
}

/** How many of the latest deals the page reads for it. */
const RECENT = 6;

/** `current` is the deal the page itself is about. Whose move it is, is asked only when another deal is still running. */
export async function recentDeals(db: Db, clientId: string, current?: string): Promise<Recent> {
  const rows = await clientHistory(db, clientId, { limit: RECENT });
  const running = rows.some((r) => r.ref !== current && !r.onHold && r.status !== 'COMPLETED' && r.status !== 'CANCELLED');
  return { rows, yours: running ? (await clientMoves(db, clientId)).moves.map((m) => m.ref) : [] };
}

export async function liveDeal(db: Db, member: PortalAccess, userId: string): Promise<LiveDeal | null> {
  const { moves, trades } = await clientMoves(db, member.clientId);
  const waiting = [...moves];
  if (trades) {
    // A trader's orders: an offer to take, or its own side of a deal to pay or confirm.
    const { rows } = await traderOrders(db, userId, 'active', OPEN_LIMIT);
    for (const o of rows) {
      if (o.stage === 'OFFER') {
        waiting.push({ ref: o.ref, href: `/traders/orders/${o.ref}`, move: 'new order', dueBy: o.offerExpiresAt });
      } else if (o.stage === 'YOUR_TURN') {
        const buy = o.side === 'BUY_USDT';
        const move = o.p2pStep === 'CONFIRM' ? 'confirm the INR' : o.p2pStep === 'ESCROW' || !buy ? 'send USDT' : 'pay INR';
        waiting.push({ ref: o.ref, href: `/traders/orders/${o.ref}`, move, dueBy: o.dueBy });
      }
    }
  }

  if (waiting.length === 0) return null;
  // The most urgent first: the one whose time runs out soonest; untimed ones after, newest first as read.
  const ordered = waiting
    .map((w, i) => ({ w, i }))
    .sort((a, b) => (a.w.dueBy ? Date.parse(a.w.dueBy) : Infinity) - (b.w.dueBy ? Date.parse(b.w.dueBy) : Infinity) || a.i - b.i);
  const first = ordered[0]!.w;
  return { ...first, more: waiting.length - 1, now: (await dealNow(db)).toISOString() };
}
