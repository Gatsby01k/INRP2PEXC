import { IST_OFFSET_MINUTES } from './awake-hours.ts';

/**
 * Bhai ka Bazaar (ADR 0054): the minute of the deal, twice a day. A session opens at 13:00 and at 22:00 IST and runs an
 * hour; inside it seated requests meet on their seats, outside it nothing is held for one. IST is UTC+05:30 the year
 * round, so this is arithmetic on the instant, as India's waking hours are (`awake-hours.ts`).
 */

/** When a session opens, as minutes of the IST day: 13:00 and 22:00. */
export const BAZAAR_OPENS_IST: readonly number[] = Object.freeze([13 * 60, 22 * 60]);
/** How long a session takes seats' deals. */
export const BAZAAR_WINDOW_MINUTES = 60;
/** A seat's bound, when its request named none: the market for its side, this much to the worse. */
export const BAZAAR_SEAT_SLIP_BPS = 100;
/** How long before a session the other side is invited, and seats are reminded. */
export const BAZAAR_INVITE_MINUTES = 60;
export const BAZAAR_REMIND_MINUTES = 15;

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
const OFFSET = IST_OFFSET_MINUTES * MINUTE;
const WINDOW = BAZAAR_WINDOW_MINUTES * MINUTE;

const ms = (at: Date | number): number => (typeof at === 'number' ? at : at.getTime());
const dayOf = (local: number): number => local - (((local % DAY) + DAY) % DAY);

/** Every session opening of the IST day an instant falls on, and of the days either side of it, ascending. */
function opensAround(at: number): number[] {
  const day = dayOf(at + OFFSET);
  const out: number[] = [];
  for (const d of [day - DAY, day, day + DAY]) for (const m of BAZAAR_OPENS_IST) out.push(d + m * MINUTE - OFFSET);
  return out;
}

/** The session open at this instant — the one whose hour holds it — or null between sessions. */
export function bazaarOpenAt(at: Date | number): Date | null {
  const t = ms(at);
  for (const o of opensAround(t)) if (t >= o && t < o + WINDOW) return new Date(o);
  return null;
}

/** The first session to open after this instant: a session open now is not the next one. */
export function nextBazaar(at: Date | number): Date {
  const t = ms(at);
  for (const o of opensAround(t)) if (o > t) return new Date(o);
  /* c8 ignore next */
  throw new Error('no Bazaar within a day');
}

/** The session a seat taken now is first for: the one open now, else the next. */
export function bazaarFor(at: Date | number): Date {
  return bazaarOpenAt(at) ?? nextBazaar(at);
}

/** The latest session whose hour is over at this instant. */
export function lastClosedBazaar(at: Date | number): Date {
  const t = ms(at);
  let last: number | null = null;
  for (const o of opensAround(t)) if (o + WINDOW <= t) last = o;
  /* c8 ignore next */
  if (last === null) throw new Error('no Bazaar closed within a day');
  return new Date(last);
}

/** Whether an instant is exactly a session's opening. */
export function isBazaarOpening(at: Date | number): boolean {
  const t = ms(at);
  return opensAround(t).includes(t);
}

const PAISA = 10_000n;

/**
 * A seat's bound when its request named none (ADR 0054 §2.2): the market for the request's side, `BAZAAR_SEAT_SLIP_BPS`
 * to the worse, on the paisa — a buyer's ceiling rounded up, a seller's floor rounded down. The client is shown it.
 */
export function seatBoundMicro(direction: 'BUY_USDT' | 'SELL_USDT', marketMicro: bigint): bigint {
  if (marketMicro <= 0n) throw new RangeError('the market rate must be positive');
  const slip = BigInt(BAZAAR_SEAT_SLIP_BPS);
  if (direction === 'BUY_USDT') {
    const v = marketMicro * (10_000n + slip);
    const unit = 10_000n * PAISA;
    return ((v + unit - 1n) / unit) * PAISA;
  }
  const v = marketMicro * (10_000n - slip);
  return (v / (10_000n * PAISA)) * PAISA;
}
