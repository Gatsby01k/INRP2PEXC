import { readFileSync } from 'node:fs';
import { type CDPSession, type Locator, type Page, expect } from '@playwright/test';
import { sql } from 'kysely';
import { type Db, createDb, createPool } from '@inrp2p/db';
import { type CaptureName, isCaptureName } from './captures.ts';
import { FROZEN_IST_DAY, FROZEN_NOW, STATE_FILE, type VisualState } from './world.ts';

export const state = (): VisualState => JSON.parse(readFileSync(STATE_FILE, 'utf8')) as VisualState;

let db: Db | undefined;
export function fixtureDb(): Db {
  if (!db) db = createDb(createPool({ connectionString: state().databaseUrl, applicationName: 'inrp2p-visual-harness' }));
  return db;
}

const FONT_FACES = ["400 15px 'Geist'", "500 15px 'Geist'", "600 15px 'Geist'", "400 15px 'Geist Mono'", "500 15px 'Geist Mono'", "600 15px 'Sora'", "700 15px 'Sora'"];

/** The browser's clock, matching the frozen business clock so anything counted down in the page agrees with it. */
export const FIXED_TIME = new Date(FROZEN_NOW);

/** Ages every step-up verification past its window, so a ⧗ action raises the dialog the capture needs. */
export async function expireStepUp(): Promise<void> {
  await fixtureDb()
    .updateTable('step_up_verification')
    .set({ verified_at: new Date(Date.now() - 3_600_000) })
    .execute();
}

/**
 * The one piece of text the frozen business clock does not reach.
 *
 * The settlement day is a **wall-clock** concept by design (`istToday` reads `statement_timestamp()`, so a desk
 * cannot pay out of yesterday's capacity by freezing a clock). The fixture therefore prints the day the baseline
 * happened to be captured on, which would make every run after midnight a diff. Rewriting only this — an exact
 * `YYYY-MM-DD IST` — keeps every other pixel under comparison.
 */
async function pinWallClockText(page: Page): Promise<void> {
  await page.evaluate((day) => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const pattern = /^\s*\d{4}-\d{2}-\d{2} IST\s*$/;
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.nodeValue && pattern.test(node.nodeValue)) node.nodeValue = `${day} IST`;
    }
  }, FROZEN_IST_DAY);
}

/**
 * The one live measurement a page shows: System health's share of database connections in use, which reads this
 * run's own three servers rather than the fixture world. Pinned — reading and gauge — right before the capture, and
 * again until it holds, because a page still hydrating would put the server's number back. Its state chip is left as
 * read. Elsewhere this finds nothing and does nothing.
 */
const LIVE_READINGS: Readonly<Record<string, { readonly text: string; readonly marker: string }>> = {
  db_connections_percent: { text: '30%', marker: '20%' },
};

async function pinLiveMeasurements(page: Page): Promise<void> {
  // React marks every node it has hydrated with an internal `__reactFiber…` key: pin only after that, or hydration
  // would put the live number back after the pin seemed to hold.
  await page.waitForFunction((checks) => {
    const nodes = checks.flatMap((c) => [...document.querySelectorAll(`[data-check="${c}"]`)]);
    return nodes.every((n) => Object.keys(n).some((k) => k.startsWith('__reactFiber')));
  }, Object.keys(LIVE_READINGS), { timeout: 30_000 });
  const apply = () => page.evaluate((pins) => {
    let held = true;
    for (const [check, pin] of Object.entries(pins)) {
      for (const el of document.querySelectorAll<HTMLElement>(`[data-check="${check}"]`)) {
        if (el.style.left !== '') {
          if (el.style.left !== pin.marker) { el.style.left = pin.marker; held = false; }
        } else if (el.textContent !== pin.text) {
          el.textContent = pin.text;
          held = false;
        }
      }
    }
    return held;
  }, LIVE_READINGS);
  await expect.poll(apply, { timeout: 10_000 }).toBe(true);
}

/**
 * Every part the server streamed is on the page. React keeps a late part back for a moment after the document has loaded
 * (its boundary reads `$?` while it is awaited and `$~` while it is held), and a capture before that is of its placeholder.
 */
async function revealed(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const boundaries = document.createTreeWalker(document, NodeFilter.SHOW_COMMENT);
    while (boundaries.nextNode()) if (/^\$[?~]$/.test(boundaries.currentNode.nodeValue ?? '')) return false;
    return true;
  });
}

