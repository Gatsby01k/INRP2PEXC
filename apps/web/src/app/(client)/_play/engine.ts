/**
 * SuperCricket with Bhai — the scene and the innings (the rules are `rules.ts`).
 *
 * One upright stage. The scene — the LED board, Bhai, the ground, the ball — is one canvas; the score and the words lie
 * over it as elements the stage's own markup names with `data-so` (`SuperOver.tsx`). The game writes into those and
 * nothing else on the page, and `destroy` takes back everything it started: its frames, its listeners, its sound.
 *
 * Time is the page's own clock, not the frame's: a ball is due at a moment, and a swing is judged by the moment the
 * finger went down. A slow frame draws late; it never moves the ball's time.
 *
 * Nothing moves while there is nothing to show: the frames stop between innings and start again with the next thing.
 */
import { BALLS, type Delivery, type Hit, OPENING, PERFECT_RUNS, type Result, TONS, type Tap, WINDOW, ball, closeOver, delivery, isPerfect, meet, openOver, paceOf, titleOf, verdict } from '@inrp2p/robot/super-over';
import { strip } from '../../(public)/_landing/led/font.ts';
import { bestScore } from './best.ts';
import { createSound } from './sound.ts';

/** Bhai's frames: his real figure in the cricket kit, one picture a pose. */
export const POSES = ['hello', 'ready', 'swing', 'six', 'four', 'out', 'fire', 'ton'] as const;
export type Pose = (typeof POSES)[number];

export interface Pictures {
  readonly poses: Readonly<Record<Pose, string>>;
  readonly ball: string;
  /** The ball's picture is wider than the ball in it by this much. */
  readonly ballFill: number;
}

export interface Stage {
  /** The stage's element: the canvas, the scoreboard and the sheets are inside it, named by `data-so`. */
  readonly root: HTMLElement;
  readonly pictures: Pictures;
  /** Class names for what the game adds to the stage as it goes: what a hit was worth, and how it was timed. */
  readonly classes: { readonly plus: string; readonly tag: string };
  /** Called once if the game cannot go on drawing: it has stopped, and whoever put it on the page takes it off. */
  readonly onCrash?: ((error: unknown) => void) | undefined;
  /**
   * Whose balls are bowled: a day's (`daySeed`), the same in every innings — or asked again as each innings begins, so a
   * page left open past midnight bowls the new day's. Left out, each innings has its own.
   */
  readonly seed?: number | (() => number) | undefined;
  /** The line over the game's name before an innings. Left out, the batter's best, or that the game is for the wait. */
  readonly intro?: string | undefined;
  /** Told each time an innings ends or makes way, if a ball of it was bowled. */
  readonly onInnings?: ((played: Played) => void) | undefined;
}

/** An innings as the server scores it (ADR 0048): the balls it was bowled, and every ball's swing. */
export interface Played {
  readonly seed: number;
  readonly taps: readonly Tap[];
  /** What the scene counted, for the page to show at once; the server counts again from the swings. */
  readonly runs: number;
  readonly over: number;
  /** All out, or stopped where it stood. */
  readonly out: boolean;
}

export interface Game {
  /**
   * Something the person came here for has arrived. The ball in the air is called off, the innings is kept as it
   * stands, and the board says what came — the first of `board`'s wordings it is wide enough for.
   */
  makeWay(board: readonly string[]): void;
  /** What lies on the sheet changed (the day's table answered): it is measured again, and set smaller if it must be. */
  refit(): void;
  destroy(): void;
}

/** Said on the stage each time a ball is bowled: `detail.arrive` is when it reaches the bat, on the page's clock. */
export const BALL_EVENT = 'superover:ball';

type Phase = 'intro' | 'play' | 'done' | 'away';
/** A ball in the over's row: what it came to, a perfect six apart. */
type Mark = Result | 'P';

interface Point {
  x: number;
  y: number;
}
/** The ball somewhere on its way: where it is, how large, and where its shadow lies on the ground. */
interface Spot extends Point {
  r: number;
  gx: number;
  gy: number;
  lift: number;
}
interface Ball {
  readonly d: Delivery;
  stage: 'wait' | 'fly' | 'hit';
  readonly born: number;
  readonly release: number;
  readonly arrive: number;
  tapped: boolean;
  settled: boolean;
  bounced: boolean;
  delta: number;
  result: Result | null;
  /** The game clock when it was hit, and where. */
  at: number;
  from: Spot | null;
}
interface Part extends Point {
  vx: number;
  vy: number;
  g: number;
  w: number;
  h: number;
  turn: number;
  spin: number;
  color: string;
  age: number;
  life: number;
  round: boolean;
}
interface Ring extends Point {
  at: number;
  size: number;
  color: string;
}
interface Layout {
  W: number;
  H: number;
  dpr: number;
  board: { x: number; y: number; w: number; h: number; pitch: number };
  /** Bhai's picture: its size and its top left corner. */
  sw: number;
  sh: number;
  sx: number;
  sy: number;
  /** The ground's edge, and how far it dips at the sides. */
  hy: number;
  dip: number;
  /** Where the bat meets the ball. */
  sweet: Point;
  /** The ball's radius in the hand and at the bat. */
  R0: number;
  R1: number;
  start: Point;
  g0: Point;
  g1: Point;
  stumps: { x: number; base: number; h: number; gap: number; w: number };
}

const COLS = 74;
const ROWS = 11;
/** The pictures are this shape. */
const SPRITE = { w: 1400, h: 750 };
const BRAND = '#F04E23';
const BLUE = '#1f55c4';
const INK = '#121317';

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const easeOut = (t: number): number => 1 - (1 - t) ** 3;
const easeBack = (t: number): number => 1 + 2.3 * (t - 1) ** 3 + 1.3 * (t - 1) ** 2;
const flag = (el: HTMLElement, name: string, on: boolean): void => {
  if (on) el.dataset[name] = '';
  else delete el.dataset[name];
};
const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
/** Whether the board is wide enough for a wording. */
export const onBoard = (text: string): boolean => (strip(text)[0]?.length ?? 0) <= COLS - 1;
/** The first of the wordings that the board is wide enough for. */
export const fits = (...texts: readonly string[]): string => texts.find(onBoard) ?? texts[texts.length - 1] ?? '';

