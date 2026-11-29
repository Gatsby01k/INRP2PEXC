import { LED_COLS, LED_ROWS } from '../../(public)/_landing/robot/display.ts';
import { onRows, strip } from '../../(public)/_landing/led/font.ts';

/**
 * Bhai Pot's reels (ADR 0037) as pictures for Bhai's own visor — the LED matrix his words and his eyes are drawn on
 * (`display.ts`), 26 × 16. Three reels of 6 × 9 symbols with a dark gap between them, and the pay line's marks at the
 * edges. Pure: a reel's position is a number of symbols (fractional while it turns); a picture is rows, top first.
 *
 * The symbols are `packages/robot`'s `REEL_SYMBOLS`, in its order: the server draws the result, this only shows it.
 */
export const SYMBOLS = ['BHAI', 'SIX', 'RUPEE', 'HEART', 'STAR', 'USDT'] as const;
export type ReelSymbol = (typeof SYMBOLS)[number];

const W = 6;
const H = 9;
/** Rows from one symbol on a reel to the next: at rest only the symbol on the pay line shows. */
const PITCH = 13;
const LEFT = [2, 10, 18] as const;
const TOP = Math.floor((LED_ROWS - H) / 2);

/** Each symbol, 6 × 9. Bhai is his own face: his two eyes and a smile. */
export const GLYPHS: Record<ReelSymbol, readonly string[]> = {
  BHAI: ['......', '##..##', '##..##', '##..##', '......', '#....#', '.#..#.', '..##..', '......'],
  SIX: ['..###.', '.##...', '##....', '#####.', '##..##', '##..##', '##..##', '.####.', '......'],
  RUPEE: ['######', '....#.', '######', '....#.', '####..', '.##...', '..##..', '...##.', '....##'],
  HEART: ['......', '##..##', '######', '######', '######', '.####.', '..##..', '......', '......'],
  STAR: ['..##..', '..##..', '######', '.####.', '.####.', '##..##', '#....#', '......', '......'],
  USDT: ['######', '######', '..##..', '.####.', '#.##.#', '.####.', '..##..', '..##..', '..##..'],
};

const symbolAt = (k: number): ReelSymbol => SYMBOLS[((k % SYMBOLS.length) + SYMBOLS.length) % SYMBOLS.length]!;

export const indexOf = (s: string): number => Math.max(0, SYMBOLS.indexOf(s as ReelSymbol));

/** The visor with the reels at `pos`: symbol `k` of a reel rests in the window when its position is `k`, and the reel turns downwards. */
export function reelRows(pos: readonly number[], marks = true): string[] {
  const grid = Array.from({ length: LED_ROWS }, () => Array<string>(LED_COLS).fill('.'));
  pos.forEach((p, i) => {
    const left = LEFT[i];
    if (left === undefined) return;
    const base = Math.floor(p);
    for (let k = base - 1; k <= base + 2; k++) {
      const g = GLYPHS[symbolAt(k)];
      const top = Math.round(TOP + (p - k) * PITCH);
      for (let r = 0; r < H; r++) {
        const y = top + r;
        if (y < 0 || y >= LED_ROWS) continue;
        for (let c = 0; c < W; c++) if (g[r]![c] === '#') grid[y]![left + c] = '#';
      }
    }
  });
  if (marks) {
    // The pay line: a small arrow at each edge, pointing at the middle row.
    const mid = TOP + 4;
    for (const y of [mid - 1, mid, mid + 1]) {
      grid[y]![0] = '#';
      grid[y]![LED_COLS - 1] = '#';
    }
    grid[mid]![1] = '#';
    grid[mid]![LED_COLS - 2] = '#';
  }
  return grid.map((r) => r.join(''));
}

/** A few words in the visor's own letters, in the middle (they must fit: 4 letters at most). */
export function textRows(text: string): string[] {
  const rows = onRows(strip(text), LED_ROWS);
  const w = rows[0]!.length - 1;
  const pad = Math.max(0, Math.floor((LED_COLS - w) / 2));
  return rows.map((r) => ('.'.repeat(pad) + r).padEnd(LED_COLS, '.').slice(0, LED_COLS));
}

export const BLANK: readonly string[] = Array.from({ length: LED_ROWS }, () => '.'.repeat(LED_COLS));

/** An ease out that overshoots a little and settles — a reel coming to a stop. */
const settle = (t: number) => {
  const c = 0.9;
  const u = t - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
};
const smooth = (t: number) => 1 - (1 - t) ** 3;

/** A spin of the attract mode: every `PERIOD` one reel steps on by one symbol, in turn, so the face reads as a machine. */
export const ATTRACT_PERIOD = 1_800;
const ATTRACT_STEP = 280;

/**
 * Where the reels stand `elapsed` ms into the attract mode, from `rest`. Only one reel moves at a time and each by one
 * symbol, so the three never show three alike on their own — nothing teases a win nobody drew.
 */
export function attractPos(rest: readonly number[], elapsed: number): number[] {
  const j = Math.floor(Math.max(0, elapsed) / ATTRACT_PERIOD);
  return rest.map((p, i) => {
    // Step m (0-based) starts at (m + 1) × PERIOD and moves reel m % 3: steps 0 … j − 2 are done, step j − 1 is moving.
    const full = countBelow(j - 1, i);
    const current = j >= 1 && (j - 1) % 3 === i ? smooth(Math.min(1, (elapsed - j * ATTRACT_PERIOD) / ATTRACT_STEP)) : 0;
    return p + full + current;
  });
}

/** How many of the steps 0 … n − 1 move reel `i` (step m moves reel m % 3). */
function countBelow(n: number, i: number): number {
  return n > i ? Math.floor((n - 1 - i) / 3) + 1 : 0;
}

export interface SpinPlan {
  readonly from: readonly number[];
  readonly to: readonly number[];
  readonly durations: readonly number[];
}

/** A spin from where the reels stand to the server's result: each reel turns a few times more than the one before, and stops in turn. */
export function spinPlan(from: readonly number[], result: readonly string[]): SpinPlan {
  const to = from.map((f, i) => {
    const start = Math.ceil(f);
    const want = indexOf(result[i] ?? 'BHAI');
    const delta = (((want - start) % SYMBOLS.length) + SYMBOLS.length) % SYMBOLS.length;
    return start + SYMBOLS.length * (3 + i) + delta;
  });
  return { from: [...from], to, durations: from.map((_, i) => 1_150 + i * 450) };
}

/** Where a spin's reels stand `elapsed` ms in. */
export function spinPos(plan: SpinPlan, elapsed: number): number[] {
  return plan.from.map((f, i) => {
    const d = plan.durations[i]!;
    const t = Math.min(1, Math.max(0, elapsed / d));
    return f + (plan.to[i]! - f) * (t >= 1 ? 1 : settle(t));
  });
}

export const spinLength = (plan: SpinPlan): number => Math.max(...plan.durations);
