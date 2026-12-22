import { describe, expect, it } from 'vitest';
import { chatRisk } from '../src/app/(client)/_deal/chat-risk.ts';

/**
 * What Bhai warns about in a deal's chat: a deal being moved off INRP2P, and a request to cancel it. What he says about
 * each is the window's words, held in `window-words.unit.test.ts`.
 */
describe('what a chat message can cost', () => {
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
});
