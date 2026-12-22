/**
 * A figure's width in em, near enough to fit it into the room it has (`--fit`, amount.module.css): a digit is 0.58 of the
 * size it is set in, a comma or a point a quarter.
 */
export const figureEms = (digits: string): number => [...digits].reduce((w, c) => w + (c === ',' || c === '.' ? 0.26 : 0.58), 0);

/** The same for a figure in the window's wide, heavy face, whose digits all have one width; `sign` counts a ₹ before it. */
export const wideEms = (digits: string, sign = false): number => [...digits].reduce((w, c) => w + (c === ',' || c === '.' ? 0.28 : 0.745), sign ? 0.69 : 0);
