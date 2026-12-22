import type { DealWords } from '../../../content/window/deal.ts';
import type { Says } from '../../../content/window/exchange.ts';
import type { DealFacts } from './facts.ts';

/**
 * Which slip a deal is on now, for the person looking at it (DECISIONS D-47). Every one is a state of record: the slip
 * says what the server says, and changes when the server's answer does.
 *
 * The seller: `send` their USDT, all of it is `seen` on TRON, the buyer `pays`, they `check` their bank and tear.
 * The buyer: `wait` for the seller's USDT, `pay` the seller, `paid`, and the USDT is `coming`.
 * Either: INRP2P is asked to `review` the payment; the deal is `held`; it is `done`; the seller's USDT goes `back`; or the
 * slip is `closed`.
 */
export type Moment = 'send' | 'seen' | 'pays' | 'check' | 'wait' | 'pay' | 'paid' | 'coming' | 'review' | 'held' | 'done' | 'back' | 'closed';

export function momentOf(f: DealFacts): Moment {
  const { deal } = f;
  const sell = f.side === 'sell';
  if (f.done) return 'done';
  if (deal.step === 'REFUND' || deal.step === 'CANCELLED') return returnOf(f) ? 'back' : 'closed';
  if (deal.dispute?.status === 'OPEN') return 'review';
  if (f.held) return 'held';
  if (deal.step === 'ESCROW') return sell ? (f.sent && deal.toSend === null ? 'seen' : 'send') : 'wait';
  if (deal.step === 'PAY') return sell ? 'pays' : 'pay';
  if (deal.step === 'CONFIRM') return sell ? 'check' : 'paid';
  // The rupees are the seller's from here; what is left is INRP2P's to send.
  return sell ? 'done' : 'coming';
}

/** The money is still on its way somewhere, so the page keeps looking. */
export const isMoving = (f: DealFacts): boolean => !f.done && f.deal.step !== 'CANCELLED';

type Payment = DealFacts['deal']['payments'][number];

/** The payment the buyer has named and the seller has not answered yet. */
export const filedOf = (f: DealFacts): Payment | null => f.deal.payments.findLast((p) => p.status === 'PROCESSING') ?? null;

/** The payment the deal stands on: the one that was counted, or the one being looked for. */
export const paymentOf = (f: DealFacts): Payment | null => f.deal.payments.findLast((p) => p.status === 'COMPLETED') ?? filedOf(f);

/** A payment that was named and did not count, while the rupees are still to come. */
export const missedOf = (f: DealFacts): Payment | null =>
  f.deal.step === 'PAY' ? (f.deal.payments.findLast((p) => p.status === 'FAILED' || p.status === 'CANCELLED') ?? null) : null;

/** Rupees that came from an account that is not the buyer's: never counted, and sent back by a person. */
export const fromSomeoneElse = (f: DealFacts): boolean => f.held && filedOf(f)?.verdict === 'MISMATCH';

/** The one name the buyer's UPI app has to show for the seller (ADR 0030), said back with the payment; null where a bank account is paid. */
export function upiNameOf({ deal }: DealFacts, rail: string): string | null {
  const payee = deal.payTo;
  return rail === 'UPI' && payee?.upiId ? (payee.upiName ?? payee.holderName) : null;
}

/** The seller's USDT going back from a deal nobody paid; null for a buyer, whose nothing was ever there. */
export function returnOf({ deal, side }: DealFacts): { readonly amount: string; readonly sent: boolean; readonly unpaid: boolean } | null {
  const back = side === 'sell' ? (deal.unwind ?? deal.escrowReturn) : null;
  if (!back) return null;
  return { amount: back.amount, sent: back.status === 'SENT', unpaid: deal.unwind?.reason === 'NOT_PAID' || deal.dispute?.status === 'NOT_PAID' };
}

/** Why a slip was closed, as far as its own record says. */
export function whyClosed({ deal, side }: DealFacts): 'notSent' | 'notLocked' | 'late' | 'unpaid' | 'other' {
  if (deal.dispute?.status === 'NOT_PAID' || deal.unwind?.reason === 'NOT_PAID') return side === 'buy' ? 'unpaid' : 'other';
  if (deal.unwind || deal.escrowReturn) return side === 'buy' ? 'late' : 'other';
  if (deal.escrowFunded) return 'other';
  return side === 'sell' ? 'notSent' : 'notLocked';
}

/**
 * The second line of a closed slip. The costliest mistake in P2P is paying into a deal that has closed, so whatever closed
 * it, a buyer's slip says not to, and that a person comes if the money already left.
 */
export const closedNote = (f: DealFacts, why = whyClosed(f)): `${ReturnType<typeof whyClosed>}Note` => (why === 'other' && f.side === 'buy' ? 'lateNote' : `${why}Note`);

/** When the moment's own time runs out; null when nothing runs: a person decides, or nobody has to act. */
export function endsAt(f: DealFacts, m: Moment): number | null {
  if (m === 'pay' || m === 'pays') {
    const { payWindow, dueBy } = f.deal;
    return payWindow?.final ? Date.parse(payWindow.finalUntil) : dueBy ? Date.parse(dueBy) : null;
  }
  return (m === 'send' || m === 'wait' || m === 'check' || m === 'paid') && f.deal.dueBy ? Date.parse(f.deal.dueBy) : null;
}

/** Whole minutes from the deal's opening to the end of this person's part in it; null while its end is not written down. */
export function minutesTaken(f: DealFacts): number | null {
  const got = paymentOf(f)?.confirmedAt ?? null;
  const end = f.side === 'sell' ? (got ?? f.completedAt) : (f.completedAt ?? got);
  return end ? Math.max(0, Math.round((Date.parse(end) - Date.parse(f.openedAt)) / 60_000)) : null;
}

/** A UTR as a person reads one off another screen: twelve digits in fours, anything else as it is. */
export const utrInFours = (utr: string): string => (/^\d{12}$/.test(utr) ? utr.replace(/(\d{4})(?=\d)/g, '$1 ') : utr);

/** One of Bhai's own lines in the deal's chat, at the moment it was true; without a time, it is the last word. */
export interface BhaiLine {
  readonly key: string;
  readonly at: string | null;
  readonly says: Says;
}

/**
 * What Bhai says in the chat: each step as it happened, between what the two people write. A line that asked for
 * something is dropped once it is done, so nothing above ever tells the person to do what they already did.
 */
export function bhaiLines(f: DealFacts, m: Moment, x: DealWords['bhai']): BhaiLine[] {
  const lines: BhaiLine[] = [];
  const paid = paymentOf(f);
  if (m === 'send') lines.push({ key: 'send', at: f.openedAt, says: x.send });
  if (m === 'wait') lines.push({ key: 'wait', at: f.openedAt, says: x.wait });
  if (f.deal.escrowedAt) lines.push({ key: 'locked', at: f.deal.escrowedAt, says: x.locked[f.side] });
  if (paid) lines.push({ key: `filed:${paid.ref}`, at: paid.filedAt, says: x.filed[f.side] });
  if (m === 'review') lines.push({ key: 'review', at: f.deal.dispute!.openedAt, says: x.review });
  if (m === 'done') lines.push({ key: 'done', at: (f.side === 'sell' ? paid?.confirmedAt : f.completedAt) ?? f.completedAt, says: x.done[f.side] });
  if (m === 'back') lines.push({ key: 'back', at: null, says: x.back });
  if (m === 'closed') lines.push({ key: 'closed', at: null, says: x.closed });
  return lines;
}
