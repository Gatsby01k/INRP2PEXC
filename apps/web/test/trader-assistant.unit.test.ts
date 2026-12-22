import { describe, expect, it } from 'vitest';
import type { OrderSummary, TraderHome } from '@inrp2p/traders';
import { draftFor } from '@inrp2p/notifications';
import { traderHomeAssistant, traderOrdersAssistant } from '../src/app/(client)/_assistant/traders.ts';
import { startProgress, startStates, switchOf } from '../src/app/(client)/traders/_ui/standing.ts';

/**
 * The robot on the Traders screens reports the trader's own projection and nothing else: one mood, one short
 * sentence, and the most time-critical thing first. Each case is a state a trader can really be in.
 */

const order = (over: Partial<OrderSummary> & Pick<OrderSummary, 'ref' | 'stage'>): OrderSummary => ({
  side: 'BUY_USDT',
  status: over.stage === 'OFFER' ? 'OFFERED' : over.stage === 'HELD' ? 'ACCEPTED' : over.stage === 'COMPLETED' ? 'COMPLETED' : 'IN_PROGRESS',
  usdt: '1000.000000',
  inr: '104700.00',
  rate: '104.700000',
  offeredAt: '2026-09-27T17:50:00.000Z',
  offerExpiresAt: '2026-09-27T17:52:00.000Z',
  holdUntil: null,
  startedAt: null,
  completedAt: null,
  closedAt: null,
  closeNote: null,
  youOwe: null,
  p2pStep: null,
  dueBy: null,
  ...over,
});

const reserve = {
  balance: '700.000000', required: '500.000000', locked: '500.000000', available: '200.000000', pendingRelease: '0.000000', applying: '0.000000', shortfall: '0.000000',
  engaged: true, depositAddress: null, withdrawal: null, history: [],
};

const home = (over: Partial<TraderHome> = {}): TraderHome => ({
  state: 'APPROVED',
  ref: 'TR-0002',
  canApply: true,
  canAct: true,
  application: null,
  available: true,
  controlNote: null,
  assignmentsEnabled: true,
  issues: [],
  blocks: [{
    side: 'BUY_USDT', currency: 'INR', status: 'ACTIVE', capacity: '600000.00', held: '0.00', available: '600000.00', rate: '104.700000', minOrder: '50000.00', maxOrder: '300000.00',
    limitMaxOrder: null, limitMaxCapacity: null, issues: [], version: 2, firmUntil: null, rails: ['UPI', 'IMPS', 'NEFT', 'RTGS'],
    firmOpenEnded: false, rateBasis: 'FIXED', fixedRate: '104.700000', marketOffsetBps: null, rateLimit: null, market: '104.500000',
  }],
  reserve,
  offers: [],
  priceAsks: [],
  active: [],
  recentlyCompleted: null,
  earnings: null,
  registered: { bank: 'Kotak Mahindra Bank ••••1234', wallet: 'TAjV…CTnD', walletAddress: 'TAjV000000000000000000000000000CTnD' },
  proposal: { bank: null, wallet: null, effectiveAt: null, waitingOn: null },
  review: null,
  limits: null,
  levels: null,
  programmeReserve: '2000.000000',
  desk: null,
  upiReady: false,
  waiting: [],
  openOrders: 0,
  now: '2026-09-27T17:51:00.000Z',
  ...over,
});

const application = (over: Partial<NonNullable<TraderHome['application']>> = {}): NonNullable<TraderHome['application']> => ({
  fullName: 'Kiran Capital', entityType: 'COMPANY', offersBuy: true, offersSell: false, typicalInr: '100000.00', typicalUsdt: null, dailyInr: '500000.00', dailyUsdt: null,
  experience: 'BINANCE', profileLink: null, telegram: '@kiran_p2p', phoneLast4: null,
  bank: { label: 'Kotak Mahindra Bank ••••1234', state: 'PENDING_REVIEW', note: null },
  wallet: { label: 'TRC20 · TAjV…CTnD', state: 'PENDING_REVIEW', note: null },
  appliedAt: '2026-09-27T17:00:00.000Z', reviewNote: null,
  ...over,
});

