import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Page } from '@playwright/test';
import { onRows, strip } from '../src/app/(public)/_landing/led/font.ts';
import { type DayMove, dayMove, formatMove, type ScorerCall, scorerCall } from '../src/content/day-move.ts';
import { indiaMatchOn, istDay, type MatchDay } from '../src/content/match-days.ts';
import { decimalToMicro, formatPremium } from '../src/server/premium-math.ts';

/**
 * Draws the rate of the day — "Bhai ka Bhav" — as two pictures: a square for a Telegram post and an upright frame for a
 * Short. Beside the rate stands the day's move: how far the market is from yesterday, and for how many days in a row
 * it has gone that way (`content/day-move.ts`).
 *
 * On the days India plays (`content/match-days.ts`) Bhai is in his cricket kit and the board under him says who the
 * match is against. When the rate has also risen that day the scorer calls it — twenty paise is a FOUR, half a rupee a
 * SIX — and Bhai has hit it: both arms up, the ball on its way out of the picture. A day that fell is never called.
 *
 *   pnpm --filter @inrp2p/web rate:card --live
 *   pnpm --filter @inrp2p/web rate:card --sell=100.00 --buy=101.00 --premium=10 --days=99.10,99.40 --date=2026-12-13 --out=/some/folder
 *
 * `--live` reads what the public site itself shows: the market rate (`/api/market-rate`, ADR 0025's reference) and the
 * days before it (`/usdt-premium-india.csv`); otherwise the figures are given, `--days` being the earlier days' rates,
 * oldest first. It is the market's rate, never a price of ours, and the card says so. `--date` is the day in India
 * (today when left out); `--kit` puts the kit on whatever the day, to look at it. The pictures are written outside the
 * repository unless `--out` says where: a day's figures are not something to commit.
 *
 * `--motion` also writes each picture as a few seconds of silent video, the way a Telegram channel plays one by
 * itself: Bhai comes up, the rate rolls to today's, and on a called day the ball comes in, he hits it and the board
 * says what it was. Its last frame is the picture. It needs an ffmpeg with H.264: `FFMPEG=/path/to/ffmpeg`.
 *
 * The card only draws. Posting it anywhere is a person's decision, made elsewhere.
 */
const APP = fileURLToPath(new URL('..', import.meta.url));
const REPO = path.resolve(APP, '../..');
const STILLS = path.join(APP, 'src/app/(public)/_landing/robot/stills');
const FONTS = path.join(REPO, 'packages/ui/fonts');
const SITE = 'https://inrp2p.com';

const arg = (name: string): string | null => {
  const hit = process.argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  return hit === undefined ? null : hit.includes('=') ? hit.slice(hit.indexOf('=') + 1) : '';
};

/** A plain decimal as rupees to the paisa, half up: `103.410000` → `103.41`. */
function toPaise(text: string): string {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(text.trim());
  if (!m) throw new Error(`not a rate: ${text}`);
  const fraction = (m[2] ?? '').padEnd(3, '0');
  const paise = BigInt(m[1]!) * 100n + BigInt(fraction.slice(0, 2)) + (fraction[2]! >= '5' ? 1n : 0n);
  return `${paise / 100n}.${(paise % 100n).toString().padStart(2, '0')}`;
}

/** A premium as it is typed (`11.68`, `-0.4`) in hundredths of a percent. */
function toHundredths(text: string): bigint {
  const m = /^([+\-−]?)(\d+)(?:\.(\d{1,2}))?%?$/.exec(text.trim());
  if (!m) throw new Error(`not a premium: ${text}`);
  const value = BigInt(m[2]!) * 100n + BigInt((m[3] ?? '').padEnd(2, '0'));
  return m[1] === '-' || m[1] === '−' ? -value : value;
}

interface Bhav {
  /** What a person selling one USDT gets, and what one buying pays: rupees to the paisa. */
  readonly sell: string;
  readonly buy: string;
  /** India's USDT premium over the dollar as the site prints it, or none. */
  readonly premium: string | null;
  /** The Indian calendar day, and the hour of the reading when it was read just now. */
  readonly day: string;
  readonly at: string | null;
  readonly match: MatchDay | null;
  /** The market against yesterday, when there is a yesterday to measure from; and what a scorer calls it on a match day. */
  readonly move: DayMove | null;
  readonly call: ScorerCall | null;
}

