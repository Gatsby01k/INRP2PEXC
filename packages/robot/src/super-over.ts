/**
 * SuperCricket with Bhai — the rules, as figures. Nothing here touches a page or a database, and nothing is imported: the
 * scene in the browser (`engine.ts`) plays by them, the server scores a posted innings by them again (`play.ts`), and the
 * tests read them. It is a file of its own in the package (`@inrp2p/robot/super-over`) so the browser takes these few
 * lines and none of the robot's.
 *
 * One innings with no end to it. Every over of six balls asks for a number of runs; an over that falls short costs a
 * wicket, and so does a ball that is missed. Three wickets. Boundaries in a row raise what every run is worth, up to
 * five times, and anything less than a boundary lets it go. Each over is quicker than the last and asks for more, so an
 * innings always ends — the only question is how far it got.
 *
 * ADR 0048: a day has its own balls — the same for everybody who bats on that day in India — and an innings is told to
 * the server as its swings alone (`Tap`), so the score on a table is one the server counted itself.
 *
 * ADR 0049: from `SCAMS_FROM` some balls are scams — a fake UTR, a chargeback, a frozen account — that look like any other
 * ball until late in the air. Left alone, a scam is blocked and is worth a four; touched, it is a wicket.
 */

export type Hit = 1 | 2 | 4 | 6;
/** What a ball came to: runs off the bat, the stumps, or a scam left alone (blocked). */
export type Result = Hit | 'W' | 'B';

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

// ── An innings, as its swings ──────────────────────────────────────────────────────────────────────────────────────────

/**
 * One ball's swing: whole milliseconds from the ball reaching the bat, early being negative — or null for a ball nobody
 * swung at before it was past (`WINDOW.late`). An innings is the list of them, in the order they were bowled.
 */
export type Tap = number | null;

/** The earliest a swing can be: no ball is in the air longer than this. */
export const EARLIEST_TAP = -2000;
/** More balls than any innings has: the best there can be is out before its twentieth over. */
export const MAX_BALLS = 240;

export const isTap = (v: unknown): v is Tap => v === null || (typeof v === 'number' && Number.isInteger(v) && v >= EARLIEST_TAP && v <= WINDOW.late);

/** What a swing came to, and whether it was the perfect six. A scam is blocked by no swing at all; any swing is out. */
export function meet(tap: Tap, scam = false): { readonly result: Result; readonly perfect: boolean } {
  if (scam) return { result: tap === null ? 'B' : 'W', perfect: false };
  if (tap === null || tap > WINDOW.late) return { result: 'W', perfect: false };
  const result = judge(tap);
  return { result, perfect: result === 6 && isPerfect(tap) };
}

/** An innings as it stands: the figures, and nothing of how it looks. */
export interface Innings {
  /** The over being bowled, from 1; 0 before the first. */
  readonly over: number;
  /** Balls bowled in this over. */
  readonly i: number;
  readonly overRuns: number;
  /** What this over asks for. */
  readonly target: number;
  readonly runs: number;
  /** Wickets in hand. */
  readonly wickets: number;
  /** Boundaries in a row. */
  readonly streak: number;
  readonly mult: number;
  readonly topMult: number;
  readonly sixes: number;
  readonly fours: number;
  readonly perfects: number;
  /** Scams left alone, and scams swung at. */
  readonly blocked: number;
  readonly scammed: number;
}

export const OPENING: Innings = {
  over: 0, i: 0, overRuns: 0, target: 0, runs: 0, wickets: WICKETS, streak: 0, mult: 1, topMult: 1, sixes: 0, fours: 0, perfects: 0, blocked: 0, scammed: 0,
};

/** The figures alone, whatever else the thing passed in carries: the scene keeps its innings among much else. */
const figures = (s: Innings): Innings => ({
  over: s.over, i: s.i, overRuns: s.overRuns, target: s.target, runs: s.runs, wickets: s.wickets,
  streak: s.streak, mult: s.mult, topMult: s.topMult, sixes: s.sixes, fours: s.fours, perfects: s.perfects, blocked: s.blocked, scammed: s.scammed,
});

/** The next over begins: its target, and a wicket back where one is owed. */
export function openOver(s: Innings): Innings {
  const over = s.over + 1;
  return { ...figures(s), over, i: 0, overRuns: 0, target: targetOf(over), wickets: s.wickets + (wicketBack(over, s.wickets) ? 1 : 0) };
}