export function mount({ root, pictures, classes, onCrash, seed, intro, onInnings }: Stage): Game {
  const part = <T extends HTMLElement = HTMLElement>(name: string): T => {
    const found = root.querySelector<T>(`[data-so="${name}"]`);
    if (!found) throw new Error(`SuperCricket: the stage has no "${name}"`);
    return found;
  };
  const canvas = part<HTMLCanvasElement>('scene');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('SuperCricket: no canvas to draw on');
  const ctx = context;
  const el = {
    need: part('need'), mult: part('mult'), pips: part('pips'), runs: part('runs'), best: part('best'),
    slots: part('slots'), wkts: part('wkts'), hint: part('hint'),
    eyebrow: part('eyebrow'), play: part<HTMLButtonElement>('play'),
    how: part('how'), total: part('total'), side: part('side'), verdict: part('verdict'), stats: part('stats'), again: part<HTMLButtonElement>('again'),
    kept: part('kept'), move: part<HTMLButtonElement>('move'),
    sound: part<HTMLButtonElement>('sound'),
  };
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sound = createSound();
  const gone = new AbortController();
  const listening = { signal: gone.signal };
  const timeouts = new Set<number>();
  let dead = false;

  const G = {
    phase: 'intro' as Phase,
    /** Names this innings' balls. */
    seed: 0,
    innings: 0,
    best: bestScore.read(),
    /** The best before this innings began. */
    was: 0,
    ...OPENING, marks: [] as Mark[],
    /** This innings' swings, ball by ball, as the server will score them. */
    taps: [] as Tap[],
    /** What this innings has already been told about: its best beaten, the tons it passed. */
    passedBest: true, tons: 0,
    live: null as Ball | null,
    sprite: 'hello' as Pose, spriteAt: -1e6, ghost: null as Pose | null,
    board: { text: 'SUPERCRICKET', blinkAt: -1e6 },
    pitch: 0, heat: 0, ember: 0,
    shake: 0, shakeAt: 0, punchAt: -1e6,
    stumpsAt: null as number | null,
    parts: [] as Part[], rings: [] as Ring[], timers: [] as { at: number; fn: () => void }[],
    until: 0,
  };
  const buzz = (pattern: number | number[]): void => {
    try {
      navigator.vibrate?.(pattern);
    } catch {
      // No motor here.
    }
  };

  // ── Pictures: the ball and the three frames an innings starts with come first; the rest follow ───────────────────
  const IMG = new Map<Pose | 'ball', HTMLImageElement>();
  const load = (name: Pose | 'ball', src: string): Promise<void> => {
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
    IMG.set(name, img);
    return img.decode().catch(() => {});
  };
  const first = Promise.all([load('ball', pictures.ball), load('hello', pictures.poses.hello), load('ready', pictures.poses.ready), load('swing', pictures.poses.swing)]);
  for (const pose of POSES) {
    if (!IMG.has(pose)) void load(pose, pictures.poses[pose]).then(() => !dead && wake());
  }
  /** A picture once it can be drawn. */
  const picture = (name: Pose | 'ball'): HTMLImageElement | null => {
    const img = IMG.get(name);
    return img && img.complete && img.naturalWidth > 0 ? img : null;
  };

  // ── Where things stand ──────────────────────────────────────────────────────────────────────────────────────────
  const L: Layout = {
    W: 0, H: 0, dpr: 1, board: { x: 0, y: 0, w: 0, h: 0, pitch: 0 }, sw: 0, sh: 0, sx: 0, sy: 0, hy: 0, dip: 0,
    sweet: { x: 0, y: 0 }, R0: 0, R1: 0, start: { x: 0, y: 0 }, g0: { x: 0, y: 0 }, g1: { x: 0, y: 0 }, stumps: { x: 0, base: 0, h: 0, gap: 0, w: 0 },
  };
  const layers = new Map<string, HTMLCanvasElement>();
  function layout(): void {
    const W = root.clientWidth;
    const H = root.clientHeight;
    if (!W || !H) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const pad = 14;
    const pitch = (W - pad * 2) / COLS;
    const board = { x: pad, y: 54, w: W - pad * 2, h: pitch * ROWS, pitch };
    const sw = Math.min(W * 1.22, H * (H < 640 ? 0.57 : 0.64));
    const sh = (sw * SPRITE.h) / SPRITE.w;
    const sx = W * 0.6 - sw / 2;
    const sy = board.y + board.h + 4 - sh * 0.03;
    const hy = sy + sh * 0.9;
    const dip = sh * 0.07;
    const sweet = { x: sx + sw * 0.134, y: sy + sh * 0.504 };
    const R0 = W * 0.1;
    const R1 = sw * 0.027;
    const start = { x: W * 0.31, y: H - Math.max(158, H * 0.21) };
    Object.assign(L, {
      W, H, dpr, board, sw, sh, sx, sy, hy, dip, sweet, R0, R1, start,
      g0: { x: start.x, y: start.y + R0 * 1.5 },
      g1: { x: sweet.x, y: hy + dip * 0.8 },
      stumps: { x: sweet.x + sw * 0.004, base: hy + sh * 0.09, h: sh * 0.275, gap: sw * 0.021, w: Math.max(3, sw * 0.0095) },
    } satisfies Layout);
    // The sheets start where the ground does, and the first-ball hint stands under the board.
    root.style.setProperty('--ground', `${Math.round(hy + dip)}px`);
    root.style.setProperty('--hint', `${Math.round(board.y + board.h + 14)}px`);
    layers.clear();
    fit();
  }
  /** A sheet taller than its room first drops what it can do without (`data-tight`), then is set smaller, whole. */
  function fit(): void {
    for (const box of root.querySelectorAll<HTMLElement>('[data-so-fit]')) {
      box.style.cssText = '';
      delete box.dataset.tight;
      if (!box.offsetParent) continue;
      // Measured by where the last thing ends: a sheet still rising into place reads taller than it is.
      const need = (): number => {
        const last = [...box.children].reverse().find((c): c is HTMLElement => c instanceof HTMLElement && c.offsetParent !== null);
        return last ? last.offsetTop + last.offsetHeight - box.offsetTop : 0;
      };
      const room = box.clientHeight;
      if (need() > room + 1) box.dataset.tight = '';
      const tall = need();
      if (tall <= room + 1) continue;
      const k = Math.max(0.7, room / tall);
      box.style.cssText = `width:${100 / k}%;height:${100 / k}%;transform:scale(${k})`;
    }
  }
  /** The ground's edge at x: a low hill, highest in the middle. */
  function crest(x: number): number {
    const t = clamp((x + 30) / (L.W + 60), 0, 1);
    return L.hy + L.dip - 2 * t * (1 - t) * L.dip * 1.7;
  }
  /** The ball on its way: p is 0 at the hand and 1 at the bat. It shrinks as it goes, as from the bowler's end. */
  function ballAt(p: number, d: Delivery): Spot {
    const k = L.R0 / L.R1;
    const s = 1 / (1 + (k - 1) * p);
    const f = (1 - s) / (1 - 1 / k);
    const q = clamp(p, 0, 1);
    const turned = d.pitch === null ? 0 : q < d.pitch ? q / d.pitch : (1 - q) / (1 - d.pitch);
    const bend = (d.curve ? d.curve * Math.sin(Math.PI * q ** 0.85) : 0) + d.turn * turned;
    const gx = lerp(L.g0.x, L.g1.x, f) + bend * L.W * (0.3 + 0.7 * s);
    const gy = lerp(L.g0.y, L.g1.y, f);
    const h0 = L.g0.y - L.start.y;
    const h1 = (L.g1.y - L.sweet.y) * k;
    let h: number;
    if (d.pitch === null) h = lerp(h0, h1, p) + Math.sin(Math.PI * q) * h0 * 0.5;
    else if (p < d.pitch) h = h0 * (1 - (p / d.pitch) ** 2);
    else h = h1 * ((p - d.pitch) / (1 - d.pitch)) ** 0.85;
    return { x: gx, y: gy - h * s, r: L.R0 * s, gx, gy, lift: h * s };
  }

  // ── The LED board ───────────────────────────────────────────────────────────────────────────────────────────────
  function rounded(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    c.beginPath();
    if ('roundRect' in c) {
      c.roundRect(x, y, w, h, r);
      return;
    }
    const old: CanvasRenderingContext2D = c;
    old.moveTo(x + r, y);
    old.arcTo(x + w, y, x + w, y + h, r);
    old.arcTo(x + w, y + h, x, y + h, r);
    old.arcTo(x, y + h, x, y, r);
    old.arcTo(x, y, x + w, y, r);
    old.closePath();
  }
  /** The board's face and each wording are painted once and kept, at the screen's own density. */
  function layer(key: string, paint: (x: CanvasRenderingContext2D) => void): HTMLCanvasElement {
    let made = layers.get(key);
    if (!made) {
      made = document.createElement('canvas');
      made.width = Math.ceil(L.board.w * L.dpr);
      made.height = Math.ceil(L.board.h * L.dpr);
      const x = made.getContext('2d');
      if (x) {
        x.scale(L.dpr, L.dpr);
        paint(x);
      }
      layers.set(key, made);
    }
    return made;
  }
  function drawBoard(): void {
    const b = L.board;
    const p = b.pitch;
    const face = layer('', (x) => {
      const g = x.createRadialGradient(b.w * 0.24, -b.h * 0.4, 0, b.w * 0.24, -b.h * 0.4, b.w * 1.1);
      g.addColorStop(0, '#2a2c33');
      g.addColorStop(0.46, '#111215');
      g.addColorStop(1, '#050506');
      x.fillStyle = g;
      rounded(x, 0, 0, b.w, b.h, 14);
      x.fill();
      x.fillStyle = 'rgba(255,255,255,0.075)';
      for (let r = 1; r < ROWS - 1; r++) {
        for (let c = 1; c < COLS - 1; c++) {
          x.beginPath();
          x.arc((c + 0.5) * p, (r + 0.5) * p, p * 0.17, 0, 7);
          x.fill();
        }
      }
    });
    ctx.save();
    ctx.shadowColor = 'rgba(18,19,23,0.35)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 12;
    ctx.drawImage(face, b.x, b.y, b.w, b.h);
    ctx.restore();
    const since = clock - G.board.blinkAt;
    if (since < 900 && Math.floor(since / 150) % 2 === 1) return;
    const text = G.board.text;
    const words = layer(text, (x) => {
      const bits = strip(text);
      const left = Math.floor((COLS - (bits[0]?.length ?? 0) + 1) / 2);
      const passes: readonly (readonly [number, string])[] = [[p * 0.95, 'rgba(255,110,60,0.13)'], [p * 0.37, '#ff8a5c']];
      for (const [radius, fill] of passes) {
        x.fillStyle = fill;
        bits.forEach((row, r) => {
          for (let c = 0; c < row.length; c++) {
            if (row[c] !== '#') continue;
            x.beginPath();
            x.arc((left + c + 0.5) * p, (r + 2.5) * p, radius, 0, 7);
            x.fill();
          }
        });
      }
    });
    ctx.drawImage(words, b.x, b.y, b.w, b.h);
  }
  function say(text: string, blink = false): void {
    G.board = { text, blinkAt: blink ? clock : -1e6 };
    if (blink) G.until = Math.max(G.until, clock + 950);
  }

  // ── Drawing the scene ───────────────────────────────────────────────────────────────────────────────────────────
  /** A run of boundaries warms the air behind Bhai. */
  function drawHeat(): void {
    if (G.heat < 0.01) return;
    const x = L.sx + L.sw * 0.5;
    const y = L.sy + L.sh * 0.5;
    const g = ctx.createRadialGradient(x, y, L.sw * 0.08, x, y, L.sw * 0.62);
    g.addColorStop(0, `rgba(255,120,50,${0.5 * G.heat})`);
    g.addColorStop(0.55, `rgba(255,150,80,${0.2 * G.heat})`);
    g.addColorStop(1, 'rgba(255,150,80,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, L.board.y + L.board.h, L.W, L.hy + L.dip - L.board.y - L.board.h);
  }
  function drawStumps(): void {
    const s = L.stumps;
    const t = G.stumpsAt === null ? -1 : clock - G.stumpsAt;
    const e = t < 0 ? 0 : easeOut(clamp(t / 420, 0, 1));
    for (let i = -1; i <= 1; i++) {
      ctx.save();
      ctx.translate(s.x + i * s.gap + i * e * s.gap * 0.5, s.base - e * (i === 0 ? s.h * 0.12 : 0));
      ctx.rotate(e * (i === 0 ? -0.42 : i * 0.7));
      const g = ctx.createLinearGradient(-s.w / 2, 0, s.w / 2, 0);
      g.addColorStop(0, '#4f81ee');
      g.addColorStop(1, '#173f9c');
      ctx.fillStyle = g;
      rounded(ctx, -s.w / 2, -s.h, s.w, s.h, s.w / 2);
      ctx.fill();
      ctx.restore();
    }
    if (t < 0) {
      ctx.fillStyle = BRAND;
      for (const i of [-1, 0]) {
        rounded(ctx, s.x + i * s.gap - s.w * 0.2, s.base - s.h - s.w * 0.75, s.gap + s.w * 0.4, s.w * 0.75, s.w * 0.37);
        ctx.fill();
      }
    }
  }
  function drawBhai(): void {
    // A frame still on its way is stood in for by the stance, so Bhai is never missing from his own game.
    const frame = picture(G.sprite) ?? picture('ready') ?? picture('hello');
    if (!frame) return;
    const t = clock - G.spriteAt;
    const pop = calm ? 1 : 1 + 0.035 * (1 - easeOut(clamp(t / 170, 0, 1)));
    ctx.save();
    ctx.translate(L.sx + L.sw / 2, L.sy + L.sh);
    ctx.scale(pop, pop);
    const ghost = G.ghost && t < 80 ? picture(G.ghost) : null;
    if (ghost) {
      ctx.globalAlpha = 0.4 * (1 - t / 80);
      ctx.drawImage(ghost, -L.sw / 2, -L.sh, L.sw, L.sh);
      ctx.globalAlpha = 1;
    }
    ctx.drawImage(frame, -L.sw / 2, -L.sh, L.sw, L.sh);
    ctx.restore();
  }
  function pose(name: Pose, ghost: Pose | null = null): void {
    if (G.sprite === name) return;
    G.ghost = ghost;
    G.sprite = name;
    G.spriteAt = clock;
    G.until = Math.max(G.until, clock + 200);
  }
  function ground(): void {
    const { W, H, hy, dip } = L;
    ctx.beginPath();
    ctx.moveTo(-30, hy + dip);
    ctx.quadraticCurveTo(W * 0.5, hy + dip - dip * 1.7, W + 30, hy + dip);
    ctx.lineTo(W + 30, H + 30);
    ctx.lineTo(-30, H + 30);
    ctx.closePath();
  }
  function drawGround(): void {
    const { W, H, hy, dip } = L;
    const g = ctx.createLinearGradient(0, hy, 0, H);
    g.addColorStop(0, '#F5592C');
    g.addColorStop(0.3, BRAND);
    g.addColorStop(1, '#B93814');
    ground();
    ctx.fillStyle = g;
    ctx.fill();
    if (G.pitch > 0.01) {
      // The pitch, laid from the stumps towards the player while an innings is on.
      ctx.save();
      ground();
      ctx.clip();
      ctx.globalAlpha = G.pitch;
      const far = { x: L.stumps.x, y: crest(L.stumps.x) - 2, half: L.sw * 0.062 };
      const near = { x: W * 0.27, y: H + 30, half: W * 0.33 };
      const edge = (f: number, side: number): [number, number] => [lerp(far.x + side * far.half, near.x + side * near.half, f), lerp(far.y, near.y, f)];
      const lane = ctx.createLinearGradient(0, far.y, 0, near.y);
      lane.addColorStop(0, '#ffe9cf');
      lane.addColorStop(1, '#ffd9b4');
      ctx.fillStyle = lane;
      ctx.beginPath();
      ctx.moveTo(...edge(0, -1));
      ctx.lineTo(...edge(0, 1));
      ctx.lineTo(...edge(1, 1));
      ctx.lineTo(...edge(1, -1));
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = Math.max(1.5, dip * 0.12);
      ctx.beginPath();
      ctx.moveTo(...edge(0.085, -1));
      ctx.lineTo(...edge(0.085, 1));
      ctx.stroke();
      ctx.restore();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-30, hy + dip);
    ctx.quadraticCurveTo(W * 0.5, hy + dip - dip * 1.7, W + 30, hy + dip);
    ctx.stroke();
  }
  function paintBall(x: number, y: number, r: number, spin: number, alpha = 1, glow = 0): void {
    if (alpha <= 0 || r <= 0) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    if (glow > 0) {
      ctx.shadowColor = `rgba(255,96,32,${0.9 * glow})`;
      ctx.shadowBlur = r * 1.4 * L.dpr;
    }
    const img = picture('ball');
    if (img) {
      ctx.rotate(spin);
      ctx.drawImage(img, -r * pictures.ballFill, -r * pictures.ballFill, r * 2 * pictures.ballFill, r * 2 * pictures.ballFill);
    } else {
      ctx.fillStyle = '#c8401a';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, 7);
      ctx.fill();
    }
    ctx.restore();
  }
  function shade(x: number, y: number, r: number, lift: number): void {
    const a = 0.26 * clamp(1 - lift / (r * 9), 0.25, 1);
    ctx.fillStyle = `rgba(90,24,4,${a})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.05, r * 0.32, 0, 0, 7);
    ctx.fill();
  }
  /** After the bat: where each result sends the ball. */
  function flown(b: Ball, f: Spot): { x: number; y: number; r: number; a: number; spin: number; tail: number } {
    const t = clock - b.at;
    const { W, H, hy } = L;
    const field = H - hy;
    if (b.result === 6) {
      const q = clamp(t / 720, 0, 1);
      return { x: lerp(f.x, W * 0.74, q), y: lerp(f.y, -H * 0.2, q ** 0.85), r: f.r * (1 + 6 * q * q), a: 1, spin: q * 14, tail: 1 - q * 0.4 };
    }
    if (b.result === 4) {
      const q = clamp(t / 640, 0, 1);
      return { x: lerp(f.x, W + 80, q ** 1.15), y: lerp(f.y, lerp(hy + field * 0.1, hy + field * 0.5, q), clamp(q * 5, 0, 1)), r: f.r * (1 + 1.9 * q), a: 1, spin: q * 20, tail: 1 - q * 0.5 };
    }
    if (b.result === 'W') {
      const q = clamp(t / 360, 0, 1);
      return { x: f.x + q * L.sw * 0.05, y: lerp(f.y, L.stumps.base - L.stumps.h * 0.35, clamp(q * 4, 0, 1)) + q * L.sh * 0.06, r: f.r, a: 1 - q, spin: q * 5, tail: 0 };
    }
    const q = easeOut(clamp(t / 760, 0, 1));
    const to = b.result === 2 ? { x: W * 0.86, y: hy + field * 0.24 } : { x: W * 0.55, y: hy + field * 0.15 };
    return { x: lerp(f.x, to.x, q), y: lerp(f.y, to.y, clamp(q * 2.6, 0, 1)), r: f.r * (1 + 0.5 * q), a: clamp(2.2 - t / 520, 0, 1), spin: q * 9, tail: 0 };
  }
  /** Where the bat meets the ball. */
  function ring(a: number): void {
    ctx.lineWidth = 2;
    ctx.strokeStyle = `rgba(240,78,35,${a})`;
    ctx.beginPath();
    ctx.arc(L.sweet.x, L.sweet.y, L.R1 + 3, 0, 7);
    ctx.stroke();
  }
  function drawBall(now: number): void {
    const b = G.live;
    if (!b) return;
    const glow = G.mult > 1 ? 0.5 + 0.12 * G.mult : 0;
    if (b.stage === 'wait') {
      const at = ballAt(0, b.d);
      const e = easeBack(clamp((now - b.born) / 240, 0, 1));
      ring(0.45 * clamp(e, 0, 1));
      shade(at.gx, at.gy, at.r * e, at.lift);
      paintBall(at.x, at.y, at.r * e, 0, 1, glow);
      return;
    }
    if (b.stage === 'fly') {
      const p = (now - b.release) / b.d.flight;
      const at = ballAt(p, b.d);
      const fade = p > 1 ? clamp(1 - (p - 1) / 0.32, 0, 1) : 1;
      if (!b.tapped && p < 1) {
        const a = clamp((p - 0.08) / 0.2, 0, 1);
        ring(lerp(0.45, 0.9, a));
        if (b.d.guide) {
          // The first balls: a ring that closes on the bat as the ball gets there.
          ctx.strokeStyle = `rgba(18,19,23,${0.7 * a})`;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(L.sweet.x, L.sweet.y, L.R1 + 3 + (1 - p) * L.W * 0.2, 0, 7);
          ctx.stroke();
        }
      }
      if (p <= 1) shade(at.gx, at.gy, at.r, at.lift);
      if (!calm) {
        for (let i = 3; i >= 1; i--) {
          const g = ballAt(Math.max(0, p - i * 0.022), b.d);
          paintBall(g.x, g.y, g.r, p * 9, 0.14 * fade * clamp((at.r - L.R1 * 1.3) / L.R1, 0, 1));
        }
      }
      paintBall(at.x, at.y, at.r, p * 9, fade, glow);
      return;
    }
    if (!b.from) return;
    const at = flown(b, b.from);
    if (at.tail > 0 && !calm) {
      const g = ctx.createLinearGradient(b.from.x, b.from.y, at.x, at.y);
      g.addColorStop(0, 'rgba(240,78,35,0)');
      g.addColorStop(1, `rgba(240,78,35,${0.7 * at.tail})`);
      ctx.strokeStyle = g;
      ctx.lineCap = 'round';
      ctx.lineWidth = at.r * (G.mult > 1 ? 1 : 0.7);
      ctx.beginPath();
      ctx.moveTo(b.from.x, b.from.y);
      ctx.lineTo(at.x, at.y);
      ctx.stroke();
    }
    paintBall(at.x, at.y, at.r, at.spin, at.a, at.tail > 0 ? glow : 0);
  }
  function drawSparks(dt: number): void {
    G.rings = G.rings.filter((r) => clock - r.at < 380);
    for (const r of G.rings) {
      const q = (clock - r.at) / 380;
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = 1 - q;
      ctx.lineWidth = 5 * (1 - q) + 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.size * (0.25 + easeOut(q)), 0, 7);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    G.parts = G.parts.filter((p) => p.age < p.life && p.y < L.H + 40);
    for (const p of G.parts) {
      p.age += dt;
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.turn += p.spin * dt;
      ctx.save();
      ctx.globalAlpha = clamp((p.life - p.age) / 300, 0, 1);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.turn);
      ctx.fillStyle = p.color;
      if (p.round) {
        ctx.beginPath();
        ctx.arc(0, 0, p.w, 0, 7);
        ctx.fill();
      } else ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.turn * 1.7)) + 1);
      ctx.restore();
    }
  }
  function confetti(count: number): void {
    if (calm) return;
    const colors = [BRAND, BLUE, INK, '#ffb38f', '#fff'];
    for (let i = 0; i < count; i++) {
      const side = i % 2 ? 1 : -1;
      G.parts.push({
        x: side < 0 ? -10 : L.W + 10, y: L.hy - Math.random() * L.sh * 0.3,
        vx: -side * (0.12 + Math.random() * 0.42), vy: -(0.45 + Math.random() * 0.6), g: 0.0016,
        w: 5 + Math.random() * 6, h: 8 + Math.random() * 8, turn: Math.random() * 6, spin: (Math.random() - 0.5) * 0.02,
        color: colors[i % colors.length] ?? BRAND, age: 0, life: 1500 + Math.random() * 900, round: false,
      });
    }
  }
  function puff(x: number, y: number, count: number, color: string, size: number): void {
    if (calm) return;
    for (let i = 0; i < count; i++) {
      const way = Math.random() * 6.283;
      const speed = 0.06 + Math.random() * 0.2;
      G.parts.push({ x, y, vx: Math.cos(way) * speed, vy: Math.sin(way) * speed - 0.05, g: 0.0004, w: size * (0.5 + Math.random()), h: 0, round: true, turn: 0, spin: 0, color, age: 0, life: 320 + Math.random() * 200 });
    }
  }
  function ember(): void {
    const x = L.sx + L.sw * lerp(0.3, 0.72, Math.random());
    G.parts.push({ x, y: crest(x) - 2, vx: (Math.random() - 0.5) * 0.04, vy: -(0.06 + Math.random() * 0.1), g: -0.00012, w: 1.5 + Math.random() * 2.5, h: 0, round: true, turn: 0, spin: 0, color: Math.random() < 0.5 ? BRAND : '#ffb38f', age: 0, life: 700 + Math.random() * 600 });
  }
  function shake(power: number): void {
    if (calm) return;
    G.shake = power;
    G.shakeAt = clock;
  }

  // ── The clock: time after the bat stops for a breath on a clean hit ─────────────────────────────────────────────
  let raf = 0;
  let last = 0;
  let clock = 0;
  let holdUntil = 0;
  const later = (ms: number, fn: () => void): void => {
    G.timers.push({ at: clock + ms, fn });
  };
  const warmth = (): number => (G.phase === 'play' && G.mult > 1 ? 0.4 + 0.15 * G.mult : 0);
  const busy = (): boolean =>
    G.phase === 'play' || G.timers.length > 0 || G.parts.length > 0 || G.rings.length > 0 || clock < G.until
    || G.pitch > 0 || G.shake > 0 || Math.abs(G.heat - warmth()) > 0.005;
  function frame(now: number): void {
    raf = 0;
    if (dead) return;
    try {
      const dt = performance.now() < holdUntil ? 0 : Math.min(64, now - (last || now));
      last = now;
      clock += dt;
      step(now, dt);
      draw(now, dt);
      if (busy()) raf = requestAnimationFrame(frame);
      else last = 0;
    } catch (error) {
      // A game that cannot draw stops here rather than fail on every frame, and says so once.
      dead = true;
      onCrash?.(error);
    }
  }
  function wake(): void {
    if (!raf && !dead) raf = requestAnimationFrame(frame);
  }
  function draw(now: number, dt: number): void {
    if (!L.W) return;
    ctx.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
    ctx.clearRect(0, 0, L.W, L.H);
    const punch = clock - G.punchAt;
    if (punch < 200 && !calm) {
      const s = 1 + 0.03 * (1 - punch / 200);
      ctx.translate(L.W / 2, L.hy);
      ctx.scale(s, s);
      ctx.translate(-L.W / 2, -L.hy);
    }
    if (G.shake > 0) {
      const t = clock - G.shakeAt;
      const a = G.shake * Math.exp(-t / 110);
      if (a < 0.25) G.shake = 0;
      else ctx.translate(Math.sin(t * 0.11) * a, Math.cos(t * 0.13) * a * 0.7);
    }
    drawBoard();
    drawHeat();
    drawStumps();
    drawBhai();
    drawGround();
    drawBall(now);
    drawSparks(dt);
  }
  function step(now: number, dt: number): void {
    for (let i = 0; i < G.timers.length; ) {
      const timer = G.timers[i];
      if (timer && timer.at <= clock) {
        G.timers.splice(i, 1);
        timer.fn();
      } else i++;
    }
    const want = G.phase === 'play' ? 1 : 0;
    G.pitch = clamp(G.pitch + clamp(want - G.pitch, -dt / 380, dt / 380), 0, 1);
    const warm = warmth();
    G.heat += clamp(warm - G.heat, -dt / 300, dt / 500);
    if (warm > 0 && !calm) {
      G.ember += dt;
      const every = 130 - G.mult * 14;
      while (G.ember > every) {
        G.ember -= every;
        ember();
      }
    }
    const b = G.live;
    if (!b || G.phase !== 'play') return;
    if (b.stage === 'wait' && now >= b.release) {
      b.stage = 'fly';
      sound.whoosh(b.d.flight);
    }
    if (b.stage !== 'fly') return;
    const p = (now - b.release) / b.d.flight;
    if (b.d.pitch !== null && !b.bounced && p >= b.d.pitch) {
      b.bounced = true;
      const at = ballAt(b.d.pitch, b.d);
      puff(at.gx, at.gy, 4, 'rgba(255,255,255,0.55)', at.r * 0.15);
    }
    if (b.tapped && !b.settled && now >= b.arrive) {
      if (b.result === 'W') bowled(b, now, 'Too early');
      else settle(b, now);
    } else if (!b.tapped && now >= b.arrive + WINDOW.late) bowled(b, now, 'Too late');
  }

  // ── The innings: chase every over; three wickets ────────────────────────────────────────────────────────────────
  function swing(at: number): void {
    const b = G.live;
    if (G.phase !== 'play' || !b || b.tapped || b.stage !== 'fly') return;
    // Whole milliseconds: the server counts the innings from the same swings the batter was shown.
    const delta = Math.round(at - b.arrive);
    // A swing after the ball is past is no swing: the stumps already have it.
    if (delta > WINDOW.late) return;
    b.tapped = true;
    b.delta = delta;
    b.result = meet(delta).result;
    flag(el.hint, 'gone', true);
    pose('swing', 'ready');
    // A ball still on its way is met when it gets here; one that is here is met now.
    if (b.result !== 'W' && (at >= b.arrive || b.result >= 4)) settle(b, at);
    else sound.swish();
  }
  function settle(b: Ball, now: number): void {
    const base = b.result;
    if (base === null || base === 'W') return;
    const from = ballAt(clamp((now - b.release) / b.d.flight, 0, 1.2), b.d);
    b.settled = true;
    b.stage = 'hit';
    b.at = clock;
    b.from = from;
    const perfect = base === 6 && isPerfect(b.delta);
    // The figures are the rules' own (`ball`), so what the server counts from these swings is what stands here.
    const before = { runs: G.runs, mult: G.mult };
    G.taps.push(b.delta);
    Object.assign(G, ball(G, b.delta));
    const gain = G.runs - before.runs;
    const lit = G.mult > before.mult;
    // A run of boundaries ends: the multiplier goes with it.
    if (base < 4 && before.mult > 1) sound.fizz();
    mark(perfect ? 'P' : base);
    tag(perfect ? 'Perfect' : `${b.delta < 0 ? 'Early' : 'Late'} ${Math.round(Math.abs(b.delta))} ms`, perfect ? 'perfect' : 'hit', from);
    plus(gain, base, from, perfect);
    G.rings.push({ x: from.x, y: from.y, at: clock, size: L.R1 * (base >= 4 ? 5 : 3), color: base === 6 ? BRAND : base === 4 ? BLUE : INK });
    puff(from.x, from.y, base >= 4 ? 9 : 4, base === 6 ? BRAND : INK, L.R1 * 0.2);
    let hold: number;
    if (base === 6) {
      holdUntil = performance.now() + (calm ? 0 : 110);
      G.punchAt = clock;
      shake(11);
      sound.crack(1);
      sound.roar(0.9);
      sound.ladder(G.streak);
      if (perfect) sound.ping();
      buzz(perfect ? [25, 40, 25, 40, 40] : [25, 40, 25]);
      say(perfect ? 'PERFECT SIX' : 'SIX!', true);
      later(170, () => pose(G.mult > 1 ? 'fire' : 'six'));
      later(60, () => confetti(G.mult > 1 ? 70 : 44));
      hold = 1250;
    } else if (base === 4) {
      holdUntil = performance.now() + (calm ? 0 : 75);
      shake(6);
      sound.crack(0.85);
      sound.roar(0.5);
      sound.ladder(G.streak);
      buzz(25);
      say('FOUR!', true);
      later(170, () => pose('four'));
      hold = 1050;
    } else {
      shake(2.5);
      sound.crack(0.5);
      buzz(12);
      say(base === 2 ? '2 RUNS' : '1 RUN');
      later(300, () => pose('ready'));
      hold = 850;
    }
    // What the hit brought with it, one after another on the board.
    const news: (() => void)[] = [];
    if (lit) {
      news.push(() => {
        say(`X${G.mult} ON FIRE`, true);
        sound.fire();
        bump(el.mult);
      });
    }
    const ton = TONS.filter(([at]) => G.runs >= at).length;
    const call = TONS[ton - 1]?.[1];
    if (ton > G.tons && call) {
      G.tons = ton;
      news.push(() => {
        say(call, true);
        pose('ton');
        confetti(90);
        sound.fanfare();
        buzz([30, 50, 30, 50, 60]);
      });
    }
    if (!G.passedBest && G.runs > G.was) {
      G.passedBest = true;
      news.push(() => {
        say('NEW BEST!', true);
        sound.chime();
        confetti(30);
      });
    }
    news.forEach((tell, k) => later(700 + k * 800, tell));
    later(Math.max(720, hold * (0.6 + 0.4 * paceOf(G.over))) + news.length * 800, next);
  }
  function bowled(b: Ball, now: number, why: string): void {
    // Swung too early, or never: the stumps either way — a wicket, and the end of a run of boundaries.
    const tap: Tap = b.tapped ? b.delta : null;
    const hot = G.mult > 1;
    G.taps.push(tap);
    Object.assign(G, ball(G, tap));
    if (hot) sound.fizz();
    b.tapped = true;
    b.settled = true;
    b.result = 'W';
    b.stage = 'hit';
    b.at = clock;
    b.from = ballAt((now - b.release) / b.d.flight, b.d);
    G.stumpsAt = clock;
    G.until = Math.max(G.until, clock + 500);
    flag(el.hint, 'gone', true);
    const s = L.stumps;
    for (const i of [-1, 1]) {
      G.parts.push({ x: s.x + i * s.gap * 0.5, y: s.base - s.h, vx: i * (0.08 + Math.random() * 0.1), vy: -(0.34 + Math.random() * 0.12), g: 0.0015, w: s.gap + s.w * 0.4, h: s.w * 0.75, turn: 0, spin: i * 0.02, color: BRAND, age: 0, life: 1100, round: false });
    }
    G.rings.push({ x: s.x, y: s.base - s.h * 0.6, at: clock, size: L.R1 * 3.4, color: INK });
    shake(7);
    sound.clatter();
    sound.groan();
    buzz(70);
    say(G.wickets > 0 ? 'BOWLED!' : 'ALL OUT', true);
    pose('out');
    mark('W');
    restart(el.wkts, 'jolt');
    tag(why, 'out', L.sweet);
    if (G.wickets === 1) later(850, () => say('LAST WICKET', true));
    later(G.wickets === 1 ? 1800 : G.wickets > 0 ? 1300 : 1500, next);
  }
  function mark(result: Mark): void {
    flag(el.need, 'edge', false);
    G.marks.push(result);
    hud();
  }
  /** Plays an element's one-shot animation again from its start. */
  function restart(node: HTMLElement, name: string): void {
    delete node.dataset[name];
    void node.offsetWidth;
    node.dataset[name] = '';
  }
  const bump = (node: HTMLElement): void => restart(node, 'bump');
  /** What the hit was worth leaves the bat for the scoreboard; the runs count when it lands. */
  function plus(gain: number, base: Hit, from: Spot, perfect: boolean): void {
    const land = (): void => {
      if (dead) return;
      el.runs.textContent = String(G.runs);
      bump(el.runs);
      standing();
      sound.tick();
    };
    if (calm || typeof root.animate !== 'function') {
      land();
      return;
    }
    const chip = document.createElement('span');
    chip.className = classes.plus;
    chip.dataset.r = String(base);
    if (perfect) chip.dataset.p = '';
    chip.textContent = `+${gain}`;
    root.append(chip);
    const box = root.getBoundingClientRect();
    const to = el.runs.getBoundingClientRect();
    const x0 = clamp(from.x, 52, L.W - 52);
    const y0 = from.y - L.sh * 0.36;
    const at = (x: number, y: number, s: number): string => `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${s})`;
    const flight = chip.animate(
      [
        { transform: at(x0, y0 + 20, 0.4), opacity: 0 },
        { transform: at(x0, y0 - 8, 1.2), opacity: 1, offset: 0.2 },
        { transform: at(x0, y0 - 12, 1), opacity: 1, offset: 0.5 },
        { transform: at(to.right - box.left - to.width / 2, to.top - box.top + to.height / 2, 0.5), opacity: 0.3 },
      ],
      { duration: 620, easing: 'cubic-bezier(0.3, 0.7, 0.3, 1)' },
    );
    flight.onfinish = flight.oncancel = () => {
      chip.remove();
      land();
    };
  }
  /** How the tap was timed, said where the eye is: by the bat. */
  function tag(text: string, kind: 'hit' | 'perfect' | 'out', at: Point): void {
    const chip = document.createElement('span');
    chip.className = classes.tag;
    chip.dataset.k = kind;
    chip.textContent = text;
    root.append(chip);
    const x = clamp(at.x + L.sw * 0.02, 64, L.W - 64);
    const y = at.y + L.sh * (kind === 'out' ? -0.3 : -0.2);
    const place = (dy: number, s: number): string => `translate(${x}px, ${y + dy}px) translate(-50%, -50%) scale(${s})`;
    if (calm || typeof chip.animate !== 'function') {
      chip.style.transform = place(0, 1);
      const t = window.setTimeout(() => {
        timeouts.delete(t);
        chip.remove();
      }, 900);
      timeouts.add(t);
      return;
    }
    chip.animate(
      [
        { transform: place(8, 0.7), opacity: 0 },
        { transform: place(0, 1), opacity: 1, offset: 0.12 },
        { transform: place(0, 1), opacity: 1, offset: 0.8 },
        { transform: place(-6, 1), opacity: 0 },
      ],
      { duration: 1000, easing: 'ease-out' },
    ).onfinish = () => chip.remove();
  }
  /** Under the runs: the score this innings is chasing. */
  function standing(): void {
    el.best.textContent = G.was === 0 ? '' : G.runs > G.was ? 'New best' : `Best ${G.was}`;
  }
  function hud(): void {
    el.slots.replaceChildren(
      ...Array.from({ length: BALLS }, (_, i) => {
        const li = document.createElement('li');
        const m = G.marks[i];
        if (m === 'P') {
          li.dataset.r = '6';
          li.dataset.p = '';
          li.textContent = '6';
        } else if (m !== undefined) {
          li.dataset.r = String(m);
          li.textContent = String(m);
        } else if (i === G.i) li.dataset.now = '';
        return li;
      }),
    );
    [...el.wkts.children].forEach((stump, i) => {
      if (stump instanceof HTMLElement) flag(stump, 'lost', i >= G.wickets);
    });
    el.wkts.setAttribute('aria-label', `Wickets left: ${G.wickets}`);
    const need = G.target - G.overRuns;
    const left = BALLS - G.i;
    el.need.textContent = need <= 0 ? `Over ${G.over} · chased` : left > 0 ? `Over ${G.over} · need ${need} off ${left}` : `Over ${G.over} · short by ${need}`;
    el.mult.hidden = G.mult < 2;
    el.mult.textContent = `×${G.mult}`;
    const lit = G.mult >= 5 ? 3 : G.streak % 3;
    [...el.pips.children].forEach((pip, i) => {
      if (pip instanceof HTMLElement) flag(pip, 'on', i < lit);
    });
  }
  function next(): void {
    if (G.phase !== 'play') return;
    if (G.wickets <= 0) {
      finish();
      return;
    }
    if (G.i >= BALLS) {
      endOver();
      return;
    }
    G.stumpsAt = null;
    pose('ready');
    const need = G.target - G.overRuns;
    const left = BALLS - G.i;
    // The over's last ball with the target still in reach: the board and the heart say so.
    const edge = left === 1 && need > 0 && need <= PERFECT_RUNS * G.mult;
    say(need > 0 ? fits(`NEED ${need} OFF ${left}`, `${need} OFF ${left}`) : G.mult > 1 ? `X${G.mult} ON FIRE` : fits(`${G.runs} RUNS`, String(G.runs)), edge);
    if (edge) {
      sound.heart();
      buzz([18, 120, 18]);
    }
    flag(el.need, 'edge', edge);
    bowl(delivery(G.seed, G.over, G.i));
  }
  function bowl(d: Delivery): void {
    const now = performance.now();
    const arrive = now + d.wait + d.flight;
    G.live = { d, stage: 'wait', born: now, release: now + d.wait, arrive, tapped: false, settled: false, bounced: false, delta: 0, result: null, at: 0, from: null };
    root.dispatchEvent(new CustomEvent(BALL_EVENT, { detail: { arrive } }));
  }
  function startOver(): void {
    const had = G.wickets;
    Object.assign(G, openOver(G));
    G.marks = [];
    G.live = null;
    G.stumpsAt = null;
    pose('ready');
    const back = G.wickets > had;
    if (back) {
      say('WICKET BACK', true);
      sound.chime();
      later(900, () => say(`OVER ${G.over}`));
    } else say(`OVER ${G.over}`);
    hud();
    later(back ? 1600 : 750, next);
  }
  function endOver(): void {
    const short = G.target - G.overRuns;
    G.live = null;
    Object.assign(G, closeOver(G));
    if (short <= 0) {
      say('CLEARED!', true);
      sound.chime();
      pose('four');
      later(950, startOver);
      return;
    }
    say(G.wickets > 0 ? fits(`SHORT BY ${short}`, 'SHORT') : 'ALL OUT', true);
    sound.groan();
    buzz(50);
    shake(4);
    pose('out');
    restart(el.wkts, 'jolt');
    hud();
    if (G.wickets === 1) later(850, () => say('LAST WICKET', true));
    later(G.wickets === 1 ? 1800 : 1300, G.wickets > 0 ? startOver : finish);
  }
  /** The innings as the server will score it. One in which no ball was bowled is not told. */
  function tell(out: boolean): void {
    if (G.taps.length === 0) return;
    try {
      onInnings?.({ seed: G.seed, taps: [...G.taps], runs: G.runs, over: G.over, out });
    } catch {
      // Whoever listens has failed; the game has not.
    }
  }
  /** The innings' runs become the best when they beat it. */
  function keep(runs: number): void {
    if (runs <= G.best) return;
    G.best = runs;
    bestScore.save(runs);
  }
  let ready = false;
  let wanted = false;
  /** Play, as soon as there is something to play with: a tap before the pictures are in is kept, not lost. */
  function ask(): void {
    sound.wake();
    if (G.phase === 'play' || G.phase === 'away') return;
    if (ready) play();
    else {
      wanted = true;
      flag(el.play, 'wait', true);
    }
  }
  function play(): void {
    wanted = false;
    flag(el.play, 'wait', false);
    sound.tick();
    Object.assign(G, {
      phase: 'play' as Phase, seed: (typeof seed === 'function' ? seed() : seed) ?? Math.floor(Math.random() * 2 ** 31), ...OPENING, marks: [], taps: [],
      was: G.best, passedBest: G.best === 0, tons: 0,
      live: null, stumpsAt: null, timers: [], parts: [], rings: [],
    });
    G.innings += 1;
    el.runs.textContent = '0';
    // The hint is for a first innings: a batter with a score to their name has seen it.
    flag(el.hint, 'gone', G.best > 0 || G.innings > 1);
    root.dataset.phase = 'play';
    // No button keeps the keyboard while the ball is in the air.
    root.focus({ preventScroll: true });
    standing();
    startOver();
    wake();
  }
  function finish(): void {
    const runs = G.runs;
    const fresh = runs > 0 && runs > G.was;
    G.phase = 'done';
    G.live = null;
    G.stumpsAt = null;
    G.timers = [];
    keep(runs);
    tell(true);
    pose(fresh ? 'six' : runs === 0 ? 'out' : 'hello');
    say(fits(plural(runs, 'RUN'), String(runs)));
    if (fresh) {
      confetti(48);
      sound.roar(0.9);
    }
    el.how.textContent = `All out in over ${G.over}`;
    el.total.textContent = String(runs);
    el.side.textContent = fresh ? 'New best' : `Best ${G.best}`;
    el.side.hidden = !fresh && G.best === 0;
    flag(el.side, 'new', fresh);
    el.verdict.textContent = verdict({ runs, best: G.best, fresh });
    // Each figure keeps its word when the line breaks on a narrow phone.
    el.stats.textContent = [plural(G.sixes, 'six', 'sixes'), plural(G.fours, 'four'), `${G.perfects} perfect`, ...(G.topMult > 1 ? [`best ×${G.topMult}`] : [])].map((t) => t.replaceAll(' ', '\u00a0')).join(' · ');
    root.dataset.phase = 'done';
    fit();
    el.again.focus({ preventScroll: true });
  }
  function makeWay(board: readonly string[]): void {
    if (G.phase === 'away') {
      say(fits(...board), true);
      wake();
      return;
    }
    const playing = G.phase === 'play';
    const runs = playing ? G.runs : 0;
    G.phase = 'away';
    G.live = null;
    G.stumpsAt = null;
    G.timers = [];
    wanted = false;
    flag(el.play, 'wait', false);
    if (playing) {
      keep(runs);
      tell(false);
    }
    pose('hello');
    say(fits(...board), true);
    sound.chime();
    buzz([30, 60, 30]);
    el.kept.textContent = runs > 0 ? `Game stopped · ${plural(runs, 'run')} kept` : 'Game stopped';
    root.dataset.phase = 'away';
    fit();
    wake();
    el.move.focus({ preventScroll: true });
  }

  // ── Hands ───────────────────────────────────────────────────────────────────────────────────────────────────────
  /** When the finger went down, not when the page got round to it. */
  const stamp = (e: Event): number => (Math.abs(e.timeStamp - performance.now()) < 400 ? e.timeStamp : performance.now());
  root.addEventListener(
    'pointerdown',
    (e) => {
      if (G.phase !== 'play' || (e.target instanceof Element && e.target.closest('button'))) return;
      swing(stamp(e));
    },
    listening,
  );
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.code !== 'Space' && e.code !== 'Enter') return;
      if (G.phase === 'play') {
        e.preventDefault();
        if (!e.repeat) swing(stamp(e));
        return;
      }
      if (G.phase === 'away' || e.repeat || (e.target instanceof Element && e.target.closest('button, a, input, textarea'))) return;
      e.preventDefault();
      ask();
    },
    listening,
  );
  el.play.addEventListener('click', ask, listening);
  el.again.addEventListener('click', ask, listening);
  el.sound.addEventListener(
    'click',
    () => {
      el.sound.setAttribute('aria-pressed', String(sound.toggle()));
      sound.tick();
    },
    listening,
  );
  el.sound.setAttribute('aria-pressed', String(sound.on));
  document.addEventListener(
    'visibilitychange',
    () => {
      // A ball bowled at a hidden page is bowled again.
      const b = G.live;
      if (document.hidden || G.phase !== 'play' || !b || b.tapped) return;
      bowl(b.d);
      last = 0;
      wake();
    },
    listening,
  );

  // Over the game's name: the batter's best and what it makes of them, once there is one.
  el.eyebrow.textContent = intro ?? (G.best > 0 ? `Your best ${G.best} · ${titleOf(G.best)}` : 'While you wait');
  root.dataset.phase = 'intro';
  const observer = new ResizeObserver(() => {
    layout();
    wake();
  });
  observer.observe(root);
  void first.then(() => {
    if (dead) return;
    ready = true;
    layout();
    wake();
    if (wanted) play();
  });
  // The sheets were measured in the fallback face; measure them again in their own.
  void document.fonts?.ready?.then(() => !dead && fit(), () => {});

  return {
    makeWay,
    refit() {
      if (!dead) fit();
    },
    destroy() {
      dead = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      gone.abort();
      observer.disconnect();
      for (const t of timeouts) window.clearTimeout(t);
      for (const chip of root.querySelectorAll(`.${classes.plus}, .${classes.tag}`)) chip.remove();
      G.timers = [];
      G.live = null;
      sound.close();
      layers.clear();
    },
  };
}