const micro = (text: string): bigint => {
  const m = decimalToMicro(text);
  if (m === null) throw new Error(`not a rate: ${text}`);
  return m;
};

/** The middle of the two directions: what "the market" is on the public site's ticker and its day-by-day file. */
const mid = (sell: string, buy: string): bigint => (micro(sell) + micro(buy) + 1n) / 2n;

/** The days before `day` from the site's day-by-day file, oldest first. */
function earlierDays(csv: string, day: string): bigint[] {
  const [head = '', ...rows] = csv.trim().split(/\r?\n/);
  // The market's own column: P2P's (ADR 0053 §8). A day it was not read has no figure there, and is not one to move from.
  const at = head.split(',').indexOf('p2p_usdt_inr');
  if (at < 0) return [];
  return rows
    .map((row) => row.split(','))
    .filter((cells) => /^\d{4}-\d{2}-\d{2}$/.test(cells[0] ?? '') && cells[0]! < day && cells[at])
    .sort(([a], [b]) => (a! < b! ? -1 : 1))
    .map((cells) => micro(cells[at]!));
}

async function bhav(): Promise<Bhav> {
  const now = new Date();
  const day = arg('date') || istDay(now);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error(`--date is YYYY-MM-DD, not ${day}`);
  // Noon in India on that day: the middle of the day it names.
  const noon = new Date(`${day}T06:30:00Z`);
  const match = arg('kit') !== null ? (indiaMatchOn(noon) ?? { date: day, rival: 'Sri Lanka', match: '1st ODI', city: 'Delhi' }) : indiaMatchOn(noon);
  if (arg('live') !== null) {
    const res = await fetch(`${SITE}/api/market-rate`, { headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error(`the site gave no rate: ${res.status}`);
    const m = (await res.json()) as { SELL_USDT: string | null; BUY_USDT: string | null; premium?: number | null };
    if (!m.SELL_USDT || !m.BUY_USDT) throw new Error('the site has no fresh market rate now');
    // The hour of the reading belongs on today's card only; a card drawn for another day is a look at the layout.
    const at = day === istDay(now) ? new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(now) : null;
    // The days before are a nicety: without them the card simply has no move on it.
    const days = await fetch(`${SITE}/usdt-premium-india.csv`).then(async (r) => (r.ok ? earlierDays(await r.text(), day) : []), () => []);
    const move = dayMove(mid(m.SELL_USDT, m.BUY_USDT), days);
    return { sell: toPaise(m.SELL_USDT), buy: toPaise(m.BUY_USDT), premium: typeof m.premium === 'number' ? formatPremium(BigInt(m.premium)) : null, day, at, match, move, call: match && move ? scorerCall(move.paise) : null };
  }
  const sell = arg('sell');
  const buy = arg('buy');
  if (!sell || !buy) throw new Error('give --live, or --sell and --buy');
  const premium = arg('premium');
  const move = dayMove(mid(sell, buy), (arg('days') ?? '').split(',').filter(Boolean).map(micro));
  return { sell: toPaise(sell), buy: toPaise(buy), premium: premium ? formatPremium(toHundredths(premium)) : null, day, at: null, match, move, call: match && move ? scorerCall(move.paise) : null };
}

const dataUrl = (file: string, type: string): string => `data:${type};base64,${readFileSync(file).toString('base64')}`;
const face = (family: string, weight: string, file: string, range = ''): string =>
  `@font-face{font-family:'${family}';font-weight:${weight};src:url(${dataUrl(path.join(FONTS, file), 'font/woff2')}) format('woff2');${range ? `unicode-range:${range};` : ''}}`;
const escape = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

/**
 * Words on a board of LEDs: lit dots in the robot's orange with their glow, dark ones as faint embers — the site's own
 * LED face (`led/font.ts`). A board that changes its words is layers of one grid: the embers, and each set of words lit.
 */
function boardPitch(texts: readonly string[], width: number): number {
  const letters = Math.max(...texts.map((t) => strip(t)[0]!.length));
  let pitch = 9;
  while (pitch > 4 && (letters + 6) * pitch > width) pitch -= 0.5;
  return pitch;
}
function board(text: string | null, width: number, height: number, pitch: number, id: string): string {
  const word = strip(text ?? '');
  const letters = word[0]!.length;
  const cols = (width - (width % pitch)) / pitch;
  const rows = (height - (height % pitch)) / pitch;
  const bitmap = onRows(word, rows);
  const left = (cols - letters - ((cols - letters) % 2)) / 2;
  let dots = '';
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const on = bitmap[y]?.[x - left] === '#';
      const cx = (x + 0.5) * pitch;
      const cy = (y + 0.5) * pitch;
      if (text === null) dots += `<circle cx="${cx}" cy="${cy}" r="${pitch * 0.18}" fill="rgba(255,255,255,0.08)"/>`;
      else if (on) dots += `<circle cx="${cx}" cy="${cy}" r="${pitch * 0.36}" fill="#ff8a5c" filter="url(#glow-${id})"/>`;
    }
  }
  return `<svg width="${cols * pitch}" height="${rows * pitch}" viewBox="0 0 ${cols * pitch} ${rows * pitch}">
    <defs><filter id="glow-${id}" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="${pitch * 0.4}" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
    ${dots}</svg>`;
}

