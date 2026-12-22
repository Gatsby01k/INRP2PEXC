import type { PortalTrade } from '@inrp2p/portal';
import type { DealFacts } from '@inrp2p/robot';
import type { TraderOrderDetail } from '@inrp2p/traders';

/**
 * A deal as Bhai reads it (ADR 0041), from the projection its own page draws from: the same facts, in the shape his
 * dialogue speaks of them. Pure — what a person's page may show is decided by the projection, and nothing is added
 * here: never the account a buyer pays into, never the other side's words, never who the other side is.
 */
type Deal = NonNullable<PortalTrade['p2p']>;

const railOf = (deal: Deal): string | null => deal.payWindow?.method ?? deal.payments.at(-1)?.rail ?? null;
const filedOf = (deal: Deal): string | null => deal.payments.findLast((p) => p.status === 'PROCESSING')?.filedAt ?? null;
const disputeOf = (deal: Deal): DealFacts['dispute'] => (deal.dispute ? { ref: deal.dispute.ref, status: deal.dispute.status, buyerAnswered: deal.dispute.buyerAnswered } : null);

/** Why a deal that is closed or being undone got there, as far as its own record says. */
function closedOf(deal: Deal): DealFacts['closed'] {
  if (deal.step !== 'CANCELLED' && deal.step !== 'REFUND') return null;
  if (deal.dispute?.status === 'NOT_PAID' || deal.unwind?.reason === 'NOT_PAID') return 'DECIDED_UNPAID';
  if (deal.unwind || deal.escrowReturn) return 'NOT_PAID_IN_TIME';
  return deal.escrowFunded ? 'OTHER' : 'NO_ESCROW';
}

/**
 * A client's trade as Bhai reads it: the same projection its page draws from (`portalTrade`), so he knows exactly what
 * the client may know and nothing more — never the payee's account, never the other side's words.
 */
export function clientDealFacts(view: PortalTrade): DealFacts | null {
  const deal = view.p2p;
  if (!deal) return null;
  const sell = view.trade.direction === 'SELL_USDT';
  return {
    ref: view.trade.ref, href: `/trades/${encodeURIComponent(view.trade.ref)}`, as: 'CLIENT', role: sell ? 'SELLER' : 'BUYER',
    step: deal.step, turn: deal.turn, dueBy: deal.dueBy, usdt: view.trade.base.amount, inr: deal.inr, rail: railOf(deal), filedAt: filedOf(deal),
    payFinal: deal.step === 'PAY' && deal.payWindow?.final === true, receiptLate: deal.receiptLate, dispute: disputeOf(deal), hold: view.onHold,
    support: deal.chat.support, chatOpen: deal.chat.canPost,
    // A part of it is there and the rest is still to be sent: what he asks for is the rest, as the slip does.
    deposit: sell
      ? deal.toSend
        ? { state: 'NONE', amount: null, exact: view.incoming ? deal.toSend : (view.trade.depositInstructions?.amount ?? null) }
        : { state: view.incoming?.state ?? 'NONE', amount: view.incoming?.total ?? null, exact: view.trade.depositInstructions?.amount ?? null }
      : { state: 'NONE', amount: null, exact: null },
    back: sell && deal.unwind ? { status: deal.unwind.status, amount: deal.unwind.amount } : null,
    closed: closedOf(deal), receipt: view.receipt,
  };
}

/** A trader's order as Bhai reads it, from the projection its page draws from (`traderOrderDetail`). */
export function traderDealFacts(detail: TraderOrderDetail): DealFacts | null {
  const deal = detail.p2p;
  if (!deal) return null;
  const o = detail.order;
  const sells = o.side === 'SELL_USDT';
  const sent = deal.toSend ? null : (detail.yourPayments.findLast((p) => p.currency === 'USDT' && p.status !== 'FAILED') ?? null);
  return {
    ref: o.ref, href: `${detail.personal ? '/deals' : '/traders/orders'}/${encodeURIComponent(o.ref)}`, as: 'TRADER', role: sells ? 'SELLER' : 'BUYER',
    step: deal.step, turn: deal.turn, dueBy: deal.dueBy, usdt: o.usdt, inr: deal.inr, rail: railOf(deal), filedAt: filedOf(deal),
    payFinal: deal.step === 'PAY' && deal.payWindow?.final === true, receiptLate: deal.receiptLate, dispute: disputeOf(deal), hold: deal.paused,
    support: deal.chat.support, chatOpen: deal.chat.canPost,
    deposit: sells
      ? { state: sent ? (sent.status === 'CONFIRMED' ? 'CONFIRMED' : 'DETECTED') : 'NONE', amount: sent?.amount ?? null, exact: deal.step === 'ESCROW' ? (deal.toSend ?? o.usdt) : null }
      : { state: 'NONE', amount: null, exact: null },
    back: sells && deal.escrowReturn ? { status: deal.escrowReturn.status === 'SENT' ? 'SENT' : 'WAITING', amount: deal.escrowReturn.amount } : null,
    closed: closedOf(deal), receipt: false,
  };
}
