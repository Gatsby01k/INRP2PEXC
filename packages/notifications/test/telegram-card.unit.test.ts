import { describe, expect, it } from 'vitest';
import { CARD_BODY_MAX, type OrderFacts, type TelegramCard, decodeCard, encodeCard, escapeHtml, inboxCard, orderAlertCard, plainOfCard, productLink, renderCard } from '../src/index.ts';

/** ADR 0042: every message the bot sends is a card — the news, the ticket, what to do, buttons that say what they do. */
describe('a Telegram card', () => {
  const card: TelegramCard = {
    tone: 'MOVE',
    headline: 'Your move · pay ₹1,00,900 to Rahul OTC',
    facts: ['Rahul OTC sells you 1,000 USDT', '₹1,00,900 at ₹100.90'],
    ref: 'TO-261202-0042',
    text: 'Their 1,000 USDT is locked in escrow.',
    note: '+1 more buyer waiting',
    buttons: [[{ text: 'Pay now', url: 'https://app.inrp2p.com/desk/deals/TO-261202-0042' }, { text: '🔕 Not today', data: 'demand:rest' }]],
  };

  it('puts the news first in bold after its mark, the ticket set apart with a copyable reference, then what to do', () => {
    const { html, buttons } = renderCard(card);
    expect(html).toBe([
      '🟠 <b>Your move · pay ₹1,00,900 to Rahul OTC</b>',
      '<blockquote>Rahul OTC sells you 1,000 USDT\n₹1,00,900 at ₹100.90\n<code>TO-261202-0042</code></blockquote>',
      'Their 1,000 USDT is locked in escrow.',
      '<i>+1 more buyer waiting</i>',
    ].join('\n'));
    expect(buttons).toEqual(card.buttons);
    expect(plainOfCard(card)).toBe('🟠 Your move · pay ₹1,00,900 to Rahul OTC\nRahul OTC sells you 1,000 USDT\n₹1,00,900 at ₹100.90\nTO-261202-0042\nTheir 1,000 USDT is locked in escrow.\n+1 more buyer waiting');
  });

  it('escapes everything a person could have typed: a name can never format, link or break a message', () => {
    const hostile = '<b>Boss</b> & <a href="https://evil.example">co</a>';
    const { html } = renderCard({ tone: 'CHAT', headline: `${hostile} wrote to you`, facts: [hostile], ref: '<code>', text: hostile, note: hostile });
    expect(html).not.toMatch(/<a |<b>Boss/);
    expect(html).toContain('&lt;b&gt;Boss&lt;/b&gt; &amp; &lt;a href="https://evil.example"&gt;co&lt;/a&gt;');
    // The only tags are the card's own.
    expect(html.match(/<\/?[a-z]+[^>]*>/g)!.every((t) => /^<\/?(b|i|code|blockquote)>$/.test(t))).toBe(true);
    expect(escapeHtml('a < b > c & d')).toBe('a &lt; b &gt; c &amp; d');
  });

  it('keeps only buttons Telegram takes: https links, presses of at most 64 bytes, three to a row', () => {
    const { buttons } = renderCard({
      tone: 'INFO',
      headline: 'x',
      buttons: [
        [{ text: 'insecure', url: 'http://app.inrp2p.com' }, { text: 'script', url: 'javascript:alert(1)' }, { text: 'ok', url: 'https://app.inrp2p.com/x' }],
        [{ text: 'too long', data: 'x'.repeat(65) }, { text: 'odd', data: 'rate refresh' }, { text: 'press', data: 'rate:refresh' }],
        [],
      ],
    });
    expect(buttons).toEqual([[{ text: 'ok', url: 'https://app.inrp2p.com/x' }], [{ text: 'press', data: 'rate:refresh' }]]);
    expect(productLink('https://app.inrp2p.com', '/traders')).toBe('https://app.inrp2p.com/traders');
    expect(productLink('http://localhost:3000', '/traders')).toBeNull();
    expect(productLink(undefined, '/traders')).toBeNull();
  });

  it('is kept for its delivery within the column’s 1000 characters and read back the same', () => {
    expect(decodeCard(encodeCard(card))).toEqual(card);
    const long = encodeCard({ ...card, text: 'word '.repeat(400), note: 'n'.repeat(140) });
    expect(long.length).toBeLessThanOrEqual(CARD_BODY_MAX);
    const back = decodeCard(long);
    expect(back.headline).toBe(card.headline);
    expect(back.buttons).toEqual(card.buttons);
    expect(back.text!.endsWith('…')).toBe(true);
  });

  it('reads a delivery queued before cards as the plain words it was, with its one link', () => {
    expect(decodeCard('A client is waiting for your price\n\nSomeone wants to buy USDT.', 'https://app.inrp2p.com/traders')).toEqual({
      tone: 'PLAIN', headline: 'A client is waiting for your price', text: 'Someone wants to buy USDT.', buttons: [[{ text: 'Open INRP2P', url: 'https://app.inrp2p.com/traders' }]],
    });
    expect(decodeCard('{"v":2,"t":"NOPE"}').tone).toBe('PLAIN');
  });
});

