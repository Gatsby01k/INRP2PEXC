import { Money } from '@inrp2p/kernel';
import type { PortalTrade } from '@inrp2p/portal';
import type { P2pDeal } from '@inrp2p/settlement';
import type { TraderOrderDetail } from '@inrp2p/traders';

/** One of the buyer's own to have paid from: a registered bank account, or (ADR 0029) a UPI ID of its own. */
export interface PayFrom {
  readonly id: string;
  readonly kind: 'BANK' | 'UPI';
  readonly label: string;
  readonly holderName: string;
}

/** Where a deal is one of many, the list it is worked from: a trader's orders, a desk's deals. */
export type DealList = '/traders/orders' | '/desk/deals';

/**
 * A deal as its slip needs it, the same for the client whose request it came from (`/trades/…`), for the client that met
 * it (`/deals/…`, ADR 0033) and for the trader who fills it (`/traders/orders/…`, a desk's `/desk/deals/…`): one screen
 * draws them all, and nothing on the slip depends on who of them is looking.
 *
 * Each is read from the person's own projection. Nothing is added here that the projection did not show them.
 */
export interface DealFacts {
  readonly kind: 'trade' | 'peer' | 'order';
  /** The list this deal goes back to; null for a client, whose deals are in the passbook. */
  readonly list: DealList | null;
  /** What this person finds the deal by. */
  readonly ref: string;
  readonly side: 'sell' | 'buy';
  readonly deal: P2pDeal;
  readonly usdt: string;
  readonly inr: string;
  readonly rate: string;
  /** TRON's own cost, already inside the figures (ADR 0038). */
  readonly networkFee: string | null;
  /** Where this person is paid, named the way they know it: `HDFC Bank ••8219`, `TQn9…bLSE`. */
  readonly to: string;
  readonly openedAt: string;
  readonly completedAt: string | null;
  /**
   * Selling: the deal's own address, how much it is for, and how much of that is still to be sent (`left`, null once all of
   * it is on TRON). `from`: the only wallets it may come from without a check, when there are such. Null while the address
   * is not written yet.
   */
  readonly send: { readonly address: string; readonly amount: string; readonly left: string | null; readonly from: readonly string[] } | null;
  /** Selling: USDT at that address that is not counted to the deal: more than it needs, or from someone else's wallet. */
  readonly apart: string | null;
  /** Selling: their USDT as the chain shows it, all the parts of it together. */
  readonly sent: { readonly txHash: string | null; readonly amount: string; readonly final: boolean; readonly at: string } | null;
  /** Buying: the transaction their USDT came in, where their projection names it. */
  readonly got: string | null;
  /** Buying: what they may say they paid from; null when it is the one account on their file. */
  readonly payFrom: readonly PayFrom[] | null;
  readonly payFromFirst: string | null;
  /** A person of INRP2P is looking at something, and the deal waits for them. */
  readonly held: boolean;
  readonly done: boolean;
  readonly receipt: boolean;
}

/** `TRC20 · TQn9…bLSE` → `TQn9…bLSE`, `HDFC Bank •••• 8219` → `HDFC Bank ••8219`. */
export const placeName = (masked: string): string => masked.replace(/^TRC20 · /, '').replace(/•{2,}\s*/, '••');

/** The last digits of the account a deal pays to; none for a wallet or a UPI ID. */
export const accountTail = (to: string): string | null => /••(\d{3,6})$/.exec(to)?.[1] ?? null;

/** Rupees that came from someone else's account are never counted: the payment stands there, and a person returns it. */
const fromStranger = (deal: P2pDeal): boolean => deal.step === 'CONFIRM' && deal.payments.at(-1)?.verdict === 'MISMATCH';

/**
 * A trade from before the rupees went straight between the two sides (ADR 0027 removed the last of that): nothing of it
 * runs any more, and its slip only says how it ended.
 */
