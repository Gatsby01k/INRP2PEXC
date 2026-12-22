import { Money, Rate, computeDeskEconomics, isDomainError } from '@inrp2p/kernel';
import type { Side } from '../../exchange/figures.ts';

export type Way = 'SELL_USDT' | 'BUY_USDT';

/** An amount as a person would type it: `101800.00` → `101800`. */
export const plain = (amount: string): string => (amount.includes('.') ? amount.replace(/0+$/, '').replace(/\.$/, '') : amount);

/** What a deal at a trader's rate comes to for its client, as the price will say it, or why there is none. */
export function dealAt(direction: Way, fixed: Side, typed: string, rate: string): { readonly usdt: string; readonly inr: string } | 'tiny' | 'check' | null {
  const amount = typed.replace(/\.$/, '');
  if (!/[1-9]/.test(amount)) return null;
  try {
    const at = { direction, clientRate: Rate.parse(rate, 'CLIENT'), feeBps: 0 };
    const deal = fixed === 'BASE' ? computeDeskEconomics({ ...at, fixedSide: 'BASE', amount: Money.parse(amount, 'USDT') }) : computeDeskEconomics({ ...at, fixedSide: 'QUOTE', amount: Money.parse(amount, 'INR') });
    return { usdt: deal.base.toDecimalString(), inr: deal.clientInr.toDecimalString() };
  } catch (e) {
    return isDomainError(e) && e.code === 'INVALID_AMOUNT' ? 'tiny' : 'check';
  }
}

const minor = (usdt: string): bigint => Money.parse(usdt, 'USDT').minor;

/** The most this client may deal at once: the trader's limit for everyone, or the lower one it set for this client. */
export const mostOf = (max: string, own: string | null): string => (own !== null && minor(own) < minor(max) ? own : max);

export const outside = (usdt: string, min: string, max: string): 'small' | 'large' | null => (minor(usdt) < minor(min) ? 'small' : minor(usdt) > minor(max) ? 'large' : null);

const SIZES = [50, 100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000];

/** Four sizes to start from, spread over what this trader takes. */
export function sizesWithin(min: string, max: string): string[] {
  const fit = SIZES.filter((n) => n >= Number(min) && n <= Number(max));
  const some = fit.length <= 4 ? fit : [0, 1, 2, 3].map((i) => fit[Math.round((i * (fit.length - 1)) / 3)]!);
  return some.map(String);
}
