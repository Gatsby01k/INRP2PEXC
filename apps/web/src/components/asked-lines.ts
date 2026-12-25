import type { Direction } from '@inrp2p/kernel';
import { groupDigits, groupRupees } from '@inrp2p/ui/format';
import { marketEstimate, usdtEstimate } from '../app/(public)/_landing/estimate.ts';
import type { AskedWords } from '../content/window/asked.ts';
import type { AskedDeal } from './asked-deal.ts';

/** An amount as it was typed, with its separators: USDT in thousands, rupees in lakhs (D-11). */
function grouped(typed: string, group: (whole: string) => string): string {
  const [whole = '0', fraction] = typed.split('.');
  return `${group(whole || '0')}${fraction ? `.${fraction}` : ''}`;
}

/**
 * An asked deal as a slip prints it: the amount as it was typed, and under it about what it comes to at the market's rate
 * (`market`), or at the person's own price when they named one. Without a rate the second line is left out: no figure is
 * made up. No amount, no lines.
 */
export function askedLines(deal: AskedDeal, market: Readonly<Record<Direction, string | null>> | null, words: AskedWords): readonly (readonly [label: string, figure: string])[] {
  if (deal.amount === undefined) return [];
  const say = deal.direction === 'SELL_USDT' ? words.sell : words.buy;
  const at = deal.rate ?? market?.[deal.direction] ?? null;
  if (deal.inr) {
    const usdt = usdtEstimate(deal.amount, at);
    return [[say.rupees, `₹${grouped(deal.amount, groupRupees)}`], ...(usdt ? [[say.usdtAbout, `${usdt} USDT`] as const] : [])];
  }
  const rupees = marketEstimate(deal.amount, at)?.rupees;
  return [[say.usdt, `${grouped(deal.amount, groupDigits)} USDT`], ...(rupees ? [[say.rupeesAbout, `₹${rupees}`] as const] : [])];
}
