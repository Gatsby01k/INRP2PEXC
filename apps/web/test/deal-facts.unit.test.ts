import { describe, expect, it } from 'vitest';
import type { PortalTrade } from '@inrp2p/portal';
import type { TraderOrderDetail } from '@inrp2p/traders';
import { clientDealFacts, traderDealFacts } from '../src/server/deal-facts.ts';

/**
 * A deal as Bhai reads it (ADR 0041), from the projection its page draws from: which seat and role, what TRON shows of
 * the seller's USDT, what is going back, and why a closed deal closed — and never the account a buyer pays into.
 */

const NOW = '2026-09-19T09:11:00.000Z';
const EARLIER = '2026-09-19T09:05:00.000Z';
const DUE = '2026-09-19T09:40:00.000Z';

type Deal = NonNullable<PortalTrade['p2p']>;
const deal = (over: Partial<Deal> = {}): Deal =>
  ({
    step: 'ESCROW', turn: 'SELLER', paused: false, dueBy: DUE, inr: '816000.00', escrowFunded: false, toSend: null, payTo: null, payments: [], escrowReturn: null, dispute: null, unwind: null,
    payWindow: null, receiptLate: false, chat: { you: 'SELLER', messages: [], support: 'NONE', canPost: true }, now: NOW, ...over,
  }) as Deal;

const trade = (p2p: Deal | null, over: Partial<PortalTrade> = {}, direction: 'SELL_USDT' | 'BUY_USDT' = 'SELL_USDT'): PortalTrade => ({
  trade: {
    ref: 'IX-260919-0002', direction, status: 'AWAITING_FIRST_LEG', base: { amount: '8000.000000', currency: 'USDT' }, inr: { amount: '816000.00', currency: 'INR' }, clientRate: '102.000000',
    network: 'TRON', openedAt: EARLIER, depositInstructions: { address: 'TXdeposit', amount: '8000.000137', network: 'TRON' }, networkFee: null,
  } as PortalTrade['trade'],
  settlement: null as unknown as PortalTrade['settlement'],
  stages: [],
  sendFrom: [], incoming: null, onHold: false, completedAt: null, receipt: false, destination: 'HDFC Bank •••• 8219', fromAccounts: [], p2p, ...over,
});

const filed = { ref: 'SL-1', side: 'CLIENT_TO_EXCHANGE', amount: '816000.00', status: 'PROCESSING', filedAt: EARLIER, rail: 'IMPS', utr: '610000000002', verdict: null };

describe('a client’s trade', () => {
  it('a trade that is not a P2P deal is no deal for him', () => {
    expect(clientDealFacts(trade(null))).toBeNull();
  });

  it('selling: the seat, the exact amount to send, and what TRON has shown', () => {
    const f = clientDealFacts(trade(deal()))!;
    expect(f).toMatchObject({ ref: 'IX-260919-0002', href: '/trades/IX-260919-0002', as: 'CLIENT', role: 'SELLER', step: 'ESCROW', turn: 'SELLER', dueBy: DUE, usdt: '8000.000000', inr: '816000.00' });
    expect(f.deposit).toEqual({ state: 'NONE', amount: null, exact: '8000.000137' });
    const seen = clientDealFacts(trade(deal(), { incoming: { txHash: 'abc', amount: '8000.000137', total: '8000.000137', state: 'DETECTED', detectedAt: EARLIER } }))!;
    expect(seen.deposit).toEqual({ state: 'DETECTED', amount: '8000.000137', exact: '8000.000137' });
  });

  it('a part of it is there: what he asks for is the rest, never the whole of it again', () => {
    const part = { txHash: 'abc', amount: '7000.000000', total: '7000.000000', state: 'CONFIRMED' as const, detectedAt: EARLIER };
    expect(clientDealFacts(trade(deal({ toSend: '1000.000137', dueBy: null }), { incoming: part }))!.deposit).toEqual({ state: 'NONE', amount: null, exact: '1000.000137' });
    // Two parts, and nothing left to send: he says all of what came.
    const all = { ...part, txHash: 'def', amount: '1000.000137', total: '8000.000137', state: 'DETECTED' as const };
    expect(clientDealFacts(trade(deal({ turn: null, dueBy: null }), { incoming: all }))!.deposit).toEqual({ state: 'DETECTED', amount: '8000.000137', exact: '8000.000137' });
  });

  it('buying: the seller’s USDT is not the client’s to watch, and the rail and the filing come from the deal’s own payments', () => {
    const paying = clientDealFacts(trade(deal({ step: 'PAY', turn: 'BUYER', escrowFunded: true, payWindow: { method: 'UPI', final: true } as Deal['payWindow'], chat: { you: 'BUYER', messages: [], support: 'CALLED', canPost: true } }), {}, 'BUY_USDT'))!;
    expect(paying).toMatchObject({ role: 'BUYER', rail: 'UPI', payFinal: true, filedAt: null, support: 'CALLED', deposit: { state: 'NONE', amount: null, exact: null } });
    const waiting = clientDealFacts(trade(deal({ step: 'CONFIRM', turn: 'SELLER', escrowFunded: true, payments: [filed] as Deal['payments'], receiptLate: true, dueBy: null }), {}, 'BUY_USDT'))!;
    expect(waiting).toMatchObject({ step: 'CONFIRM', rail: 'IMPS', filedAt: EARLIER, receiptLate: true, payFinal: false });
  });

  it('a hold, a dispute and a closed chat are said as they are', () => {
    const f = clientDealFacts(trade(deal({ step: 'CONFIRM', turn: 'INRP2P', dueBy: null, dispute: { ref: 'PD-000004', reason: 'NO_CREDIT', status: 'OPEN', openedAt: EARLIER, decidedAt: null, yourNote: null, buyerAnswered: true }, chat: { you: 'SELLER', messages: [], support: 'JOINED', canPost: false } }), { onHold: true }))!;
    expect(f).toMatchObject({ hold: true, dispute: { ref: 'PD-000004', status: 'OPEN', buyerAnswered: true }, support: 'JOINED', chatOpen: false });
  });

  it('why a closed deal closed, from its own record', () => {
    const closed = (over: Partial<Deal>, direction: 'SELL_USDT' | 'BUY_USDT' = 'BUY_USDT') => clientDealFacts(trade(deal({ step: 'CANCELLED', turn: null, dueBy: null, ...over }), {}, direction))!.closed;
    // The seller never locked the USDT.
    expect(closed({ escrowFunded: false })).toBe('NO_ESCROW');
    // Funded, then the buyer's time ran out: the seller's USDT goes back.
    expect(closed({ escrowFunded: true, escrowReturn: { status: 'PENDING', amount: '8000.000000' } })).toBe('NOT_PAID_IN_TIME');
    // INRP2P found the payment did not arrive.
    expect(closed({ escrowFunded: true, dispute: { ref: 'PD-1', reason: 'NO_CREDIT', status: 'NOT_PAID', openedAt: EARLIER, decidedAt: NOW, yourNote: null, buyerAnswered: false } })).toBe('DECIDED_UNPAID');
    expect(closed({ escrowFunded: true })).toBe('OTHER');
    // A client's own SELL undone: its USDT on the way back, and why.
    const undone = clientDealFacts(trade(deal({ step: 'REFUND', turn: 'INRP2P', dueBy: null, escrowFunded: true, unwind: { reason: 'PAY_WINDOW_MISSED', status: 'SENDING', amount: '8000.000137' } })))!;
    expect(undone).toMatchObject({ closed: 'NOT_PAID_IN_TIME', back: { status: 'SENDING', amount: '8000.000137' } });
    expect(clientDealFacts(trade(deal({ step: 'REFUND', turn: 'INRP2P', dueBy: null, escrowFunded: true, unwind: { reason: 'NOT_PAID', status: 'WAITING', amount: '8000.000137' } })))!.closed).toBe('DECIDED_UNPAID');
    // A live deal has no reason to have closed.
    expect(clientDealFacts(trade(deal()))!.closed).toBeNull();
  });
});

