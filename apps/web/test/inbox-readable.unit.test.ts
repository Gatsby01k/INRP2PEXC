import { describe, expect, it } from 'vitest';
import { readable } from '../src/app/(client)/notifications/readable.ts';

/** A stored message is shown in today's figures, whichever way they were written when it was sent (D-11). */
describe('the inbox shows a stored message in the figures the product uses', () => {
  it.each([
    ['raw, the first way', 'You receive ₹10200000.00 for 5000.000000 USDT.', 'You receive ₹1,02,00,000 for 5,000 USDT.'],
    ['in thousands, the second way', 'Pay ₹10,200,000 to Rahul OTC, then say so.', 'Pay ₹1,02,00,000 to Rahul OTC, then say so.'],
    ['in lakhs, as they are written now', 'Pay ₹1,02,00,000 to Rahul OTC.', 'Pay ₹1,02,00,000 to Rahul OTC.'],
    ['paise that carry value stay', '₹2550000.50 is on its way; ₹2,550,000.50 in all.', '₹25,50,000.50 is on its way; ₹25,50,000.50 in all.'],
    ['a rate and a small sum are left alone', 'At ₹102.00 per USDT, up to ₹500.', 'At ₹102.00 per USDT, up to ₹500.'],
    ['USDT stays in thousands', '1250000.500000 USDT and 1,250.5 USDT', '1,250,000.5 USDT and 1,250.5 USDT'],
    ['the end of a sentence is not part of the sum', 'You received ₹816000.', 'You received ₹8,16,000.'],
  ])('%s', (_, stored, shown) => {
    expect(readable(stored)).toBe(shown);
  });

  it('does not change what it has already shown', () => {
    const once = readable('₹10,200,000 and ₹102550.00 for 1000.000000 USDT');
    expect(readable(once)).toBe(once);
  });
});