const ended = (d: { readonly done: boolean; readonly inr: string; readonly sell: boolean; readonly now: string }): P2pDeal => ({
  step: d.done ? 'DONE' : 'CANCELLED', turn: null, paused: false, dueBy: null, inr: d.inr, escrowFunded: true, escrowedAt: null, toSend: null, payTo: null, payments: [], escrowReturn: null,
  dispute: null, unwind: null, payWindow: null, receiptLate: false, now: d.now,
  chat: { you: d.sell ? 'SELLER' : 'BUYER', messages: [], support: 'NONE', canPost: false },
});

/** A client's trade. */
export function tradeFacts(view: PortalTrade): DealFacts {
  const { trade, incoming } = view;
  const sell = trade.direction === 'SELL_USDT';
  const deal = view.p2p ?? ended({ done: trade.status === 'COMPLETED', inr: trade.inr.amount, sell, now: new Date().toISOString() });
  return {
    kind: 'trade', list: null, ref: trade.ref, side: sell ? 'sell' : 'buy', deal,
    usdt: trade.base.amount, inr: deal.inr, rate: trade.clientRate, networkFee: trade.networkFee?.amount ?? null,
    to: placeName(view.destination), openedAt: trade.openedAt, completedAt: view.completedAt,
    send: sell && trade.depositInstructions ? { address: trade.depositInstructions.address, amount: trade.depositInstructions.amount, left: deal.toSend, from: view.sendFrom } : null,
    // A client's USDT is all counted to its trade: too much of it, or too little, holds the trade until a person has looked.
    apart: null,
    sent: sell && incoming ? { txHash: incoming.txHash, amount: incoming.total, final: incoming.state === 'CONFIRMED', at: incoming.detectedAt } : null, got: null,
    payFrom: view.fromAccounts, payFromFirst: view.fromAccounts.length === 1 ? view.fromAccounts[0]!.id : null,
    held: view.onHold || fromStranger(deal), done: trade.status === 'COMPLETED' || deal.step === 'DONE', receipt: view.receipt,
  };
}

/**
 * The same deal from the side that fills it: another client (ADR 0033), or a trader, whose deals are worked from a
 * `list`. Null while it has not opened, and for one that never did.
 */
export function peerFacts(detail: TraderOrderDetail, list: DealList | null = null): DealFacts | null {
  const { order: o } = detail;
  const sell = o.side === 'SELL_USDT';
  const deal = detail.p2p ?? (o.status === 'COMPLETED' ? ended({ done: true, inr: o.inr, sell, now: detail.now }) : null);
  if (!deal || o.status === 'OFFERED' || o.status === 'ACCEPTED') return null;
  const mine = sell ? detail.yourPayments.filter((p) => p.currency === 'USDT' && p.status !== 'FAILED') : [];
  const last = mine.at(-1);
  const come = mine.reduce((sum, p) => sum.add(Money.parse(p.amount, 'USDT')), Money.zero('USDT')).toDecimalString();
  return {
    kind: detail.personal ? 'peer' : 'order', list, ref: o.ref, side: sell ? 'sell' : 'buy', deal,
    usdt: o.usdt, inr: deal.inr, rate: o.rate, networkFee: null,
    to: placeName(detail.youReceiveAt), openedAt: o.startedAt ?? o.offeredAt, completedAt: o.completedAt,
    send: sell && detail.sendTo ? { address: detail.sendTo, amount: o.usdt, left: deal.toSend, from: [] } : null, apart: sell ? detail.uncounted : null,
    sent: last ? { txHash: last.reference, amount: come, final: last.status === 'CONFIRMED', at: last.at } : null,
    got: sell ? null : (detail.inrp2pPayments.findLast((p) => p.currency === 'USDT' && p.status !== 'FAILED')?.reference ?? null),
    // Its registered account is where it pays from; only with a UPI ID of its own is there anything to choose.
    payFrom: detail.payFrom.length > 1 ? detail.payFrom : null, payFromFirst: detail.payFrom[0]?.id ?? null,
    held: deal.paused || fromStranger(deal), done: o.status === 'COMPLETED' || deal.step === 'DONE', receipt: false,
  };
}