describe('the trader home robot', () => {
  it('under review, says which submitted detail the desk could not verify', () => {
    const waiting = traderHomeAssistant(home({ state: 'UNDER_REVIEW', application: application() }));
    expect(waiting).toMatchObject({ mood: 'waiting', label: 'Under review' });
    const refused = traderHomeAssistant(home({ state: 'UNDER_REVIEW', application: application({ wallet: { label: 'TRC20 · TAjV…CTnD', state: 'REJECTED', note: 'Not your wallet' } }) }));
    expect(refused).toMatchObject({ mood: 'alert', title: 'The desk could not verify your wallet' });
    expect(refused.body).toContain('Not your wallet');
  });

  it('an approved trader’s replacement details change nothing it reports: the registered ones still settle', () => {
    for (const state of ['PENDING_REVIEW', 'REJECTED'] as const) {
      const r = traderHomeAssistant(home({ available: false, proposal: { bank: { label: 'HDFC Bank ••••9876', state, note: null }, wallet: null, effectiveAt: null, waitingOn: null } }));
      expect(r).toMatchObject({ mood: 'ready', label: 'Offline' });
    }
  });

  it('under automatic review, names the last step: the reserve from the registered wallet', () => {
    const last = traderHomeAssistant(home({ state: 'UNDER_REVIEW', application: application(), review: { automatic: true, waitingOn: 'RESERVE', reserveToSend: '500.000000' } }));
    expect(last).toMatchObject({ mood: 'focused', label: 'Last step' });
    expect(last.title).toContain('500');
    const desk = traderHomeAssistant(home({ state: 'UNDER_REVIEW', application: application(), review: { automatic: true, waitingOn: 'DESK', reserveToSend: '0.000000' } }));
    expect(desk).toMatchObject({ mood: 'waiting', label: 'Under review' });
  });

  it('before applying, under review, rejected and paused each say exactly that', () => {
    expect(traderHomeAssistant(home({ state: 'NONE', ref: null }))).toMatchObject({ mood: 'ready', title: 'Four steps to your first order' });
    // ADR 0040: a programme that asks for no reserve to start says so — three steps, no deposit.
    const open = [
      { level: 'NEW' as const, deals: 0, days: 0, baseDeal: '300.000000', baseOpen: '600.000000', dealX: 2, openX: 4 },
      { level: 'PROVEN' as const, deals: 10, days: 7, baseDeal: '1000.000000', baseOpen: '3000.000000', dealX: 5, openX: 15 },
      { level: 'TRUSTED' as const, deals: 50, days: 30, baseDeal: '5000.000000', baseOpen: '15000.000000', dealX: 10, openX: 30 },
    ];
    expect(traderHomeAssistant(home({ state: 'NONE', ref: null, levels: open, programmeReserve: '0.000000' }))).toMatchObject({ title: 'Three steps to your first order', body: expect.stringContaining('No deposit') });
    // A reserve still asked for keeps the four steps, whatever the levels allow on top.
    expect(traderHomeAssistant(home({ state: 'NONE', ref: null, levels: open, programmeReserve: '500.000000' }))).toMatchObject({ title: 'Four steps to your first order' });
    // Nothing to send, nobody to wait for: the rules are reading the application.
    expect(traderHomeAssistant(home({ state: 'UNDER_REVIEW', application: application(), levels: open, programmeReserve: '0.000000', review: { automatic: true, waitingOn: 'RULES', reserveToSend: '0.000000' } })))
      .toMatchObject({ mood: 'verifying', title: 'Checking your details' });
    expect(traderHomeAssistant(home({ state: 'UNDER_REVIEW' }))).toMatchObject({ mood: 'waiting', label: 'Under review' });
    // A person reviews it, and the reserve is still to send: that is the next step, said as one.
    expect(traderHomeAssistant(home({ state: 'UNDER_REVIEW', review: { automatic: false, waitingOn: 'DESK', reserveToSend: '2000.000000' } })))
      .toMatchObject({ mood: 'focused', label: 'Under review', title: 'Next: send 2,000 USDT to your Security Reserve' });
    expect(traderHomeAssistant(home({ state: 'REJECTED', application: application({ reviewNote: 'Bank account name does not match' }) })))
      .toMatchObject({ mood: 'alert', body: 'Bank account name does not match' });
    const paused = traderHomeAssistant(home({ state: 'PAUSED', controlNote: 'Statement check', active: [order({ ref: 'TO-1', stage: 'YOUR_TURN', youOwe: '104700.00' })] }));
    expect(paused).toMatchObject({ mood: 'alert', label: 'Paused' });
    expect(paused.body).toContain('Orders in progress continue.');
    expect(paused.body).toContain('Statement check');
  });

  it('an offer speaks first — it is the thing that expires — even over the trader’s own turn', () => {
    const s = traderHomeAssistant(home({ offers: [order({ ref: 'TO-3', stage: 'OFFER' })], active: [order({ ref: 'TO-2', stage: 'YOUR_TURN', youOwe: '209400.00' })] }));
    expect(s).toMatchObject({ mood: 'focused', label: 'New order', title: 'New order TO-3' });
  });

  it('the trader’s turn names the amount and the order', () => {
    const s = traderHomeAssistant(home({ active: [order({ ref: 'TO-2', stage: 'HELD' }), order({ ref: 'TO-4', stage: 'YOUR_TURN', youOwe: '209400.00' })] }));
    expect(s).toMatchObject({ mood: 'alert', label: 'Your move', title: 'Send ₹2,09,400 for TO-4' });
  });

  it('names what the reserve is short of to its last digit: it is what the trader sends', () => {
    const short = { ...reserve, shortfall: '100.123456' };
    expect(traderHomeAssistant(home({ issues: ['RESERVE_SHORT'], reserve: short })).body).toBe('100.123456 USDT more is needed before new orders can be assigned.');
  });

  it('a short reserve is raised before waiting orders, but after anything the trader has to send', () => {
    const short = { ...reserve, shortfall: '100.000000' };
    expect(traderHomeAssistant(home({ issues: ['RESERVE_SHORT'], reserve: short, active: [order({ ref: 'TO-2', stage: 'CHECKING_YOURS' })] })))
      .toMatchObject({ mood: 'alert', title: 'Top up your Security Reserve' });
    expect(traderHomeAssistant(home({ issues: ['RESERVE_SHORT'], reserve: short, active: [order({ ref: 'TO-2', stage: 'YOUR_TURN', youOwe: '1.00' })] })))
      .toMatchObject({ label: 'Your move' });
  });

  it('a payment being checked is verifying; a finished order with nothing open is success', () => {
    expect(traderHomeAssistant(home({ active: [order({ ref: 'TO-2', stage: 'CHECKING_YOURS' })] }))).toMatchObject({ mood: 'verifying', title: 'Checking your payment' });
    const done = traderHomeAssistant(home({ recentlyCompleted: order({ ref: 'TO-1', stage: 'COMPLETED' }) }));
    expect(done).toMatchObject({ mood: 'success', title: 'TO-1 completed' });
    expect(done.body).not.toMatch(/reward/i);
  });

  it('offline and online without an active side are ready, and say what to do', () => {
    expect(traderHomeAssistant(home({ available: false }))).toMatchObject({ mood: 'ready', title: 'You’re offline' });
    expect(traderHomeAssistant(home({ blocks: [] })).body).toMatch(/Make a side active/);
    expect(traderHomeAssistant(home())).toMatchObject({ mood: 'ready', title: 'You’re online' });
  });

  it('never uses the words the programme forbids', () => {
    const states = [home({ state: 'NONE' }), home(), home({ available: false }), home({ offers: [order({ ref: 'TO-3', stage: 'OFFER' })] })].map(traderHomeAssistant);
    for (const s of states) expect(`${s.label} ${s.title} ${s.body}`).not.toMatch(/yield|passive income|capital efficiency|market making|profit/i);
  });
});

