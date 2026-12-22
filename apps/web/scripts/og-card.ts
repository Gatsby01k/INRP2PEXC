import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Page, chromium } from '@playwright/test';
import { SITE_PAGES, type SitePage, TRADER_TERMS, withTerms } from '../src/content/site.ts';
import { TRADERS_PAGE } from '../src/content/traders.ts';
import { HOME_WORDS } from '../src/content/window/home.ts';
import { onRows, strip } from '../src/app/(public)/_landing/led/font.ts';

/**
 * Renders the public site's share cards: what a link to each public page shows when it is pasted into WhatsApp,
 * Telegram or a feed — one card per page, written beside the page's own metadata (`(public)/metadata.ts`).
 *
 *   pnpm --filter @inrp2p/web og:card [--only=<page>] [--channel=chrome]
 *
 * Each card is the page's first screen reduced to a picture (DECISIONS D-47): INRP2P's orange wall, Bhai at his window
 * with the page's word in lights over it, the page's heading in white beside him and its lede under that — in their own
 * words (`content/site.ts`, `content/window/home.ts`, `content/traders.ts`, all under the copy guard). Nothing on it is
 * a figure. Re-run it after a change to any of those, and commit the images.
 *
 * Most people see a card inside a chat, about as wide as a thumb is long. So the heading is broken where it can be set
 * largest, the lede is cut to what is read at a glance, and there is nothing small on the card.
 *
 * Rendered from the bundled face at the size the Open Graph protocol asks for, and written as JPEG: a messenger
 * downloads it on mobile data. `--only` draws one card and leaves the others as they are; `--channel=chrome` draws with
 * the installed Chrome, where Playwright's own browser is not downloaded.
 */
const APP = fileURLToPath(new URL('..', import.meta.url));
const REPO = path.resolve(APP, '../..');
const OG = path.join(APP, 'src/app/(public)/_landing/og');
const WIDTH = 1200;
const HEIGHT = 630;

const argument = (name: string): string | undefined => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const dataUrl = (file: string, type: string): string => `data:${type};base64,${readFileSync(path.join(APP, file)).toString('base64')}`;
const escape = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

/** Words as LEDs: one SVG of dots, lit ones in the robot's orange with their glow, dark ones as faint embers. */
function leds(text: string, rows: number, cols: number): string {
  const bitmap = onRows(strip(text), rows);
  const wide = Math.max(cols, bitmap[0]!.length + 2);
  const left = Math.floor((wide - bitmap[0]!.length) / 2);
  let dots = '';
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < wide; x++) {
      const on = bitmap[y]?.[x - left] === '#';
      dots += `<circle cx="${x + 0.5}" cy="${y + 0.5}" r="${on ? 0.42 : 0.2}" fill="${on ? '#ff9a70' : 'rgb(255 255 255 / 0.05)'}"${on ? ' filter="url(#glow)"' : ''}/>`;
    }
  }
  return `<svg class="leds" viewBox="0 0 ${wide} ${rows}">
    <defs><filter id="glow" x="-150%" y="-150%" width="400%" height="400%"><feGaussianBlur stdDeviation="0.42" result="b"/>
      <feColorMatrix in="b" values="1 0 0 0 0  0 .45 0 0 0  0 0 .3 0 0  0 0 0 1.1 0" result="c"/><feMerge><feMergeNode in="c"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
    ${dots}</svg>`;
}

/** INRP2P's mark in white, on its own grid (`components/window/Stamp.tsx`). */
const MARK = `<svg class="mark" viewBox="86 80 340 340" fill="none" stroke="currentColor">
  <path stroke-width="26" d="M108.3 276A150 150 0 0 1 185.6 117.6M326.4 117.6A150 150 0 0 1 403.7 276M339.9 374.4A150 150 0 0 1 172.1 374.4"/>
  <path stroke-width="18" stroke-linecap="round" d="M256 180V128M194 286 150 312M318 286 362 312"/>
  <g fill="currentColor" stroke="none"><circle cx="256" cy="128" r="25"/><circle cx="150" cy="312" r="25"/><circle cx="362" cy="312" r="25"/></g>
  <circle cx="256" cy="250" r="57" stroke-width="13"/>
  <path stroke-width="3" stroke-linecap="round" stroke-linejoin="round" transform="translate(256 250) scale(4.8) translate(-12.2 -12.3)" d="M8.5 7.5h7M8.5 10.5h7M10 7.5c2.6 0 3.9 1.1 3.9 2.9 0 1.9-1.4 3-3.9 3H9l4.8 3.6"/></svg>`;

