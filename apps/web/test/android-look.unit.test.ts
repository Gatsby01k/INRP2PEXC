import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { strip } from '../src/app/(public)/_landing/led/font.ts';
import { MARK, NAME } from '../src/components/window/mark.ts';
import { APP_ORANGE, appManifest } from '../src/server/app-install.ts';

const ANDROID = new URL('../../android/app/src/main/', import.meta.url);
const text = (file: string): string => readFileSync(new URL(file, ANDROID), 'utf8');
const bytes = (file: string): Buffer => readFileSync(new URL(file, ANDROID));
const site = (file: string): Buffer => readFileSync(new URL(`../src/${file}`, import.meta.url));
const strings = Object.fromEntries([...text('res/values/strings.xml').matchAll(/<string name="(\w+)">([^<]*)<\/string>/g)].map((m) => [m[1]!, m[2]!]));

/**
 * The Android app draws a few screens itself — the rate on the home screen, Bhai's call, the bank SMS, the picture it
 * opens with — and they are the site's own window (DECISIONS D-47). What the two share is written twice, in two
 * languages; here it is held alike, so a change to the site's never leaves the app in the look before it.
 */
describe('the Android app wears the site’s look (ADR 0035 §2.9)', () => {
  const letters = new Map([...text('java/com/inrp2p/app/Led.java').matchAll(/face\('(.)', "([#. ]+)"\)/g)].map((m) => [m[1]!, m[2]!.split(' ')]));

  it('has INRP2P’s logo in the site’s own shapes', () => {
    const logo = text('res/drawable/logo.xml');
    expect(logo).toContain(`android:pathData="${MARK}"`);
    expect(logo).toContain(`android:pathData="${NAME}"`);
  });

  it('lights the letters the site lights', () => {
    expect(letters.size).toBeGreaterThan(40);
    // `strip` leaves a dark column after each letter.
    for (const [letter, rows] of letters) expect(rows, letter).toEqual(strip(letter).map((row) => row.slice(0, -1)));
  });

  it('has a letter for everything it says in lights', () => {
    for (const said of [strings['callSign'], strings['callVisor'], strings['widgetPausedSign'], 'INRP2P', '₹---.--', '₹102.04', '▲0.44%', '▼12.24%', '29:41']) {
      for (const letter of said!.replaceAll(' ', '')) expect(letters.has(letter), `${said}: ${letter}`).toBe(true);
    }
  });

  it('shows the pictures of the window the pages show', () => {
    expect(bytes('res/drawable-nodpi/counter.webp').equals(site('components/window/img/hero.webp'))).toBe(true);
    expect(bytes('res/drawable-nodpi/window_off.webp').equals(site('components/window/img/window-off.webp'))).toBe(true);
    expect(text('res/values/colors.xml')).toContain(`<color name="orange">${APP_ORANGE.toUpperCase()}</color>`);
  });

  it('opens from its icon’s long press where the installed site does, under the same names', () => {
    const { shortcuts } = appManifest({ icons: { any192: '', any512: '', maskable512: '' }, playListed: false }) as { shortcuts: { name: string; url: string }[] };
    const xml = text('res/xml/shortcuts.xml');
    const names = [...xml.matchAll(/shortcutShortLabel="@string\/(\w+)"/g)].map((m) => strings[m[1]!]);
    const urls = [...xml.matchAll(/android:data="https:\/\/app\.inrp2p\.com([^"]+)"/g)].map((m) => m[1]);
    expect(names.map((name, i) => ({ name, url: urls[i] }))).toEqual(shortcuts.map(({ name, url }) => ({ name, url })));
  });

  it('stands its launch picture in the proportions the launcher counts on', () => {
    const webp = bytes('res/drawable-nodpi/launch.webp');
    // A lossy WebP's frame header: a start code, then width and height, 14 bits each, little-endian.
    const at = webp.indexOf(Buffer.from([0x9d, 0x01, 0x2a]));
    const [width, height] = [webp.readUInt16LE(at + 3) & 0x3fff, webp.readUInt16LE(at + 5) & 0x3fff];
    const counted = /PICTURE = (\d+)f \/ (\d+);/.exec(text('java/com/inrp2p/app/LauncherActivity.java'))!;
    expect([width, height]).toEqual([Number(counted[2]), Number(counted[1])]);
  });
});