/** The two pictures: the same card set for a square and for an upright frame. */
const FORMATS = {
  /** A Telegram post: a square, the size Telegram keeps a photo at. */
  post: { width: 1280, height: 1280 },
  /** A Short's frame. What matters stays clear of the player's own top and bottom. */
  short: { width: 1080, height: 1920 },
} as const;
type Format = keyof typeof FORMATS;

/**
 * Where a hit ball goes on each picture: off the bat, behind the helmet, out towards the corner the eye ends in — on
 * the upright frame between the figures under the rate. `cut` is where Bhai is hidden as he comes up: inside the board.
 */
const STAGE = {
  post: { ball: { x: 1128, y: 428, size: 128 }, bat: { x: 585, y: 700 }, by: { x: 1010, y: 720 }, cut: 1150, margin: 72 },
  short: { ball: { x: 928, y: 612, size: 132 }, bat: { x: 175, y: 1040 }, by: { x: 600, y: 960 }, cut: 1572, margin: 64 },
} as const;
/** How much of the flight the still shows as a streak: from where the ball comes out from behind him. */
const SHOWN = 0.45;

function along(format: Format, t: number): { x: number; y: number; dx: number; dy: number } {
  const { bat, by, ball } = STAGE[format];
  const u = 1 - t;
  return {
    x: u * u * bat.x + 2 * u * t * by.x + t * t * ball.x,
    y: u * u * bat.y + 2 * u * t * by.y + t * t * ball.y,
    // Its direction, to set the streak's width across it.
    dx: 2 * u * (by.x - bat.x) + 2 * t * (ball.x - by.x),
    dy: 2 * u * (by.y - bat.y) + 2 * t * (ball.y - by.y),
  };
}

/** The streak behind the ball when it has flown as far as `to`: nothing at its start, the ball's width where the ball is. */
function streak(format: Format, to: number): string {
  if (to <= SHOWN) return '';
  const edge = (side: 1 | -1) =>
    Array.from({ length: 41 }, (_, i) => {
      const part = i / 40;
      const p = along(format, SHOWN + (to - SHOWN) * part);
      const length = Math.hypot(p.dx, p.dy) || 1;
      const half = STAGE[format].ball.size * 0.3 * part ** 1.4;
      return `${(p.x + (side * half * -p.dy) / length).toFixed(1)},${(p.y + (side * half * p.dx) / length).toFixed(1)}`;
    });
  return [...edge(1), ...edge(-1).reverse()].join(' ');
}

/** What the board says: the match — or the site's two ways — and, on a called day, the call in the place of which match it is. */
function signs(b: Bhav): { first: string; last: string } {
  if (!b.match) return { first: 'USDT → ₹ · ₹ → USDT', last: 'USDT → ₹ · ₹ → USDT' };
  const first = `India v ${b.match.rival} · ${b.match.match.split(',')[0]}`;
  return { first, last: b.call ? `India v ${b.match.rival} · ${b.call}!` : first };
}