const CSS = `
  @font-face { font-family: Anek; font-weight: 100 800; font-stretch: 75% 125%; src: url(${dataUrl('../../packages/ui/fonts/AnekLatin-Variable.woff2', 'font/woff2')}) format('woff2'); }
  * { box-sizing: border-box; }
  html, body { margin: 0; }
  body { position: relative; width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; background: #f04e23; color: #17120e; font-family: Anek, sans-serif; }
  .ledge { position: absolute; left: 0; }
  .scene { position: absolute; }
  .scene > img { position: absolute; inset: 0; width: 100%; height: 100%; }
  .glass { position: absolute; display: grid; place-items: center; }
  .leds { display: block; width: 100%; }
  .paper { position: absolute; bottom: 0; background: #fffdf8; }
  .printed { position: absolute; bottom: 0; display: grid; place-items: center; padding-top: 10px; font-weight: 800; font-stretch: 112%; letter-spacing: -0.015em; line-height: 1; white-space: nowrap; }
  .brand { display: flex; align-items: center; gap: 12px; color: #fff; font-size: 36px; font-weight: 750; font-stretch: 118%; line-height: 1; }
  .mark { width: 62px; height: 62px; }
  h1 { margin: 0; color: #fff; font-weight: 800; font-stretch: 125%; letter-spacing: -0.03em; line-height: 0.95; }
  h1 > span { display: block; white-space: nowrap; }
  p { margin: 0; font-weight: 650; letter-spacing: -0.01em; line-height: 1.17; text-wrap: balance; }
  .copy { position: absolute; top: 40px; left: 56px; display: flex; flex-direction: column; }
  .copy > h1 { margin-top: auto; }
  .copy > p { margin-top: 20px; }
`;

/** What a card says. The heading is one line of words; where it breaks is worked out from their widths. */
interface CardWords {
  readonly title: string;
  readonly lede: string;
  /** On the sign over the window, in lights. */
  readonly sign: string;
  /** On the paper out of the window. */
  readonly paper: string;
}

/** A window's picture on the card, and where its sign's glass and its paper are, in the picture's own pixels. */
interface Scene {
  readonly file: string;
  readonly size: readonly [width: number, height: number];
  /** The picture's height on the card, its middle and its top. */
  readonly height: number;
  readonly middle: number;
  readonly top: number;
  readonly glass: readonly [left: number, top: number, right: number, bottom: number];
  /** The paper's edges, and the fold its front begins at. */
  readonly paper: readonly [left: number, right: number, fold: number];
  /** Where the ledge begins. */
  readonly ledge: number;
  /** How wide the words may be, beside the window. */
  readonly copy: number;
}

const BHAI: Scene = {
  file: 'src/components/window/img/hero-wide.webp',
  size: [2000, 1200],
  height: 566,
  middle: 908,
  top: 14,
  glass: [518, 32, 1482, 138],
  paper: [591, 1410, 1085],
  ledge: 1014,
  copy: 560,
};
/** Bhai in his match-day kit, at the crease (`supercricket/img`). */
const CRICKET: Scene = {
  file: 'src/app/supercricket/img/ground-wide.webp',
  size: [1520, 1260],
  height: 566,
  middle: 880,
  top: 14,
  glass: [262, 88, 1258, 184],
  paper: [294, 1226, 1115],
  ledge: 1052,
  copy: 560,
};

/** The paper's front, on to the card's foot, and what is printed on it. */
const paperFront = (words: string, left: number, width: number, fold: number, from: number): string => `
  <span class="paper" style="left:${left}px;top:${from - 1}px;width:${width}px"></span>
  <span class="printed" data-fit style="left:${left}px;top:${fold}px;width:${width}px"><span>${escape(words)}</span></span>`;

