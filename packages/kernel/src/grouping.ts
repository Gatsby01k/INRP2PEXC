/**
 * The digits of a whole number of rupees, grouped the way India writes them (DECISIONS D-11, rev 2): the last three
 * together, then in twos — `102550` → `1,02,550`, `10200000` → `1,02,00,000`. Digits in, digits out: no locale, no
 * rounding, and never fed back into a computation. USDT and TRX are not rupees and stay in threes.
 */
export function groupRupees(digits: string): string {
  return digits.replace(/\B(?=(?:\d{2})*\d{3}$)/g, ',');
}
