import { type Direction, Rate, groupRupees } from '@inrp2p/kernel';
import { dayOf } from '@inrp2p/robot/super-over';
import { formatIstTime, groupDigits } from '@inrp2p/ui/format';
import type { PremiumNow } from './premium.ts';
import { type DollarFix, formatDay, formatPremium, premiumHundredths, toPaisa } from './premium-math.ts';

/**
 * The market's figures as a page's words name them (`content/site.ts` `LiveWords`): `{rate}` in a sentence is one of these.
 * Pure arithmetic in whole micro-rupees (D-11: no floating point in a figure that is shown); the reading itself is in
 * `live-page.ts`.
 */
export type Figures = Readonly<Record<string, string>>;

/** Every name a rate page's words may use. */
export const RATE_FIGURES = ['rate', 'rupees', 'sample', 'worth', 'day', 'when', 'dollar', 'dollarRupees', 'dollarWorth', 'dollarDay', 'more'] as const;
/** Every name the premium page's words may use: P2P's premium and price, the exchanges', the dollar's, and when. */
export const PREMIUM_FIGURES = ['premium', 'usdt', 'exchangesPremium', 'exchanges', 'dollar', 'day', 'when'] as const;

/** The amount a sentence works its example on, and the one the slip's sum opens with: USDT when selling, rupees when buying. */
export const SAMPLE: Readonly<Record<Direction, number>> = { SELL_USDT: 1_000, BUY_USDT: 10_000 };

/** How far over the dollar India has to pay before a page speaks of it, in hundredths of a percent. */
const WORTH_SAYING = 300n;

/** Hundredths of a unit as a decimal with two places, grouped as its currency is. */
function decimal2(hundredths: bigint, group: (digits: string) => string): string {
  return `${group((hundredths / 100n).toString())}.${(hundredths % 100n).toString().padStart(2, '0')}`;
}

/** A rate cut to the paisa, as the sign over the window shows it: never more than the market gives. */
export const cutToPaisa = (micro: bigint): bigint => micro - (micro % 10_000n);

/** A price of one USDT, or of one dollar, to the paisa: `₹102.23`. */
export const priceText = (micro: bigint): string => `₹${decimal2(micro / 10_000n, groupRupees)}`;

/** Whole rupees, in lakhs: `₹1,02,230`. */
const rupeesText = (rupees: bigint): string => `₹${groupRupees(rupees.toString())}`;
/** A price to the nearest rupee, for a title that is read days later: `₹93`. */
const aboutText = (micro: bigint): string => rupeesText((micro + 500_000n) / 1_000_000n);
/** What a seller gets, for the same title: cut to the rupee, so that no search result says more than the page gives. */
const atLeastText = (micro: bigint): string => rupeesText(micro / 1_000_000n);

/** Rupees, to the paisa, that `usdt` whole USDT come to at `rateMicro` micro-rupees per USDT. */
export const rupeesFor = (usdt: number, rateMicro: bigint): string => `₹${decimal2((BigInt(usdt) * rateMicro + 5_000n) / 10_000n, groupRupees)}`;

/** USDT, to the cent, that `inr` whole rupees buy at `rateMicro` micro-rupees per USDT. */
export const usdtFor = (inr: number, rateMicro: bigint): string => `${decimal2((BigInt(inr) * 100_000_000n + rateMicro / 2n) / rateMicro, groupDigits)} USDT`;

/** `23 Dec 2026`, in India's time. */
const dayText = (at: Date): string => formatDay(dayOf(at.getTime()), true);
/** `23:31 IST, 23 Dec 2026`. */
const whenText = (at: Date): string => `${formatIstTime(at)}, ${dayText(at)}`;

/**
 * The figures of a rate page: the market's rate for the page's direction, what the example amount comes to at it, and —
 * for a seller, while India pays clearly more than the dollar — what the dollar's rate would have made of the same
 * amount. A name that is not known is not there, and a sentence that needs it is not said.
 */
