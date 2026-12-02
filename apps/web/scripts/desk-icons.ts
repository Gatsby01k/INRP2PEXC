import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { APP_ORANGE, APP_ROOM } from '../src/server/app-install.ts';

/**
 * The desk's own app icons (ADR 0044): the client app's icons with their colours turned round — the mark in the brand's
 * orange on the room's ivory — so the desk and the exchange never look like the same app side by side on one phone.
 *
 *   node apps/web/scripts/desk-icons.ts
 *
 * Every pixel of the client icon is a blend of the orange and white; its share of white becomes its share of orange
 * here, so the mark's edges stay as smooth as the original's. Re-run after a change to the client icons, and commit.
 */
const APP = fileURLToPath(new URL('..', import.meta.url));
const REPO = path.resolve(APP, '../..');
const OUT = path.join(REPO, 'brand/app/desk');
const SOURCES: readonly [string, string][] = [
  [path.join(REPO, 'brand/app/icon-192.png'), 'icon-192.png'],
  [path.join(REPO, 'brand/app/icon-512.png'), 'icon-512.png'],
  [path.join(REPO, 'brand/app/icon-maskable-512.png'), 'icon-maskable-512.png'],
  [path.join(REPO, 'apps/web/src/app/apple-icon.png'), 'apple-icon-180.png'],
];

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const [source, name] of SOURCES) {
    const data = `data:image/png;base64,${readFileSync(source).toString('base64')}`;
    const png = await page.evaluate(
      async ({ data, orange, room }) => {
        const img = new Image();
        img.src = data;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const d = pixels.data;
        for (let i = 0; i < d.length; i += 4) {
          // How white this pixel is, read from green and blue, where the orange and white differ most.
          const white = Math.min(1, Math.max(0, ((d[i + 1]! - orange[1]) / (255 - orange[1]) + (d[i + 2]! - orange[2]) / (255 - orange[2])) / 2));
          for (let c = 0; c < 3; c++) d[i + c] = room[c]! + (orange[c]! - room[c]!) * white;
        }
        ctx.putImageData(pixels, 0, 0);
        return canvas.toDataURL('image/png');
      },
      { data, orange: rgb(APP_ORANGE), room: rgb(APP_ROOM) },
    );
    const file = path.join(OUT, name);
    writeFileSync(file, Buffer.from(png.split(',')[1]!, 'base64'));
    console.log(path.relative(REPO, file));
  }
} finally {
  await browser.close();
}
