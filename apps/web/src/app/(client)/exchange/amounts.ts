import { Money } from '@inrp2p/kernel';
import { formatInr, formatUsdtHeadline, groupDigits } from '@inrp2p/ui/format';

export type Currency = 'USDT' | 'INR';

/** An amount for a leg's box, whose currency tag already names the unit: "25,000", "25,50,000.50". */
export function legAmount(amount: string, currency: Currency): string {
  return currency === 'USDT' ? formatUsdtHeadline(Money.parse(amount, 'USDT'), { unit: false }) : formatInr(Money.parse(amount, 'INR')).replace('₹', '');
}

/** An exact USDT amount as a person reads it and a wallet takes it: every decimal that matters, none that does not. */
export function exactUsdt(m: Money): { readonly shown: string; readonly copy: string } {
  const copy = m.toDecimalString().replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
  const [whole, fraction] = copy.split('.');
  return { shown: `${groupDigits(whole!)}${fraction ? `.${fraction.padEnd(2, '0')}` : ''}`, copy };
}

/** Rupees as a bank's own field takes them: `10395`, `10395.50`. */
export const exactInr = (amount: string): string => Money.parse(amount, 'INR').toDecimalString().replace(/\.00$/, '');
