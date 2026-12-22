import { Money, Rate } from '@inrp2p/kernel';
import { formatInr, formatRate, splitMinor } from '@inrp2p/ui/format';
import { exactUsdt } from '../../exchange/amounts.ts';

/** Display helpers for trader screens: every figure arrives as a decimal string of record and is only formatted here. */
export const inr = (amount: string) => formatInr(Money.parse(amount, 'INR'));
/** USDT for reading — in a title, a list, a balance — to the cent, never rounded up: 9,732.82 USDT, not 9,732.824427. */
export const usdt = (amount: string) => balanceIn('USDT', amount);
/** USDT that has to be sent: every decimal that matters, as one cut to the cent would leave it short. */
export const toSendUsdt = (amount: string) => `${exactUsdt(Money.parse(amount, 'USDT')).shown} USDT`;
export const rate = (value: string) => `${formatRate(Rate.parse(value, 'ROUTE'))} / USDT`;
/** A rate as the board and a line of the book print it, without its unit: 102.10. */
export const plainRate = (value: string) => formatRate(Rate.parse(value, 'ROUTE')).replace('₹', '');
export const amountIn = (currency: 'INR' | 'USDT', amount: string) => (currency === 'INR' ? inr(amount) : usdt(amount));
/** A balance at a glance — what is available or held — to the cent, never rounded up: 17,173.28 USDT, not 17,173.285171. */
export const balanceIn = (currency: 'INR' | 'USDT', amount: string) => {
  if (currency === 'INR') return inr(amount);
  const d = splitMinor(Money.parse(amount, 'USDT').minor, 6);
  const cents = d.fraction.slice(0, 2);
  return `${d.negative ? '−' : ''}${d.whole}${cents === '00' ? '' : `.${cents}`} USDT`;
};
/** A saved amount as a person would type it into its field: 100, not 100.000000. */
export const typedAmount = (amount: string | null) => (amount?.includes('.') ? amount.replace(/\.?0+$/, '') : (amount ?? ''));
/** A saved rate as its field shows it: every decimal it has, and never fewer than the paise. */
export const typedRate = (value: string | null) => (value?.includes('.') ? value.replace(/(\.\d\d\d*?)0+$/, '$1') : (value ?? ''));
export const isZero = (amount: string) => !/[1-9]/.test(amount);

/** Domain refusals arrive as clauses ("you can withdraw up to 200 USDT now"); shown as sentences. */
export function sentence(message: string): string {
  const trimmed = message.trim();
  if (!trimmed) return trimmed;
  const first = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  return /[.!?]$/.test(first) ? first : `${first}.`;
}

/** TRX for reading, grouped, to the hundredth (truncated: a display, never a computation). */
export function trx(amount: string): string {
  const [whole = '0', frac = ''] = amount.replace(/^-/, '').split('.');
  const cents = (frac + '00').slice(0, 2);
  return `${amount.startsWith('-') ? '−' : ''}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${cents === '00' ? '' : `.${cents}`} TRX`;
}
