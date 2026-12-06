/**
 * Super Over with Bhai — the rules, as figures. Nothing here touches the page: the scene (`engine.ts`) plays by them and
 * the tests read them.
 *
 * One innings with no end to it. Every over of six balls asks for a number of runs; an over that falls short costs a
 * wicket, and so does a ball that is missed. Three wickets. Boundaries in a row raise what every run is worth, up to
 * five times, and anything less than a boundary lets it go. Each over is quicker than the last and asks for more, so an
 * innings always ends — the only question is how far it got.
 */

export type Hit = 1 | 2 | 4 | 6;
/** What a ball came to: runs off the bat, or the stumps. */
export type Result = Hit | 'W';

export const WICKETS = 3;
export const BALLS = 6;

/** Hit windows, in milliseconds either side of the ball reaching the bat. Outside them the ball takes the stumps. */
export const WINDOW = { perfect: 18, six: 50, four: 100, two: 160, one: 230, late: 120 } as const;

/** A six struck dead on time is worth nine. */
export const PERFECT_RUNS = 9;

/** A swing `delta` ms from the ball's arrival: early is negative. Too early is out; too late never gets here (`WINDOW.late`). */
export function judge(delta: number): Result {
  const off = Math.abs(delta);
  if (delta < -WINDOW.one) return 'W';
  if (off <= WINDOW.six) return 6;
  if (off <= WINDOW.four) return 4;
  if (off <= WINDOW.two) return 2;
  return 1;
}

export const isPerfect = (delta: number): boolean => Math.abs(delta) <= WINDOW.perfect;

/** Every three boundaries in a row add one to what a run is worth: ×2, ×3 … ×5. */
export const multOf = (streak: number): number => Math.min(5, 1 + Math.floor(streak / 3));

/** An over that cleared its target gives a lost wicket back before overs 6, 11, 16 …: every fifth over survived. */
export const wicketBack = (over: number, wickets: number): boolean => over > 1 && (over - 1) % 5 === 0 && wickets < WICKETS;

/** How long a ball is in the air against the first over's: each over is quicker, and it never gets below a blink. */
export const paceOf = (over: number): number => Math.max(0.36, over <= 11 ? 1 - (over - 1) * 0.045 : 0.55 - (over - 11) * 0.02);

/** What each over asks for. From the eighth on, more than six sixes: a run of boundaries has to carry it. */
const CHASE = [6, 9, 12, 16, 21, 28, 36, 46, 58, 72, 90, 110, 135, 165] as const;
const LAST_CHASE = 165;
export const targetOf = (over: number): number => CHASE[over - 1] ?? Math.round(LAST_CHASE * 1.22 ** (over - CHASE.length));

/** A ball's kind: how long it flies against a length ball, where it pitches, how it bends in the air or off the pitch. */
interface Kind {
  readonly t: number;
  /** Where along its way it pitches; null for a yorker, which does not. */
  readonly b: number | null;
  readonly curve?: number;
  readonly turn?: number;
  /** Bowled almost as soon as the last one is done. */
  readonly rush?: boolean;
}
const KINDS = {
  length: { t: 1, b: 0.62 },
  slower: { t: 1.45, b: 0.56 },
  swing: { t: 0.97, b: 0.64, curve: 0.17 },
  spin: { t: 1.28, b: 0.55, turn: 0.13 },
  yorker: { t: 0.8, b: null },
  quick: { t: 0.84, b: 0.66, rush: true },
} as const satisfies Record<string, Kind>;

/** What each over can bowl; from the fifth on, everything. */
const DECKS: readonly (readonly (keyof typeof KINDS)[])[] = [
  ['length'],
  ['length', 'length', 'slower'],
  ['length', 'swing', 'swing', 'slower'],
  ['spin', 'spin', 'length', 'slower', 'swing'],
  ['length', 'swing', 'spin', 'slower', 'yorker', 'quick'],
];

export interface Delivery {
  /** Milliseconds from the hand to the bat. */
  readonly flight: number;
  /** Milliseconds the bowler holds it first. */
  readonly wait: number;
  readonly pitch: number | null;
  readonly curve: number;
  readonly turn: number;
  /** The first balls of an innings carry a closing ring that shows when to swing. */
  readonly guide: boolean;
}

/** The same numbers for the same seed, so an innings can be bowled again exactly as it was. */
function seeded(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Ball `ball` (from 0) of over `over` (from 1) of the innings `seed` names. */
export function delivery(seed: number, over: number, ball: number): Delivery {
  const r = seeded(seed * 1009 + over * 31 + ball * 7);
  r();
  const deck = DECKS[Math.min(over, DECKS.length) - 1]!;
  const kind: Kind = KINDS[deck[Math.floor(r() * deck.length)]!];
  const pace = paceOf(over);
  return {
    flight: Math.round(1020 * pace * kind.t * lerp(0.95, 1.05, r())),
    wait: Math.round(lerp(600, 1200, r()) * (0.7 + 0.3 * pace) * (kind.rush ? 0.45 : 1)),
    pitch: kind.b,
    curve: kind.curve ?? 0,
    turn: kind.turn ?? 0,
    guide: over === 1 || (over === 2 && ball < 3),
  };
}

/** What a best score makes of its batter. */
const TITLES = [
  [0, 'Gully batter'],
  [75, 'Club batter'],
  [200, 'District batter'],
  [400, 'State batter'],
  [750, 'India batter'],
  [1500, 'Legend'],
] as const;

export const titleOf = (score: number): string => TITLES.findLast(([at]) => score >= at)?.[1] ?? TITLES[0][1];
export const nextTitle = (score: number): readonly [number, string] | null => TITLES.find(([at]) => at > score) ?? null;

/** The scores the board stops to call out. */
export const TONS = [
  [100, 'CENTURY!'],
  [200, 'DOUBLE TON!'],
  [300, 'TRIPLE TON!'],
  [500, '500 UP!'],
  [1000, '1000 UP!'],
  [1500, '1500 UP!'],
  [2000, '2000 UP!'],
  [2500, '2500 UP!'],
  [3000, '3000 UP!'],
] as const;

const runsWord = (n: number): string => `${n} more run${n === 1 ? '' : 's'}`;
const article = (word: string): string => (/^[aeiou]/i.test(word) ? 'an' : 'a');

/**
 * Bhai's one line after an innings: what it made of the batter, or how far it was from their best. `best` is the best
 * after this innings; `fresh` says this innings set it.
 */
export function verdict({ runs, best, fresh }: { runs: number; best: number; fresh: boolean }): string {
  if (fresh) {
    const up = nextTitle(best);
    if (!up) return 'Legend. Nobody bats like this.';
    const gap = up[0] - best;
    return `${titleOf(best)} now. ${runsWord(gap)} make${gap === 1 ? 's' : ''} you ${article(up[1])} ${up[1]}.`;
  }
  if (runs === 0) return 'A duck. I have seen worse.';
  if (runs === best) return 'Level with your best. One more.';
  return `${best - runs} short of your best. One more.`;
}
