import { DomainError } from './errors.ts';
import { MARKET_RATE_STEP_MICRO } from './market-rate.ts';
import { divRound } from './rounding.ts';

/**
 * ADR 0053: the arithmetic of the market reference — India's P2P market, checked against the exchanges' books. Pure
 * figures, in one place because three modules go by them: what reads the market (`@inrp2p/adapters`), what records it
 * (`@inrp2p/pricing`) and what watches it (`@inrp2p/desk`).
 */

/** A market's two sides, micro-rupees for one USDT: what it pays a seller (the bid) and asks a buyer (the ask). */
export interface MarketSides {
  readonly bidMicro: bigint;
  readonly askMicro: bigint;
}

/** The P2P market may stand this far from the books before it is taken for a broken read: 2% below, 6% above. */
export const P2P_BAND_BPS = { below: 200n, above: 600n } as const;

/**
 * Above that band a market is told from a broken read by how it got there. The two drift apart slowly, by up to about one
 * percent from one day to the next, and a broken read jumps. So a price above the band is still the market while it
 * stands no more than `step` further over the books than the market itself did when it was last read — three days ago at
 * most (`P2P_CARRY_HOURS`), which is what three days of that drift come to. Past `ceiling` it is not, however it got there.
 */
export const P2P_DRIFT_BPS = { step: 300n, ceiling: 1_200n } as const;

/**
 * How far the P2P market's sides may have passed each other and still be a market. Its ads are not one order book: each
 * has its own limits, payment methods and terms, so buyers often pay a little more than the cheapest sellers ask. Past
 * two percent the two lists are not one market's, and the read is a broken one.
 */
export const P2P_CROSS_BPS = 200n;

/**
 * How long the P2P market's last level carries the reference over a gap in the read: three days, a weekend and the day it
 * takes to mend. From one day to the next the market's premium over the books moves by up to 1%, so three days of it stay
 * nearer to the market than the books alone.
 */
export const P2P_CARRY_HOURS = 72;

const BPS = 10_000n;

/** A side of the P2P market, and the same side of the books it was read against. */
export interface OverBooks {
  readonly p2pMicro: bigint;
  readonly booksMicro: bigint;
}

/**
 * Whether a P2P price is the market's, by the books' price of the same side: within `P2P_BAND_BPS` of it, or above that
 * band by a drift (`P2P_DRIFT_BPS`) from where the market stood when it was `last` read. Without a last reading the band
 * is all there is to go by.
 */
export function withinP2pBand(p2pMicro: bigint, booksMicro: bigint, last: OverBooks | null = null): boolean {
  if (p2pMicro * BPS < booksMicro * (BPS - P2P_BAND_BPS.below)) return false;
  if (p2pMicro * BPS <= booksMicro * (BPS + P2P_BAND_BPS.above)) return true;
  if (!last || p2pMicro * BPS > booksMicro * (BPS + P2P_DRIFT_BPS.ceiling)) return false;
  // p2p/books − last.p2p/last.books ≤ step, without a division.
  return (p2pMicro * last.booksMicro - last.p2pMicro * booksMicro) * BPS <= P2P_DRIFT_BPS.step * booksMicro * last.booksMicro;
}

/** Whether a market pays its sellers more than it asks its buyers by more than `P2P_CROSS_BPS`. */
export function crossedTooFar(market: MarketSides): boolean {
  return market.bidMicro * BPS > market.askMicro * (BPS + P2P_CROSS_BPS);
}

/**
 * A market's sides as they are published. A client selling and one buying "at the market" meet only at a whole-paisa
 * rate between the bid and the ask (ADR 0033): a market whose sides have passed each other, or stand closer than that,
 * leaves none. Its middle is then the price of both, out to the paisa on either side — so the two are one rate, or one
 * paisa apart. Any other market is published as it was read.
 */
export function meetableSides(market: MarketSides): MarketSides {
  const { bidMicro, askMicro } = market;
  if (bidMicro <= 0n || askMicro <= 0n) throw new DomainError('INVALID_RATE', 'a USDT price in rupees is a positive number');
  const step = MARKET_RATE_STEP_MICRO;
  if (divRound(bidMicro, step, 'UP') * step <= askMicro) return { bidMicro, askMicro };
  const both = bidMicro + askMicro;
  return { bidMicro: divRound(both, 2n * step, 'DOWN') * step, askMicro: divRound(both, 2n * step, 'UP') * step };
}

/** The last time the P2P market itself was read: its sides as published, the books it was read against, and how long ago. */
export interface LastP2pReading extends MarketSides {
  readonly books: MarketSides;
  readonly ageMs: number;
}

/**
 * The P2P market's level while the market itself cannot be read: the books as they stand now, each side as far above them
 * as the market stood over the books when it was last read. The bid rounded down, the ask up, and both still a market two
 * clients can meet on.
 */
export function carriedSides(books: MarketSides, last: LastP2pReading): MarketSides {
  return meetableSides({
    bidMicro: divRound(books.bidMicro * last.bidMicro, last.books.bidMicro, 'DOWN'),
    askMicro: divRound(books.askMicro * last.askMicro, last.books.askMicro, 'UP'),
  });
}
