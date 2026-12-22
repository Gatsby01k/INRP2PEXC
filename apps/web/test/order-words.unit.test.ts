import { describe, expect, it } from 'vitest';
import { CLOSE_REASON_TEXT, type CloseReason, type OrderStage, type OrderSummary } from '@inrp2p/traders';
import { whyOver } from '../src/app/(client)/traders/_ui/closed.ts';
import { nextStepText } from '../src/app/(client)/traders/_ui/steps.ts';
import { ORDER_WORDS } from '../src/content/window/orders.ts';
import { LANGS } from '../src/i18n/lang.ts';

/**
 * A trader's order in its three languages (DECISIONS D-47). An order closes with a sentence kept in English; the page
 * says the same in the language it is read in, and only what somebody wrote by hand stays as it was written.
 */

const order = (over: Partial<OrderSummary>): OrderSummary =>
  ({ ref: 'TO-261222-0001', side: 'BUY_USDT', status: 'IN_PROGRESS', stage: 'YOUR_TURN', usdt: '1000.000000', inr: '102550.00', rate: '102.550000', youOwe: '102550.00', p2pStep: 'PAY', dueBy: null, closeNote: null, ...over }) as OrderSummary;

describe('why an order closed', () => {
  it('says every reason the system closes with in the page’s own words, in every language', () => {
    for (const lang of LANGS) {
      for (const reason of Object.keys(CLOSE_REASON_TEXT) as CloseReason[]) {
        expect(whyOver({ status: 'RELEASED', closeNote: CLOSE_REASON_TEXT[reason] }, ORDER_WORDS[lang].over), `${lang} ${reason}`).toEqual({ line: ORDER_WORDS[lang].over.why[reason], note: null });
      }
    }
  });

  it('knows the trader’s own no and an order whose time ran out by their status, whatever note was kept', () => {
    const { over } = ORDER_WORDS.en;
    expect(whyOver({ status: 'DECLINED', closeNote: 'Declined by you.' }, over).line).toBe('You declined it.');
    expect(whyOver({ status: 'EXPIRED', closeNote: 'The hour to start this deal passed.' }, over).line).toBe('Its time ran out before you took it.');
  });

  it('keeps a note somebody wrote by hand, beside the page’s own words', () => {
    const written = 'INRP2P released it: the bank asked for a day';
    expect(whyOver({ status: 'RELEASED', closeNote: written }, ORDER_WORDS.hi.over)).toEqual({ line: ORDER_WORDS.hi.over.plain, note: written });
    expect(whyOver({ status: 'CANCELLED', closeNote: null }, ORDER_WORDS.en.over)).toEqual({ line: 'It did not go through.', note: null });
  });
});

describe('what an order asks for next', () => {
  const STAGES: readonly OrderStage[] = ['OFFER', 'HELD', 'AWAITING_FUNDING', 'YOUR_TURN', 'CHECKING_YOURS', 'REVIEW', 'INRP2P_SENDING', 'CHECKING_INRP2P', 'COMPLETED', 'CLOSED'];

  it('has a line for every stage on both sides, with its figures filled in', () => {
    for (const lang of LANGS) {
      for (const side of ['BUY_USDT', 'SELL_USDT'] as const) {
        for (const stage of STAGES) {
          for (const p2pStep of ['ESCROW', 'PAY', 'CONFIRM', 'RELEASE', 'REFUND', null] as const) {
            const line = nextStepText(order({ side, stage, p2pStep, youOwe: side === 'BUY_USDT' ? '102550.00' : '1000.000000' }), ORDER_WORDS[lang].step);
            expect(line, `${lang} ${side} ${stage} ${p2pStep}`).toMatch(/\S/);
            expect(line, `${lang} ${side} ${stage} ${p2pStep}`).not.toMatch(/[{}]/);
          }
        }
      }
    }
  });

  it('never tells a trader to pay before the seller’s USDT is locked', () => {
    expect(nextStepText(order({ stage: 'AWAITING_FUNDING', p2pStep: 'ESCROW', youOwe: null }), ORDER_WORDS.en.step)).toBe('The seller is sending USDT');
    expect(nextStepText(order({}), ORDER_WORDS.en.step)).toBe('Send ₹1,02,550');
  });

  it('names what has to be sent to its last digit: a sum cut to the cent would leave the escrow short', () => {
    expect(nextStepText(order({ side: 'SELL_USDT', p2pStep: 'ESCROW', youOwe: '1010.123456' }), ORDER_WORDS.en.step)).toBe('Send 1,010.123456 USDT');
    expect(nextStepText(order({ side: 'SELL_USDT', p2pStep: 'ESCROW', youOwe: '1010.500000' }), ORDER_WORDS.en.step)).toBe('Send 1,010.50 USDT');
  });

  it('sends a seller to its bank, and never for the USDT again, once the buyer says they paid', () => {
    const paid = order({ side: 'SELL_USDT', p2pStep: 'CONFIRM', youOwe: null });
    expect(nextStepText(paid, ORDER_WORDS.en.step)).toBe('Look for ₹1,02,550 in your bank');
    for (const lang of LANGS) expect(nextStepText(paid, ORDER_WORDS[lang].step), lang).toContain('₹1,02,550');
  });

  it('says whose USDT goes back when nobody paid in time, and leaves INRP2P’s other checks unnamed', () => {
    expect(nextStepText(order({ stage: 'REVIEW', p2pStep: 'REFUND' }), ORDER_WORDS.en.step)).toBe('Their USDT is going back');
    expect(nextStepText(order({ stage: 'REVIEW', p2pStep: 'ESCROW' }), ORDER_WORDS.en.step)).toBe('INRP2P is looking into it');
  });
});
