/**
 * The last day's line, as the market section draws it: the readings scaled into a box, joined by a smooth curve that
 * passes through every one of them, and the area under it. Pure, so it is tested without a browser.
 */
export interface DayLine {
  /** The curve through every reading. */
  readonly line: string;
  /** The same curve closed along the box's floor, for the fill under it. */
  readonly area: string;
  /** Where the last reading sits, as fractions of the box (0–1 from the left and from the top). */
  readonly end: { readonly x: number; readonly y: number };
  readonly high: number;
  readonly low: number;
  /** The day's move from its first reading to its last, in hundredths of a percent. */
  readonly change: number;
}

const round = (n: number): string => n.toFixed(1);

/**
 * `width` × `height` is the box; `pad` keeps the curve off its top and floor. Fewer than two finite readings is no line
 * at all — the section then draws its still baseline.
 */
export function dayLine(trail: readonly string[], width: number, height: number, pad = 14): DayLine | null {
  const values = trail.map(Number).filter((n) => Number.isFinite(n) && n > 0);
  if (values.length < 2) return null;
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = high - low || 1;
  const points = values.map((v, i) => ({
    x: (i / (values.length - 1)) * width,
    y: pad + (1 - (v - low) / span) * (height - pad * 2),
  }));
  // A Catmull-Rom curve as cubic Béziers: it passes through every reading, and its handles are short enough (a sixth
  // of the neighbours' distance) that it never swings past a high or a low it did not reach.
  let line = `M${round(points[0]!.x)} ${round(points[0]!.y)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[Math.min(points.length - 1, i + 2)]!;
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    line += `C${round(c1.x)} ${round(c1.y)} ${round(c2.x)} ${round(c2.y)} ${round(p2.x)} ${round(p2.y)}`;
  }
  const last = points[points.length - 1]!;
  const first = values[0]!;
  return {
    line,
    area: `${line}L${round(width)} ${height}L0 ${height}Z`,
    end: { x: last.x / width, y: last.y / height },
    high,
    low,
    change: Math.round(((values[values.length - 1]! - first) / first) * 10_000),
  };
}

/** Hundredths of a percent as a person reads them, to two places: `+0.42%`, `−1.02%`. */
export function percentText(hundredths: number): string {
  const abs = Math.abs(hundredths);
  return `${hundredths < 0 ? '−' : '+'}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}%`;
}

/** Hundredths of a percent to one place, without the sign's unit — `+11.4` — for a figure set as a monument. */
export function tenthsText(hundredths: number): string {
  const tenths = Math.round(Math.abs(hundredths) / 10);
  return `${hundredths < 0 ? '−' : '+'}${Math.floor(tenths / 10)}.${tenths % 10}`;
}

/**
 * The dollar the premium was measured against: the market's mid with the premium taken off. The premium is
 * `(mid − dollar) / dollar` in hundredths of a percent, so the dollar is `mid / (1 + premium)`.
 */
export const dollarFrom = (mid: number, premiumHundredths: number): number => mid / (1 + premiumHundredths / 10_000);
