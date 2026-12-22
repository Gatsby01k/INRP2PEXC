import { DomainError, Money, type Rate, type RateKind, RATE_EXPONENT, divRound, exponentOf, groupRupees, pow10 } from '@inrp2p/kernel';
import { rescaleMinor, splitMinor } from './number.ts';

export type InrFraction = 'auto' | 'always' | 'never';

/**
 * INR in lakhs and crores: ₹1,02,00,000 · ₹1,02,00,000.00.
 * `auto` shows paise only when non-zero; `always` for receipts and evidence rows.
 * `never` is only allowed when paise are zero — it never silently hides money.
 */
export function formatInr(amount: Money<'INR'>, opts: { fraction?: InrFraction; sign?: 'auto' | 'always' } = {}): string {
  if (amount.currency !== 'INR') throw new DomainError('CURRENCY_MISMATCH', 'formatInr expects INR');
  const mode = opts.fraction ?? 'auto';
  const d = splitMinor(amount.minor, exponentOf('INR'), groupRupees);
  const hasPaise = d.fraction !== '00';
  if (mode === 'never' && hasPaise) throw new DomainError('INVALID_AMOUNT_PRECISION', 'cannot hide non-zero paise');
  const body = mode === 'always' || (mode === 'auto' && hasPaise) ? `${d.whole}.${d.fraction}` : d.whole;
  const sign = d.negative ? '−' : opts.sign === 'always' && amount.minor > 0n ? '+' : '';
  return `${sign}₹${body}`;
}

export type UsdtPrecision = 'summary' | 'exact';

/** USDT: 2 dp in summaries (display rounding HALF_EVEN), full 6 dp in deposit instructions and receipts. */
export function formatUsdt(amount: Money<'USDT'>, opts: { precision?: UsdtPrecision; unit?: boolean } = {}): string {
  if (amount.currency !== 'USDT') throw new DomainError('CURRENCY_MISMATCH', 'formatUsdt expects USDT');
  const exact = (opts.precision ?? 'summary') === 'exact';
  const exp = exact ? exponentOf('USDT') : 2;
  const minor = exact ? amount.minor : rescaleMinor(amount.minor, exponentOf('USDT'), 2);
  const d = splitMinor(minor, exp);
  const unit = opts.unit === false ? '' : ' USDT';
  return `${d.negative ? '−' : ''}${d.whole}.${d.fraction}${unit}`;
}

/**
 * USDT for headline amounts: whole units where the value is integral ("100,000 USDT"), otherwise every decimal that
 * carries value and none that do not ("99,950.50 USDT", "9,732.824427 USDT") — never rounded, never padded to six.
 */
export function formatUsdtHeadline(amount: Money<'USDT'>, opts: { unit?: boolean } = {}): string {
  const d = splitMinor(amount.minor, exponentOf('USDT'));
  const unit = opts.unit === false ? '' : ' USDT';
  const kept = d.fraction.replace(/0+$/, '');
  if (kept === '') return `${d.negative ? '−' : ''}${d.whole}${unit}`;
  return `${d.negative ? '−' : ''}${d.whole}.${kept.length < 2 ? kept.padEnd(2, '0') : kept}${unit}`;
}

/**
 * Rates are shown with at least 2 decimals and never lose stored precision:
 * 102000000 → ₹102.00 · 102125000 → ₹102.125 · 102123456 → ₹102.123456.
 */
export function formatRate(rate: Rate<RateKind>, opts: { unit?: boolean } = {}): string {
  const d = splitMinor(rate.micro, RATE_EXPONENT, groupRupees);
  const fraction = d.fraction.replace(/0+$/, '').padEnd(2, '0');
  return `₹${d.whole}.${fraction}${opts.unit ? ' / USDT' : ''}`;
}

/** A unit a summary counts in, its suffix, and the most decimals it keeps. */
type CompactUnit = readonly [size: bigint, suffix: string, places: number];

/** Large → small. A crore and a lakh keep two decimals, as India writes them: ₹1.02Cr is not ₹1Cr. */
const INR_UNITS: readonly CompactUnit[] = [
  [10_000_000n, 'Cr', 2],
  [100_000n, 'L', 2],
  [1_000n, 'k', 1],
];
const USDT_UNITS: readonly CompactUnit[] = [
  [1_000_000_000n, 'B', 1],
  [1_000_000n, 'M', 1],
  [1_000n, 'k', 1],
];

/** Compact form of a non-negative whole number in the largest unit it fills, rounded HALF_EVEN, promoted after rounding. */
function compactWhole(whole: bigint, units: readonly CompactUnit[]): string | null {
  let i = units.findIndex(([size]) => whole >= size);
  if (i === -1) return null;
  for (;;) {
    const [size, suffix, places] = units[i]!;
    const scale = pow10(places);
    const scaled = divRound(whole * scale, size, 'HALF_EVEN');
    const bigger = units[i - 1];
    if (bigger && scaled >= (bigger[0] / size) * scale) {
      i -= 1;
      continue;
    }
    const fraction = (scaled % scale).toString().padStart(places, '0').replace(/0+$/, '');
    return `${scaled / scale}${fraction === '' ? '' : `.${fraction}`}${suffix}`;
  }
}

/**
 * Compact INR for summaries only ("₹65L received", "₹1.02Cr"). Exact figures are
 * required wherever the amount is evidence (legs, receipts, quotes).
 */
export function formatInrCompact(amount: Money<'INR'>): string {
  const negative = amount.minor < 0n;
  const rupees = rescaleMinor(negative ? -amount.minor : amount.minor, 2, 0);
  const c = compactWhole(rupees, INR_UNITS);
  return c === null ? formatInr(amount) : `${negative ? '−' : ''}₹${c}`;
}

export function formatUsdtCompact(amount: Money<'USDT'>): string {
  const negative = amount.minor < 0n;
  const whole = rescaleMinor(negative ? -amount.minor : amount.minor, 6, 0);
  const c = compactWhole(whole, USDT_UNITS);
  return c === null ? formatUsdt(amount, { unit: false }) : `${negative ? '−' : ''}${c}`;
}

export { Money };