function card(b: Bhav, format: Format, motion = false): string {
  const { width, height } = FORMATS[format];
  const stage = STAGE[format];
  const date = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${b.day}T06:30:00Z`)).replace(',', '');
  const [rupees, paise] = b.sell.split('.') as [string, string];
  const sign = signs(b);
  const boardWidth = width - 2 * stage.margin - 48;
  const pitch = boardPitch([sign.first, sign.last], boardWidth);
  const lit = (text: string | null, id: string) => `<div class="lay" id="board-${id}">${board(text, boardWidth, 64, pitch, id)}</div>`;
  const still = (name: string, id: string) => `<img id="${id}" src="${dataUrl(path.join(STILLS, name), 'image/webp')}" alt="">`;
  const foot = `inrp2p.com · Market rate${b.at ? ` at ${b.at} IST` : ''}. Your firm price comes with your quote.`;
  const up = b.move ? b.move.paise > 0n : false;
  const moved = b.move && b.move.paise !== 0n ? b.move : null;
  const stats: { label: string; value: string; id?: string; tone?: 'up' | 'down'; note?: string }[] = [
    ...(moved
      ? [
          {
            id: 'move',
            label: 'Since yesterday',
            value: `<svg class="way" viewBox="0 0 20 18" aria-hidden="true"><path d="${up ? 'M10 1.5 19 16.5H1Z' : 'M10 16.5 19 1.5H1Z'}"/></svg><i>₹</i>${escape(formatMove(moved.paise).slice(1))}`,
            tone: up ? ('up' as const) : ('down' as const),
            ...(moved.run > 1 ? { note: `${moved.run} days ${up ? 'up' : 'down'} in a row` } : {}),
          },
        ]
      : []),
    { label: 'Buy 1 USDT for', value: `<i>₹</i>${escape(b.buy)}` },
    ...(b.premium ? [{ label: 'USDT premium', value: escape(b.premium) }] : []),
  ];
  return `<!doctype html><html><head><meta charset="utf-8"><link rel="icon" href="data:,"><style>
  ${face('Geist', '400', 'Geist-Regular.woff2')}
  ${face('Geist', '600', 'Geist-SemiBold.woff2')}
  ${face('Geist Mono', '500', 'GeistMono-Medium.woff2')}
  ${face('Sora', '100 800', 'Sora-Variable-Latin.woff2')}
  ${face('Sora', '100 800', 'Sora-Variable-LatinExt.woff2', 'U+0100-02BA,U+20A0-20C0')}
  * { box-sizing: border-box; }
  html, body { margin: 0; }
  body { width: ${width}px; height: ${height}px; overflow: hidden; position: relative; font-family: Geist, sans-serif; color: #121317; }
  #all { position: absolute; inset: 0; }
  #all > * { position: absolute; margin: 0; }
  .head { display: flex; align-items: center; justify-content: space-between; }
  .brand { display: flex; align-items: center; gap: 16px; font-family: Sora; font-size: 30px; font-weight: 600; letter-spacing: -0.02em; }
  .brand img { width: 56px; height: 56px; border-radius: 50%; box-shadow: 0 8px 18px -8px rgb(240 78 35 / 0.7); }
  .date { font-family: 'Geist Mono'; font-size: 20px; letter-spacing: 0.14em; text-transform: uppercase; color: #3c4048;
    padding: 12px 20px; border-radius: 999px; background: rgb(255 255 255 / 0.7); box-shadow: inset 0 0 0 1px rgb(18 19 23 / 0.1); }
  .eyebrow { font-family: 'Geist Mono'; font-size: 21px; letter-spacing: 0.16em; text-transform: uppercase; color: #C8401A; display: flex; align-items: center; gap: 14px; }
  .eyebrow b { font-weight: 500; color: #fff; background: #1f55c4; border-radius: 999px; padding: 7px 14px 6px; letter-spacing: 0.14em; }
  .label { font-size: 40px; letter-spacing: -0.02em; color: #3c4048; }
  .rate { font-family: Sora; font-weight: 600; line-height: 1; letter-spacing: -0.055em; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .rate i { font-style: normal; color: #F04E23; margin-right: 0.04em; }
  .rate small { font-size: 0.56em; letter-spacing: -0.045em; color: #3c4048; }
  .stats { display: grid; }
  .stat span { display: block; font-family: 'Geist Mono'; font-size: 18px; letter-spacing: 0.13em; text-transform: uppercase; color: #6b6f77; }
  .stat b { display: block; margin-top: 8px; font-family: Sora; font-weight: 600; font-size: 66px; line-height: 1; letter-spacing: -0.045em; font-variant-numeric: tabular-nums; }
  .stat b i { font-style: normal; color: #F04E23; margin-right: 0.04em; }
  .stat[data-tone='up'] b, .stat[data-tone='up'] b i { color: #157a45; }
  .stat[data-tone='down'] b, .stat[data-tone='down'] b i { color: #b3224b; }
  .stat .way { width: 0.5em; height: 0.45em; margin: 0 0.12em 0.1em 0; fill: currentColor; vertical-align: middle; }
  .stat em { display: block; margin-top: 10px; font-style: normal; font-family: 'Geist Mono'; font-size: 16px; letter-spacing: 0.1em; text-transform: uppercase; color: #3c4048; }
  .ball { filter: drop-shadow(0 18px 18px rgb(120 40 10 / 0.28)); width: ${stage.ball.size}px; height: ${stage.ball.size}px; left: ${stage.ball.x - stage.ball.size / 2}px; top: ${stage.ball.y - stage.ball.size / 2}px; }
  .tail { left: 0; top: 0; overflow: visible; }
  .sun { border-radius: 50%;
    background: radial-gradient(circle at 34% 24%, #f7835d 0%, transparent 46%), radial-gradient(circle, #F04E23 0%, #F04E23 52%, #C8401A 100%);
    box-shadow: 0 50px 110px -40px rgb(240 78 35 / 0.7); }
  .clip { left: 0; top: 0; width: 100%; height: ${stage.cut}px; overflow: hidden; }
  .robot { position: absolute; transform-origin: 50% 100%; }
  .robot img { position: absolute; inset: 0; width: 100%; height: 100%; }
  .board { border-radius: 26px; overflow: hidden;
    background: radial-gradient(130% 160% at 24% -40%, #2a2c33 0, #111215 46%, #050506 100%);
    box-shadow: 0 26px 50px -24px rgb(18 19 23 / 0.6), inset 0 1px 0 rgb(255 255 255 / 0.1); }
  .lay { position: absolute; inset: 0; display: grid; place-items: center; }
  .foot { font-family: 'Geist Mono'; font-size: 16px; letter-spacing: 0.07em; text-transform: uppercase; color: #6b6f77; white-space: nowrap; }
  ${
    format === 'post'
      ? `
  body { background:
      radial-gradient(900px 620px at 100% 0%, rgb(255 116 58 / 0.3), transparent 70%),
      radial-gradient(760px 480px at 58% -14%, rgb(255 184 116 / 0.34), transparent 70%),
      radial-gradient(900px 560px at 4% -18%, rgb(255 222 192 / 0.7), transparent 72%),
      linear-gradient(180deg, #fff 0, #faf8f5 720px); }
  .head { left: 72px; right: 72px; top: 64px; }
  .eyebrow { left: 72px; top: 190px; }
  .label { left: 72px; top: 238px; }
  .rate { left: 62px; top: 290px; font-size: 250px; }
  .stats { left: 72px; top: ${stats.length > 2 ? 596 : 690}px; gap: ${stats.length > 2 ? 34 : 56}px; }
  .stat em { margin-top: 8px; }
  .sun { left: 596px; top: 520px; width: 588px; height: 588px; }
  .robot { left: 470px; top: 500px; width: 840px; height: 630px; }
  .board { left: 72px; right: 72px; top: 1108px; height: 88px; }
  .foot { left: 72px; top: 1220px; }`
      : `
  body { background:
      radial-gradient(900px 620px at 100% 6%, rgb(255 116 58 / 0.28), transparent 70%),
      radial-gradient(900px 560px at 0% 0%, rgb(255 222 192 / 0.7), transparent 72%),
      linear-gradient(180deg, #fff 0, #faf8f5 720px); }
  .head { left: 64px; right: 64px; top: 250px; }
  .eyebrow { left: 64px; top: 372px; }
  .label { left: 64px; top: 418px; }
  .rate { left: 54px; top: 468px; font-size: 232px; }
  .stats { left: 64px; right: 64px; top: 716px; grid-template-columns: repeat(${stats.length}, auto); justify-content: space-between; gap: 24px; }
  .stat b { font-size: ${stats.length > 2 ? 54 : 60}px; }
  .stat span { font-size: 16px; }
  .stat em { position: absolute; font-size: 14px; }
  .sun { left: -210px; top: 812px; width: 1500px; height: 1500px; box-shadow: none;
    background: radial-gradient(circle at 50% 0%, #f7835d 0%, transparent 34%), radial-gradient(circle at 50% 20%, #F04E23 0%, #F04E23 40%, #C8401A 100%); }
  .robot { left: 40px; top: 800px; width: 1000px; height: 750px; }
  .board { left: 64px; right: 64px; top: 1530px; height: 88px; }
  .foot { left: 64px; top: 1642px; color: rgb(255 255 255 / 0.92); font-size: 15px; }`
  }
</style></head><body><div id="all">
  <div class="head">
    <div class="brand"><img src="${dataUrl(path.join(REPO, 'brand/inrp2p-mark.png'), 'image/png')}" alt="">INRP2P</div>
    <span class="date">${escape(date)}</span>
  </div>
  <p class="eyebrow">Bhai ka Bhav${b.match ? '<b>Match day</b>' : ''}</p>
  <p class="label">Sell 1 USDT today for</p>
  <p class="rate"><i>₹</i><span id="rupees">${escape(rupees)}</span><small id="paise">.${escape(paise)}</small></p>
  <span class="sun" id="sun"></span>
  ${
    b.call
      ? `<svg class="tail" width="${width}" height="${height}"><defs><linearGradient id="flight" gradientUnits="userSpaceOnUse" x1="${along(format, SHOWN).x}" y1="${along(format, SHOWN).y}" x2="${stage.ball.x}" y2="${stage.ball.y}"><stop offset="0.25" stop-color="#F04E23" stop-opacity="0"/><stop offset="1" stop-color="#F04E23" stop-opacity="0.5"/></linearGradient></defs><polygon id="trail" points="${streak(format, 1)}" fill="url(#flight)"/><circle id="ring" cx="${stage.bat.x}" cy="${stage.bat.y}" r="0" fill="none" stroke="#F04E23" stroke-width="0"/></svg>
  <img class="ball" id="ball" src="${dataUrl(path.join(STILLS, 'cricket-ball.webp'), 'image/webp')}" alt="">`
      : ''
  }
  <div class="stats">${stats.map((s) => `<div class="stat"${s.id ? ` id="${s.id}"` : ''}${s.tone ? ` data-tone="${s.tone}"` : ''}><span>${escape(s.label)}</span><b>${s.value}</b>${s.note ? `<em>${escape(s.note)}</em>` : ''}</div>`).join('')}</div>
  <div class="clip"><div class="robot" id="robot">${still(b.call ? 'robot-six.webp' : b.match ? 'robot-cricket.webp' : 'robot-day.webp', 'pose')}${motion && b.call ? still('robot-cricket.webp', 'ready') : ''}</div></div>
  <div class="board">${lit(null, 'embers')}${motion && sign.first !== sign.last ? lit(sign.first, 'first') : ''}${lit(sign.last, 'last')}</div>
  <p class="foot">${escape(foot)}</p>
</div></body></html>`;
}

/** One moment of the moving card: everything that is not where the picture has it. */
interface Frame {
  readonly shake: readonly [number, number];
  /** Bhai: how far below his place he still is, his pulse at the hit, and whether he has hit yet. */
  readonly sink: number;
  readonly pulse: number;
  readonly hit: boolean;
  readonly sun: number;
  readonly ball: { readonly x: number; readonly y: number; readonly turn: number } | null;
  readonly streak: string;
  readonly ring: { readonly r: number; readonly fade: number } | null;
  readonly rupees: string;
  readonly paise: string;
  /** The day's move, 0 → 1 as it arrives; and how far each of the board's words is wiped in, with the call's blink. */
  readonly move: number;
  readonly first: number;
  readonly last: number;
  readonly blink: number;
}

const FPS = 30;
const clamp = (v: number): number => Math.min(1, Math.max(0, v));
const span = (t: number, from: number, length: number): number => clamp((t - from) / length);
const easeOut = (u: number): number => 1 - (1 - u) ** 3;
const easeIn = (u: number): number => u ** 3;
/** Out past its place by a hair and back: something with weight arriving. */
const settle = (u: number): number => 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2;

/** The moving card's length: a called day has a ball to play. */
const seconds = (b: Bhav): number => (b.call ? 6.5 : 4.5);

function frameAt(t: number, b: Bhav, format: Format): Frame {
  const stage = STAGE[format];
  const hitAt = 1.5;
  const called = b.call !== null;
  const sink = (1 - settle(span(t, 0.05, 0.6))) * 190;
  // The rate rolls from yesterday's to today's: after the hit on a called day, as he arrives on any other.
  const rollAt = called ? hitAt + 0.15 : 0.55;
  const to = Number(b.sell.replace('.', ''));
  const from = b.move ? to - Number(b.move.paise) : to;
  const now = Number((from + (to - from) * easeOut(span(t, rollAt, 1.1))).toFixed(0));
  const rupees = String((now - (now % 100)) / 100);
  const paise = `.${String(now % 100).padStart(2, '0')}`;
  const base = { sink, sun: format === 'post' ? easeOut(span(t, 0, 0.5)) : 1, rupees, paise, move: easeOut(span(t, rollAt + 1.0, 0.35)) };
  if (!called) return { ...base, shake: [0, 0], pulse: 0, hit: false, ball: null, streak: '', ring: null, first: 1, last: easeOut(span(t, 0.3, 0.7)), blink: 1 };

  const since = t - hitAt;
  const hit = since >= 0;
  // The ball comes in from off the picture, to the bat; from the bat it goes where the still has it.
  const flown = easeOut(span(t, hitAt, 0.8));
  const come = easeIn(span(t, hitAt - 0.45, 0.45));
  const start = { x: -stage.ball.size, y: stage.bat.y - 170 };
  const at = hit ? along(format, flown) : { x: start.x + (stage.bat.x - start.x) * come, y: start.y + (stage.bat.y - start.y) * come };
  const kick = hit && since < 0.4 ? (1 - since / 0.4) ** 2 * 10 : 0;
  const blinking = span(t, hitAt + 1.75, 0.8);
  return {
    ...base,
    shake: [Math.sin(since * 46) * kick, Math.cos(since * 39) * kick * 0.6],
    pulse: hit && since < 0.32 ? Math.sin((since / 0.32) * Math.PI) * 0.045 : 0,
    hit,
    ball: t >= hitAt - 0.45 ? { x: at.x, y: at.y, turn: hit ? (1 - flown) * -900 : come * 420 } : null,
    streak: hit ? streak(format, flown) : '',
    ring: hit && since < 0.4 ? { r: 24 + easeOut(since / 0.4) * 150, fade: 1 - since / 0.4 } : null,
    first: easeOut(span(t, 0.3, 0.7)),
    last: easeOut(span(t, hitAt + 0.9, 0.6)),
    // Two dips of the lit call, as a board flashes a boundary.
    blink: (blinking > 0.1 && blinking < 0.3) || (blinking > 0.55 && blinking < 0.75) ? 0.3 : 1,
  };
}

/** Sets the page to a frame. Runs in the page. */
function show(f: Frame): void {
  const el = (id: string) => document.getElementById(id);
  const style = (id: string, set: (s: CSSStyleDeclaration) => void) => {
    const e = el(id);
    if (e) set(e.style);
  };
  style('all', (s) => (s.transform = `translate(${f.shake[0]}px, ${f.shake[1]}px)`));
  style('robot', (s) => (s.transform = `translateY(${f.sink}px) scale(${1 + f.pulse})`));
  if (el('ready')) {
    style('ready', (s) => (s.opacity = f.hit ? '0' : '1'));
    style('pose', (s) => (s.opacity = f.hit ? '1' : '0'));
  }
  style('sun', (s) => {
    s.opacity = String(f.sun);
    s.transform = `scale(${0.86 + 0.14 * f.sun})`;
  });
  const ball = el('ball');
  if (ball) {
    ball.style.opacity = f.ball ? '1' : '0';
    if (f.ball) {
      ball.style.left = `${f.ball.x - ball.offsetWidth / 2}px`;
      ball.style.top = `${f.ball.y - ball.offsetHeight / 2}px`;
      ball.style.transform = `rotate(${f.ball.turn}deg)`;
    }
  }
  el('trail')?.setAttribute('points', f.streak);
  const ring = el('ring');
  if (ring) {
    ring.setAttribute('r', String(f.ring?.r ?? 0));
    ring.setAttribute('stroke-width', String(f.ring ? 3 + 14 * f.ring.fade : 0));
    ring.setAttribute('stroke-opacity', String(f.ring ? 0.75 * f.ring.fade : 0));
  }
  const rupees = el('rupees');
  if (rupees) rupees.textContent = f.rupees;
  const paise = el('paise');
  if (paise) paise.textContent = f.paise;
  style('move', (s) => {
    s.opacity = String(f.move);
    s.transform = `translateY(${(1 - f.move) * 14}px)`;
  });
  // One set of words is wiped in from the left; the next wipes it out as it comes.
  const changes = el('board-first') !== null;
  style('board-first', (s) => (s.clipPath = `inset(0 ${100 - f.first * 100}% 0 ${f.last * 100}%)`));
  style('board-last', (s) => {
    s.clipPath = `inset(0 ${100 - f.last * 100}% 0 0)`;
    s.opacity = String(changes ? f.blink : 1);
  });
}

/** The frames of one moving card, piped to ffmpeg as they are drawn. */
async function film(page: Page, b: Bhav, format: Format, file: string, ffmpeg: string): Promise<void> {
  const { width } = FORMATS[format];
  const encoder = spawn(
    ffmpeg,
    // A square is brought to the 1080 a channel plays; colours are told to be what a browser drew.
    ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(FPS), '-i', '-', '-vf', `scale=${Math.min(width, 1080)}:-2:flags=lanczos:out_color_matrix=bt709:out_range=tv,format=yuv420p`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'iec61966-2-1', '-color_range', 'tv', '-movflags', '+faststart', '-an', file],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  );
  const done = new Promise<void>((resolve, reject) => {
    encoder.on('error', reject);
    encoder.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg left with ${code}`))));
  });
  const frames = Number((seconds(b) * FPS).toFixed(0));
  for (let i = 0; i <= frames; i++) {
    // The last frame is the picture itself, held: whatever the arithmetic left a hair off is exactly in place.
    await page.evaluate(show, frameAt(i === frames ? 60 : i / FPS, b, format));
    const png = await page.screenshot({ type: 'png' });
    if (!encoder.stdin.write(png)) await new Promise((resolve) => encoder.stdin.once('drain', resolve));
  }
  encoder.stdin.end();
  await done;
}

const today = await bhav();
const out = arg('out') || path.join(tmpdir(), 'inrp2p-rate-card');
mkdirSync(out, { recursive: true });
const motion = arg('motion') !== null;
const ffmpeg = process.env.FFMPEG ?? '';
if (motion && !existsSync(ffmpeg)) throw new Error('--motion needs an ffmpeg with H.264: FFMPEG=/path/to/ffmpeg');
const written: string[] = [];
const browser = await chromium.launch();
try {
  for (const format of Object.keys(FORMATS) as Format[]) {
    const { width, height } = FORMATS[format];
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    const ready = async (html: string) => {
      await page.setContent(html, { waitUntil: 'load' });
      await page.evaluate(async () => {
        await document.fonts.ready;
      });
    };
    await ready(card(today, format));
    const file = path.join(out, `bhav-${today.day}-${format}.png`);
    writeFileSync(file, await page.screenshot({ type: 'png' }));
    written.push(`${file}  ${width}x${height}`);
    if (motion) {
      await ready(card(today, format, true));
      const video = path.join(out, `bhav-${today.day}-${format}.mp4`);
      await film(page, today, format, video, ffmpeg);
      written.push(`${video}  ${seconds(today)} s`);
    }
    await page.close();
  }
} finally {
  await browser.close();
}
// What was drawn, and the words that go with it, for whoever posts it.
console.log(
  [
    ...written,
    '',
    `Bhai ka Bhav · ${today.day}${today.match ? ` · India v ${today.match.rival}` : ''}${today.call ? ` · ${today.call}!` : ''}`,
    `Sell 1 USDT: ₹${today.sell}`,
    `Buy 1 USDT: ₹${today.buy}`,
    ...(today.move && today.move.paise !== 0n ? [`Since yesterday: ${today.move.paise > 0n ? '▲' : '▼'} ${formatMove(today.move.paise)}${today.move.run > 1 ? `, ${today.move.run} days in a row` : ''}`] : []),
    ...(today.premium ? [`USDT premium over the dollar: ${today.premium}`] : []),
    'inrp2p.com',
  ].join('\n'),
);