/**
 * A ball is bowled and swung at, or not. Runs are worth what the run of boundaries had made them before this ball; a
 * boundary adds to the run, anything less ends it, and the stumps end it and take a wicket. A scam left alone is worth
 * a four and counts in the run as one; a scam swung at is a wicket like the stumps.
 */
export function ball(s: Innings, tap: Tap, scam = false): Innings {
  const { result, perfect } = meet(tap, scam);
  if (result === 'W') return { ...figures(s), i: s.i + 1, wickets: s.wickets - 1, streak: 0, mult: 1, scammed: s.scammed + (scam ? 1 : 0) };
  if (result === 'B') {
    const gain = BLOCK_RUNS * s.mult;
    const streak = s.streak + 1;
    const mult = Math.max(s.mult, multOf(streak));
    return { ...figures(s), i: s.i + 1, runs: s.runs + gain, overRuns: s.overRuns + gain, streak, mult, topMult: Math.max(s.topMult, mult), blocked: s.blocked + 1 };
  }
  const gain = (perfect ? PERFECT_RUNS : result) * s.mult;
  const boundary = result >= 4;
  const streak = boundary ? s.streak + 1 : 0;
  const mult = boundary ? Math.max(s.mult, multOf(streak)) : 1;
  return {
    ...figures(s), i: s.i + 1, runs: s.runs + gain, overRuns: s.overRuns + gain, streak, mult, topMult: Math.max(s.topMult, mult),
    sixes: s.sixes + (result === 6 ? 1 : 0), fours: s.fours + (result === 4 ? 1 : 0), perfects: s.perfects + (perfect ? 1 : 0),
  };
}

/** The over's six balls are bowled: one that fell short of its target costs a wicket. The run of boundaries carries over. */
export function closeOver(s: Innings): Innings {
  return s.overRuns >= s.target ? figures(s) : { ...figures(s), wickets: s.wickets - 1 };
}

export interface Scorecard extends Innings {
  /** Balls bowled in the whole innings. */
  readonly balls: number;
  /** All out — or stopped where it stood, with wickets in hand. */
  readonly out: boolean;
}

/**
 * An innings played again from its swings, the way the scene plays it: ball, then the over's end, then the next over.
 * It may stop anywhere — a game makes way for a price — but nothing is bowled after the last wicket. On a day with
 * scams (`scamsOn`), the day's balls say which of them were scams.
 */
export function replay(taps: readonly Tap[], day?: string | null): Scorecard {
  const scams = scamsOn(day);
  const seed = scams && day ? daySeed(day) : 0;
  let s = openOver(OPENING);
  let out = false;
  for (const tap of taps) {
    if (out) throw new RangeError('a ball after the last wicket');
    s = ball(s, tap, scams && isScam(seed, s.over, s.i));
    if (s.wickets <= 0) out = true;
    else if (s.i >= BALLS) {
      s = closeOver(s);
      if (s.wickets <= 0) out = true;
      else s = openOver(s);
    }
  }
  return { ...s, balls: taps.length, out };
}

/** How many met balls it takes to call an innings too true, and how narrow their scatter has to be. */
export const TRUE_SAMPLE = 18;
export const TRUE_SPREAD_MS = 9;

/**
 * Whether an innings was swung closer to the ball, ball after ball, than a hand gets. A person's swings scatter around
 * the ball by tens of milliseconds however good they are — the screen alone redraws every sixteen; a script's do not.
 * Measured on the balls that were met, around their own middle, so a hand that is steadily early or late is not it.
 */
export function tooTrue(taps: readonly Tap[]): boolean {
  const met = taps.filter((t): t is number => t !== null && t >= -WINDOW.one && t <= WINDOW.late);
  if (met.length < TRUE_SAMPLE) return false;
  const mean = met.reduce((a, b) => a + b, 0) / met.length;
  const spread = Math.sqrt(met.reduce((a, b) => a + (b - mean) ** 2, 0) / met.length);
  return spread < TRUE_SPREAD_MS;
}

// ── A day's balls ───────────────────────────────────────────────────────────────────────────────────────────────────

const IST_MS = 19_800_000;

/** India's calendar day at a moment, `YYYY-MM-DD`: the balls change at midnight in India. */
export const dayOf = (at: Date | number): string => new Date(Number(at) + IST_MS).toISOString().slice(0, 10);

export const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;

