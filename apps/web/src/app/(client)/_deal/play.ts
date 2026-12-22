import { Money } from '@inrp2p/kernel';
import { formatInr, formatUsdtHeadline } from '@inrp2p/ui/format';
import type { Arrival, Gone } from '../_play/SuperOver.tsx';
import type { DealFacts } from './facts.ts';
import { type Moment, momentOf } from './moment.ts';

/** The moments that wait on somebody else: the other side, the chain, INRP2P's own sending. */
const WAITING: readonly Moment[] = ['seen', 'pays', 'wait', 'paid', 'coming'];

/**
 * ADR 0048: time on the person's hands — the deal waits on the other side or on the chain, and nothing on the slip asks
 * them for anything. Only then is SuperCricket offered beside it, and not to a trader: another order of theirs may wait.
 */
export const spareTime = (f: DealFacts): boolean => f.kind !== 'order' && WAITING.includes(momentOf(f));

/** The deal as the game's bar shows it while the person bats, and Bhai's word on what stops the game. */
export function dealNote(f: DealFacts): { readonly chip: string; readonly promise: string } {
  const m = momentOf(f);
  const other = f.side === 'sell' ? 'Buyer' : 'Seller';
  const chip = m === 'coming' ? 'USDT on its way' : m === 'seen' ? 'Confirming on TRON' : `${other}’s move · ${m === 'wait' ? 2 : 3} of 4`;
  return { chip, promise: 'The moment the deal needs you, the game stops.' };
}

/**
 * What a game played beside a deal makes way for: the person's own move, the deal done, a check, the deal ended. A game
 * on a page where money moves has one duty besides being a game — never to cost the person their deal — so anything
 * that asks for them stops it, in the deal's own words. Null while the deal goes on without them.
 */
export function dealArrival(f: DealFacts): Arrival | null {
  const m = momentOf(f);
  if (WAITING.includes(m)) return null;
  const sell = f.side === 'sell';
  const usdt = formatUsdtHeadline(Money.parse(f.usdt, 'USDT'));
  const inr = formatInr(Money.parse(f.inr, 'INR'), { fraction: 'always' });
  if (m === 'done') return { key: 'done', board: ['DEAL DONE', 'DONE'], title: `You received ${sell ? inr : usdt}`, move: 'See the deal' };
  if (m === 'closed') return { key: 'over', board: ['DEAL ENDED', 'ENDED'], title: 'The deal was cancelled', move: 'See the deal' };
  if (m === 'review' || m === 'back' || m === 'held') {
    const title = m === 'review' ? 'INRP2P is checking the payment' : m === 'back' ? `Your ${usdt} is going back to you` : 'The deal is paused for a check';
    return { key: `trouble:${m}`, board: ['CHECK THE DEAL', 'CHECK DEAL'], title, move: 'Open the deal' };
  }
  if (m === 'check') return { key: 'mine:check', board: ['CHECK YOUR BANK', 'CHECK BANK', 'YOUR MOVE'], title: `The buyer says they paid ${inr}`, move: 'Check it now' };
  if (m === 'pay') return { key: 'mine:pay', board: ['PAY THE SELLER', 'PAY NOW', 'YOUR MOVE'], title: `Your ${usdt} is locked. Pay the seller now.`, move: 'Pay the seller' };
  return { key: `mine:${m}`, board: ['YOUR MOVE'], title: 'Your move in the deal', move: 'Open the deal' };
}

/** What came went again before the person answered: the deal goes on without them for now. */
export const DEAL_GOES_ON: Gone = { board: ['DEAL GOES ON', 'GOES ON'], title: 'Nothing to do yet. The deal goes on.', move: 'Back to the deal' };
