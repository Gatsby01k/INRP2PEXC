import { describe, expect, it } from 'vitest';
import type { PortalTrade } from '@inrp2p/portal';
import { fits, onBoard } from '../src/app/(client)/_play/engine.ts';
import { DEAL_GOES_ON, beatOf, dealArrival, dealNote, spareTime } from '../src/app/(client)/trades/[tradeRef]/dealPlay.ts';

/**
 * SuperCricket beside a deal (ADR 0048). A game on a page where money moves has one duty besides being a game: never to
 * cost the person their deal. So it is offered only while the deal waits on somebody else, and anything that asks for
 * the person stops it, in the deal's own words.
 */

const NOW = '2026-12-06T09:11:00.000Z';
const EARLIER = '2026-12-06T09:05:00.000Z';

type Deal = NonNullable<PortalTrade['p2p']>;
const deal = (over: Partial<Deal> = {}): Deal =>
  ({
    step: 'ESCROW', turn: 'SELLER', dueBy: null, inr: '816000.00', escrowFunded: false, payTo: null, payments: [], escrowReturn: null, dispute: null, unwind: null,
    payWindow: null, receiptLate: false, chat: { you: 'SELLER', messages: [], support: 'NONE', canPost: true }, now: NOW, ...over,
  }) as Deal;

const STAGES = [
  { key: 'accepted', status: 'done', at: EARLIER, detail: null },
  { key: 'funded', status: 'current', at: null, detail: null },
  { key: 'settling', status: 'pending', at: null, detail: null },
  { key: 'completed', status: 'pending', at: null, detail: null },
] as unknown as PortalTrade['stages'];

const trade = (p2p: Deal | null, over: Partial<PortalTrade> = {}, direction: 'SELL_USDT' | 'BUY_USDT' = 'SELL_USDT'): PortalTrade => ({
  trade: {
    ref: 'IX-261206-0002', direction, status: 'AWAITING_FIRST_LEG', base: { amount: '8000.000000', currency: 'USDT' }, inr: { amount: '816000.00', currency: 'INR' }, clientRate: '102.000000',
    network: 'TRON', openedAt: EARLIER, depositInstructions: null, networkFee: null,
  } as unknown as PortalTrade['trade'],
  settlement: null as unknown as PortalTrade['settlement'],
  stages: STAGES,
  incoming: null, onHold: false, completedAt: null, receipt: false, destination: 'HDFC Bank •••• 8219', fromAccounts: [], p2p, ...over,
});

const seen = { txHash: 'abc', amount: '8000.000137', state: 'DETECTED', detectedAt: EARLIER } as unknown as PortalTrade['incoming'];
const sell = (over: Partial<Deal>, rest: Partial<PortalTrade> = {}) => trade(deal(over), rest, 'SELL_USDT');
const buy = (over: Partial<Deal>, rest: Partial<PortalTrade> = {}) => trade(deal({ chat: { you: 'BUYER', messages: [], support: 'NONE', canPost: true } as Deal['chat'], ...over }), rest, 'BUY_USDT');

describe('SuperCricket beside a deal: when it is offered', () => {
  it('while the other side has the move, the chain is confirming, or the escrow is being released', () => {
    expect(spareTime(sell({ step: 'PAY', turn: 'BUYER' }))).toBe(true);
    expect(spareTime(sell({ step: 'ESCROW', turn: 'SELLER' }, { incoming: seen }))).toBe(true);
    expect(spareTime(sell({ step: 'RELEASE', turn: 'INRP2P' }))).toBe(true);
    expect(spareTime(buy({ step: 'ESCROW', turn: 'SELLER' }))).toBe(true);
    expect(spareTime(buy({ step: 'CONFIRM', turn: 'SELLER' }))).toBe(true);
    expect(spareTime(buy({ step: 'RELEASE', turn: 'INRP2P' }))).toBe(true);
  });

  it('never while the deal asks the person for something, nor once it is over or in trouble', () => {
    expect(spareTime(sell({ step: 'ESCROW', turn: 'SELLER' }))).toBe(false);
    expect(spareTime(sell({ step: 'CONFIRM', turn: 'SELLER' }))).toBe(false);
    expect(spareTime(buy({ step: 'PAY', turn: 'BUYER' }))).toBe(false);
    expect(spareTime(sell({ step: 'DONE', turn: null }))).toBe(false);
    expect(spareTime(sell({ step: 'CANCELLED', turn: null }))).toBe(false);
    expect(spareTime(sell({ step: 'PAY', turn: 'BUYER', dispute: { status: 'OPEN' } as Deal['dispute'] }))).toBe(false);
    expect(spareTime(sell({ step: 'REFUND', turn: 'INRP2P' }))).toBe(false);
    expect(spareTime(sell({ step: 'PAY', turn: 'BUYER' }, { onHold: true }))).toBe(false);
    expect(spareTime(trade(null))).toBe(false);
  });

  it('reads the beat from the deal’s record alone', () => {
    expect(beatOf(sell({ step: 'PAY', turn: 'BUYER' }))).toBe('theirs');
    expect(beatOf(sell({ step: 'CONFIRM', turn: 'SELLER' }))).toBe('mine');
    expect(beatOf(buy({ step: 'PAY', turn: 'BUYER' }))).toBe('mine');
    expect(beatOf(sell({ step: 'RELEASE', turn: 'INRP2P' }))).toBe('moving');
    expect(beatOf(trade(deal({ step: 'RELEASE', turn: null }), { trade: { ...sell({}).trade, status: 'COMPLETED' } }))).toBe('done');
  });
});