describe('alerts as cards', () => {
  const order: OrderFacts = { orderId: 'o', ref: 'TO-261110-0007', traderClientId: 'c', side: 'SELL_USDT', traderBaseMinor: 700_000_000n, inrMinor: 7_455_000n, rateMicro: 105_200_000n, p2p: true, desk: null };
  const desk: OrderFacts = { ...order, side: 'BUY_USDT', desk: { clientName: 'Rahul OTC', direction: 'SELL_USDT', clientBaseMinor: 700_000_000n, clientRateMicro: 106_500_000n } };
  const link = 'https://app.inrp2p.com/traders/orders/TO-261110-0007';

  it('say the move and its number first, and the button says what it does', () => {
    expect(orderAlertCard(order, 'STARTED', {}, link)).toEqual({
      tone: 'MOVE', headline: 'Your move · lock 700 USDT', facts: ['You sell 700 USDT', '₹74,550 at ₹105.20'], ref: 'TO-261110-0007',
      text: 'Send it to the order’s escrow address. The buyer pays once it is locked.', buttons: [[{ text: 'Lock the USDT', url: link }]],
    });
    expect(orderAlertCard(desk, 'YOUR_MOVE', {}, link)).toMatchObject({ tone: 'MOVE', headline: 'Your move · pay ₹74,550 to Rahul OTC', facts: ['Rahul OTC sells you 700 USDT', '₹74,550 at ₹106.50'], buttons: [[{ text: 'Pay now' }]] });
    expect(orderAlertCard(order, 'COMPLETED', {}, link)).toMatchObject({ tone: 'DONE', headline: 'Order done · sold 700 USDT' });
    expect(orderAlertCard(order, 'DISPUTE', {}, null)).toMatchObject({ tone: 'ALERT', buttons: [[]] });
  });

  it('name the step a deadline is for, with the minutes left', () => {
    expect(orderAlertCard(order, 'DEADLINE', { minutesLeft: 4, step: 'ESCROW' })!.headline).toBe('4 min left · lock 700 USDT');
    expect(orderAlertCard({ ...order, side: 'BUY_USDT' }, 'DEADLINE', { minutesLeft: 7, step: 'PAY' })!.headline).toBe('7 min left · pay ₹74,550');
    expect(orderAlertCard(order, 'DEADLINE', { minutesLeft: 2, step: 'CONFIRM' })!.headline).toBe('2 min left · confirm the buyer’s ₹74,550');
    expect(orderAlertCard(desk, 'DEADLINE', { minutesLeft: 9, step: 'PAY' })!.headline).toBe('9 min left · pay ₹74,550 to Rahul OTC');
    for (const m of ['NEW_OFFER', 'STARTED', 'YOUR_MOVE', 'CLIENT_PAID', 'COMPLETED', 'CANCELLED', 'DEADLINE', 'DISPUTE', 'DECIDED_PAID', 'DECIDED_NOT_PAID', 'TIME_RAN_OUT', 'MESSAGE', 'SUPPORT_WROTE', 'FINAL_CALL', 'RECEIPT_LATE'] as const) {
      for (const f of [order, desk, { ...order, side: 'BUY_USDT' as const }]) {
        const c = orderAlertCard(f, m, {}, link);
        if (!c) continue;
        // A headline a phone's notification shows whole.
        expect(c.headline.length).toBeLessThanOrEqual(70);
        expect(c.buttons![0]![0]!.text.length).toBeLessThanOrEqual(20);
      }
    }
  });

  it('copy an inbox note with its own mark and a button that says where it goes', () => {
    expect(inboxCard({ kind: 'WAITING_PRICE_READY', title: 'We found you a trader', body: 'Your price for 500 USDT is ready.', subjectRef: 'QT-1' }, 'https://app.inrp2p.com/exchange')).toEqual({
      tone: 'NEW', headline: 'We found you a trader', text: 'Your price for 500 USDT is ready.', ref: 'QT-1', buttons: [[{ text: 'See my price', url: 'https://app.inrp2p.com/exchange' }]],
    });
    expect(inboxCard({ kind: 'P2P_PAY_NOW', title: 'Pay now', body: 'b' }, null)).toMatchObject({ tone: 'MOVE', buttons: [[]] });
  });
});
