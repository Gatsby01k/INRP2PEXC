import { Money } from '@inrp2p/kernel';
import type { PortalTrade } from '@inrp2p/portal';
import { formatInr, formatUsdtHeadline } from '@inrp2p/ui/format';
import type { Arrival, Gone } from '../../_play/SuperOver.tsx';

/** Who the deal waits on now, as its stage tells it: the viewer, the other side, INRP2P, or nobody any more. */
export type Beat = 'mine' | 'theirs' | 'moving' | 'done' | 'trouble' | 'over';

/** The beat of a P2P deal (ADR 0019), from its state of record alone. */
export function beatOf(view: PortalTrade): Beat {
  const deal = view.p2p!;
  const sell = view.trade.direction === 'SELL_USDT';
  if (view.trade.status === 'COMPLETED' || deal.step === 'DONE') return 'done';
  if (deal.step === 'CANCELLED') return 'over';
  if (deal.dispute?.status === 'OPEN' || deal.step === 'REFUND' || view.onHold) return 'trouble';
  if (deal.step === 'RELEASE') return 'moving';
  return deal.turn === (sell ? 'SELLER' : 'BUYER') ? 'mine' : 'theirs';
}

/** The seller's USDT is seen on TRON and only its confirmations are awaited: the move is the seller's, but it is made. */
export const sentAndConfirming = (view: PortalTrade): boolean => view.trade.direction === 'SELL_USDT' && view.p2p?.step === 'ESCROW' && view.incoming !== null;

/**
 * ADR 0048: time on the viewer's hands — the deal waits on the other side, on the chain or on the escrow's release, and
 * nothing on the stage asks the viewer for anything. Only then is SuperCricket offered beside it.
 */
export function spareTime(view: PortalTrade): boolean {
  if (!view.p2p) return false;
  const beat = beatOf(view);
  return beat === 'theirs' || beat === 'moving' || (beat === 'mine' && sentAndConfirming(view));
}

/** The deal as the game's bar shows it while the viewer bats, and Bhai's word on what stops the game. */
export function dealNote(view: PortalTrade): { readonly chip: string; readonly promise: string } {
  const sell = view.trade.direction === 'SELL_USDT';
  const stopAt = view.stages.findIndex((s) => s.status === 'current');
  const n = stopAt >= 0 ? stopAt + 1 : view.stages.length;
  const beat = view.p2p ? beatOf(view) : 'theirs';
  const chip = beat === 'moving' ? (sell ? 'Releasing the escrow' : 'USDT on its way') : sentAndConfirming(view) ? 'Confirming on TRON' : `${sell ? 'Buyer' : 'Seller'}’s move · ${n} of ${view.stages.length}`;
  return { chip, promise: 'The moment the deal needs you, the game stops.' };
}

/**
 * What a game played beside a deal makes way for: the viewer's own move, the deal done, a check, the deal ended. A game
 * on a page where money moves has one duty besides being a game — never to cost the person their deal — so anything
 * that asks for them stops it, in the deal's own words. Null while the deal goes on without them.
 */
export function dealArrival(view: PortalTrade): Arrival | null {
  const deal = view.p2p;
  if (!deal) return null;
  const beat = beatOf(view);
  const sell = view.trade.direction === 'SELL_USDT';
  const usdt = formatUsdtHeadline(Money.parse(view.trade.base.amount, 'USDT'));
  const inr = formatInr(Money.parse(deal.inr, 'INR'), { fraction: 'always' });
  if (beat === 'done') return { key: 'done', board: ['DEAL DONE', 'DONE'], title: `You received ${sell ? inr : usdt}`, move: 'See the deal' };
  if (beat === 'over') return { key: 'over', board: ['DEAL ENDED', 'ENDED'], title: 'The deal was cancelled', move: 'See the deal' };
  if (beat === 'trouble') {
    const why = deal.dispute?.status === 'OPEN' ? 'dispute' : deal.step === 'REFUND' ? 'refund' : 'hold';
    const title = why === 'dispute' ? 'INRP2P is checking the payment' : why === 'refund' ? `Your ${usdt} is going back to you` : 'The deal is paused for a check';
    return { key: `trouble:${why}`, board: ['CHECK THE DEAL', 'CHECK DEAL'], title, move: 'Open the deal' };
  }
  if (beat !== 'mine' || sentAndConfirming(view)) return null;
  if (sell && deal.step === 'CONFIRM') return { key: 'mine:CONFIRM', board: ['CHECK YOUR BANK', 'CHECK BANK', 'YOUR MOVE'], title: `The buyer says they paid ${inr}`, move: 'Check it now' };
  if (!sell && deal.step === 'PAY') return { key: 'mine:PAY', board: ['PAY THE SELLER', 'PAY NOW', 'YOUR MOVE'], title: `Your ${usdt} is locked. Pay the seller now.`, move: 'Pay the seller' };
  return { key: `mine:${deal.step}`, board: ['YOUR MOVE'], title: 'Your move in the deal', move: 'Open the deal' };
}

/** What came went again before the viewer answered: the deal goes on without them for now. */
export const DEAL_GOES_ON: Gone = { board: ['DEAL GOES ON', 'GOES ON'], title: 'Nothing to do yet. The deal goes on.', move: 'Back to the deal' };
