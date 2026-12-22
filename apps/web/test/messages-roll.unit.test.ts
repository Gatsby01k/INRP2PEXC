import { describe, expect, it } from 'vitest';
import type { ClientNotification, NotificationFacts } from '@inrp2p/notifications';
import { draftFor } from '@inrp2p/notifications';
import { printed } from '../src/app/(client)/notifications/printed.ts';
import { MESSAGE_NOTES, MESSAGE_TITLES } from '../src/content/window/message-titles.ts';
import { LANGS } from '../src/i18n/lang.ts';

type Kind = ClientNotification['kind'];

const at = new Date('2026-09-19T08:30:00.000Z');
const deal: NotificationFacts = { quoteRef: 'QT-260919-0011', tradeRef: 'IX-260919-0002', orderRef: 'IX-260919-0002', requestRef: 'RQ-260919-0003', inr: '816000.00', base: '8000.000000', paid: '816000.00', of: '816000.00', rate: '102.00' };
const peer = { role: 'MAKER', direction: 'SELL_USDT', rate: '102.35', base: '2500.000000', inr: '255875.00', network: '1.5' } as const;
const sides = ['SELL_USDT', 'BUY_USDT'] as const;

/** Every kind of message with each set of facts that changes its title. */
const CASES: readonly (readonly [Kind, NotificationFacts])[] = [
  ['QUOTE_SENT', { ...deal, direction: 'SELL_USDT' }],
  ['WAITING_PRICE_READY', { ...deal, direction: 'SELL_USDT', expiresAt: at }],
  ['WAITING_ENDED', { ...deal, waiting: { amount: '5000.000000', currency: 'USDT' } }],
  ['WAITING_RESUMED', { expiresAt: at }],
  ['REQUEST_CONTINUES', { direction: 'SELL_USDT', rest: { amount: '1500.000000', currency: 'USDT' }, expiresAt: at }],
  ['QUOTE_EXPIRED', deal],
  ['REQUEST_DECLINED', { reason: 'The amount is over today’s limit.' }],
  ['TRADE_OPENED', { ...deal, direction: 'SELL_USDT' }],
  ['TRADE_OPENED', { ...deal, direction: 'BUY_USDT' }],
  ['PAYOUT_CONFIRMED', deal],
  ['TRADE_COMPLETED', deal],
  ['TRADE_CANCELLED', { ...deal, reason: 'The buyer asked for it.' }],
  ['PAYMENT_RETURNED', deal],
  ['DESTINATION_ADDED', { label: 'HDFC Bank ••4570' }],
  ['DESTINATION_ADDED', { label: 'UPI ID rahul@okhdfcbank' }],
  ['DESTINATION_ADDED', {}],
  ['DESTINATION_ARCHIVED', { label: 'HDFC Bank ••4570' }],
  ['DESTINATION_ARCHIVED', { label: 'UPI ID rahul@okhdfcbank' }],
  ['DESTINATION_PAUSED', { ...deal, label: 'UPI ID rahul@okhdfcbank' }],
  ['DESTINATION_REJECTED', { label: 'UPI ID rahul@okhdfcbank', reason: 'Another name.' }],
  ['TRADE_DESTINATION_CHANGED', { ...deal, label: 'HDFC Bank ••4570' }],
  ...(['JOINED', 'ROLE_CHANGED', 'REMOVED'] as const).map((teamChange) => ['TEAM_CHANGED', { teamChange, teamRole: 'OPERATOR' }] as const),
  ...(['CLIENT', 'TRADER'] as const).flatMap((audience) =>
    [true, false].flatMap((payee) => [
      ['P2P_DISPUTE_OPENED', { ...deal, p2p: { audience, payee } }] as const,
      ['P2P_DISPUTE_DECIDED', { ...deal, p2p: { audience, payee, decision: 'PAID' } }] as const,
      ['P2P_DISPUTE_DECIDED', { ...deal, p2p: { audience, payee, decision: 'NOT_PAID' } }] as const,
      ['P2P_REFUND', { ...deal, p2p: { audience, payee } }] as const,
      ['P2P_PAY_FINAL', { ...deal, p2p: { audience, payee, until: at } }] as const,
      ['P2P_RECEIPT_LATE', { ...deal, p2p: { audience, payee, rail: 'IMPS' } }] as const,
      ['P2P_PAY_NOW', { ...deal, p2p: { audience, payee, until: at } }] as const,
      ['P2P_PAYMENT_SENT', { ...deal, p2p: { audience, payee, rail: 'IMPS' } }] as const,
      ...(['BUYER', 'SELLER', 'INRP2P'] as const).map((from) => ['DEAL_MESSAGE', { ...deal, p2p: { audience, payee, from } }] as const),
    ]),
  ),
  ['TRADER_APPROVED', {}],
  ['TRADER_REJECTED', { reason: 'The bank account is in another name.' }],
  ['TRADER_PAUSED', { reason: 'Reserve below the level.' }],
  ['TRADER_RESUMED', {}],
  ['TRADER_RESERVE_ISSUE', { reason: 'The transfer came from another wallet.' }],
  ...sides.flatMap((side) =>
    [deal, { ...deal, orderRef: undefined }].flatMap((facts) => [
      ['TRADER_ORDER_NEW', { ...facts, side }] as const,
      ['TRADER_ORDER_ACCEPTED', { ...facts, side }] as const,
      ['TRADER_ORDER_ACCEPTED', { ...facts, side, escrow: { minutes: 30 } }] as const,
      ['TRADER_ACTION_REQUIRED', { ...facts, side }] as const,
      ['TRADER_PAYMENT_CONFIRMED', { ...facts, side }] as const,
      ['TRADER_PAYMENT_CONFIRMED', { ...facts, side, escrow: { minutes: 30 } }] as const,
      ['TRADER_ORDER_COMPLETED', { ...facts, side }] as const,
      ['TRADER_ORDER_CLOSED', { ...facts, side }] as const,
    ]),
  ).map(([kind, facts]) => [kind, JSON.parse(JSON.stringify(facts)) as NotificationFacts] as const),
  ...sides.flatMap((side) => [
    ['TRADER_SIDE_EMPTY', { side, sideEmpty: { currency: 'INR', left: '1200.00' } }] as const,
    ['TRADER_CLIENTS_WAITING', { side, waiting: { amount: '5000.000000', currency: 'USDT', clients: 3 } }] as const,
    ['TRADER_PRICE_REQUEST', { side, priceAsk: { ref: 'RQ-260919-0003', amount: '5000.000000', currency: 'USDT', closesAt: at } }] as const,
  ]),
  ...(['SUSPENDED', 'RESUMED', 'PAGE_HIDDEN', 'PAGE_SHOWN', 'RENAMED'] as const).map((deskAction) => ['DESK_NOTICE', { deskAction, reason: 'The name is taken.' }] as const),
  ...(['PROPOSED', 'CANCELLED', 'APPLIED'] as const).flatMap((action) =>
    (['BANK', 'WALLET', 'BOTH'] as const).map((what) => ['TRADER_SETTLEMENT_CHANGE', { settlementChange: { action, what, effectiveAt: at } }] as const),
  ),
  ...sides.flatMap((direction) => [
    ['PEER_MATCH_OFFERED', { peer: { ...peer, direction, until: at } }] as const,
    ['PEER_MATCH_OFFERED', { peer: { ...peer, direction, until: at, halfway: true } }] as const,
    ['PEER_MATCH_WAITING', { peer: { ...peer, direction, until: at } }] as const,
    ['PEER_MATCH_WAITING', { peer: { ...peer, direction, until: at, halfway: true } }] as const,
    ['PEER_DEAL_STARTED', { peer: { ...peer, direction, orderRef: 'IX-260919-0002' } }] as const,
    ['PEER_DEAL_STARTED', { peer: { ...peer, direction, orderRef: 'IX-260919-0002', bazaar: true } }] as const,
    ['PEER_NEARBY', { peer: { ...peer, direction, near: 'READY' } }] as const,
    ['PEER_NEARBY', { peer: { ...peer, direction, near: 'NEAR', middle: '102.60' } }] as const,
    ['PEER_NEARBY', { peer: { ...peer, direction, near: 'NEAR' } }] as const,
    ...['MAKER_SILENT', 'MAKER_DECLINED', 'MAKER_WITHDREW', 'TAKER_WITHDREW', 'OTHER'].flatMap((reason) =>
      (['MAKER', 'TAKER'] as const).flatMap((role) => [true, false].map((halfway) => ['PEER_MATCH_ENDED', { peer: { ...peer, direction, role, reason, halfway } }] as const)),
    ),
    ['BAZAAR_INVITE', { bazaar: { at, direction, others: 1, usdt: '2,500' } }] as const,
    ['BAZAAR_INVITE', { bazaar: { at, direction, others: 4, usdt: '12,500' } }] as const,
    ['BAZAAR_SOON', { ...deal, bazaar: { at, direction, amount: { value: '2500.000000', currency: 'USDT' }, bound: '101.00' } }] as const,
    ['BAZAAR_CARRIED', { ...deal, bazaar: { at, direction, until: at } }] as const,
  ]),
];

