import { describe, expect, it } from 'vitest';
import type { PortalTrade } from '@inrp2p/portal';
import type { TraderOrderDetail } from '@inrp2p/traders';
import { accountTail, type DealFacts, peerFacts, placeName, tradeFacts } from '../src/app/(client)/_deal/facts.ts';
import {
  bhaiLines, closedNote, endsAt, filedOf, fromSomeoneElse, isMoving, minutesTaken, missedOf, momentOf, paymentOf, returnOf, upiNameOf, utrInFours, whyClosed,
} from '../src/app/(client)/_deal/moment.ts';
import { inWords, printed, tell } from '../src/app/(client)/_deal/print.ts';
import { DEAL_WORDS } from '../src/content/window/deal.ts';
import { LANGS } from '../src/i18n/lang.ts';

/**
 * A deal at the window (DECISIONS D-47): which slip each side is on, read from the server's own record and nothing else.
 *
 * What is guarded here is where money is lost: a buyer is never on the paying slip before the USDT is locked, a seller is
 * never on the slip they tear unless a payment was named, rupees from a stranger's account never lead to a tear, and a
 * closed deal always tells a buyer not to pay into it.
 */

const NOW = '2026-12-22T09:20:00.000Z';
const OPENED = '2026-12-22T09:01:00.000Z';
const LOCKED = '2026-12-22T09:05:00.000Z';
const FILED = '2026-12-22T09:10:00.000Z';
const DUE = '2026-12-22T09:40:00.000Z';
const FINAL = '2026-12-22T10:10:00.000Z';

type Deal = NonNullable<PortalTrade['p2p']>;
const deal = (over: Partial<Deal> = {}): Deal =>
  ({
    step: 'ESCROW', turn: 'SELLER', paused: false, dueBy: DUE, inr: '102550.00', escrowFunded: false, escrowedAt: null, toSend: null, payTo: null, payments: [], escrowReturn: null, dispute: null, unwind: null,
    payWindow: null, receiptLate: false, chat: { you: 'SELLER', messages: [], support: 'NONE', canPost: true }, now: NOW, ...over,
  }) as Deal;

const trade = (direction: 'SELL_USDT' | 'BUY_USDT', p2p: Partial<Deal> | null, over: Partial<PortalTrade> = {}): DealFacts =>
  tradeFacts({
    trade: {
      ref: 'IX-261222-0004', direction, status: 'AWAITING_FIRST_LEG', base: { amount: '1000.000000', currency: 'USDT' }, inr: { amount: '102550.00', currency: 'INR' }, clientRate: '102.550000',
      network: 'TRON', openedAt: OPENED, depositInstructions: { address: 'TXdeposit', amount: '1001.150000', network: 'TRON' }, networkFee: { amount: '1.150000', currency: 'USDT' },
    } as unknown as PortalTrade['trade'],
    settlement: null as unknown as PortalTrade['settlement'],
    stages: [] as unknown as PortalTrade['stages'],
    sendFrom: [], incoming: null, onHold: false, completedAt: null, receipt: false, destination: 'HDFC Bank •••• 8219', fromAccounts: [], p2p: p2p && deal(p2p), ...over,
  });
const sell = (p2p: Partial<Deal> | null, over: Partial<PortalTrade> = {}) => trade('SELL_USDT', p2p, over);
const buy = (p2p: Partial<Deal> | null, over: Partial<PortalTrade> = {}) => trade('BUY_USDT', p2p, over);

const payment = (over: object = {}) => ({ ref: 'SL-1', side: 'CLIENT_TO_EXCHANGE', amount: '102550.00', status: 'PROCESSING', filedAt: FILED, confirmedAt: null, rail: 'IMPS', utr: '610000000002', verdict: null, ...over }) as unknown as Deal['payments'][number];
const seen = { txHash: 'abc', amount: '1001.150000', total: '1001.150000', state: 'DETECTED', detectedAt: LOCKED } as unknown as PortalTrade['incoming'];
const dispute = (over: object = {}) => ({ ref: 'PD-000004', reason: 'NO_CREDIT', status: 'OPEN', openedAt: FILED, decidedAt: null, yourNote: null, buyerAnswered: false, ...over }) as unknown as Deal['dispute'];
const unwind = (reason: string, status = 'SENDING') => ({ reason, status, amount: '1000.000000' }) as unknown as Deal['unwind'];