/** The seed that names a day's balls (`delivery`): one for everybody who bats that day. */
export function daySeed(day: string): number {
  let h = 0x811c9dc5;
  for (const c of `super-over:${day}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  return h >>> 1;
}

/** "Sun 6 Dec", as a day is said on the page and in a line sent to a friend. */
export function dayLabel(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  const week = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getUTCDay()]!;
  const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]!;
  return `${week} ${d.getUTCDate()} ${month}`;
}

// ── The balls ──────────────────────────────────────────────────────────────────────────────────────────────────────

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
  /** A scam ball (ADR 0049): what it turns out to be, and when it shows itself. Null for a clean ball. */
  readonly scam: Scam | null;
}

// ── Scam balls (ADR 0049) ───────────────────────────────────────────────────────────────────────────────────────────

/**
 * The first day bowled with scams. Every day before it keeps the balls it was bowled, and its innings are counted again
 * without them. It is a day after the release that brings them, so no page still running the game without scams posts
 * an innings on a day the server counts with them.
 */
export const SCAMS_FROM = '2026-12-08';

/** Whether a day's balls include scams. An innings counted with no day to it (`replay(taps)`) has none. */
export const scamsOn = (day: string | null | undefined): boolean => typeof day === 'string' && day >= SCAMS_FROM;

/** A blocked scam is worth this, before the run of boundaries multiplies it — and it counts in that run as a boundary. */
export const BLOCK_RUNS = 4;

/** What a scam ball turns out to be, as its tag reads. Each is a way people lose money in P2P trades. */
export const SCAMS = ['FAKE UTR', 'CHARGEBACK', 'FROZEN', 'PAY FIRST', 'OTP PLS', 'EDITED SS', '3RD PARTY', 'WRONG NET'] as const;

export interface Scam {
  /** Which scam it is: an index into `SCAMS`. */
  readonly kind: number;
  /** Milliseconds before it reaches the bat that it shows itself: until then it looks like any other ball. */
  readonly shows: number;
}

/** No scam shows itself later than this before the bat: a hand needs about a quarter of a second to hold back a swing. */
export const SCAM_NOTICE_MS = 340;

/**
 * Whether ball `ball` of over `over` is a scam. None in the first over; exactly one in the second, so the first is met
 * early and alone; from the third, more as the overs go on, and not two in a row before the sixth.
 */
export function isScam(seed: number, over: number, ball: number): boolean {
  if (over < 2) return false;
  if (over === 2) return ball === 1 + Math.floor(seeded(seed * 7919 + over * 131)() * 4);
  const draw = scamDraw(seed, over, ball);
  if (draw >= Math.min(0.3, 0.1 + 0.025 * over)) return false;
  return over >= 6 || ball === 0 || !isScam(seed, over, ball - 1);
}

/** The ball's own fifth number: the four before it are its kind, its pace and its wait (`delivery`). */
function scamDraw(seed: number, over: number, ball: number): number {
  const r = seeded(seed * 1009 + over * 31 + ball * 7);
  r();
  r();
  r();
  r();
  return r();
}

/** When a scam shows itself: from the hand in the second over, then later in the air each over, never under the notice. */
function showsAt(over: number, flight: number): number {
  const share = over <= 2 ? 1 : over <= 4 ? 0.72 : over <= 7 ? 0.58 : over <= 10 ? 0.48 : 0.4;
  return Math.max(SCAM_NOTICE_MS, Math.round(flight * share));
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

/** Ball `ball` (from 0) of over `over` (from 1) of the innings `seed` names; with scams on a day that has them. */
export function delivery(seed: number, over: number, ball: number, scams = false): Delivery {
  const r = seeded(seed * 1009 + over * 31 + ball * 7);
  r();
  const deck = DECKS[Math.min(over, DECKS.length) - 1]!;
  const kind: Kind = KINDS[deck[Math.floor(r() * deck.length)]!];
  const pace = paceOf(over);
  const flight = Math.round(1020 * pace * kind.t * lerp(0.95, 1.05, r()));
  const wait = Math.round(lerp(600, 1200, r()) * (0.7 + 0.3 * pace) * (kind.rush ? 0.45 : 1));
  const scam = scams && isScam(seed, over, ball);
  // The two numbers after the scam's own draw (`scamDraw`) pick which scam it is.
  r();
  return {
    flight,
    wait,
    pitch: kind.b,
    curve: kind.curve ?? 0,
    turn: kind.turn ?? 0,
    guide: over === 1 || (over === 2 && ball < 3 && !scam),
    scam: scam ? { kind: Math.floor(r() * SCAMS.length), shows: showsAt(over, flight) } : null,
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