const message = (kind: Kind, facts: NotificationFacts): ClientNotification => {
  const d = draftFor(kind, facts);
  return { id: 'm', kind, title: d.title, body: d.body, subjectRef: d.subjectRef, href: d.href, createdAt: at.toISOString(), read: false };
};

describe('the roll of messages', () => {
  it.each(['hi', 'hg'] as const)('has a title for every message the product writes: %s', (lang) => {
    const unsaid = new Set<string>();
    for (const [kind, facts] of CASES) {
      const m = message(kind, facts);
      const line = printed(m, lang);
      if (line.title === m.title || line.title === printed(m, 'en').title) unsaid.add(`${kind}: ${m.title}`);
      expect(line.title, `${kind}: ${m.title}`).not.toMatch(/\{\w+\}/);
      expect(line.note ?? '', `${kind}: ${m.title}`).not.toMatch(/\{\w+\}/);
    }
    expect([...unsaid]).toEqual([]);
  });

  it('keeps no title nobody writes any more', () => {
    const written = new Set(CASES.map(([kind, facts]) => printed(message(kind, facts), 'en').title));
    const known = new Set(CASES.flatMap(([kind, facts]) => [printed(message(kind, facts), 'hi').title]));
    for (const line of Object.values(MESSAGE_TITLES.hi)) if (!/\{/.test(line)) expect(known, line).toContain(line);
    for (const title of Object.keys(MESSAGE_NOTES.en)) expect(written, title).toContain(title);
  });

  it('says the same in every language', () => {
    expect(Object.keys(MESSAGE_TITLES.hg)).toEqual(Object.keys(MESSAGE_TITLES.hi));
    for (const lang of LANGS) expect(Object.keys(MESSAGE_NOTES[lang]), lang).toEqual(Object.keys(MESSAGE_NOTES.en));
    const slots = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();
    for (const lang of ['hi', 'hg'] as const) {
      for (const [title, line] of Object.entries(MESSAGE_TITLES[lang])) for (const slot of slots(line)) expect(slots(title), `${lang}: ${line}`).toContain(slot);
    }
  });

  it('prints the sum a message is about once, and never a rate or a limit for one', () => {
    const of = (kind: Kind, facts: NotificationFacts) => printed(message(kind, facts), 'en');
    expect(of('QUOTE_SENT', { ...deal, direction: 'SELL_USDT' })).toMatchObject({ title: 'Your quote is ready', figure: '₹8,16,000', ref: 'QT-260919-0011', note: null });
    expect(of('TRADE_OPENED', { ...deal, direction: 'SELL_USDT' }).figure).toBe('8,000 USDT');
    expect(of('TRADER_ORDER_NEW', { ...deal, side: 'SELL_USDT' }).figure).toBe('8,000 USDT');
    // The title already names the USDT to lock.
    expect(of('TRADER_ORDER_ACCEPTED', { ...deal, side: 'SELL_USDT', escrow: { minutes: 30 } }).figure).toBeNull();
    expect(of('DESTINATION_ADDED', { label: 'UPI ID rahul@okhdfcbank', upiConfirmed: false }).figure).toBeNull();
    expect(of('PEER_NEARBY', { peer: { ...peer, near: 'READY' } }).figure).toBeNull();
  });

  it('prints under the title what it leaves out: which account, by what, why, and what became of the money', () => {
    const note = (kind: Kind, facts: NotificationFacts, lang: 'en' | 'hi' = 'en') => printed(message(kind, facts), lang).note;
    expect(note('DESTINATION_ADDED', { label: 'HDFC Bank ••4570' })).toBe('HDFC Bank ••4570');
    expect(note('DESTINATION_ADDED', { label: 'HDFC Bank ••4570' }, 'hi')).toBe('HDFC Bank ••4570');
    expect(note('DESTINATION_ADDED', {})).toBeNull();
    expect(note('P2P_PAYMENT_SENT', { ...deal, p2p: { audience: 'CLIENT', payee: true, rail: 'IMPS' } }, 'hi')).toBe('IMPS');
    expect(note('TRADE_CANCELLED', { ...deal, reason: 'The buyer asked for it.' })).toBe('The buyer asked for it');
    expect(note('P2P_REFUND', { ...deal, p2p: { audience: 'CLIENT', payee: true } }, 'hi')).toBe('सौदा रद्द है, और आपके USDT आपके वॉलेट में लौट रहे हैं।');
    // Anything else is told in its own first sentence, without the number printed beside it.
    expect(note('TEAM_CHANGED', { teamChange: 'JOINED', teamRole: 'OPERATOR' })).toBe('A person accepted an invitation and can now act for your account as an operator.');
  });

  it('says a stored hour the way the page says hours', () => {
    const soon = message('BAZAAR_CARRIED', { bazaar: { at: new Date('2026-09-19T16:30:00.000Z'), direction: 'SELL_USDT' } });
    expect(soon.title).toBe('Your seat is kept for 22:00 IST');
    expect(printed(soon, 'en').title).toBe('Your seat is kept for 10 pm');
    expect(printed(soon, 'hi').title).toBe('रात 10 बजे के लिए आपकी जगह रखी है');
    expect(printed(soon, 'hg').title).toBe('10 pm baje ke liye aapki jagah rakhi hai');
  });

  it('leaves the number to the serial printed under the title', () => {
    expect(printed(message('TRADER_ORDER_NEW', { ...deal, side: 'SELL_USDT' }), 'en')).toMatchObject({ title: 'New order', ref: 'IX-260919-0002' });
    expect(printed(message('TRADER_PAYMENT_CONFIRMED', { ...deal, side: 'BUY_USDT' }), 'en').title).toBe('Payment received');
  });

  it('leaves a title nobody has said in Hindi yet as it was stored', () => {
    expect(printed({ ...message('TRADE_COMPLETED', deal), title: 'Something new' }, 'hi').title).toBe('Something new');
  });
});