describe('which slip a deal is on', () => {
  it('selling: send, seen, the buyer pays, check and tear, done', () => {
    expect(momentOf(sell({}))).toBe('send');
    expect(momentOf(sell({}, { incoming: seen }))).toBe('seen');
    expect(momentOf(sell({ step: 'PAY', turn: 'BUYER', escrowFunded: true }))).toBe('pays');
    expect(momentOf(sell({ step: 'CONFIRM', payments: [payment()] }))).toBe('check');
    // Torn: the rupees are the seller's, and what is left is INRP2P's to send.
    expect(momentOf(sell({ step: 'RELEASE', turn: 'INRP2P' }))).toBe('done');
    expect(momentOf(sell({ step: 'DONE', turn: null }))).toBe('done');
  });

  it('buying: wait for the USDT, pay, paid, and the USDT is coming', () => {
    expect(momentOf(buy({}))).toBe('wait');
    expect(momentOf(buy({ step: 'PAY', turn: 'BUYER', escrowFunded: true }))).toBe('pay');
    expect(momentOf(buy({ step: 'CONFIRM', payments: [payment()] }))).toBe('paid');
    expect(momentOf(buy({ step: 'RELEASE', turn: 'INRP2P' }))).toBe('coming');
    expect(momentOf(buy({ step: 'DONE', turn: null }))).toBe('done');
  });

  it('never the paying slip before the USDT is locked, nor the one that is torn before a payment is named', () => {
    for (const step of ['ESCROW', 'RELEASE', 'DONE', 'REFUND', 'CANCELLED'] as const) expect(momentOf(buy({ step })), step).not.toBe('pay');
    for (const step of ['ESCROW', 'PAY', 'RELEASE', 'DONE', 'REFUND', 'CANCELLED'] as const) expect(momentOf(sell({ step })), step).not.toBe('check');
  });

  it('INRP2P looks: a dispute first, then a pause; both end where the deal ends', () => {
    expect(momentOf(sell({ step: 'CONFIRM', dispute: dispute() }))).toBe('review');
    expect(momentOf(buy({ step: 'CONFIRM', dispute: dispute() }, { onHold: true }))).toBe('review');
    expect(momentOf(sell({ step: 'PAY' }, { onHold: true }))).toBe('held');
    expect(momentOf(sell({ step: 'DONE', dispute: dispute({ status: 'PAID' }) }))).toBe('done');
    expect(momentOf(buy({ step: 'CANCELLED', dispute: dispute({ status: 'NOT_PAID' }) }))).toBe('closed');
  });

  it('rupees from a stranger’s account never lead to a tear', () => {
    const f = sell({ step: 'CONFIRM', payments: [payment({ verdict: 'MISMATCH' })] });
    expect(fromSomeoneElse(f)).toBe(true);
    expect(momentOf(f)).toBe('held');
    // A name that is close to the buyer's is a person's check, not a stranger.
    expect(momentOf(sell({ step: 'CONFIRM', payments: [payment({ verdict: 'PARTIAL' })] }))).toBe('check');
  });

  it('an unpaid deal goes back to the seller and closes for the buyer', () => {
    const back = sell({ step: 'REFUND', escrowFunded: true, unwind: unwind('PAY_WINDOW_MISSED') });
    expect(momentOf(back)).toBe('back');
    expect(returnOf(back)).toEqual({ amount: '1000.000000', sent: false, unpaid: false });
    const buyer = buy({ step: 'REFUND', escrowFunded: true, unwind: unwind('PAY_WINDOW_MISSED') });
    expect([momentOf(buyer), returnOf(buyer)]).toEqual(['closed', null]);
  });

  it('a trade from before the two sides paid each other only says how it ended', () => {
    expect(momentOf(sell(null))).toBe('closed');
    expect(isMoving(sell(null))).toBe(false);
    expect(momentOf(sell(null, { trade: { ...tradeOf(), status: 'COMPLETED' } as unknown as PortalTrade['trade'] }))).toBe('done');
  });
});

