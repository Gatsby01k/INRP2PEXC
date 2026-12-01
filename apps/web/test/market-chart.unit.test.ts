import { describe, expect, it } from 'vitest';
import { dayLine, dollarFrom, percentText, tenthsText } from '../src/app/(public)/_landing/market/chart.ts';

/**
 * The market section's drawing (ADR 0025's reference, as the home page shows it): the last day as a line, the day's
 * move, and the dollar India's premium is measured against. Figures a visitor reads as the market's, so the arithmetic
 * is held here rather than trusted to the eye.
 */
describe('the last day as a line', () => {
  const trail = ['103.90', '103.50', '103.70', '102.80', '102.90'];

  it('draws nothing from fewer than two readings', () => {
    expect(dayLine([], 640, 200)).toBeNull();
    expect(dayLine(['103.9'], 640, 200)).toBeNull();
    expect(dayLine(['nonsense', '103.9'], 640, 200)).toBeNull();
  });

  it('runs from the box’s left edge to its right, through the day’s high and low', () => {
    const day = dayLine(trail, 640, 200, 14)!;
    expect(day.high).toBe(103.9);
    expect(day.low).toBe(102.8);
    expect(day.line.startsWith('M0.0 14.0')).toBe(true);
    // The last reading sits at the right edge, a little above the low (which the padding keeps off the floor).
    expect(day.end.x).toBe(1);
    expect(day.end.y).toBeGreaterThan(0.5);
    expect(day.end.y).toBeLessThan((200 - 14) / 200);
    expect(day.area.endsWith('L640.0 200L0 200Z')).toBe(true);
  });

  it('never leaves the box, whatever the readings', () => {
    const wild = dayLine(['100', '120', '100', '120', '100.5', '119'], 640, 200, 14)!;
    const ys = [...wild.line.matchAll(/[MC ]?(-?\d+\.\d) (-?\d+\.\d)/g)].map((m) => Number(m[2]));
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ys)).toBeLessThanOrEqual(200);
  });

  it('says how far the day moved, from its first reading to its last', () => {
    expect(dayLine(trail, 640, 200)!.change).toBe(-96);
    expect(dayLine(['100', '101'], 640, 200)!.change).toBe(100);
  });

  it('draws a day that never moved as a level line', () => {
    const flat = dayLine(['103', '103', '103'], 640, 200, 14)!;
    expect(flat.change).toBe(0);
    expect(flat.high).toBe(flat.low);
  });
});

describe('the figures beside the line', () => {
  it('prints a move to two places, with its sign', () => {
    expect(percentText(42)).toBe('+0.42%');
    expect(percentText(-102)).toBe('−1.02%');
    expect(percentText(0)).toBe('+0.00%');
    expect(percentText(1144)).toBe('+11.44%');
  });

  it('prints the premium to one place, rounded, as the masthead does', () => {
    expect(tenthsText(1144)).toBe('+11.4');
    expect(tenthsText(1146)).toBe('+11.5');
    expect(tenthsText(-37)).toBe('−0.4');
  });

  it('finds the dollar the premium was measured against', () => {
    // A mid of 110 at a premium of 10% is a dollar of 100.
    expect(dollarFrom(110, 1000)).toBeCloseTo(100, 6);
    expect(dollarFrom(102.78, 0)).toBe(102.78);
  });
});
