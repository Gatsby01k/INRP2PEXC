/**
 * A figure's width in em, near enough to fit it into the room it has (`--fit`, amount.module.css): a digit is 0.58 of the
 * size it is set in, a comma or a point a quarter.
 */
export const figureEms = (digits: string): number => [...digits].reduce((w, c) => w + (c === ',' || c === '.' ? 0.26 : 0.58), 0);

/** The same for a figure in the window's wide, heavy face, whose digits all have one width; `sign` counts a ₹ before it. */
export const wideEms = (digits: string, sign = false): number => [...digits].reduce((w, c) => w + (c === ',' || c === '.' ? 0.28 : 0.745), sign ? 0.69 : 0);

const WORDS_EM: readonly (readonly [string, number])[] = [
  [' ', 0.2],
  ['il', 0.215],
  ['tf', 0.315],
  ['r-', 0.36],
  ['s', 0.4],
  ['w', 0.69],
];

/**
 * The same for an amount in words, in the small print under its figure (`.words`): never less than it takes, and at most
 * 3% more in English. Hindi is counted roughly: its longest amount is shorter than a phone's slip is wide.
 */
export const wordsEms = (words: string): number =>
  [...words].reduce((w, c) => w + (/\p{M}/u.test(c) ? 0 : (WORDS_EM.find(([letters]) => letters.includes(c))?.[1] ?? (c > '\u0900' ? 0.56 : 0.49))), 0);
