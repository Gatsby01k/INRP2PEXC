/**
 * Optical margin for a line set in the display face.
 *
 * Sora's upright capitals (B, N, L, P…) carry a side bearing of 0.09em: at a headline's size that is five or six
 * pixels, and the heading reads as indented against the eyebrow above it and the paragraph below. Round letters carry
 * about half of that, and A, T, V, W, Y almost none. A heading says which kind its first letter is (`data-optic`), and
 * `app.css` pulls it back by that much, in em, so it holds at every size the heading is set in.
 */
export type Optic = 'stem' | 'round';

const STEM = new Set('BDEFHIKLMNPRU');
const ROUND = new Set('CGOQS“‘0235689');

/** The words a heading opens with, whether it was given as a string or as nodes ("Sell 10,000 <span>USDT</span>"). */
function lead(node: unknown): string {
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) {
    for (const child of node) {
      const text = lead(child);
      if (text.trim() !== '') return text;
    }
    return '';
  }
  if (typeof node === 'object' && node !== null && 'props' in node) return lead((node as { props: { children?: unknown } }).props.children);
  return '';
}

export function optic(heading: unknown): Optic | undefined {
  const first = lead(heading).trimStart()[0];
  if (first === undefined) return undefined;
  if (STEM.has(first)) return 'stem';
  if (ROUND.has(first)) return 'round';
  return undefined;
}
