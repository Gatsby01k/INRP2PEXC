import { nightSinceIst } from './awake-hours.ts';
import { exponentOf, pow10 } from './currency.ts';
import type { Direction } from './economics.ts';
import { groupRupees } from './grouping.ts';
import { MARKET_RATE_STEP_MICRO } from './market-rate.ts';
import { divRound } from './rounding.ts';

/**
 * The rate alert (ADR 0056): somebody who came to look at the price asks to be told on Telegram, once, when India's
 * market reaches the one they name. Pure rules, in one place because three readers go by them: the site that makes the
 * link, the bot that reads it and the worker that watches the market.
 */

/** The language they asked in, and are written to in: English, Hindi, or Hindi in Latin letters. */
export type RateAlertLang = 'en' | 'hi' | 'hg';

export interface RateAlertAsk {
  /** The deal the person waits to do. */
  readonly direction: Direction;
  /** Rupees for one USDT, in micro-rupees; a whole number of paise. */
  readonly priceMicro: bigint;
  readonly lang: RateAlertLang;
  /** The deal that stood on the slip, in the minor units of its currency; null when nothing was typed. */
  readonly amount: { readonly currency: 'USDT' | 'INR'; readonly minor: bigint } | null;
}

/** An alert nobody's price reached ends by itself after this long. */
export const RATE_ALERT_DAYS = 30;
/** How many alerts one chat keeps open. One more takes the place of the oldest. */
export const RATE_ALERTS_PER_CHAT = 3;
/** Half a rupee: what a tap on the site moves the price by. */
export const RATE_ALERT_STEP_MICRO = 500_000n;
/** The furthest from today's price that the site offers: ten rupees. */
const RATE_ALERT_REACH_MICRO = 10_000_000n;

// The link ------------------------------------------------------------------------------------------------------------

const SIDES = { SELL_USDT: 's', BUY_USDT: 'b' } as const;
const LANGS = { en: 'e', hi: 'h', hg: 'g' } as const;
const UNITS = { USDT: 'u', INR: 'i' } as const;
const PRICE_DIGITS = 4;
const AMOUNT_DIGITS = 7;
const PAYLOAD = /^r([sb])([ehg])([0-9a-z]{4})(?:([ui])([1-9a-z][0-9a-z]{0,6}))?$/;

const keyOf = <K extends string>(table: Readonly<Record<K, string>>, letter: string): K => (Object.keys(table) as K[]).find((k) => table[k] === letter)!;
const fromBase36 = (digits: string): bigint => [...digits].reduce((n, d) => n * 36n + BigInt('0123456789abcdefghijklmnopqrstuvwxyz'.indexOf(d)), 0n);
/** One hundredth of a currency in its minor units: a link carries an amount to two decimals, whatever the currency. */
const hundredth = (currency: 'USDT' | 'INR'): bigint => pow10(exponentOf(currency) - 2);

/**
 * What `t.me/<bot>?start=` carries: `r`, the side, the language, the price in paise and, if there was one, the amount.
 * Telegram takes letters, digits, `_` and `-` only, so the figures are in base 36. It is never longer than fifteen
 * characters, and a code that links an account is never shorter than sixteen: neither can be read as the other. Null
 * for a price that cannot be written so. An amount past two decimals is cut, and one too long is left out: it fills in
 * a form later, and decides nothing.
 */
export function rateAlertPayload(ask: RateAlertAsk): string | null {
  const paise = ask.priceMicro / MARKET_RATE_STEP_MICRO;
  const price = paise.toString(36).padStart(PRICE_DIGITS, '0');
  if (paise <= 0n || price.length > PRICE_DIGITS) return null;
  const hundredths = ask.amount && ask.amount.minor > 0n ? ask.amount.minor / hundredth(ask.amount.currency) : 0n;
  const amount = hundredths.toString(36);
  return `r${SIDES[ask.direction]}${LANGS[ask.lang]}${price}${ask.amount && hundredths > 0n && amount.length <= AMOUNT_DIGITS ? `${UNITS[ask.amount.currency]}${amount}` : ''}`;
}

/** The alert a payload asks for, or null when it is something else: a code, the game, or words of somebody's own. */
export function readRateAlertPayload(payload: string): RateAlertAsk | null {
  const m = PAYLOAD.exec(payload);
  if (!m) return null;
  const [, side, lang, price, unit, amount] = m;
  const priceMicro = fromBase36(price!) * MARKET_RATE_STEP_MICRO;
  if (priceMicro === 0n) return null;
  const currency = unit ? keyOf(UNITS, unit) : null;
  return { direction: keyOf(SIDES, side!), lang: keyOf(LANGS, lang!), priceMicro, amount: currency ? { currency, minor: fromBase36(amount!) * hundredth(currency) } : null };
}

// The price -----------------------------------------------------------------------------------------------------------

/** Whether the market has come to the price: at or over it for somebody selling, at or under it for somebody buying. */
export function rateReached(direction: Direction, priceMicro: bigint, marketMicro: bigint): boolean {
  return direction === 'SELL_USDT' ? marketMicro >= priceMicro : marketMicro <= priceMicro;
}

/** The price the site offers first: the nearest half-rupee that is at least half a rupee better than today's. */
export function rateAlertStart(direction: Direction, marketMicro: bigint): bigint {
  const step = RATE_ALERT_STEP_MICRO;
  return direction === 'SELL_USDT' ? divRound(marketMicro + step, step, 'UP') * step : divRound(marketMicro - step, step, 'DOWN') * step;
}

/**
 * The next half-rupee up or down from a price, or null where there is nothing to wait for: today's market is as good
 * already, or it is more than ten rupees away. A step back towards the market is there however far it has moved off.
 */
export function rateAlertStep(direction: Direction, priceMicro: bigint, marketMicro: bigint, way: 'UP' | 'DOWN'): bigint | null {
  const next = way === 'UP' ? priceMicro + RATE_ALERT_STEP_MICRO : priceMicro - RATE_ALERT_STEP_MICRO;
  const away = direction === 'SELL_USDT' ? next - marketMicro : marketMicro - next;
  const back = way === (direction === 'SELL_USDT' ? 'DOWN' : 'UP');
  return next > 0n && !rateReached(direction, next, marketMicro) && (back || away <= RATE_ALERT_REACH_MICRO) ? next : null;
}

/** A price as an alert says it, without its sign: `104`, and `104.50` only where there are paise to say. */
export function ratePriceWords(priceMicro: bigint): string {
  const paise = priceMicro / MARKET_RATE_STEP_MICRO;
  const rest = paise % 100n;
  return `${groupRupees((paise / 100n).toString())}${rest === 0n ? '' : `.${rest.toString().padStart(2, '0')}`}`;
}

// The night -----------------------------------------------------------------------------------------------------------

/**
 * Whether somebody may be written to now: while India is awake (ADR 0047), or in the very night they asked in, which is
 * how a person who is up at two in the morning gets their answer. Any other night waits for 08:00 and the price of then.
 */
export function mayTellRate(now: Date, askedAt: Date): boolean {
  const night = nightSinceIst(now);
  return night === null || askedAt.getTime() >= night.getTime();
}
