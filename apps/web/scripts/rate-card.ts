import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { onRows, strip } from '../src/app/(public)/_landing/led/font.ts';
import { indiaMatchOn, istDay, type MatchDay } from '../src/content/match-days.ts';
import { formatPremium } from '../src/server/premium-math.ts';

/**
 * Draws the rate of the day — "Bhai ka Bhav" — as two pictures: a square for a Telegram post and an upright frame for a
 * Short. On the days India plays (`content/match-days.ts`) Bhai is in his cricket kit and the board under him says who
 * the match is against; on every other day he is as he is.
 *
 *   pnpm --filter @inrp2p/web rate:card --live
 *   pnpm --filter @inrp2p/web rate:card --sell=100.00 --buy=101.00 --premium=10 --date=2026-12-13 --out=/some/folder
 *
 * `--live` reads the market rate the public site itself shows (`/api/market-rate`, ADR 0025's reference); otherwise the
 * figures are given. It is the market's rate, never a price of ours, and the card says so. `--date` is the day in India
 * (today when left out); `--kit` puts the kit on whatever the day, to look at it. The pictures are written outside the
 * repository unless `--out` says where: a day's figures are not something to commit.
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
  const m = /^([+-−]?)(\d+)(?:\.(\d{1,2}))?%?$/.exec(text.trim());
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
    return { sell: toPaise(m.SELL_USDT), buy: toPaise(m.BUY_USDT), premium: typeof m.premium === 'number' ? formatPremium(BigInt(m.premium)) : null, day, at, match };
  }
  const sell = arg('sell');
  const buy = arg('buy');
  if (!sell || !buy) throw new Error('give --live, or --sell and --buy');
  const premium = arg('premium');
  return { sell: toPaise(sell), buy: toPaise(buy), premium: premium ? formatPremium(toHundredths(premium)) : null, day, at: null, match };
}

const dataUrl = (file: string, type: string): string => `data:${type};base64,${readFileSync(file).toString('base64')}`;
const face = (family: string, weight: string, file: string, range = ''): string =>
  `@font-face{font-family:'${family}';font-weight:${weight};src:url(${dataUrl(path.join(FONTS, file), 'font/woff2')}) format('woff2');${range ? `unicode-range:${range};` : ''}}`;
const escape = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

/**
 * Words on a board of LEDs as wide as it is given: the dots as large as lets the words fit, lit ones in the robot's
 * orange with their glow, dark ones as faint embers — the site's own LED face (`led/font.ts`).
 */