describe('a trader’s order', () => {
  const detail = (p2p: Deal | null, over: { side?: 'BUY_USDT' | 'SELL_USDT'; youOwe?: string | null; yourPayments?: TraderOrderDetail['yourPayments'] } = {}): TraderOrderDetail =>
    ({
      order: { ref: 'TO-260919-0003', side: over.side ?? 'SELL_USDT', usdt: '2008.650000', inr: '213000.00' },
      p2p, youOwe: over.youOwe ?? null, yourPayments: over.yourPayments ?? [], sendTo: null,
    }) as unknown as TraderOrderDetail;

  it('selling: its own order’s figure, the USDT it still has to send, and what the chain shows of it', () => {
    const f = traderDealFacts(detail(deal({ inr: '213000.00', toSend: '2008.650000' })))!;
    expect(f).toMatchObject({ ref: 'TO-260919-0003', href: '/traders/orders/TO-260919-0003', as: 'TRADER', role: 'SELLER', usdt: '2008.650000', inr: '213000.00', hold: false, receipt: false });
    expect(f.deposit).toEqual({ state: 'NONE', amount: null, exact: '2008.650000' });
    const sent = traderDealFacts(detail(deal(), { yourPayments: [{ amount: '2008.650000', currency: 'USDT', status: 'CHECKING', reference: 'tx', at: EARLIER }] }))!;
    expect(sent.deposit).toMatchObject({ state: 'DETECTED', amount: '2008.650000' });
    const part = traderDealFacts(detail(deal({ toSend: '8.650000', dueBy: null }), { yourPayments: [{ amount: '2000.000000', currency: 'USDT', status: 'CONFIRMED', reference: 'tx', at: EARLIER }] }))!;
    expect(part.deposit).toEqual({ state: 'NONE', amount: null, exact: '8.650000' });
    expect(traderDealFacts(detail(deal({ turn: 'INRP2P', paused: true, dueBy: null })))!.hold).toBe(true);
    const back = traderDealFacts(detail(deal({ step: 'CANCELLED', turn: null, dueBy: null, escrowFunded: true, escrowReturn: { status: 'SENT', amount: '2008.650000' } })))!;
    expect(back).toMatchObject({ closed: 'NOT_PAID_IN_TIME', back: { status: 'SENT', amount: '2008.650000' } });
  });

  it('buying: it pays the rupees, and nothing of the escrow is its to send', () => {
    const f = traderDealFacts(detail(deal({ step: 'PAY', turn: 'BUYER', escrowFunded: true }), { side: 'BUY_USDT' }))!;
    expect(f).toMatchObject({ role: 'BUYER', step: 'PAY', deposit: { state: 'NONE', amount: null, exact: null }, back: null });
    expect(traderDealFacts(detail(null))).toBeNull();
  });
});