describe('the orders robot', () => {
  it('reports the open order that matters most, whichever tab is showing', () => {
    expect(traderOrdersAssistant([order({ ref: 'TO-2', stage: 'CHECKING_YOURS' }), order({ ref: 'TO-3', stage: 'HELD' })], { active: 2, completed: 1 }))
      .toMatchObject({ mood: 'verifying' });
  });

  it('never says nothing is in progress while an order is open', () => {
    const s = traderOrdersAssistant([], { active: 2, completed: 1 });
    expect(s.title).not.toMatch(/Nothing in progress/);
    expect(s).toMatchObject({ mood: 'waiting', title: '2 orders in progress' });
  });

  it('with nothing open, counts what finished; with nothing at all, says so', () => {
    expect(traderOrdersAssistant([], { active: 0, completed: 1 })).toMatchObject({ title: 'Nothing in progress', body: 'One order finished.' });
    expect(traderOrdersAssistant([], { active: 0, completed: 0 })).toMatchObject({ title: 'Nothing here yet' });
  });
});

describe('trader notifications', () => {
  it('a new order names its side, amount and rate, and links to the order', () => {
    const d = draftFor('TRADER_ORDER_NEW', { orderRef: 'TO-260927-0003', side: 'BUY_USDT', base: '1000', rate: '104.70' });
    expect(d).toMatchObject({ title: 'New order TO-260927-0003', subjectRef: 'TO-260927-0003' });
    expect(d.body).toBe('Buy 1,000 USDT at ₹104.70 per USDT. Accept or decline it on Traders.');
    expect(d.href).toContain('TO-260927-0003');
  });

  it('the trader’s turn asks for the right asset on each side', () => {
    expect(draftFor('TRADER_ACTION_REQUIRED', { orderRef: 'TO-1', side: 'BUY_USDT', inr: '209400', base: '2000' }).body).toContain('₹2,09,400');
    expect(draftFor('TRADER_ACTION_REQUIRED', { orderRef: 'TO-1', side: 'SELL_USDT', inr: '52600', base: '500' }).title).toBe('Send your USDT for TO-1');
  });

  it('a completed order says so, and nothing about a reward', () => {
    expect(draftFor('TRADER_ORDER_COMPLETED', { orderRef: 'TO-1' }).body).toBe('Settled in full.');
  });

  it('a pause carries the desk’s reason and says orders in progress continue', () => {
    const d = draftFor('TRADER_PAUSED', { reason: 'Statement check' });
    expect(d.body).toContain('Orders already in progress continue.');
    expect(d.body).toContain('Statement check');
  });
});