function card(words: CardWords, scene: Scene): string {
  const [w, h] = scene.size;
  const k = scene.height / h;
  const left = scene.middle - (w * k) / 2;
  const [gl, gt, gr, gb] = scene.glass;
  const [pl, pr, fold] = scene.paper;
  const picture = dataUrl(scene.file, 'image/webp');
  return `<!doctype html><html><head><style>${CSS}</style></head><body>
  <span class="ledge" style="top:${scene.top}px;width:${left + 1}px;height:${scene.height}px;background:url(${picture}) 0 0 / ${w * 100}px 100%"></span>
  <div class="scene" style="left:${left}px;top:${scene.top}px;width:${w * k}px;height:${scene.height}px">
    <img src="${picture}" alt="">
    <span class="glass" style="left:${gl * k}px;top:${gt * k}px;width:${(gr - gl) * k}px;height:${(gb - gt) * k}px">${leds(words.sign, 9, Math.round((9 * (gr - gl)) / (gb - gt)))}</span>
  </div>
  ${paperFront(words.paper, left + pl * k, (pr - pl) * k, scene.top + fold * k, scene.top + scene.height)}
  <div class="copy" style="width:${scene.copy}px;height:${scene.top + scene.ledge * k - 40 - 24}px">
    <div class="brand">${MARK}INRP2P</div>
    <h1 data-title="${escape(words.title)}"></h1>
    <p>${escape(words.lede)}</p>
  </div>
</body></html>`;
}

/**
 * The street: a trader's own window in the middle of the row, their name on its sign and their margin on Bhai's visor —
 * the trader page's own first screen (`(acquisition)/_traders/Head.tsx`), measured in its picture's pixels.
 */
function street(): string {
  const { hero } = TRADERS_PAGE;
  const k = 2200 / 4300;
  const left = WIDTH / 2 - 2149 * k;
  const top = 178;
  const lit = ([l, t, r, b]: readonly [number, number, number, number], words: string, rows: number, share = 1): string =>
    `<span class="glass" style="left:${l * k}px;top:${t * k}px;width:${(r - l) * k}px;height:${(b - t) * k}px"><span style="width:${share * 100}%">${leds(words, rows, Math.round((rows * (r - l) * share) / (b - t)))}</span></span>`;
  return `<!doctype html><html><head><style>${CSS}
    .head { position: absolute; top: 24px; right: 0; left: 0; display: grid; justify-items: center; gap: 12px; }
    .head .brand { font-size: 32px; }
    .head .mark { width: 54px; height: 54px; }
  </style></head><body>
  <div class="scene" style="left:${left}px;top:${top}px;width:${4300 * k}px;height:${821 * k}px">
    <img src="${dataUrl('src/app/(acquisition)/_traders/img/street.webp', 'image/webp')}" alt="">
    ${lit([967, 28, 1554, 100], 'INRP2P', 9)}${lit([1855, 28, 2443, 100], 'YOUR NAME', 9)}${lit([2020, 318, 2280, 512], `+${TRADER_TERMS.margin.typical}%`, 15, 0.92)}
  </div>
  ${paperFront('', left + 929 * k, 616 * k, top + 722 * k, top + 821 * k)}
  ${paperFront(withTerms('Earn {margin}'), left + 1842 * k, 615 * k, top + 722 * k, top + 821 * k)}
  <div class="head"><div class="brand">${MARK}INRP2P</div><h1 data-title="${escape(hero.title.lead)}" data-width="1100" data-height="82"></h1></div>
</body></html>`;
}

/** As much of a page's lede as is read at a glance: its sentences while they are short, and always the first. */
function glance(lede: string): string {
  const sentences = lede.match(/[^.?!]+[.?!]+/g) ?? [lede];
  let said = sentences[0]!.trim();
  for (const next of sentences.slice(1)) {
    const more = `${said} ${next.trim()}`;
    if (more.length > 52) break;
    said = more;
  }
  return said;
}

function siteWords(page: SitePage): CardWords {
  const { slogan, lede } = HOME_WORDS.en.hero;
  return page.path === '/'
    ? { title: slogan.join('\n'), lede: glance(lede), sign: 'USDT → ₹', paper: 'inrp2p.com' }
    : { title: withTerms(page.h1), lede: glance(withTerms(page.lede)), sign: page.led ?? 'INRP2P', paper: 'inrp2p.com' };
}

const cricketWords: CardWords = { title: 'SuperCricket\nwith Bhai', lede: 'Everybody bats the same balls today.', sign: 'ORANGE CAP', paper: 'Free to play' };

