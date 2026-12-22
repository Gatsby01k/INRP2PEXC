import { describe, expect, it } from 'vitest';
import { dealName } from '../src/content/window/deal-name.ts';
import { FRAME_WORDS } from '../src/content/window/frame.ts';

/** A passbook's line names a deal in the past tense only once it has happened. */
describe('a deal’s name in the passbook', () => {
  const sale = { direction: 'SELL_USDT' as const, usdt: '5000.000000' };
  const purchase = { direction: 'BUY_USDT' as const, usdt: '800.500000' };

  it('is "Sold" and "Bought" for a finished deal, and says what it is for while it runs or if it was cancelled', () => {
    expect(dealName(FRAME_WORDS.en, { ...sale, status: 'COMPLETED' })).toBe('Sold 5,000 USDT');
    expect(dealName(FRAME_WORDS.en, { ...purchase, status: 'COMPLETED' })).toBe('Bought 800.50 USDT');
    for (const status of ['AWAITING_FIRST_LEG', 'SETTLING', 'CANCELLED']) {
      expect(dealName(FRAME_WORDS.en, { ...sale, status })).toBe('Sell 5,000 USDT');
      expect(dealName(FRAME_WORDS.en, { ...purchase, status })).toBe('Buy 800.50 USDT');
    }
  });

  it('keeps the two apart in every language, with the amount in each', () => {
    for (const lang of ['en', 'hi', 'hg'] as const) {
      const said = [sale, purchase].flatMap((d) => ['COMPLETED', 'SETTLING'].map((status) => dealName(FRAME_WORDS[lang], { ...d, status })));
      expect(new Set(said).size).toBe(4);
      for (const line of said) expect(line).toMatch(/5,000 USDT|800\.50 USDT/);
    }
  });
});