const tradeOf = () => ({ ref: 'IX-1', direction: 'SELL_USDT', status: 'CANCELLED', base: { amount: '1000.000000', currency: 'USDT' }, inr: { amount: '102550.00', currency: 'INR' }, clientRate: '102.550000', openedAt: OPENED, depositInstructions: null, networkFee: null });

describe('a closed slip', () => {
  const closings: Record<string, Partial<Deal>> = {
    'the seller sent nothing': { step: 'CANCELLED' },
    'the buyer was late': { step: 'CANCELLED', escrowFunded: true, unwind: unwind('PAY_WINDOW_MISSED', 'SENT') },
    'the rupees never came': { step: 'CANCELLED', escrowFunded: true, dispute: dispute({ status: 'NOT_PAID' }), unwind: unwind('NOT_PAID', 'SENT') },
    'it closed another way': { step: 'CANCELLED', escrowFunded: true },
  };

  it('says why, as far as its record knows', () => {
    expect(Object.values(closings).map((over) => whyClosed(buy(over)))).toEqual(['notLocked', 'late', 'unpaid', 'other']);
    expect(whyClosed(sell({ step: 'CANCELLED' }))).toBe('notSent');
  });

  it.each(LANGS)('always tells a buyer not to pay into it (%s)', (lang) => {
    const never = { en: /Don’t pay/, hi: /मत भेजें/, hg: /mat bhejein/i }[lang];
    for (const [how, over] of Object.entries(closings)) expect(DEAL_WORDS[lang].closed[closedNote(buy(over))], how).toMatch(never);
  });
});

describe('the time printed on a slip', () => {
  it('is the step’s own, then the last one the buyer has, and nothing once a payment was named', () => {
    const f = (over: Partial<Deal>) => ({ sell: sell(over), buy: buy(over) });
    expect(endsAt(f({}).sell, 'send')).toBe(Date.parse(DUE));
    const pay = f({ step: 'PAY', payWindow: { method: 'UPI', final: false, finalUntil: FINAL } as unknown as Deal['payWindow'] });
    expect([endsAt(pay.sell, 'pays'), endsAt(pay.buy, 'pay')]).toEqual([Date.parse(DUE), Date.parse(DUE)]);
    const last = f({ step: 'PAY', payWindow: { method: 'UPI', final: true, finalUntil: FINAL } as unknown as Deal['payWindow'] });
    expect([endsAt(last.sell, 'pays'), endsAt(last.buy, 'pay')]).toEqual([Date.parse(FINAL), Date.parse(FINAL)]);
    expect(endsAt(f({ step: 'PAY', dueBy: null }).buy, 'pay')).toBeNull();
    expect(endsAt(f({ step: 'CONFIRM', dispute: dispute() }).sell, 'review')).toBeNull();
  });

  it('is whole minutes from the opening to the end of this person’s part', () => {
    const paid = payment({ status: 'COMPLETED', confirmedAt: '2026-12-22T09:14:00.000Z' });
    const completedAt = '2026-12-22T09:16:20.000Z';
    expect(minutesTaken(sell({ step: 'DONE', payments: [paid] }, { completedAt }))).toBe(13);
    expect(minutesTaken(buy({ step: 'DONE', payments: [paid] }, { completedAt }))).toBe(15);
    expect(minutesTaken(sell({ step: 'PAY' }))).toBeNull();
  });
});

