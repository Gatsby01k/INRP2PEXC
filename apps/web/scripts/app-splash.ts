import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Page, chromium } from '@playwright/test';
import { onRows, strip } from '../src/app/(public)/_landing/led/font.ts';
import { LOCKUP, MARK, NAME } from '../src/components/window/mark.ts';
import { APP_ORANGE, IPHONE_SCREENS, splashFile } from '../src/server/app-install.ts';

/**
 * Renders the app's launch pictures (ADR 0035 §2.8): what a phone shows from the tap on the icon until the first page is
 * drawn — INRP2P's wall, its logo, Bhai at his window under the lit sign, and his hello on the slip coming out of it
 * (DECISIONS D-47). The first page is the same window, nearer.
 *
 *   pnpm --filter @inrp2p/web app:splash [--channel=chrome]
 *
 * An iPhone takes one picture per screen size and shows nothing (white) for a size it has no picture for, so there is one
 * for every iPhone in `IPHONE_SCREENS`, in `brand/app/splash/`. The Android app has one, as wide as a phone: its
 * launcher stands it in the middle of the wall (`LauncherActivity`), whatever the phone's height.
 *
 * Re-run after a change to the window, the logo or the screen list, and commit the pictures. `--channel=chrome` draws with
 * the installed Chrome, where Playwright's own browser is not downloaded.
 */
const APP = fileURLToPath(new URL('..', import.meta.url));
const REPO = path.resolve(APP, '../..');
const IPHONES = path.join(REPO, 'brand/app/splash');
const ANDROID = path.join(REPO, 'apps/android/app/src/main/res/drawable-nodpi/launch.webp');
/** The window as the home page has it on a phone: 390 wide, and where its sign's glass and its sheet are in it. */
const WINDOW = { file: 'src/components/window/img/hero.webp', wide: 390, high: 410, glass: { left: 38, top: 39.3, wide: 313.5, high: 33 }, sheet: { left: 27.8, wide: 334.3, front: 385 } };

const FACE = path.join(REPO, 'packages/ui/fonts/AnekLatin-Variable.woff2');

const channel = process.argv.find((a) => a.startsWith('--channel='))?.slice('--channel='.length);
const picture = `data:image/webp;base64,${readFileSync(path.join(APP, WINDOW.file)).toString('base64')}`;

/** The sign's words in dots: the lit ones with their glow, as the site lights them. */
function sign(words: string): string {
  const rows = 9;
  const cols = Math.round((rows * WINDOW.glass.wide) / WINDOW.glass.high);
  const bitmap = onRows(strip(words), rows);
  const left = Math.floor((cols - bitmap[0]!.length) / 2);
  let lit = '';
  for (let y = 0; y < rows; y++) for (let x = 0; x < bitmap[0]!.length; x++) if (bitmap[y]![x] === '#') lit += `<circle cx="${left + x + 0.5}" cy="${y + 0.5}" r="0.42"/>`;
  return `<svg viewBox="0 0 ${cols} ${rows}"><defs><filter id="glow" x="-20%" y="-100%" width="140%" height="300%"><feGaussianBlur stdDeviation="0.5"/></filter></defs>
    <g fill="#ff5a2c" filter="url(#glow)">${lit}</g><g fill="#ff9a70">${lit}</g></svg>`;
}

/** The teeth a slip is torn along, as a clip of the sheet: `across` of them. */
function torn(across: number): string {
  const points = ['0 0', '100% 0'];
  for (let i = across * 2; i >= 0; i--) points.push(`${((i / (across * 2)) * 100).toFixed(3)}% ${i % 2 === 0 ? 'calc(100% - 9 * var(--u))' : '100%'}`);
  return `polygon(${points.join(',')})`;
}

