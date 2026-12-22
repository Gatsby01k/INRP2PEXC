import { describe, expect, it } from 'vitest';
import { groupRupees } from '../src/index.ts';

describe('rupees are grouped in lakhs (D-11)', () => {
  it.each([
    ['0', '0'],
    ['999', '999'],
    ['1000', '1,000'],
    ['99999', '99,999'],
    ['100000', '1,00,000'],
    ['102550', '1,02,550'],
    ['1234567', '12,34,567'],
    ['10200000', '1,02,00,000'],
    ['1234567890', '1,23,45,67,890'],
  ])('%s → %s', (digits, shown) => {
    expect(groupRupees(digits)).toBe(shown);
  });

  it('only adds separators: the digits come back as they went in', () => {
    for (let n = 1; n <= 15; n++) {
      const digits = '123456789012345'.slice(0, n);
      expect(groupRupees(digits).replace(/,/g, '')).toBe(digits);
    }
  });
});
