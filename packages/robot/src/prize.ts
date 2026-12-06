/**
 * SuperCricket's prize days (ADR 0050): India days on which the best innings of the day share USDT that the owner pays.
 * Free to play: the table of a prize day is the table every day has (ADR 0048), and its top places are paid once the desk
 * has closed the day. What is promised lives here, in code a pull request shows; what is owed is fixed in the database
 * when the day is closed (`play_award`).
 *
 * Pure and safe in a browser: the home page, the game and the server read the same list.
 */

export interface PrizeDay {
  /** India's calendar day, `YYYY-MM-DD`. */
  readonly day: string;
  /** USDT by place, the first place first. Whole USDT, never rising down the table. */
  readonly amounts: readonly number[];
}

const times = (n: number, usdt: number): number[] => Array.from({ length: n }, () => usdt);

export const PRIZE_DAYS: readonly PrizeDay[] = [
  // India v Sri Lanka, 1st ODI, Delhi: 500 USDT to the top 30.
  { day: '2026-12-13', amounts: [150, 80, 50, ...times(7, 20), ...times(20, 4)] },
];

export interface Prize {
  readonly day: string;
  /** Everything the day pays, in USDT. */
  readonly usdt: number;
  /** How many places are paid. */
  readonly places: number;
  /** USDT by place, the first place first. */
  readonly amounts: readonly number[];
}

const prizeOf = (p: PrizeDay): Prize => ({ day: p.day, usdt: p.amounts.reduce((a, b) => a + b, 0), places: p.amounts.length, amounts: p.amounts });

/** The prize of an India day, or null for a day without one. */
export function prizeOn(day: string): Prize | null {
  const p = PRIZE_DAYS.find((x) => x.day === day);
  return p ? prizeOf(p) : null;
}

/** What a place on a prize day's table is paid, in USDT; null below the paid places. */
export function prizeAt(prize: Prize, place: number): number | null {
  return Number.isInteger(place) && place >= 1 && place <= prize.places ? prize.amounts[place - 1]! : null;
}

/** How many India days after a prize day its winners have to ask for their prize. */
export const CLAIM_DAYS = 7;

const shift = (day: string, days: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The last India day on which a prize day's winner can ask for their prize. */
export const claimBy = (day: string): string => shift(day, CLAIM_DAYS);

/** The next prize day after `today` and no more than `within` days ahead — what the home page's card announces. */
export function prizeAhead(today: string, within = 7): Prize | null {
  const last = shift(today, within);
  const next = PRIZE_DAYS.filter((p) => p.day > today && p.day <= last).sort((a, b) => a.day.localeCompare(b.day))[0];
  return next ? prizeOf(next) : null;
}

/** The prize days whose results are still shown: from `days` ago to today. */
export function prizesSince(today: string, days: number): Prize[] {
  const first = shift(today, -days);
  return PRIZE_DAYS.filter((p) => p.day >= first && p.day <= today).sort((a, b) => b.day.localeCompare(a.day)).map(prizeOf);
}

/** The places that are paid alike, in runs of the table: #1 150, #2 80, #3 50, #4–10 20 each, #11–30 4 each. */
export function prizeSteps(prize: Prize): { readonly from: number; readonly to: number; readonly usdt: number }[] {
  const steps: { from: number; to: number; usdt: number }[] = [];
  prize.amounts.forEach((usdt, i) => {
    const last = steps.at(-1);
    if (last && last.usdt === usdt) last.to = i + 1;
    else steps.push({ from: i + 1, to: i + 1, usdt });
  });
  return steps;
}