/** Fonts requested and loaded, layout settled, wall-clock text pinned: everything a stable capture needs. */
export async function settle(page: Page): Promise<void> {
  await revealed(page);
  await page.evaluate(async (faces) => {
    await Promise.all(faces.map((f) => document.fonts.load(f)));
    await document.fonts.ready;
  }, FONT_FACES);
  await expect
    .poll(() => page.evaluate((faces) => document.fonts.status === 'loaded' && faces.every((f) => document.fonts.check(f)), FONT_FACES))
    .toBe(true);
  await pinWallClockText(page);
  await pinLiveMeasurements(page);
  // A capture is of the whole page, so a lazy image it draws below the fold (the home page's robot stills) is asked
  // for now rather than when it would have been scrolled to.
  await page.evaluate(() => {
    for (const i of document.images) if (i.loading === 'lazy' && i.checkVisibility()) i.loading = 'eager';
  });
  // Every image being drawn has arrived and decoded — the workspace robot's still is lazy, and a capture must not
  // race it. Images not drawn at all (the other moods' stills) are left alone: a lazy one of those never loads.
  await expect
    .poll(() => page.evaluate(() => [...document.images].filter((i) => i.checkVisibility()).every((i) => i.complete && i.naturalWidth > 0)))
    .toBe(true);
  // Two animation frames, so layout has settled after the font swap.
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
}

/** The faces the product ships: Geist, Sora for display, and the window's Anek in both its scripts (D-47). */
const BUNDLED = /^(Geist( Mono)?( (Regular|Medium|SemiBold))?|Sora( \w+)?|Anek (Latin|Devanagari)( \w+)?)$/;

/** What the browser answers about a node the page has replaced since it was listed. */
const REPLACED = /Could not find node with given id/;

/**
 * Every rendered glyph must come from the bundled faces. A system-font fallback (a character missing from them) renders
 * differently on every machine and makes baselines non-portable.
 *
 * A page may redraw a part of itself while it is read (a live figure arriving): it is then read again from the start, so
 * that no text goes unread.
 */
export async function platformFontsOutsideBundle(page: Page): Promise<string[]> {
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    for (let reading = 1; ; reading += 1) {
      try {
        return await readFonts(cdp);
      } catch (e) {
        if (reading === 5 || !REPLACED.test(String(e))) throw e;
      }
    }
  } finally {
    await cdp.detach();
  }
}

async function readFonts(cdp: CDPSession): Promise<string[]> {
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  const { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: 'body *' });
  const offenders = new Set<string>();
  for (const nodeId of nodeIds) {
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    const bad = fonts.filter((f) => !f.isCustomFont || !BUNDLED.test(f.familyName));
    if (bad.length === 0) continue;
    // Naming the text makes the failure actionable: the fix is an SVG for that glyph, never a looser rule.
    const { object } = await cdp.send('DOM.resolveNode', { nodeId });
    let sample = '';
    if (object.objectId) {
      const { result } = await cdp.send('Runtime.callFunctionOn', {
        objectId: object.objectId,
        functionDeclaration: 'function () { return (this.textContent || "").trim().slice(0, 40); }',
        returnByValue: true,
      });
      sample = String(result.value ?? '');
    }
    for (const f of bad) offenders.add(`${f.familyName}${f.isCustomFont ? '' : ' (system font)'} — "${sample}"`);
  }
  return [...offenders];
}

/**
 * Captures one operator state, under a name the manifest knows (`captures.ts`). The name is typed, and checked
 * again here, because the reporter reconciles the baseline directory against that manifest: a capture the
 * manifest has never heard of would be recorded and then deleted as stale.
 */
export async function capture(page: Page, name: CaptureName, target?: Locator): Promise<void> {
  if (!isCaptureName(name)) throw new Error(`"${name}" is not in the capture manifest (apps/web/visual/captures.ts)`);
  await settle(page);
  expect(await platformFontsOutsideBundle(page), 'text rendered with a non-bundled fallback font').toEqual([]);
  if (target) await expect(target).toHaveScreenshot(`${name}.png`);
  else await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true });
}

/** Opens a desk panel the way the queue does: by naming the row and the section on the desk's own URL. */
export async function openPanel(page: Page, rowId: string, section: string): Promise<void> {
  await page.goto(`/?row=${encodeURIComponent(rowId)}&do=${section}`);
}

export async function closeFixtureDb(): Promise<void> {
  if (db) await db.destroy();
  db = undefined;
}

export { sql };
