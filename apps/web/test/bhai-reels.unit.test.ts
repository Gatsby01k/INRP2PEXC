import { describe, expect, it } from 'vitest';
import { REEL_SYMBOLS } from '@inrp2p/robot';
import { LED_COLS, LED_ROWS } from '../src/app/(public)/_landing/robot/display.ts';
import { ATTRACT_PERIOD, GLYPHS, SYMBOLS, attractPos, indexOf, reelRows, spinLength, spinPlan, spinPos, textRows } from '../src/app/(client)/_robot/reels.ts';

/** Bhai Pot's reels on Bhai's visor (ADR 0037): pictures for his 26 × 16 LEDs, and how the reels move. */
const centre = (rows: readonly string[], i: number) => rows.slice(3, 12).map((r) => r.slice([2, 10, 18][i], [2, 10, 18][i]! + 6));

describe('the reels on his visor', () => {
  it('show the server’s symbols, in its order', () => {
    expect([...SYMBOLS]).toEqual([...REEL_SYMBOLS]);
  });

  it('fill the visor exactly, with each reel’s symbol in its window at rest', () => {
    const rows = reelRows([indexOf('SIX'), indexOf('RUPEE'), indexOf('BHAI')]);
    expect(rows).toHaveLength(LED_ROWS);
    for (const r of rows) expect(r).toHaveLength(LED_COLS);
    expect(centre(rows, 0)).toEqual(GLYPHS.SIX);
    expect(centre(rows, 1)).toEqual(GLYPHS.RUPEE);
    expect(centre(rows, 2)).toEqual(GLYPHS.BHAI);
  });

  it('say a short word in the middle', () => {
    const rows = textRows('SIX!');
    expect(rows).toHaveLength(LED_ROWS);
    for (const r of rows) expect(r).toHaveLength(LED_COLS);
    expect(rows.some((r) => r.includes('#'))).toBe(true);
  });
});

describe('how they move', () => {
  it('idle one reel at a time, so they never show three alike on their own', () => {
    const rest = [0, 1, 2];
    for (let t = 0; t < ATTRACT_PERIOD * 40; t += 97) {
      const p = attractPos(rest, t).map((x) => Math.round(x) % SYMBOLS.length);
      expect(p[0] === p[1] && p[1] === p[2]).toBe(false);
    }
    expect(attractPos(rest, ATTRACT_PERIOD * 3 + 600)).toEqual([1, 2, 3]);
  });

  it('stop on the result, the last reel last', () => {
    const plan = spinPlan([0.4, 7.2, 3], ['BHAI', 'BHAI', 'BHAI']);
    const end = spinPos(plan, spinLength(plan));
    expect(end.map((p) => p % SYMBOLS.length)).toEqual([0, 0, 0]);
    plan.to.forEach((to, i) => expect(to - plan.from[i]!).toBeGreaterThan(SYMBOLS.length * 2));
    expect(plan.durations[2]).toBeGreaterThan(plan.durations[1]!);
    expect(centre(reelRows(end), 0)).toEqual(GLYPHS.BHAI);
  });
});