describe('the payment on a slip', () => {
  it('is the one being looked for, then the one that counted; a missed one is said until there is another', () => {
    const missed = payment({ ref: 'SL-0', status: 'FAILED' });
    expect(filedOf(sell({ step: 'CONFIRM', payments: [missed, payment()] }))?.ref).toBe('SL-1');
    expect(paymentOf(sell({ step: 'DONE', payments: [missed, payment({ status: 'COMPLETED' })] }))?.ref).toBe('SL-1');
    expect(missedOf(buy({ step: 'PAY', payments: [missed] }))?.ref).toBe('SL-0');
    expect(missedOf(buy({ step: 'CONFIRM', payments: [missed, payment()] }))).toBeNull();
  });

  it('by UPI is said with the name the buyer’s app had to show; the server takes no UPI payment without it (ADR 0030)', () => {
    const payTo = { holderName: 'RAHUL VERMA', upiId: 'rahul@okhdfc', upiName: 'RAHUL V' } as unknown as Deal['payTo'];
    const f = buy({ step: 'PAY', turn: 'BUYER', escrowFunded: true, payTo });
    expect(upiNameOf(f, 'UPI')).toBe('RAHUL V');
    expect(upiNameOf(f, 'IMPS')).toBeNull();
    expect(upiNameOf(buy({ step: 'PAY', payTo: { holderName: 'RAHUL VERMA', upiId: 'rahul@okhdfc', upiName: null } as unknown as Deal['payTo'] }), 'UPI')).toBe('RAHUL VERMA');
    expect(upiNameOf(buy({ step: 'PAY', payTo: { holderName: 'RAHUL VERMA', upiId: null, upiName: null } as unknown as Deal['payTo'] }), 'UPI')).toBeNull();
    expect(upiNameOf(buy({ step: 'PAY' }), 'UPI')).toBeNull();
    // A pause changes nothing about it: who has paid still says so, with the same name.
    expect(upiNameOf(buy({ step: 'PAY', turn: 'BUYER', escrowFunded: true, payTo }, { onHold: true }), 'UPI')).toBe('RAHUL V');
  });
  it('prints a UTR in fours, and anything that is not twelve digits as it is', () => {
    expect(utrInFours('610000000002')).toBe('6100 0000 0002');
    expect(utrInFours('HDFCR52026122200001')).toBe('HDFCR52026122200001');
  });
});

describe('what Bhai says in the chat', () => {
  const x = DEAL_WORDS.en.bhai;
  const keys = (f: DealFacts) => bhaiLines(f, momentOf(f), x).map((l) => l.key);

  it('each step as it happened, and never a thing the person already did', () => {
    expect(keys(sell({}))).toEqual(['send']);
    expect(keys(sell({}, { incoming: seen }))).toEqual([]);
    expect(keys(sell({ step: 'PAY', escrowedAt: LOCKED }))).toEqual(['locked']);
    expect(keys(sell({ step: 'CONFIRM', escrowedAt: LOCKED, payments: [payment()] }))).toEqual(['locked', 'filed:SL-1']);
    expect(keys(buy({}))).toEqual(['wait']);
    expect(keys(buy({ step: 'PAY', escrowedAt: LOCKED }))).toEqual(['locked']);
  });

  it('in the order of their times', () => {
    const f = sell({ step: 'DONE', escrowedAt: LOCKED, payments: [payment({ status: 'COMPLETED', confirmedAt: '2026-12-22T09:14:00.000Z' })] }, { completedAt: '2026-12-22T09:16:20.000Z' });
    const at = bhaiLines(f, 'done', x).map((l) => Date.parse(l.at!));
    expect(at).toEqual([...at].sort((a, b) => a - b));
    expect(at).toHaveLength(3);
  });
});

