/**
 * SuperCricket with Bhai — the scene and the innings (the rules are `@inrp2p/robot/super-over`).
 *
 * One upright stage: a ground at dusk. The LED screen over the stands, the crowd in the batter's colours, the boards
 * round the boundary, Bhai at the crease in his side's kit, the ball — one canvas; the score and the words lie over it
 * as elements the stage's own markup names with `data-so` (`SuperOver.tsx`). The game writes into those and nothing else
 * on the page, and `destroy` takes back everything it started: its frames, its listeners, its sound.
 *
 * Time is the page's own clock, not the frame's: a ball is due at a moment, and a swing is judged by the moment the
 * finger went down. A slow frame draws late; it never moves the ball's time. What a hit sets going after the bat — the
 * ball in the air, the crowd, the fireworks — runs on the scene's clock, which a perfect six slows for a breath.
 *
 * Nothing moves while there is nothing to show: the crowd sits still between balls, and the frames stop between innings.
 */
import {
  BALLS, BLOCK_RUNS, type Delivery, type Hit, OPENING, PERFECT_RUNS, SCAMS, TONS, type Tap, WINDOW, ball, closeOver, delivery, isPerfect, meet, openOver, paceOf, titleOf,
  verdict,
} from '@inrp2p/robot/super-over';
import { strip } from '../../(public)/_landing/led/font.ts';
import { bestScore } from './best.ts';
import type { Kit } from './kits.ts';
import { type Moment, bhaiLines } from './lines.ts';
import { createSound } from './sound.ts';

/** Bhai's frames: his real figure in his side's kit, one picture a pose. */
export const POSES = ['hello', 'ready', 'swing', 'six', 'four', 'out', 'fire', 'ton', 'leave', 'shock'] as const;
export type Pose = (typeof POSES)[number];

export interface Pictures {
  readonly poses: Readonly<Record<Pose, string>>;
  readonly ball: string;
  /** The ball's picture is wider than the ball in it by this much. */
  readonly ballFill: number;
}

/**
 * A day India plays (ADR 0050): the board names the match before the first ball, the boards round the ground carry it,
 * and the stands come in both sides' colours, whichever side the batter picked.
 */
export interface MatchStage {
  /** The LED board before the first ball and between innings: "IND v SL". */
  readonly board: string;
  /** The boards round the ground between events. */
  readonly boards: string;
  readonly home: Kit;
  readonly away: Kit;
}

/** Whose balls an innings is bowled: a seed (`daySeed`), and whether its day has scams (`scamsOn`). */
export interface Bowling {
  readonly seed: number;
  readonly scams: boolean;
}

export interface Stage {
  /** The stage's element: the canvas, the scoreboard and the sheets are inside it, named by `data-so`. */
  readonly root: HTMLElement;
  readonly pictures: Pictures;
  /** The side Bhai bats for: the crowd comes in its colours. */
  readonly kit: Kit;
  /** Class names for what the game adds to the stage as it goes: what a hit was worth, how it was timed, a stamp. */
  readonly classes: { readonly plus: string; readonly tag: string; readonly stamp: string };
  /** Called once if the game cannot go on drawing: it has stopped, and whoever put it on the page takes it off. */
  readonly onCrash?: ((error: unknown) => void) | undefined;
  /**
   * Whose balls are bowled, asked as each innings begins — so a page left open past midnight bowls the new day's. Left
   * out, each innings has balls of its own, scams and all.
   */
  readonly bowling?: (() => Bowling) | undefined;
  /** The line over the game's name before an innings. Left out, the batter's best, or that the game is for the wait. */
  readonly intro?: string | undefined;
  /** Told each time an innings ends or makes way, if a ball of it was bowled. */
  readonly onInnings?: ((played: Played) => void) | undefined;
  /** A match day: the ground dressed for India's match. */
  readonly match?: MatchStage | undefined;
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
  /** Bhai bats for another side: his frames, and the crowd's colours. */
  dress(pictures: Pictures, kit: Kit): void;
  destroy(): void;
}

/** Said on the stage each time a ball is bowled: `detail.arrive` is when it reaches the bat, on the page's clock. */
export const BALL_EVENT = 'superover:ball';
export interface BallDetail {
  readonly arrive: number;
  /** A scam: to be left alone. */
  readonly scam: boolean;
}

type Phase = 'intro' | 'play' | 'done' | 'away';
/** A ball in the over's row: what it came to — a perfect six, a blocked scam and a scam swung at apart. */
type Mark = Hit | 'W' | 'P' | 'B' | 'X';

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
  /** A scam has shown itself, and when — on the scene's clock. */
  shown: boolean;
  shownAt: number;
  delta: number;
  result: Hit | 'W' | 'B' | null;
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
  /** Glows as it goes: a spark. */
  glow?: boolean;
}
interface Ring extends Point {
  at: number;
  size: number;
  color: string;
}
/** A place in the stands, where a card is held up or a camera flashes. */
interface Seat extends Point {
  s: number;
}
interface Card extends Seat {
  at: number;
  text: string;
  tilt: number;
}
interface Bulb extends Seat {
  at: number;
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
  /** The stands: from their roof to the ground behind Bhai. */
  stands: { top: number; h: number };
  /** The boards round the boundary: how tall. */
  boards: number;
}

const COLS = 74;
const ROWS = 11;
/** The pictures are this shape. */
const SPRITE = { w: 1400, h: 750 };
const BRAND = '#F04E23';
const BLUE = '#1f55c4';
const INK = '#121317';
const SCAM_RED = '#d81e3a';
/** The crowd is drawn in this many upright strips, so it can stand up a strip at a time. */
const STRIPS = 56;
/** The boards' words between events: what the exchange says to everybody in the ground. */
const BOARDS_IDLE = 'INRP2P · USDT → INR · ESCROW ON EVERY DEAL · NEVER PAY FIRST · ';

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