function board(text: string, width: number, height: number): string {
  const word = strip(text);
  const letters = word[0]!.length;
  let pitch = 9;
  while (pitch > 4 && (letters + 6) * pitch > width) pitch -= 0.5;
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
      dots += on
        ? `<circle cx="${cx}" cy="${cy}" r="${pitch * 0.36}" fill="#ff8a5c" filter="url(#glow)"/>`
        : `<circle cx="${cx}" cy="${cy}" r="${pitch * 0.18}" fill="rgba(255,255,255,0.08)"/>`;
    }
  }
  return `<svg width="${cols * pitch}" height="${rows * pitch}" viewBox="0 0 ${cols * pitch} ${rows * pitch}">
    <defs><filter id="glow" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="${pitch * 0.4}" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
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

function card(b: Bhav, format: Format): string {
  const { width, height } = FORMATS[format];
  const date = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(`${b.day}T06:30:00Z`)).replace(',', '');
  const [rupees, paise] = b.sell.split('.') as [string, string];
  const sign = b.match ? `India v ${b.match.rival} · ${b.match.match.split(',')[0]}` : 'USDT → ₹ · ₹ → USDT';
  const boardWidth = width - 2 * (format === 'post' ? 72 : 64) - 48;
  const still = b.match ? 'robot-cricket.webp' : 'robot-day.webp';
  const foot = `inrp2p.com · Market rate${b.at ? ` at ${b.at} IST` : ''}. Your firm price comes with your quote.`;
  const stats = [
    { label: 'Buy 1 USDT for', value: `<i>₹</i>${escape(b.buy)}` },
    ...(b.premium ? [{ label: 'Premium over the dollar', value: escape(b.premium) }] : []),
  ];
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  ${face('Geist', '400', 'Geist-Regular.woff2')}
  ${face('Geist', '600', 'Geist-SemiBold.woff2')}
  ${face('Geist Mono', '500', 'GeistMono-Medium.woff2')}
  ${face('Sora', '100 800', 'Sora-Variable-Latin.woff2')}
  ${face('Sora', '100 800', 'Sora-Variable-LatinExt.woff2', 'U+0100-02BA,U+20A0-20C0')}
  * { box-sizing: border-box; }
  html, body { margin: 0; }
  body { width: ${width}px; height: ${height}px; overflow: hidden; position: relative; font-family: Geist, sans-serif; color: #121317; }
  body > * { position: absolute; margin: 0; }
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
  .sun { border-radius: 50%;
    background: radial-gradient(circle at 34% 24%, #f7835d 0%, transparent 46%), radial-gradient(circle, #F04E23 0%, #F04E23 52%, #C8401A 100%);
    box-shadow: 0 50px 110px -40px rgb(240 78 35 / 0.7); }
  .board { border-radius: 26px; display: grid; place-items: center; overflow: hidden;
    background: radial-gradient(130% 160% at 24% -40%, #2a2c33 0, #111215 46%, #050506 100%);
    box-shadow: 0 26px 50px -24px rgb(18 19 23 / 0.6), inset 0 1px 0 rgb(255 255 255 / 0.1); }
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
  .stats { left: 72px; top: 690px; gap: 56px; }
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
  .stats { left: 64px; right: 64px; top: 716px; grid-template-columns: 1fr 1fr; gap: 40px; }
  .stat b { font-size: 60px; }
  .sun { left: -210px; top: 812px; width: 1500px; height: 1500px; box-shadow: none;
    background: radial-gradient(circle at 50% 0%, #f7835d 0%, transparent 34%), radial-gradient(circle at 50% 20%, #F04E23 0%, #F04E23 40%, #C8401A 100%); }
  .robot { left: 40px; top: 800px; width: 1000px; height: 750px; }
  .board { left: 64px; right: 64px; top: 1530px; height: 88px; }
  .foot { left: 64px; top: 1642px; color: rgb(255 255 255 / 0.92); font-size: 15px; }`
  }
</style></head><body>
  <div class="head">
    <div class="brand"><img src="${dataUrl(path.join(REPO, 'brand/inrp2p-mark.png'), 'image/png')}" alt="">INRP2P</div>
    <span class="date">${escape(date)}</span>
  </div>
  <p class="eyebrow">Bhai ka Bhav${b.match ? '<b>Match day</b>' : ''}</p>
  <p class="label">Sell 1 USDT today for</p>
  <p class="rate"><i>₹</i>${escape(rupees)}<small>.${escape(paise)}</small></p>
  <div class="stats">${stats.map((s) => `<div class="stat"><span>${escape(s.label)}</span><b>${s.value}</b></div>`).join('')}</div>
  <span class="sun"></span>
  <img class="robot" src="${dataUrl(path.join(STILLS, still), 'image/webp')}" alt="">
  <div class="board">${board(sign, boardWidth, 64)}</div>
  <p class="foot">${escape(foot)}</p>
</body></html>`;
}

const today = await bhav();
const out = arg('out') || path.join(tmpdir(), 'inrp2p-rate-card');
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
try {
  for (const format of Object.keys(FORMATS) as Format[]) {
    const { width, height } = FORMATS[format];
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    await page.setContent(card(today, format), { waitUntil: 'load' });
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    const bytes = await page.screenshot({ type: 'png' });
    const file = path.join(out, `bhav-${today.day}-${format}.png`);
    writeFileSync(file, bytes);
    console.log(`${file}  ${width}x${height}  ${bytes.length >> 10} KB${today.match ? `  match day: ${today.match.rival}, ${today.match.match}` : ''}`);
    await page.close();
  }
} finally {
  await browser.close();
}
// The words that go with the picture, for whoever posts it.
console.log(
  [`Bhai ka Bhav · ${today.day}`, `Sell 1 USDT: ₹${today.sell}`, `Buy 1 USDT: ₹${today.buy}`, ...(today.premium ? [`Premium over the dollar: ${today.premium}`] : []), 'inrp2p.com'].join('\n'),
);