describe('the two people of one deal', () => {
  const order = (over: object, side: 'SELL_USDT' | 'BUY_USDT', p2p: Partial<Deal> | null, detail: object = {}) =>
    ({
      order: { ref: 'TO-261222-0008', side, usdt: '1000.000000', inr: '102550.00', rate: '102.550000', stage: 'YOUR_TURN', status: 'IN_PROGRESS', offeredAt: OPENED, startedAt: OPENED, completedAt: null, ...over },
      p2p: p2p && deal(p2p), youReceiveAt: 'TRC20 · TQn9…bLSE', sendTo: 'TXdeposit', youOwe: '1000.000000', yourPayments: [], inrp2pPayments: [], payFrom: [], personal: false, now: NOW, ...detail,
    }) as unknown as TraderOrderDetail;
  const peer = (over: Partial<Deal>, side: 'SELL_USDT' | 'BUY_USDT') => peerFacts(order({}, side, over))!;

  it('see the same step from their own sides', () => {
    for (const [over, seller, buyer] of [
      [{}, 'send', 'wait'],
      [{ step: 'PAY', escrowFunded: true }, 'pays', 'pay'],
      [{ step: 'CONFIRM', payments: [payment()] }, 'check', 'paid'],
      [{ step: 'RELEASE' }, 'done', 'coming'],
    ] as const) {
      const p = over as unknown as Partial<Deal>;
      expect([momentOf(sell(p)), momentOf(peer(p, 'BUY_USDT'))]).toEqual([seller, buyer]);
      expect([momentOf(peer(p, 'SELL_USDT')), momentOf(buy(p))]).toEqual([seller, buyer]);
    }
  });

  it('are nobody’s deal until it opens: an order offered or held is still an order', () => {
    expect(peerFacts({ order: {}, p2p: null } as unknown as TraderOrderDetail)).toBeNull();
    for (const status of ['OFFERED', 'ACCEPTED']) expect(peerFacts(order({ status }, 'BUY_USDT', {}))).toBeNull();
  });

  it('a trader works it from its list, a client that met it from the passbook', () => {
    expect(peerFacts(order({}, 'BUY_USDT', {}), '/desk/deals')).toMatchObject({ kind: 'order', list: '/desk/deals', side: 'buy' });
    expect(peerFacts(order({}, 'SELL_USDT', {}, { personal: true }))).toMatchObject({ kind: 'peer', list: null, side: 'sell' });
  });

  it('one finished before rupees went straight between the sides still says how it ended', () => {
    const f = peerFacts(order({ status: 'COMPLETED', completedAt: FINAL }, 'BUY_USDT', null))!;
    expect([momentOf(f), f.inr, f.deal.chat.canPost]).toEqual(['done', '102550.00', false]);
    expect(peerFacts(order({ status: 'CANCELLED' }, 'BUY_USDT', null))).toBeNull();
  });

  it('a buyer is shown the transaction their USDT came in, and a seller never one of somebody else', () => {
    const paid = [{ currency: 'USDT', status: 'FAILED', reference: 'bad' }, { currency: 'USDT', status: 'CONFIRMED', reference: 'abc123' }, { currency: 'INR', status: 'CONFIRMED', reference: '610000000002' }];
    expect(peerFacts(order({}, 'BUY_USDT', { step: 'DONE' }, { inrp2pPayments: paid }))!.got).toBe('abc123');
    expect(peerFacts(order({}, 'SELL_USDT', { step: 'DONE' }, { inrp2pPayments: paid }))!.got).toBeNull();
  });

  it('a part of the USDT: the slip stays with the address and asks for exactly the rest, on nobody’s clock', () => {
    const sent = (amount: string, status = 'CONFIRMED') => ({ currency: 'USDT', amount, status, reference: `tx${amount}`, at: LOCKED });
    const part = peerFacts(order({}, 'SELL_USDT', { toSend: '400.000000', dueBy: null }, { yourPayments: [sent('600.000000')] }))!;
    expect(part).toMatchObject({ sent: { amount: '600.000000' }, send: { address: 'TXdeposit', amount: '1000.000000', left: '400.000000' }, held: false });
    expect([momentOf(part), endsAt(part, 'send')]).toEqual(['send', null]);
    // Both parts are on TRON and one of them is still being confirmed: nothing is left to send, and all of it is said.
    const all = peerFacts(order({}, 'SELL_USDT', { turn: null, dueBy: null }, { yourPayments: [sent('600.000000'), sent('400.000000', 'CHECKING')] }))!;
    expect(all).toMatchObject({ send: { left: null }, sent: { txHash: 'tx400.000000', amount: '1000.000000', final: false } });
    expect(momentOf(all)).toBe('seen');
    // The same for a client INRP2P asked for the rest: the first part of it is not the last word on the slip.
    const asked = sell({ toSend: '1.150000', dueBy: null }, { incoming: { ...seen!, amount: '1000.000000', total: '1000.000000', state: 'CONFIRMED' } });
    expect(asked).toMatchObject({ sent: { amount: '1000.000000' }, send: { amount: '1001.150000', left: '1.150000' } });
    expect(momentOf(asked)).toBe('send');
    // One that failed on the chain is not there at all.
    const none = peerFacts(order({}, 'SELL_USDT', {}, { yourPayments: [sent('600.000000', 'FAILED')] }))!;
    expect([none.sent, momentOf(none)]).toEqual([null, 'send']);
  });

  it('USDT that is not counted is said beside the seller’s own step, and never stops the deal', () => {
    for (const [step, moment] of [['ESCROW', 'send'], ['PAY', 'pays'], ['CONFIRM', 'check']] as const) {
      const f = peerFacts(order({}, 'SELL_USDT', { step, payments: step === 'CONFIRM' ? [payment()] : [] }, { uncounted: '25.000000' }))!;
      expect([momentOf(f), f.apart]).toEqual([moment, '25.000000']);
    }
    expect(peerFacts(order({}, 'BUY_USDT', {}, { uncounted: null }))!.apart).toBeNull();
  });

  it('a pause is the same for both sides, and nothing runs out in it', () => {
    for (const step of ['ESCROW', 'PAY', 'CONFIRM'] as const) {
      const p: Partial<Deal> = { step, turn: 'INRP2P', paused: true, dueBy: null };
      const both = [peer(p, 'SELL_USDT'), peer(p, 'BUY_USDT'), sell(p, { onHold: true }), buy(p, { onHold: true })];
      expect(both.map(momentOf)).toEqual(['held', 'held', 'held', 'held']);
      expect(both.map((f) => endsAt(f, 'held'))).toEqual([null, null, null, null]);
    }
  });

  it('a trader names what it paid from only when there is something to choose', () => {
    const bank = { id: 'b1', kind: 'BANK', label: 'HDFC Bank ••••8219', holderName: 'A' };
    expect(peerFacts(order({}, 'BUY_USDT', {}, { payFrom: [bank] }))).toMatchObject({ payFrom: null, payFromFirst: 'b1' });
    expect(peerFacts(order({}, 'BUY_USDT', {}, { payFrom: [bank, { ...bank, id: 'u1', kind: 'UPI' }] }))!.payFrom).toHaveLength(2);
  });
});

describe('what is printed', () => {
  it('rupees in lakhs, USDT in thousands, the rate to the paisa, the place by its name', () => {
    const f = sell({});
    expect(printed(f)).toEqual({ usdt: '1,000', inr: '₹1,02,550', rate: '102.55', to: 'HDFC Bank ••8219' });
    expect(tell(f, '{usdt} USDT, {inr}')).toBe('1,000 USDT, ₹1,02,550');
    expect([accountTail(f.to), accountTail(placeName('TRC20 · TQn9…bLSE'))]).toEqual(['8219', null]);
  });

  it('and the amount in words, so a slipped digit is heard', () => {
    expect(inWords('102550.00', 'en')).toMatch(/^Rupees one lakh two thousand five hundred (and )?fifty only$/i);
    expect(inWords('102550.00', 'hi')).toMatch(/लाख/);
  });
});