export function rateFigures(direction: Direction, rateMicro: bigint, at: Date, dollar: DollarFix | null): Figures {
  const rate = cutToPaisa(rateMicro);
  const sample = SAMPLE[direction];
  const known: Figures = {
    rate: priceText(rate),
    rupees: direction === 'SELL_USDT' ? atLeastText(rate) : aboutText(rate),
    sample: direction === 'SELL_USDT' ? `${groupDigits(String(sample))} USDT` : `₹${groupRupees(String(sample))}`,
    worth: direction === 'SELL_USDT' ? rupeesText((BigInt(sample) * rate) / 1_000_000n) : usdtFor(sample, rate),
    day: dayText(at),
    when: whenText(at),
  };
  if (direction !== 'SELL_USDT' || !dollar) return known;
  const abroad = toPaisa(dollar.micro);
  if (premiumHundredths(rate, abroad) < WORTH_SAYING) return known;
  const worth = (BigInt(sample) * rate) / 1_000_000n;
  const dollarWorth = (BigInt(sample) * abroad) / 1_000_000n;
  return {
    ...known,
    dollar: priceText(abroad),
    dollarRupees: aboutText(abroad),
    dollarWorth: rupeesText(dollarWorth),
    dollarDay: formatDay(dollar.date, true),
    more: rupeesText(worth - dollarWorth),
  };
}

/**
 * The figures of the premium page: how much over the dollar USDT is on each of India's two markets, and what it costs
 * there. A market that is not known, or that is not over the dollar, has none: "costs more" would not be true of it.
 */
export function premiumFigures(now: PremiumNow | null): Figures {
  const [p2p, exchanges] = [now?.p2p, now?.exchanges].map((market) => (market && market.hundredths > 0n ? market : null));
  if (!now || (!p2p && !exchanges)) return {};
  return {
    ...(p2p ? { premium: formatPremium(p2p.hundredths).slice(1), usdt: priceText(toPaisa(p2p.micro)) } : {}),
    ...(exchanges ? { exchangesPremium: formatPremium(exchanges.hundredths).slice(1), exchanges: priceText(toPaisa(exchanges.micro)) } : {}),
    dollar: priceText(toPaisa(now.dollar.micro)),
    // It stands in the page's first line, where a date must not break over two (`plainTerms` takes the joins out again).
    day: dayText(now.at).replaceAll(' ', '\u00a0'),
    when: whenText(now.at),
  };
}

/** A line with its names filled in, or null when one of them is not known. */
export function fillFigures(line: string, figures: Figures): string | null {
  let whole = true;
  const said = line.replace(/\{(\w+)\}/g, (name, key: string) => {
    const figure = figures[key];
    if (figure === undefined) whole = false;
    return figure ?? name;
  });
  return whole ? said : null;
}

/** The first of a sentence's versions whose every figure is known; `otherwise` when none is. */
export function sayFirst(versions: readonly string[], figures: Figures, otherwise: string): string {
  for (const version of versions) {
    const said = fillFigures(version, figures);
    if (said !== null) return said;
  }
  return otherwise;
}

/** One of the last days: the day's average, and how it moved from the day before when that day is known. */
export interface RateDay {
  readonly day: string;
  readonly rate: string;
  readonly change: string | null;
}

const dayBefore = (day: string): string => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** The last `count` recorded days, newest first. The moves are taken between the figures shown, so they add up on paper. */
export function lastDays(history: readonly { readonly day: string; readonly mid: string }[], count: number): readonly RateDay[] {
  const days = history.map((d) => ({ day: d.day, micro: toPaisa(Rate.parse(d.mid, 'REFERENCE').micro) }));
  return days
    .map((d, i): RateDay => {
      const before = days[i - 1];
      const moved = before && before.day === dayBefore(d.day) ? d.micro - before.micro : null;
      return { day: d.day, rate: priceText(d.micro), change: moved === null ? null : `${moved > 0n ? '+' : moved < 0n ? '−' : ''}${priceText(moved < 0n ? -moved : moved)}` };
    })
    .slice(-count)
    .reverse();
}