const w = WINDOW;
const page = `<!doctype html><html><head><style>
  @font-face { font-family: Anek; font-weight: 100 800; font-stretch: 75% 125%; src: url(data:font/woff2;base64,${readFileSync(FACE).toString('base64')}) format('woff2'); }
  :root { --u: calc(min(100vw, 460px) / 390); }
  html, body { margin: 0; height: 100%; overflow: hidden; background: ${APP_ORANGE}; }
  body { display: grid; align-content: center; justify-items: center; }
  .logo { display: flex; align-items: center; color: #fff; font-size: calc(34 * var(--u)); line-height: 1; margin-bottom: calc(2 * var(--u)); }
  .window { position: relative; width: calc(${w.wide} * var(--u)); height: calc(${w.high} * var(--u)); }
  .window > img { display: block; width: 100%; height: 100%; }
  .window > svg { position: absolute; left: calc(${w.glass.left} * var(--u)); top: calc(${w.glass.top} * var(--u)); width: calc(${w.glass.wide} * var(--u)); }
  .under { position: relative; width: calc(${w.wide} * var(--u)); height: calc(74 * var(--u)); }
  .under::before { content: ''; position: absolute; inset: 0; background: linear-gradient(rgb(140 34 0 / 0.36), rgb(140 34 0 / 0) calc(46 * var(--u))); }
  .shadow, .sheet { position: absolute; top: -1px; left: calc(${w.sheet.left} * var(--u)); width: calc(${w.sheet.wide} * var(--u)); height: calc(56 * var(--u)); clip-path: ${torn(18)}; }
  .shadow { filter: none; background: rgb(140 34 0 / 0.28); translate: 0 calc(5 * var(--u)); }
  .sheet { background: #fffdf8; }
  /* Bhai's hello, printed on the front of the sheet: from its fold over the ledge down to the teeth. */
  .hello { position: absolute; top: calc(${w.sheet.front - w.high} * var(--u)); left: 0; width: 100%; height: calc(${w.high - w.sheet.front + 48} * var(--u)); display: grid; place-items: center; color: #17120e; font: 800 calc(43 * var(--u)) / 1 Anek; font-stretch: 125%; letter-spacing: -0.02em; padding-top: calc(5 * var(--u)); box-sizing: border-box; }
</style></head><body>
  <div class="logo"><svg width="${LOCKUP.mark.size}" height="${LOCKUP.mark.size}" viewBox="${LOCKUP.mark.box}"><path fill="currentColor" d="${MARK}"/></svg><svg width="${LOCKUP.name.width}" height="${LOCKUP.name.height}" viewBox="${LOCKUP.name.box}"><path fill="currentColor" d="${NAME}"/></svg></div>
  <div class="window"><img src="${picture}" alt="">${sign('USDT → ₹')}</div>
  <div class="under"><span class="shadow"></span><span class="sheet"></span><span class="hello">Namaste!</span></div>
</body></html>`;

/** What is on the page as a WebP, which a browser's screenshot has no name for: its PNG, drawn once more. */
async function webp(tab: Page, quality: number): Promise<Buffer> {
  const png = (await tab.screenshot({ type: 'png' })).toString('base64');
  const drawn = await tab.evaluate(
    async ([source, q]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${source}`;
      await image.decode();
      const canvas = Object.assign(document.createElement('canvas'), { width: image.naturalWidth, height: image.naturalHeight });
      canvas.getContext('2d')!.drawImage(image, 0, 0);
      return canvas.toDataURL('image/webp', q);
    },
    [png, quality] as const,
  );
  return Buffer.from(drawn.slice(drawn.indexOf(',') + 1), 'base64');
}

mkdirSync(IPHONES, { recursive: true });
const browser = await chromium.launch(channel === undefined ? {} : { channel });
const shown = async (viewport: { width: number; height: number }, deviceScaleFactor: number, take: (tab: Page) => Promise<{ file: string; bytes: Buffer }>): Promise<void> => {
  const context = await browser.newContext({ viewport, deviceScaleFactor });
  const tab = await context.newPage();
  await tab.setContent(page, { waitUntil: 'load' });
  await tab.evaluate(async () => document.fonts.ready.then(() => undefined));
  const { file, bytes } = await take(tab);
  writeFileSync(file, bytes);
  await context.close();
  console.log(`${path.relative(REPO, file)}  ${Math.round(bytes.length / 1024)} KB`);
};
try {
  for (const screen of IPHONE_SCREENS) {
    await shown(screen, screen.ratio, async (tab) => ({ file: path.join(IPHONES, splashFile(screen)), bytes: await tab.screenshot({ type: 'jpeg', quality: 84 }) }));
  }
  // The part of the wall with something on it: the launcher continues the rest in the same orange.
  await shown({ width: 390, height: 560 }, 1080 / 390, async (tab) => ({ file: ANDROID, bytes: await webp(tab, 0.86) }));
} finally {
  await browser.close();
}
