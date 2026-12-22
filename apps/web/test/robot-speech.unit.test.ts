import { describe, expect, it } from 'vitest';
import { accountSpeech, chatRisk, chatRiskSpeech, destinationsSpeech, orderSpeech } from '../src/app/(client)/_robot/speech.ts';

/**
 * Bhai's own words on the trader's stages and on the pages without a slip, held to the rules: a line read at a glance and
 * at most one quieter one after it, every figure one of record, and a guard at each moment money is lost in P2P. What he
 * says at the window is held in `deal-window.unit.test.ts` and `window-words.unit.test.ts`.
 */

const NOW = Date.parse('2026-09-19T09:11:00.000Z');

type Order = Parameters<typeof orderSpeech>[0];
const order = (deal: Partial<Order['deal']> = {}, over: Partial<Order> = {}): Order => ({
  ref: 'TO-260919-0006',
  sells: true,
  usdt: '8000.000000',
  toSend: '8000.000000',
  addressShown: true,
  ...over,
  deal: { step: 'ESCROW', dueBy: '2026-09-19T09:40:00.000Z', receiptLate: false, dispute: null, payWindow: null, escrowReturn: null, ...deal },
});
const buys = (deal: Partial<Order['deal']> = {}): Order => order(deal, { sells: false, toSend: null });

/** A line of dialogue: the line itself read at a glance, then at most one quieter one. */
function wellFormed(lines: readonly string[]) {
  expect(lines.length).toBeGreaterThanOrEqual(1);
  expect(lines.length).toBeLessThanOrEqual(2);
  expect(lines[0]!.length, lines[0]).toBeLessThanOrEqual(48);
  if (lines[1]) expect(lines[1].length, lines[1]).toBeLessThanOrEqual(70);
}

describe('a trader’s order', () => {
  it('watches TRON for the exact amount, once the address is opened', () => {
    expect(orderSpeech(order(), NOW)!.lines).toEqual(['Watching TRON for your 8,000 USDT.', 'No button to press — I see it land.']);
    expect(orderSpeech(order({}, { addressShown: false }), NOW)!.lines[0]).toBe('Open this order’s escrow address.');
  });

  it('tells a buyer not to pay before the escrow is locked, and that it is safe once it is', () => {
    const wait = orderSpeech(buys(), NOW)!;
    expect([wait.tone, wait.lines[0]]).toEqual(['guard', 'Don’t pay yet.']);
    expect(orderSpeech(buys({ step: 'PAY' }), NOW)!.lines).toEqual(['USDT locked. Safe to pay now.', 'From your own account only.']);
  });

  it('sends a seller to its bank app, not a screenshot, when the buyer says they paid', () => {
    const s = orderSpeech(order({ step: 'CONFIRM' }), NOW)!;
    expect(s.tone).toBe('guard');
    expect(s.lines).toEqual(['Check your bank app, not a screenshot.', 'Screenshots and SMS can be faked.']);
  });

  it('says the last five minutes of the trader’s own step, calmly', () => {
    const dueBy = new Date(NOW + 4 * 60_000).toISOString();
    const s = orderSpeech(order({ step: 'CONFIRM', dueBy }), NOW)!;
    expect(s.key).toMatch(/confirm-last$/);
    expect(s.tone).toBe('calm');
    // Not when the time is the other side's.
    expect(orderSpeech(order({ step: 'PAY', dueBy }), NOW)!.key).toMatch(/pay-sell$/);
  });

  it('never decides a dispute, and tells a buyer not to pay into a closed deal', () => {
    expect(orderSpeech(order({ step: 'CONFIRM', dispute: { status: 'OPEN' } }), NOW)!.lines[0]).toMatch(/^INRP2P is checking/);
    expect(orderSpeech(buys({ step: 'CANCELLED', dueBy: null }), NOW)).toMatchObject({ tone: 'guard', lines: ['Deal closed. Don’t pay for it.', 'Paid already? Tell me — I get a person.'] });
    expect(orderSpeech(order({ step: 'CANCELLED', dueBy: null }), NOW)!.tone).toBe('calm');
  });

  it('keeps every line short, in every step, both ways, and in its last minutes', () => {
    for (const step of ['ESCROW', 'PAY', 'CONFIRM', 'RELEASE', 'DONE', 'REFUND', 'CANCELLED'] as const) {
      for (const dueBy of ['2026-09-19T09:40:00.000Z', new Date(NOW + 60_000).toISOString()]) {
        for (const o of [order({ step, dueBy }), buys({ step, dueBy })]) wellFormed(orderSpeech(o, NOW)!.lines);
      }
    }
  });
});

describe('guardian moments in the chat', () => {
  it('sees a deal moving off the platform', () => {
    for (const text of ['call me 98765 43210', '+91 9876543210 pe whatsapp karo', 'my telegram @rahul_trades', 'mail me rahul@gmail.com', 'wa.me/919876543210', 'Message me on Signal']) {
      expect(chatRisk(text), text).toBe('contact');
    }
  });

  it('sees a request to cancel', () => {
    expect(chatRisk('please cancel the order, I will refund')).toBe('cancel');
    expect(chatRisk('bhai cancel kar do')).toBe('cancel');
  });

  it('leaves ordinary messages, UTRs and amounts alone', () => {
    for (const text of ['Paid via IMPS, UTR 610000000002', 'sent ₹8,16,000 just now', 'ok thanks', 'payment done 816000', 'UTR 123456789012']) {
      expect(chatRisk(text), text).toBeNull();
    }
  });

  it('warns about the other side, and about the person’s own draft, differently — in a line each', () => {
    expect(chatRiskSpeech('contact', 'them', 'buyer').lines[0]).toBe('The buyer wants to go off INRP2P.');
    expect(chatRiskSpeech('contact', 'you', 'seller').lines[0]).toBe('Keep it in this chat.');
    expect(chatRiskSpeech('cancel', 'them', 'seller').lines[0]).toBe('The seller wants to cancel.');
    for (const risk of ['contact', 'cancel'] as const) for (const from of ['them', 'you'] as const) wellFormed(chatRiskSpeech(risk, from, 'buyer').lines);
  });
});

describe('the screens without a stage', () => {
  it('says what the client can do with what it added, and what to add next', () => {
    expect(destinationsSpeech({ canSell: true, canBuy: true, isAdmin: true }).action).toEqual({ label: 'Get a price', href: '/exchange' });
    expect(destinationsSpeech({ canSell: true, canBuy: false, isAdmin: true }).lines).toEqual(['You can sell now.', 'Add a TRC20 wallet to buy too.']);
    expect(destinationsSpeech({ canSell: false, canBuy: false, isAdmin: false }).lines[0]).toBe('An administrator of your account adds these.');
    for (const canSell of [true, false]) for (const canBuy of [true, false]) for (const isAdmin of [true, false]) wellFormed(destinationsSpeech({ canSell, canBuy, isAdmin }).lines);
  });

  it('asks for Telegram only where it is offered', () => {
    expect(accountSpeech({ telegram: null })).toBeNull();
    expect(accountSpeech({ telegram: false })!.lines[0]).toBe('Connect Telegram.');
    expect(accountSpeech({ telegram: true })!.lines[0]).toMatch(/on Telegram/);
  });
});