describe('SuperCricket beside a deal: what its bar says', () => {
  it('whose move it is and how far the deal has come', () => {
    expect(dealNote(sell({ step: 'PAY', turn: 'BUYER' })).chip).toBe('Buyer’s move · 2 of 4');
    expect(dealNote(buy({ step: 'ESCROW', turn: 'SELLER' })).chip).toBe('Seller’s move · 2 of 4');
  });

  it('the chain and the escrow by name, while they are what the deal waits for', () => {
    expect(dealNote(sell({ step: 'ESCROW', turn: 'SELLER' }, { incoming: seen })).chip).toBe('Confirming on TRON');
    expect(dealNote(sell({ step: 'RELEASE', turn: 'INRP2P' })).chip).toBe('Releasing the escrow');
    expect(dealNote(buy({ step: 'RELEASE', turn: 'INRP2P' })).chip).toBe('USDT on its way');
  });

  it('and Bhai’s word on what stops the game', () => {
    expect(dealNote(sell({ step: 'PAY', turn: 'BUYER' })).promise).toBe('The moment the deal needs you, the game stops.');
  });
});

describe('SuperCricket beside a deal: what it stops for', () => {
  it('nothing while the deal goes on without the person', () => {
    expect(dealArrival(sell({ step: 'PAY', turn: 'BUYER' }))).toBeNull();
    expect(dealArrival(sell({ step: 'ESCROW', turn: 'SELLER' }, { incoming: seen }))).toBeNull();
    expect(dealArrival(buy({ step: 'RELEASE', turn: 'INRP2P' }))).toBeNull();
    expect(dealArrival(trade(null))).toBeNull();
  });

  it('a seller’s check of their bank, with what the buyer says they paid', () => {
    expect(dealArrival(sell({ step: 'CONFIRM', turn: 'SELLER' }))).toEqual({
      key: 'mine:CONFIRM', board: ['CHECK YOUR BANK', 'CHECK BANK', 'YOUR MOVE'], title: 'The buyer says they paid ₹816,000.00', move: 'Check it now',
    });
  });

  it('a buyer’s payment, once the seller’s USDT is locked', () => {
    expect(dealArrival(buy({ step: 'PAY', turn: 'BUYER' }))).toEqual({
      key: 'mine:PAY', board: ['PAY THE SELLER', 'PAY NOW', 'YOUR MOVE'], title: 'Your 8,000 USDT is locked. Pay the seller now.', move: 'Pay the seller',
    });
  });

  it('any other move of the person’s, plainly', () => {
    expect(dealArrival(sell({ step: 'ESCROW', turn: 'SELLER' }))).toMatchObject({ key: 'mine:ESCROW', title: 'Your move in the deal', move: 'Open the deal' });
  });

  it('the deal done, in what the person received', () => {
    expect(dealArrival(sell({ step: 'DONE', turn: null }))).toMatchObject({ key: 'done', title: 'You received ₹816,000.00', move: 'See the deal' });
    expect(dealArrival(buy({ step: 'DONE', turn: null }))).toMatchObject({ key: 'done', title: 'You received 8,000 USDT' });
  });

  it('the deal ended, or in trouble — each once, by its own key', () => {
    expect(dealArrival(sell({ step: 'CANCELLED', turn: null }))).toMatchObject({ key: 'over', title: 'The deal was cancelled' });
    expect(dealArrival(sell({ step: 'PAY', turn: 'BUYER', dispute: { status: 'OPEN' } as Deal['dispute'] }))).toMatchObject({ key: 'trouble:dispute', title: 'INRP2P is checking the payment' });
    expect(dealArrival(sell({ step: 'REFUND', turn: 'INRP2P' }))).toMatchObject({ key: 'trouble:refund', title: 'Your 8,000 USDT is going back to you' });
    expect(dealArrival(sell({ step: 'PAY', turn: 'BUYER' }, { onHold: true }))).toMatchObject({ key: 'trouble:hold', title: 'The deal is paused for a check' });
  });

  it('says each of them in words the LED board has room for', () => {
    const all = [
      sell({ step: 'CONFIRM', turn: 'SELLER' }), buy({ step: 'PAY', turn: 'BUYER' }), sell({ step: 'ESCROW', turn: 'SELLER' }), sell({ step: 'DONE', turn: null }),
      sell({ step: 'CANCELLED', turn: null }), sell({ step: 'REFUND', turn: 'INRP2P' }), sell({ step: 'PAY', turn: 'BUYER' }, { onHold: true }),
    ].map(dealArrival);
    expect(all.every((a) => a !== null)).toBe(true);
    for (const a of all) expect(onBoard(fits(...a!.board)), a!.board.join(' / ')).toBe(true);
    expect(onBoard(fits(...DEAL_GOES_ON.board))).toBe(true);
  });
});