/** The switch of the trader's window: being on is what locks the reserve, so it can always be switched off. */
describe('the switch of a trader’s window', () => {
  const short = { ...reserve, balance: '400.000000', shortfall: '100.000000' };
  const paused = home().blocks.map((b) => ({ ...b, status: 'PAUSED' as const }));

  it('is there for a window that can open, and says it is open only when an order can come', () => {
    expect(switchOf(home())).toEqual({ shown: true, on: true, open: true });
    expect(switchOf(home({ available: false }))).toEqual({ shown: true, on: false, open: false });
  });

  it('can be switched off while the reserve is short, no side takes an order, or the details are out of date', () => {
    expect(switchOf(home({ issues: ['RESERVE_SHORT'], reserve: short }))).toEqual({ shown: true, on: true, open: false });
    expect(switchOf(home({ blocks: paused }))).toEqual({ shown: true, on: true, open: false });
    expect(switchOf(home({ issues: ['DESTINATIONS_INACTIVE'] }))).toEqual({ shown: true, on: true, open: false });
  });

  it('is not offered to a window that could not open yet, and stands locked while INRP2P has paused the trader', () => {
    expect(switchOf(home({ available: false, reserve: short }))).toEqual({ shown: false, on: false, open: false });
    expect(switchOf(home({ available: false, blocks: paused }))).toEqual({ shown: false, on: false, open: false });
    expect(switchOf(home({ state: 'PAUSED' }))).toEqual({ shown: true, on: false, open: false });
  });

  it('offers going online only once the reserve and the prices are in: before that INRP2P would refuse it', () => {
    const steps = (over: Partial<TraderHome>) => startStates(startProgress(home({ available: false, ...over })));
    expect(steps({})).toEqual(['done', 'done', 'done', 'now']);
    expect(steps({ reserve: short })).toEqual(['done', 'now', 'done', 'next']);
    expect(steps({ blocks: [] })).toEqual(['done', 'done', 'now', 'next']);
    expect(startStates(startProgress(home()))).toEqual(['done', 'done', 'done', 'done']);
  });
});
