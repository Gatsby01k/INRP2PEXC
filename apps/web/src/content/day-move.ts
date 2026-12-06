/**
 * The day's move, for the rate of the day (`scripts/rate-card.ts`): how far today's market rate stands from
 * yesterday's, and for how many days in a row it has gone that way. Whole micro-rupees in, paise out — no floating
 * point in a figure that is shown (D-11).
 */
export interface DayMove {
  /** Today against yesterday, in paise, rounded half away from zero: `47n` is ₹0.47 up, `-12n` twelve paise down. */
  readonly paise: bigint;
  /** Days in a row the rate has moved this way, today among them; nothing when today did not move a paisa. */
  readonly run: number;
}

const toPaise = (micro: bigint): bigint => (micro >= 0n ? (micro + 5_000n) / 10_000n : -((-micro + 5_000n) / 10_000n));
const way = (step: bigint): number => (step > 0n ? 1 : step < 0n ? -1 : 0);

/** `earlier` is the days before today, oldest first; without one there is no move to speak of. */
export function dayMove(todayMicro: bigint, earlier: readonly bigint[]): DayMove | null {
  const yesterday = earlier.at(-1);
  if (yesterday === undefined) return null;
  const paise = toPaise(todayMicro - yesterday);
  const today = way(paise);
  if (today === 0) return { paise: 0n, run: 0 };
  let run = 1;
  for (let i = earlier.length - 1; i > 0 && way(earlier[i]! - earlier[i - 1]!) === today; i--) run++;
  return { paise, run };
}

/** The move as it is printed, without its direction: `₹0.47`. */
export function formatMove(paise: bigint): string {
  const abs = paise < 0n ? -paise : paise;
  return `₹${abs / 100n}.${(abs % 100n).toString().padStart(2, '0')}`;
}

/**
 * What a scorer calls the day's move on a match day: half a rupee up or more is a six, twenty paise a four. A day that
 * rose by less, stood still or fell is not called — nobody is out when the rate dips.
 */
export type ScorerCall = 'SIX' | 'FOUR';
export const scorerCall = (paise: bigint): ScorerCall | null => (paise >= 50n ? 'SIX' : paise >= 20n ? 'FOUR' : null);
