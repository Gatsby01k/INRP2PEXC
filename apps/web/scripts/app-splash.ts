import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { APP_ORANGE, IPHONE_SCREENS, splashFile } from '../src/server/app-install.ts';

/**
 * Renders the iPhone app's launch pictures (ADR 0035 §2.8): what an iPhone shows while the app opens from its home
 * screen, before the first page is drawn — the mark's orange, the mark in white at its middle, as the Android app's
 * launch screen shows it. iOS takes one picture per screen size and shows nothing (white) for a size it has no picture
 * for, so there is one for every iPhone in `IPHONE_SCREENS`.
 *
 *   pnpm --filter @inrp2p/web app:splash
 *
 * The mark is the Android launch screen's own image (`apps/android/.../drawable-xxxhdpi/splash.png`, 160 dp), drawn at
 * 160 points. Re-run after a change to the mark or to the screen list, and commit the pictures.
 */
const APP = fileURLToPath(new URL('..', import.meta.url));
const REPO = path.resolve(APP, '../..');
const OUT = path.join(REPO, 'brand/app/splash');
const MARK = path.join(REPO, 'apps/android/app/src/main/res/drawable-xxxhdpi/splash.png');

const mark = `data:image/png;base64,${readFileSync(MARK).toString('base64')}`;
const page = `<!doctype html><html><head><style>
html,body{margin:0;height:100%;background:${APP_ORANGE}}
body{display:grid;place-items:center}
img{width:160px;height:160px}
</style></head><body><img src="${mark}" alt=""></body></html>`;

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  for (const screen of IPHONE_SCREENS) {
    const context = await browser.newContext({ viewport: { width: screen.width, height: screen.height }, deviceScaleFactor: screen.ratio });
    const tab = await context.newPage();
    await tab.setContent(page, { waitUntil: 'load' });
    const file = path.join(OUT, splashFile(screen));
    writeFileSync(file, await tab.screenshot({ type: 'png' }));
    await context.close();
    console.log(path.relative(REPO, file));
  }
} finally {
  await browser.close();
}