/** The same numbers for the same seed: the stands are laid out the same way every time they are drawn. */
function seeded(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function mount({ root, pictures: firstPictures, kit: firstKit, classes, onCrash, bowling, intro, onInnings, match }: Stage): Game {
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
    slots: part('slots'), wkts: part('wkts'), hint: part('hint'), say: part('say'),
    eyebrow: part('eyebrow'), play: part<HTMLButtonElement>('play'),
    how: part('how'), total: part('total'), side: part('side'), verdict: part('verdict'), stats: part('stats'), again: part<HTMLButtonElement>('again'),
    kept: part('kept'), move: part<HTMLButtonElement>('move'),
    sound: part<HTMLButtonElement>('sound'),
  };
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sound = createSound();
  const bhai = bhaiLines();
  const gone = new AbortController();
  const listening = { signal: gone.signal };
  const timeouts = new Set<number>();
  let dead = false;
  let pictures = firstPictures;
  let kit = firstKit;
  /** What the board and the boards say when nothing is happening: the game's name and the house's words, or the match. */
  const TITLE = match?.board ?? 'SUPERCRICKET';
  const IDLE = match?.boards ?? BOARDS_IDLE;

  const G = {
    phase: 'intro' as Phase,
    /** Names this innings' balls, and whether its day has scams. */
    seed: 0,
    scams: true,
    innings: 0,
    best: bestScore.read(),
    /** The best before this innings began. */
    was: 0,
    ...OPENING, marks: [] as Mark[],
    /** This innings' swings, ball by ball, as the server will score them. */
    taps: [] as Tap[],
    /** What this innings has already been told about: its best beaten, the tons it passed, its first scam. */
    passedBest: true, tons: 0, metScam: false,
    live: null as Ball | null,
    sprite: 'hello' as Pose, spriteAt: -1e6, ghost: null as Pose | null,
    board: { text: TITLE, blinkAt: -1e6 },
    boards: { text: IDLE, lit: false },
    pitch: 0, heat: 0, ember: 0,
    shake: 0, shakeAt: 0, punchAt: -1e6,
    stumpsAt: null as number | null,
    parts: [] as Part[], rings: [] as Ring[], timers: [] as { at: number; fn: () => void }[],
    /** The crowd: how it moves, since when, and how hard; the cards it holds up, the cameras going off. */
    crowd: { kind: null as 'jump' | 'wave' | 'dip' | null, at: -1e6, power: 0, from: 0 },
    cards: [] as Card[], bulbs: [] as Bulb[],
    /** The floodlights flare on a six. */
    flareAt: -1e6, flare: 0,
    /** A wash of colour over everything, from a moment: red for a wicket, white for a perfect six. */
    flash: { at: -1e6, color: '255,255,255', power: 0 },
    /** The frost of a frozen account: how far it has come over the screen. */
    frost: 0, frostWant: 0,
    /** The last ball of an over, the target in reach: the picture leans in. */
    drama: 0,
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
  let IMG = new Map<Pose | 'ball', HTMLImageElement>();
  const load = (into: Map<Pose | 'ball', HTMLImageElement>, name: Pose | 'ball', src: string): Promise<void> => {
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
    into.set(name, img);
    return img.decode().catch(() => {});
  };
  /** A side's frames: the ball, the stance and the swing first, then the rest; the old side's stand in until the new are in. */
  function fetchFrames(set: Pictures): Promise<void> {
    const next = new Map<Pose | 'ball', HTMLImageElement>();
    const firsts = [load(next, 'ball', set.ball), load(next, 'hello', set.poses.hello), load(next, 'ready', set.poses.ready), load(next, 'swing', set.poses.swing)];
    for (const pose of POSES) {
      if (!next.has(pose)) void load(next, pose, set.poses[pose]).then(() => !dead && wake());
    }
    return Promise.all(firsts).then(() => {
      if (dead || pictures !== set) return;
      IMG = next;
      wake();
    });
  }
  const first = fetchFrames(firstPictures);
  /** A picture once it can be drawn. */
  const picture = (name: Pose | 'ball'): HTMLImageElement | null => {
    const img = IMG.get(name);
    return img && img.complete && img.naturalWidth > 0 ? img : null;
  };

  // ── Where things stand ──────────────────────────────────────────────────────────────────────────────────────────
  const L: Layout = {
    W: 0, H: 0, dpr: 1, board: { x: 0, y: 0, w: 0, h: 0, pitch: 0 }, sw: 0, sh: 0, sx: 0, sy: 0, hy: 0, dip: 0,
    sweet: { x: 0, y: 0 }, R0: 0, R1: 0, start: { x: 0, y: 0 }, g0: { x: 0, y: 0 }, g1: { x: 0, y: 0 }, stumps: { x: 0, base: 0, h: 0, gap: 0, w: 0 },
    stands: { top: 0, h: 0 }, boards: 0,
  };
  const layers = new Map<string, HTMLCanvasElement>();
  let seats: Seat[] = [];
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
    // The stands rise behind Bhai to his shoulders; over them, the sky and the lights.
    const top = Math.round(hy - (hy - (board.y + board.h)) * 0.56);
    Object.assign(L, {
      W, H, dpr, board, sw, sh, sx, sy, hy, dip, sweet, R0, R1, start,
      g0: { x: start.x, y: start.y + R0 * 1.5 },
      g1: { x: sweet.x, y: hy + dip * 0.8 },
      stumps: { x: sweet.x + sw * 0.004, base: hy + sh * 0.09, h: sh * 0.275, gap: sw * 0.021, w: Math.max(3, sw * 0.0095) },
      stands: { top, h: hy + dip + 2 - top },
      boards: Math.max(8, dip * 0.62),
    } satisfies Layout);
    // The sheets start where the ground does; the first-ball hint stands under the board; Bhai speaks from the ground.
    root.style.setProperty('--ground', `${Math.round(hy + dip)}px`);
    root.style.setProperty('--hint', `${Math.round(board.y + board.h + 14)}px`);
    root.style.setProperty('--say', `${Math.round(hy + dip + 12)}px`);
    layers.clear();
    seats = [];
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

  // ── Layers: what is painted once and kept, at the screen's own density ────────────────────────────────────────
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
  function layer(key: string, w: number, h: number, paint: (x: CanvasRenderingContext2D) => void): HTMLCanvasElement {
    let made = layers.get(key);
    if (!made) {
      made = document.createElement('canvas');
      made.width = Math.max(1, Math.ceil(w * L.dpr));
      made.height = Math.max(1, Math.ceil(h * L.dpr));
      const x = made.getContext('2d');
      if (x) {
        x.scale(L.dpr, L.dpr);
        paint(x);
      }
      layers.set(key, made);
    }
    return made;
  }

  // ── The sky, the lights and the stands ─────────────────────────────────────────────────────────────────────────
  function drawSky(): void {
    const { W, stands } = L;
    const g = ctx.createLinearGradient(0, 0, 0, stands.top + 4);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.55, '#fff1e6');
    g.addColorStop(1, '#ffc9a6');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, stands.top + 4);
  }
  /** The two floodlights on the stands' roof: a pylon each, a bank of lamps, and their glow — brighter on a six. */
  function drawLights(): void {
    const { W, stands, board } = L;
    const span = stands.top - (board.y + board.h);
    const lamp = { w: Math.max(22, W * 0.075), h: Math.max(12, W * 0.04) };
    const flare = G.flare;
    for (const at of [0.075, 0.925]) {
      const x = W * at;
      const top = board.y + board.h + span * 0.16;
      ctx.fillStyle = '#8f3a1c';
      ctx.fillRect(x - 1.5, top + lamp.h, 3, stands.top - top - lamp.h + 2);
      const glow = ctx.createRadialGradient(x, top + lamp.h / 2, 2, x, top + lamp.h / 2, lamp.w * (2.2 + 2.6 * flare));
      glow.addColorStop(0, `rgba(255,252,236,${0.75 + 0.25 * flare})`);
      glow.addColorStop(0.35, `rgba(255,236,200,${0.28 + 0.4 * flare})`);
      glow.addColorStop(1, 'rgba(255,220,180,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - lamp.w * 5, top - lamp.w * 4, lamp.w * 10, lamp.w * 8);
      ctx.fillStyle = '#6e2a12';
      rounded(ctx, x - lamp.w / 2, top, lamp.w, lamp.h, 3);
      ctx.fill();
      ctx.fillStyle = `rgba(255,251,238,${0.92 + 0.08 * flare})`;
      const cw = (lamp.w - 6) / 4;
      const ch = (lamp.h - 5) / 2;
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 4; c++) {
          rounded(ctx, x - lamp.w / 2 + 2 + c * (cw + 0.65), top + 2 + r * (ch + 1), cw - 0.6, ch - 0.6, 1.2);
          ctx.fill();
        }
      }
    }
  }
  /** The stands' build: the roof's edge, three tiers, the rails between them. */
  function standsFrame(): HTMLCanvasElement {
    const { W, stands } = L;
    return layer('stands-frame', W, stands.h, (c) => {
      const h = stands.h;
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#9c3a1a');
      g.addColorStop(1, '#7a2a10');
      c.fillStyle = g;
      c.fillRect(0, 0, W, h);
      c.fillStyle = '#5c1d09';
      c.fillRect(0, 0, W, Math.max(2.5, h * 0.035));
      for (const y of [0.345, 0.68]) {
        c.fillStyle = 'rgba(60,16,4,0.55)';
        c.fillRect(0, y * h, W, Math.max(2, h * 0.025));
        c.fillStyle = 'rgba(255,196,160,0.45)';
        c.fillRect(0, y * h - 1, W, 1);
      }
    });
  }
  /** The crowd, a person at a time: a shirt, mostly the side's, and a head. Seats are kept for cards and cameras. */
  function standsCrowd(): HTMLCanvasElement {
    const { W, stands } = L;
    return layer(match ? `crowd:${match.home.id}:${match.away.id}` : `crowd:${kit.id}`, W, stands.h, (c) => {
      const h = stands.h;
      const rnd = seeded(77);
      const scale = clamp(W / 390, 0.8, 1.4);
      // On a match day both sides' fans are in: a few more of India's, as there are in an Indian ground.
      const shirts = match
        ? [match.home.primary, match.home.primary, match.home.primary, match.home.primary, match.home.primary, match.home.secondary, match.away.primary, match.away.primary, match.away.primary, match.away.primary, match.away.secondary, '#ffffff', '#ffffff', BRAND, '#ffd5b8', '#2b2d33']
        : [kit.primary, kit.primary, kit.primary, kit.primary, kit.primary, kit.primary, kit.secondary, kit.secondary, '#ffffff', '#ffffff', BRAND, '#ffd5b8', '#2b2d33', '#ffcf3a', '#3b6fd8', kit.primary];
      const skins = ['#8d5524', '#a0612f', '#c68642', '#6f4220', '#b87444', '#7c4a26'];
      const tiers = [
        { y0: 0.05, y1: 0.33, s: 2.7 },
        { y0: 0.37, y1: 0.665, s: 3.4 },
        { y0: 0.705, y1: 0.99, s: 4.2 },
      ];
      seats = [];
      for (const t of tiers) {
        const s = t.s * scale;
        const rowH = s * 2.05;
        const colW = s * 1.5;
        for (let y = t.y0 * h + s * 1.05; y < t.y1 * h; y += rowH) {
          for (let x = -colW * rnd(); x < W + colW; x += colW * (0.85 + rnd() * 0.3)) {
            if (rnd() < 0.05) continue;
            const shirt = shirts[Math.floor(rnd() * shirts.length)] ?? kit.primary;
            const skin = skins[Math.floor(rnd() * skins.length)] ?? '#8d5524';
            const lean = (rnd() - 0.5) * s * 0.3;
            c.fillStyle = shirt;
            rounded(c, x - s * 0.62 + lean, y - s * 0.08, s * 1.24, s * 1.05, s * 0.42);
            c.fill();
            c.fillStyle = skin;
            c.beginPath();
            c.arc(x + lean, y - s * 0.52, s * 0.4, 0, 7);
            c.fill();
            if (rnd() < 0.35) {
              c.fillStyle = '#1d1410';
              c.beginPath();
              c.arc(x + lean, y - s * 0.66, s * 0.36, Math.PI, 0);
              c.fill();
            }
            seats.push({ x, y: y - s * 0.4, s });
          }
        }
      }
      // A little haze over the far tiers: the stands go back into the evening.
      const haze = c.createLinearGradient(0, 0, 0, h);
      haze.addColorStop(0, 'rgba(255,214,186,0.28)');
      haze.addColorStop(0.5, 'rgba(255,214,186,0.08)');
      haze.addColorStop(1, 'rgba(255,214,186,0)');
      c.fillStyle = haze;
      c.fillRect(0, 0, W, h);
    });
  }
  /** How far a strip of the crowd is off its seats: standing for a boundary, a wave going round, sinking at a wicket. */
  function crowdLift(x: number, k: number): number {
    const c = G.crowd;
    if (!c.kind || calm) return 0;
    const t = clock - c.at;
    if (c.kind === 'jump') {
      if (t > 1600) return 0;
      const env = t < 900 ? 1 : 1 - (t - 900) / 700;
      return -c.power * Math.abs(Math.sin(((t + ((k * 977) % 240)) * Math.PI) / 250)) * env;
    }
    if (c.kind === 'wave') {
      const head = c.from + (t / 1200) * (L.W + 200) * (c.from < 0 ? 1 : -1);
      const d = (x - head) / 34;
      return -c.power * Math.exp(-d * d);
    }
    if (t > 1000) return 0;
    const e = t < 160 ? t / 160 : t > 650 ? 1 - (t - 650) / 350 : 1;
    return c.power * 0.55 * e;
  }
  const crowdSpan = (): number => (G.crowd.kind === 'jump' ? 1600 : G.crowd.kind === 'wave' ? 1300 : 1000);
  function cheer(kind: 'jump' | 'wave' | 'dip', power: number): void {
    if (calm) return;
    G.crowd = { kind, at: clock, power, from: kind === 'wave' ? (Math.random() < 0.5 ? -100 : L.W + 100) : 0 };
    G.until = Math.max(G.until, clock + crowdSpan());
  }
  function drawStands(): void {
    const { W, stands } = L;
    ctx.drawImage(standsFrame(), 0, stands.top, W, stands.h);
    const crowd = standsCrowd();
    const moving = G.crowd.kind !== null && !calm && clock - G.crowd.at < crowdSpan();
    if (!moving) ctx.drawImage(crowd, 0, stands.top, W, stands.h);
    else {
      const unit = crowd.width / STRIPS;
      for (let k = 0; k < STRIPS; k++) {
        const s0 = Math.round(k * unit);
        const s1 = Math.round((k + 1) * unit);
        const x = s0 / L.dpr;
        const w = (s1 - s0) / L.dpr;
        ctx.drawImage(crowd, s0, 0, s1 - s0, crowd.height, x, stands.top + crowdLift(x + w / 2, k), w, stands.h);
      }
    }
    drawCards();
    drawBulbs();
  }
  /** Cards held up in the stands: a 4, a 6 — up fast, held, then down. */
  function holdUp(text: string, count: number): void {
    if (calm || seats.length === 0) return;
    for (let i = 0; i < count; i++) {
      const seat = seats[Math.floor(Math.random() * seats.length)];
      if (!seat) continue;
      G.cards.push({ ...seat, at: clock + Math.random() * 260, text, tilt: (Math.random() - 0.5) * 0.5 });
    }
    G.until = Math.max(G.until, clock + 1700);
  }
  function drawCards(): void {
    if (G.cards.length === 0) return;
    G.cards = G.cards.filter((c) => clock - c.at < 1500);
    const top = L.stands.top;
    for (const c of G.cards) {
      const t = clock - c.at;
      if (t < 0) continue;
      const up = t < 130 ? easeBack(t / 130) : t > 1250 ? 1 - (t - 1250) / 250 : 1;
      const k = Math.floor((c.x / L.W) * STRIPS);
      const y = top + c.y + crowdLift(c.x, k) - c.s * 1.6 * up;
      const w = c.s * 2.7;
      const h = c.s * 3.1;
      ctx.save();
      ctx.translate(c.x, y);
      ctx.rotate(c.tilt + Math.sin(t / 90) * 0.12);
      ctx.scale(up, up);
      ctx.fillStyle = '#fff';
      rounded(ctx, -w / 2, -h / 2, w, h, c.s * 0.4);
      ctx.fill();
      ctx.fillStyle = c.text === '6' ? BRAND : c.text === '4' ? BLUE : INK;
      ctx.font = `800 ${Math.round(h * 0.78)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(c.text, 0, h * 0.04);
      ctx.restore();
    }
  }
  /** Cameras going off in the stands. */
  function flashes(count: number, over: number): void {
    if (calm || seats.length === 0) return;
    for (let i = 0; i < count; i++) {
      const seat = seats[Math.floor(Math.random() * seats.length)];
      if (seat) G.bulbs.push({ ...seat, at: clock + Math.random() * over });
    }
    G.until = Math.max(G.until, clock + over + 200);
  }
  function drawBulbs(): void {
    if (G.bulbs.length === 0) return;
    G.bulbs = G.bulbs.filter((b) => clock - b.at < 160);
    for (const b of G.bulbs) {
      const t = clock - b.at;
      if (t < 0) continue;
      const a = 1 - t / 160;
      const x = b.x;
      const y = L.stands.top + b.y - b.s * 0.4;
      const r = b.s * (1.6 + 2.4 * a);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.2);
      g.addColorStop(0, `rgba(255,255,255,${a})`);
      g.addColorStop(0.3, `rgba(255,250,235,${0.6 * a})`);
      g.addColorStop(1, 'rgba(255,250,235,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r * 2.2, y - r * 2.2, r * 4.4, r * 4.4);
      ctx.strokeStyle = `rgba(255,255,255,${a})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - r * 1.6, y);
      ctx.lineTo(x + r * 1.6, y);
      ctx.moveTo(x, y - r * 1.6);
      ctx.lineTo(x, y + r * 1.6);
      ctx.stroke();
    }
  }
  /** The boards round the boundary: a dark strip along the ground's edge, its words in LEDs. */
  function drawBoards(): void {
    const { W, boards: bh } = L;
    const text = G.boards.text;
    const lit = G.boards.lit;
    const made = layer(`boards:${text}:${lit ? 1 : 0}`, W, L.dip * 2.2 + bh + 4, (c) => {
      const base = L.hy + L.dip - L.dip * 1.7 * 0.5 - bh - 2;
      const yAt = (x: number): number => crest(x) - bh - 1 - base;
      c.fillStyle = '#16171b';
      c.beginPath();
      c.moveTo(0, yAt(0));
      for (let x = 4; x <= W; x += 4) c.lineTo(x, yAt(x));
      for (let x = W; x >= 0; x -= 4) c.lineTo(x, yAt(x) + bh);
      c.closePath();
      c.fill();
      const bits = strip(text);
      const width = bits[0]?.length ?? 1;
      const p = bh / 9;
      c.fillStyle = lit ? '#ffffff' : '#ff8a5c';
      for (let col = 0; col * p < W; col++) {
        const x = (col + 0.5) * p;
        const y0 = yAt(x);
        for (let r = 0; r < bits.length; r++) {
          if (bits[r]?.[col % width] !== '#') continue;
          c.beginPath();
          c.arc(x, y0 + (r + 1.5) * p, p * 0.36, 0, 7);
          c.fill();
        }
      }
    });
    ctx.drawImage(made, 0, L.hy + L.dip - L.dip * 1.7 * 0.5 - bh - 2, W, L.dip * 2.2 + bh + 4);
  }
  function boardsSay(text: string, lit = true): void {
    G.boards = { text, lit };
  }

  // ── The LED board ───────────────────────────────────────────────────────────────────────────────────────────────
  function drawBoard(): void {
    const b = L.board;
    const p = b.pitch;
    const face = layer('board', b.w, b.h, (x) => {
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
    const red = text === 'SCAMMED!' || text.startsWith('SCAM BALL') || text === 'DON’T TOUCH';
    const words = layer(`words:${text}`, b.w, b.h, (x) => {
      const bits = strip(text);
      const left = Math.floor((COLS - (bits[0]?.length ?? 0) + 1) / 2);
      const passes: readonly (readonly [number, string])[] = red
        ? [[p * 0.95, 'rgba(255,40,70,0.16)'], [p * 0.37, '#ff4d63']]
        : [[p * 0.95, 'rgba(255,110,60,0.13)'], [p * 0.37, '#ff8a5c']];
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

  // ── Bhai's word ─────────────────────────────────────────────────────────────────────────────────────────────────
  let quiet = 0;
  /** A line in Bhai's bubble, for a while. `often` is how likely he is to say anything at all at this moment. */
  function speak(text: string, often = 1, ms = 2600): void {
    if (!text || Math.random() > often) return;
    el.say.textContent = text;
    restart(el.say, 'on');
    window.clearTimeout(quiet);
    timeouts.delete(quiet);
    quiet = window.setTimeout(() => {
      timeouts.delete(quiet);
      delete el.say.dataset.on;
    }, ms);
    timeouts.add(quiet);
  }
  const line = (moment: Moment, often = 1): void => speak(bhai.line(moment), often);
  function hush(): void {
    window.clearTimeout(quiet);
    timeouts.delete(quiet);
    delete el.say.dataset.on;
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
    // The mown stripes of the outfield, lighter and darker by turns as they run away from the camera.
    ctx.save();
    ground();
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    for (let k = 0; k < 7; k++) {
      const y0 = lerp(hy, H, (k * 2) / 13);
      const y1 = lerp(hy, H, (k * 2 + 1) / 13);
      ctx.fillRect(0, y0, W, y1 - y0);
    }
    if (G.pitch > 0.01) {
      // The pitch, laid from the stumps towards the player while an innings is on.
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
    }
    ctx.restore();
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
  /**
   * A scam once it shows itself: the leather gone a sick red, a hazard band where the seam was, a ring that beats round
   * it, and a tag over it saying what it is.
   */
  function paintScam(at: Spot, spin: number, since: number, kind: number, alpha = 1): void {
    const r = at.r;
    if (alpha <= 0 || r <= 0) return;
    const beat = 0.5 + 0.5 * Math.sin(since / 55);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(at.x, at.y);
    ctx.strokeStyle = `rgba(255,40,70,${0.35 + 0.45 * beat})`;
    ctx.lineWidth = Math.max(2, r * 0.22);
    ctx.beginPath();
    ctx.arc(0, 0, r * (1.45 + 0.25 * beat), 0, 7);
    ctx.stroke();
    ctx.shadowColor = 'rgba(255,30,60,0.9)';
    ctx.shadowBlur = r * 1.2 * L.dpr;
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
    g.addColorStop(0, '#ff7a86');
    g.addColorStop(0.5, SCAM_RED);
    g.addColorStop(1, '#5c0716');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 7);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.save();
    ctx.rotate(spin);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, 7);
    ctx.clip();
    const band = r * 0.34;
    ctx.fillStyle = '#16171b';
    ctx.fillRect(-r, -band / 2, r * 2, band);
    ctx.fillStyle = '#ffd23f';
    for (let k = -4; k <= 4; k++) {
      ctx.beginPath();
      ctx.moveTo(k * band * 0.9 - band * 0.25, -band / 2);
      ctx.lineTo(k * band * 0.9 + band * 0.2, -band / 2);
      ctx.lineTo(k * band * 0.9 - band * 0.05, band / 2);
      ctx.lineTo(k * band * 0.9 - band * 0.5, band / 2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.restore();
    // The tag rides over the ball and never shrinks below what a phone reads.
    const word = SCAMS[kind] ?? 'SCAM';
    const size = Math.max(11, Math.min(17, r * 0.62));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `800 ${size}px system-ui, sans-serif`;
    const w = ctx.measureText(word).width + size * 1.1;
    const h = size * 1.55;
    const pop = calm ? 1 : easeBack(clamp(since / 160, 0, 1));
    ctx.translate(clamp(at.x, w / 2 + 6, L.W - w / 2 - 6), at.y - r * 1.9 - h / 2);
    ctx.scale(pop, pop);
    ctx.fillStyle = SCAM_RED;
    rounded(ctx, -w / 2, -h / 2, w, h, h / 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(word, 0, size * 0.06);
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
  /** Where the bat meets the ball — or, while a scam is in the air, a red ring that says keep the bat away. */
  function ring(a: number, scam = false): void {
    ctx.lineWidth = scam ? 3 : 2;
    ctx.strokeStyle = scam ? `rgba(216,30,58,${a})` : `rgba(240,78,35,${a})`;
    ctx.beginPath();
    ctx.arc(L.sweet.x, L.sweet.y, L.R1 + 3, 0, 7);
    ctx.stroke();
    if (scam) {
      const k = (L.R1 + 3) * 0.62;
      ctx.beginPath();
      ctx.moveTo(L.sweet.x - k, L.sweet.y - k);
      ctx.lineTo(L.sweet.x + k, L.sweet.y + k);
      ctx.moveTo(L.sweet.x + k, L.sweet.y - k);
      ctx.lineTo(L.sweet.x - k, L.sweet.y + k);
      ctx.stroke();
    }
  }
  function drawBall(now: number): void {
    const b = G.live;
    if (!b) return;
    const glow = G.mult > 1 ? 0.5 + 0.12 * G.mult : 0;
    const shown = b.d.scam !== null && b.shown;
    const kind = b.d.scam?.kind ?? 0;
    if (b.stage === 'wait') {
      const at = ballAt(0, b.d);
      const e = easeBack(clamp((now - b.born) / 240, 0, 1));
      ring(0.45 * clamp(e, 0, 1), shown);
      shade(at.gx, at.gy, at.r * e, at.lift);
      if (shown) paintScam({ ...at, r: at.r * e }, 0, clock - b.shownAt, kind);
      else paintBall(at.x, at.y, at.r * e, 0, 1, glow);
      return;
    }
    if (b.stage === 'fly') {
      const p = (now - b.release) / b.d.flight;
      const at = ballAt(p, b.d);
      const fade = p > 1 ? clamp(1 - (p - 1) / 0.32, 0, 1) : 1;
      if (!b.tapped && p < 1) {
        const a = clamp((p - 0.08) / 0.2, 0, 1);
        ring(lerp(0.45, 0.9, a), shown);
        if (b.d.guide && !shown) {
          // The first balls: a ring that closes on the bat as the ball gets there.
          ctx.strokeStyle = `rgba(18,19,23,${0.7 * a})`;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(L.sweet.x, L.sweet.y, L.R1 + 3 + (1 - p) * L.W * 0.2, 0, 7);
          ctx.stroke();
        }
      }
      if (p <= 1) shade(at.gx, at.gy, at.r, at.lift);
      if (shown) {
        paintScam(at, p * 9, clock - b.shownAt, kind, fade);
        return;
      }
      if (!calm) {
        for (let i = 3; i >= 1; i--) {
          const g = ballAt(Math.max(0, p - i * 0.022), b.d);
          paintBall(g.x, g.y, g.r, p * 9, 0.14 * fade * clamp((at.r - L.R1 * 1.3) / L.R1, 0, 1));
        }
      }
      paintBall(at.x, at.y, at.r, p * 9, fade, glow);
      return;
    }
    if (!b.from || b.result === 'B') return;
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
      if (p.glow) {
        ctx.shadowColor = p.color;
        ctx.shadowBlur = p.w * 3 * L.dpr;
      }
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
    const colors = [BRAND, kit.primary, kit.secondary, INK, '#ffb38f', '#fff'];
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
  /** Shards of a scam, flying off where it broke. */
  function shatter(x: number, y: number, size: number, color: string): void {
    if (calm) return;
    for (let i = 0; i < 22; i++) {
      const way = Math.random() * 6.283;
      const speed = 0.12 + Math.random() * 0.32;
      G.parts.push({ x, y, vx: Math.cos(way) * speed, vy: Math.sin(way) * speed - 0.12, g: 0.0011, w: size * (0.35 + Math.random() * 0.6), h: size * (0.3 + Math.random() * 0.5), turn: Math.random() * 6, spin: (Math.random() - 0.5) * 0.05, color: i % 3 === 0 ? '#16171b' : i % 3 === 1 ? '#ffd23f' : color, age: 0, life: 650 + Math.random() * 350, round: false });
    }
  }
  /** A rocket off the stands' roof, and its burst at the top. */
  function firework(delay: number): void {
    if (calm) return;
    later(delay, () => {
      const x = L.W * (0.12 + Math.random() * 0.76);
      const y0 = L.stands.top;
      const y1 = L.board.y + L.board.h + (L.stands.top - L.board.y - L.board.h) * (0.1 + Math.random() * 0.35);
      const rise = 360;
      G.parts.push({ x, y: y0, vx: (Math.random() - 0.5) * 0.04, vy: -(y0 - y1) / rise, g: 0, w: 1.8, h: 0, round: true, turn: 0, spin: 0, color: '#fff3d6', age: 0, life: rise, glow: true });
      later(rise, () => {
        const colors = [BRAND, '#ffffff', kit.primary, kit.secondary, '#ffd23f'];
        const color = colors[Math.floor(Math.random() * colors.length)] ?? BRAND;
        const n = 34;
        for (let i = 0; i < n; i++) {
          const way = (i / n) * 6.283 + Math.random() * 0.1;
          const speed = 0.09 + Math.random() * 0.07;
          G.parts.push({ x, y: y1, vx: Math.cos(way) * speed, vy: Math.sin(way) * speed, g: 0.00012, w: 1.6 + Math.random() * 1.4, h: 0, round: true, turn: 0, spin: 0, color: i % 4 === 0 ? '#ffffff' : color, age: 0, life: 900 + Math.random() * 500, glow: true });
        }
        sound.pop();
      });
    });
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
  function wash(color: string, power: number): void {
    if (calm) return;
    G.flash = { at: clock, color, power };
    G.until = Math.max(G.until, clock + 320);
  }
  function drawWash(): void {
    const t = clock - G.flash.at;
    if (t > 300 || G.flash.power <= 0) return;
    ctx.fillStyle = `rgba(${G.flash.color},${G.flash.power * (1 - t / 300)})`;
    ctx.fillRect(0, 0, L.W, L.H);
  }
  /** Frost from the edges in: the batter's account, frozen. Painted once; laid over the scene by how far it has come. */
  function drawFrost(): void {
    if (G.frost < 0.01) return;
    const { W, H } = L;
    const made = layer('frost', W, H, (c) => {
      const g = c.createRadialGradient(W / 2, H * 0.42, Math.min(W, H) * 0.28, W / 2, H * 0.42, Math.max(W, H) * 0.72);
      g.addColorStop(0, 'rgba(214,236,255,0)');
      g.addColorStop(0.62, 'rgba(214,236,255,0.3)');
      g.addColorStop(1, 'rgba(236,247,255,0.9)');
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      const rnd = seeded(9);
      c.lineCap = 'round';
      const branch = (x: number, y: number, way: number, len: number, width: number, depth: number): void => {
        const x1 = x + Math.cos(way) * len;
        const y1 = y + Math.sin(way) * len;
        c.strokeStyle = `rgba(255,255,255,${0.5 + 0.4 * rnd()})`;
        c.lineWidth = width;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x1, y1);
        c.stroke();
        if (depth <= 0) return;
        branch(x1, y1, way + (rnd() - 0.5) * 0.5, len * 0.72, width * 0.7, depth - 1);
        branch(x + Math.cos(way) * len * 0.5, y + Math.sin(way) * len * 0.5, way + (rnd() < 0.5 ? 0.9 : -0.9), len * 0.45, width * 0.6, depth - 2);
      };
      for (let i = 0; i < 34; i++) {
        const side = i % 4;
        const t = rnd();
        const [x, y, way] = side === 0 ? [t * W, 0, Math.PI / 2] : side === 1 ? [W, t * H, Math.PI] : side === 2 ? [t * W, H, -Math.PI / 2] : [0, t * H, 0];
        branch(x, y, way + (rnd() - 0.5) * 0.8, Math.min(W, H) * (0.08 + rnd() * 0.1), 2.2, 4);
      }
    });
    ctx.save();
    ctx.globalAlpha = G.frost;
    ctx.drawImage(made, 0, 0, W, H);
    ctx.restore();
  }

  // ── The clock: time after the bat stops for a breath on a clean hit, and slows for a perfect one ───────────────
  let raf = 0;
  let last = 0;
  let clock = 0;
  let holdUntil = 0;
  let slowUntil = 0;
  const later = (ms: number, fn: () => void): void => {
    G.timers.push({ at: clock + ms, fn });
  };
  const warmth = (): number => (G.phase === 'play' && G.mult > 1 ? 0.4 + 0.15 * G.mult : 0);
  const busy = (): boolean =>
    G.phase === 'play' || G.timers.length > 0 || G.parts.length > 0 || G.rings.length > 0 || clock < G.until
    || G.pitch > 0 || G.shake > 0 || Math.abs(G.heat - warmth()) > 0.005 || Math.abs(G.frost - G.frostWant) > 0.005 || G.flare > 0.005;
  function frame(now: number): void {
    raf = 0;
    if (dead) return;
    try {
      const real = performance.now();
      let dt = real < holdUntil ? 0 : Math.min(64, now - (last || now));
      if (real < slowUntil) dt *= 0.3;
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
    if (G.drama > 0.001 && !calm) {
      // The over on its last ball: the picture leans in on the bat.
      const s = 1 + 0.045 * G.drama;
      ctx.translate(L.sweet.x, L.sweet.y);
      ctx.scale(s, s);
      ctx.translate(-L.sweet.x, -L.sweet.y);
    }
    if (G.shake > 0) {
      const t = clock - G.shakeAt;
      const a = G.shake * Math.exp(-t / 110);
      if (a < 0.25) G.shake = 0;
      else ctx.translate(Math.sin(t * 0.11) * a, Math.cos(t * 0.13) * a * 0.7);
    }
    drawSky();
    drawLights();
    drawStands();
    drawBoards();
    drawBoard();
    drawHeat();
    drawStumps();
    drawBhai();
    drawGround();
    drawBall(now);
    drawSparks(dt);
    drawFrost();
    drawWash();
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
    G.frost += clamp(G.frostWant - G.frost, -dt / 260, dt / 320);
    G.flare = Math.max(0, 1 - (clock - G.flareAt) / 900) * (clock >= G.flareAt ? 1 : 0);
    if (warm > 0 && !calm) {
      G.ember += dt;
      const every = 130 - G.mult * 14;
      while (G.ember > every) {
        G.ember -= every;
        ember();
      }
    }
    const b = G.live;
    const edge = b !== null && G.phase === 'play' && el.need.dataset.edge !== undefined && b.stage === 'fly' && !b.tapped;
    G.drama += clamp((edge ? clamp((now - (b?.release ?? now)) / (b?.d.flight ?? 1), 0, 1) : 0) - G.drama, -dt / 200, dt / 120);
    if (!b || G.phase !== 'play') return;
    if (b.stage === 'wait' && now >= b.release) {
      b.stage = 'fly';
      sound.whoosh(b.d.flight);
    }
    if (b.d.scam && !b.shown && now >= b.arrive - b.d.scam.shows && !b.tapped) reveal(b);
    if (b.stage !== 'fly') return;
    const p = (now - b.release) / b.d.flight;
    if (b.d.pitch !== null && !b.bounced && p >= b.d.pitch) {
      b.bounced = true;
      const at = ballAt(b.d.pitch, b.d);
      puff(at.gx, at.gy, 4, b.shown ? 'rgba(255,60,80,0.6)' : 'rgba(255,255,255,0.55)', at.r * 0.15);
    }
    if (b.tapped && !b.settled && now >= b.arrive) {
      if (b.result === 'W') bowled(b, now, 'Too early');
      else settle(b, now);
    } else if (!b.tapped && now >= b.arrive + WINDOW.late) {
      if (b.d.scam) blocked(b, now);
      else bowled(b, now, 'Too late');
    }
  }

  // ── The innings: chase every over; leave the scams; three wickets ───────────────────────────────────────────────
  /** A scam shows itself for what it is: the ball turns, the board and the ring go red, a siren. */
  function reveal(b: Ball): void {
    b.shown = true;
    b.shownAt = clock;
    const first = !G.metScam;
    G.metScam = true;
    say(first ? 'DON’T TOUCH' : fits(`SCAM BALL · ${SCAMS[b.d.scam?.kind ?? 0] ?? ''}`, 'SCAM BALL'), true);
    sound.siren();
    buzz(20);
    if (first) speak(bhai.line('firstScam'), 1, 2200);
    G.until = Math.max(G.until, clock + 400);
  }
  function swing(at: number): void {
    const b = G.live;
    if (G.phase !== 'play' || !b || b.tapped || b.stage !== 'fly') return;
    // Whole milliseconds: the server counts the innings from the same swings the batter was shown.
    const delta = Math.round(at - b.arrive);
    // A swing after the ball is past is no swing: the stumps — or a scam's leaving — already have it.
    if (delta > WINDOW.late) return;
    b.tapped = true;
    b.delta = delta;
    flag(el.hint, 'gone', true);
    pose('swing', 'ready');
    if (b.d.scam) {
      scammed(b, at);
      return;
    }
    const met = meet(delta).result;
    b.result = met === 'B' ? null : met;
    // A ball still on its way is met when it gets here; one that is here is met now.
    if (met !== 'W' && met !== 'B' && (at >= b.arrive || met >= 4)) settle(b, at);
    else sound.swish();
  }
  function settle(b: Ball, now: number): void {
    const base = b.result;
    if (base === null || base === 'W' || base === 'B') return;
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
      if (perfect && !calm) slowUntil = performance.now() + 110 + 520;
      G.punchAt = clock;
      G.flareAt = clock;
      shake(perfect ? 14 : 11);
      sound.crack(1);
      sound.roar(perfect ? 1 : 0.9);
      sound.horn();
      sound.dhol(1);
      sound.ladder(G.streak);
      if (perfect) {
        sound.ping();
        wash('255,255,255', 0.55);
      }
      buzz(perfect ? [25, 40, 25, 40, 40] : [25, 40, 25]);
      say(perfect ? 'PERFECT SIX' : 'SIX!', true);
      boardsSay('SIX · SIX · SIX · ');
      cheer('jump', 3.2 * clamp(L.W / 390, 0.8, 1.4));
      holdUp('6', perfect ? 26 : 18);
      flashes(perfect ? 46 : 30, 1100);
      for (let k = 0; k < (perfect ? 5 : 3); k++) firework(120 + k * 260);
      later(170, () => pose(G.mult > 1 ? 'fire' : 'six'));
      later(60, () => confetti(G.mult > 1 ? 70 : 44));
      if (perfect) line('perfect');
      else line('six', 0.65);
      hold = 1350;
    } else if (base === 4) {
      holdUntil = performance.now() + (calm ? 0 : 75);
      shake(6);
      sound.crack(0.85);
      sound.roar(0.55);
      sound.dhol(0.7);
      sound.ladder(G.streak);
      buzz(25);
      say('FOUR!', true);
      boardsSay('FOUR · FOUR · FOUR · ');
      cheer('wave', 3 * clamp(L.W / 390, 0.8, 1.4));
      holdUp('4', 12);
      flashes(10, 700);
      later(170, () => pose('four'));
      line('four', 0.45);
      hold = 1100;
    } else {
      shake(2.5);
      sound.crack(0.5);
      buzz(12);
      say(base === 2 ? '2 RUNS' : '1 RUN');
      later(300, () => pose('ready'));
      line('run', 0.22);
      hold = 850;
    }
    news(lit, hold);
  }
  /** What a hit or a blocked scam brought with it, one after another on the board; then the next ball. */
  function news(lit: boolean, hold: number): void {
    const told: (() => void)[] = [];
    if (lit) {
      told.push(() => {
        say(`X${G.mult} ON FIRE`, true);
        sound.fire();
        bump(el.mult);
        if (G.mult >= 3) line('fire');
      });
    }
    const ton = TONS.filter(([at]) => G.runs >= at).length;
    const call = TONS[ton - 1]?.[1];
    if (ton > G.tons && call) {
      G.tons = ton;
      told.push(() => {
        say(call, true);
        pose('ton');
        confetti(90);
        for (let k = 0; k < 3; k++) firework(k * 220);
        flashes(30, 900);
        cheer('wave', 3.5);
        sound.fanfare();
        sound.dhol(1);
        buzz([30, 50, 30, 50, 60]);
        line('ton');
      });
    }
    if (!G.passedBest && G.runs > G.was) {
      G.passedBest = true;
      told.push(() => {
        say('NEW BEST!', true);
        sound.chime();
        confetti(30);
        line('best');
      });
    }
    told.forEach((tell, k) => later(700 + k * 800, tell));
    later(Math.max(720, hold * (0.6 + 0.4 * paceOf(G.over))) + told.length * 800, next);
  }
  function bowled(b: Ball, now: number, why: 'Too early' | 'Too late'): void {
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
    wash('216,30,58', 0.22);
    cheer('dip', 2.6);
    sound.clatter();
    sound.groan();
    buzz(70);
    say(G.wickets > 0 ? 'BOWLED!' : 'ALL OUT', true);
    boardsSay(IDLE, false);
    pose('out');
    mark('W');
    restart(el.wkts, 'jolt');
    tag(why, 'out', L.sweet);
    line(why === 'Too early' ? 'early' : 'bowled');
    out();
  }
  /** A scam swung at: it breaks on the bat, the screen freezes over, and a wicket goes. */
  function scammed(b: Ball, at: number): void {
    const kind = b.d.scam?.kind ?? 0;
    const hot = G.mult > 1;
    G.taps.push(b.delta);
    Object.assign(G, ball(G, b.delta, true));
    if (hot) sound.fizz();
    b.settled = true;
    b.result = 'W';
    b.stage = 'hit';
    b.at = clock;
    const where = ballAt(clamp((at - b.release) / b.d.flight, 0, 1.1), b.d);
    b.from = null;
    if (!b.shown) {
      b.shown = true;
      b.shownAt = clock;
    }
    shatter(where.x, where.y, Math.max(4, where.r * 0.7), SCAM_RED);
    G.rings.push({ x: where.x, y: where.y, at: clock, size: L.R1 * 5, color: SCAM_RED });
    G.frostWant = 1;
    shake(9);
    wash('216,30,58', 0.38);
    cheer('dip', 3);
    sound.freeze();
    sound.groan();
    buzz([60, 40, 90]);
    say(G.wickets > 0 ? 'SCAMMED!' : 'ALL OUT', true);
    boardsSay('NEVER PAY FIRST · NEVER SHARE OTP · ', false);
    stamp(SCAMS[kind] ?? 'SCAM', 'scam');
    pose('shock');
    mark('X');
    restart(el.wkts, 'jolt');
    speak(bhai.scammed(kind), 1, 3200);
    out();
  }
  /** A scam left alone: it flies by, breaks behind the bat, and counts as a four. */
  function blocked(b: Ball, now: number): void {
    const before = { runs: G.runs, mult: G.mult };
    G.taps.push(null);
    Object.assign(G, ball(G, null, true));
    const gain = G.runs - before.runs;
    const lit = G.mult > before.mult;
    b.tapped = true;
    b.settled = true;
    b.result = 'B';
    b.stage = 'hit';
    b.at = clock;
    const where = ballAt(clamp((now - b.release) / b.d.flight, 0, 1.2), b.d);
    b.from = where;
    shatter(where.x, where.y, Math.max(4, where.r * 0.8), SCAM_RED);
    G.rings.push({ x: L.sweet.x, y: L.sweet.y, at: clock, size: L.R1 * 5, color: INK });
    flag(el.hint, 'gone', true);
    shake(4);
    sound.block();
    sound.roar(0.6);
    sound.ladder(G.streak);
    buzz([20, 30, 20]);
    say('SCAM BLOCKED', true);
    boardsSay('SCAM BLOCKED · ESCROW WINS · ');
    cheer('jump', 2.4);
    holdUp('4', 8);
    stamp('BLOCKED', 'blocked');
    pose('leave');
    later(900, () => pose('ready'));
    mark('B');
    plus(gain, 4, { ...L.sweet, r: L.R1, gx: L.sweet.x, gy: L.sweet.y, lift: 0 }, false, true);
    tag(`+${BLOCK_RUNS} · left alone`, 'hit', L.sweet);
    line('blocked');
    news(lit, 1050);
  }
  /** After a wicket: the last one called, or the next ball. */
  function out(): void {
    if (G.wickets === 1) {
      later(900, () => {
        say('LAST WICKET', true);
        speak(bhai.line('lastWicket'), 0.6);
      });
    }
    later(G.wickets === 1 ? 1900 : G.wickets > 0 ? 1450 : 1650, next);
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
  function plus(gain: number, base: Hit, from: Spot, perfect: boolean, block = false): void {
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
    chip.dataset.r = block ? 'B' : String(base);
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
  /** A rubber stamp over Bhai: BLOCKED, or the scam that got through. */
  function stamp(text: string, kind: 'blocked' | 'scam'): void {
    const chip = document.createElement('span');
    chip.className = classes.stamp;
    chip.dataset.k = kind;
    chip.textContent = text;
    root.append(chip);
    const x = L.W * 0.5;
    const y = L.hy - L.sh * 0.3;
    const place = (s: number, turn: number): string => `translate(${x}px, ${y}px) translate(-50%, -50%) rotate(${turn}deg) scale(${s})`;
    const turn = kind === 'blocked' ? -9 : 7;
    if (calm || typeof chip.animate !== 'function') {
      chip.style.transform = place(1, turn);
      const t = window.setTimeout(() => {
        timeouts.delete(t);
        chip.remove();
      }, 1200);
      timeouts.add(t);
      return;
    }
    chip.animate(
      [
        { transform: place(2.4, turn - 6), opacity: 0 },
        { transform: place(0.94, turn), opacity: 1, offset: 0.12 },
        { transform: place(1, turn), opacity: 1, offset: 0.2 },
        { transform: place(1, turn), opacity: 1, offset: 0.82 },
        { transform: place(1.06, turn), opacity: 0 },
      ],
      { duration: 1300, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' },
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
        } else if (m === 'B') {
          li.dataset.r = 'B';
          li.textContent = String(BLOCK_RUNS);
        } else if (m === 'X') {
          li.dataset.r = 'X';
          li.textContent = '✕';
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
    G.frostWant = 0;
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
    bowl(delivery(G.seed, G.over, G.i, G.scams));
  }
  function bowl(d: Delivery): void {
    const now = performance.now();
    const arrive = now + d.wait + d.flight;
    G.live = { d, stage: 'wait', born: now, release: now + d.wait, arrive, tapped: false, settled: false, bounced: false, shown: false, shownAt: 0, delta: 0, result: null, at: 0, from: null };
    root.dispatchEvent(new CustomEvent<BallDetail>(BALL_EVENT, { detail: { arrive, scam: d.scam !== null } }));
  }
  function startOver(): void {
    const had = G.wickets;
    Object.assign(G, openOver(G));
    G.marks = [];
    G.live = null;
    G.stumpsAt = null;
    G.frostWant = 0;
    pose('ready');
    const back = G.wickets > had;
    if (back) {
      say('WICKET BACK', true);
      sound.chime();
      line('wicketBack');
      later(900, () => say(`OVER ${G.over}`));
    } else say(`OVER ${G.over}`);
    boardsSay(IDLE, false);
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
      sound.dhol(0.6);
      cheer('wave', 2.4);
      pose('four');
      line('cleared', 0.5);
      later(950, startOver);
      return;
    }
    say(G.wickets > 0 ? fits(`SHORT BY ${short}`, 'SHORT') : 'ALL OUT', true);
    sound.groan();
    buzz(50);
    shake(4);
    cheer('dip', 2);
    pose('out');
    line('short');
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
    const balls = bowling?.() ?? { seed: Math.floor(Math.random() * 2 ** 31), scams: true };
    Object.assign(G, {
      phase: 'play' as Phase, seed: balls.seed, scams: balls.scams, ...OPENING, marks: [], taps: [],
      was: G.best, passedBest: G.best === 0, tons: 0, metScam: false,
      live: null, stumpsAt: null, timers: [], parts: [], rings: [], cards: [], bulbs: [], frost: 0, frostWant: 0,
    });
    G.innings += 1;
    el.runs.textContent = '0';
    // The hint is for a first innings: a batter with a score to their name has seen it.
    flag(el.hint, 'gone', G.best > 0 || G.innings > 1);
    root.dataset.phase = 'play';
    hush();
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
    G.frostWant = 0;
    keep(runs);
    tell(true);
    hush();
    pose(fresh ? 'six' : runs === 0 ? 'out' : 'hello');
    say(fits(plural(runs, 'RUN'), String(runs)));
    boardsSay(IDLE, false);
    if (fresh) {
      confetti(48);
      firework(100);
      firework(380);
      sound.roar(0.9);
    }
    el.how.textContent = `All out in over ${G.over}`;
    el.total.textContent = String(runs);
    el.side.textContent = fresh ? 'New best' : `Best ${G.best}`;
    el.side.hidden = !fresh && G.best === 0;
    flag(el.side, 'new', fresh);
    el.verdict.textContent = verdict({ runs, best: G.best, fresh });
    // Each figure keeps its word when the line breaks on a narrow phone.
    el.stats.textContent = [
      plural(G.sixes, 'six', 'sixes'), plural(G.fours, 'four'), ...(G.blocked > 0 ? [`${G.blocked} scam${G.blocked === 1 ? '' : 's'} blocked`] : []),
      `${G.perfects} perfect`, ...(G.topMult > 1 ? [`best ×${G.topMult}`] : []),
    ].map((t) => t.replaceAll(' ', ' ')).join(' · ');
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
    G.frostWant = 0;
    wanted = false;
    flag(el.play, 'wait', false);
    if (playing) {
      keep(runs);
      tell(false);
    }
    hush();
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
  const stamped = (e: Event): number => (Math.abs(e.timeStamp - performance.now()) < 400 ? e.timeStamp : performance.now());
  root.addEventListener(
    'pointerdown',
    (e) => {
      if (G.phase !== 'play' || (e.target instanceof Element && e.target.closest('button'))) return;
      swing(stamped(e));
    },
    listening,
  );
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.code !== 'Space' && e.code !== 'Enter') return;
      if (G.phase === 'play') {
        e.preventDefault();
        if (!e.repeat) swing(stamped(e));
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
    dress(set, side) {
      if (dead || (set === pictures && side.id === kit.id)) return;
      pictures = set;
      kit = side;
      for (const key of [...layers.keys()]) if (key.startsWith('crowd:')) layers.delete(key);
      void fetchFrames(set);
      cheer('wave', 3);
      wake();
    },
    destroy() {
      dead = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      gone.abort();
      observer.disconnect();
      for (const t of timeouts) window.clearTimeout(t);
      for (const chip of root.querySelectorAll(`.${classes.plus}, .${classes.tag}, .${classes.stamp}`)) chip.remove();
      G.timers = [];
      G.live = null;
      sound.close();
      layers.clear();
    },
  };
}