/**
 * Sets the words as large as their room allows. The lede is two lines where they are still large, or three. The heading
 * has what is left over it: every way of breaking it into lines is tried, and the one that can be set largest is kept.
 */
async function fit(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    /** How wide words are in an element's own type, in its type sizes. */
    const width = (el: HTMLElement, text: string): number => {
      const probe = document.createElement('span');
      probe.style.cssText = 'position:absolute;display:inline-block;white-space:pre;font-size:100px';
      probe.textContent = text;
      el.append(probe);
      const w = probe.getBoundingClientRect().width;
      probe.remove();
      return w / 100;
    };
    const lede = document.querySelector<HTMLElement>('.copy > p');
    if (lede) {
      const rows = (size: number) => {
        lede.style.fontSize = `${size}px`;
        return Math.round(lede.getBoundingClientRect().height / (size * 1.17));
      };
      for (let size = 41; size >= 34 && rows(size) > 2; size--);
      if (rows(parseFloat(lede.style.fontSize)) > 2) for (let size = 39; size >= 30 && rows(size) > 3; size--);
    }
    for (const h1 of document.querySelectorAll<HTMLElement>('h1[data-title]')) {
      const title = h1.dataset['title'] ?? '';
      const copy = h1.closest<HTMLElement>('.copy');
      const boxWidth = copy ? copy.clientWidth : Number(h1.dataset['width']);
      const boxHeight = copy ? copy.clientHeight - copy.firstElementChild!.getBoundingClientRect().height - lede!.getBoundingClientRect().height - 20 - 22 : Number(h1.dataset['height']);
      const words = title.split(/\s+/);
      const ways = title.includes('\n')
        ? [title.split('\n')]
        : Array.from({ length: 2 ** (words.length - 1) }, (_, way) => words.reduce<string[]>((lines, word, i) => (i > 0 && !(way & (1 << (i - 1))) ? [...lines.slice(0, -1), `${lines.at(-1)} ${word}`] : [...lines, word]), []));
      let best = { size: 0, lines: words };
      for (const lines of ways) {
        const size = Math.min(boxWidth / Math.max(...lines.map((line) => width(h1, line))), boxHeight / (0.95 * lines.length), 116);
        if (size > best.size + 0.5 || (size > best.size - 0.5 && lines.length < best.lines.length)) best = { size, lines };
      }
      h1.style.fontSize = `${best.size}px`;
      h1.replaceChildren(...best.lines.map((line) => Object.assign(document.createElement('span'), { textContent: line })));
    }
    for (const printed of document.querySelectorAll<HTMLElement>('[data-fit]')) {
      const words = printed.textContent.trim();
      if (words) printed.style.fontSize = `${Math.min(50, (printed.clientWidth - 52) / width(printed, words))}px`;
    }
  });
}

/** Where a page's card is written: the home page's is `card.jpg`, a guide's is named for its path. */
const cardFile = (p: SitePage): string => (p.path === '/' ? 'card.jpg' : `card-${p.path.slice(1)}.jpg`);

const only = argument('only');
const channel = argument('channel');
const browser = await chromium.launch(channel === undefined ? {} : { channel });
try {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
  const cards: { out: string; html: string; key: string }[] = [
    // A page about the game shows the game's card.
    ...SITE_PAGES.filter((p) => !p.game).map((p) => ({ out: path.join(OG, cardFile(p)), html: card(siteWords(p), BHAI), key: p.path === '/' ? 'home' : p.path.slice(1) })),
    { out: path.join(OG, 'card-traders.jpg'), html: street(), key: 'traders' },
    // ADR 0048: on the app's host, beside the game's page.
    { out: path.join(APP, 'src/app/supercricket/og/card.jpg'), html: card(cricketWords, CRICKET), key: 'supercricket' },
  ];
  for (const { out, html } of cards.filter((c) => only === undefined || c.key === only)) {
    await page.setContent(html, { waitUntil: 'load' });
    await fit(page);
    const bytes = await page.screenshot({ type: 'jpeg', quality: 84 });
    writeFileSync(out, bytes);
    console.log(`${path.relative(REPO, out)}  ${WIDTH}x${HEIGHT}  ${Math.round(bytes.length / 1024)} KB`);
  }
} finally {
  await browser.close();
}
