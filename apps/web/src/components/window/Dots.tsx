import { type Bitmap, onRows, strip } from '../../app/(public)/_landing/led/font.ts';
import styles from './window.module.css';

/**
 * Words lit in dots, drawn as one picture the server can send: no script, no canvas, sharp at any size. The glyphs are
 * the robot's own LED face (`led/font.ts`); every lit dot is a zero-length stroke with a round cap, so a line of words
 * is one path, drawn four times — the halo, the glow, the dot, its hot middle.
 *
 * `cols` × `rows` is the panel. `unlit` prints the dark dots of the glass under them, as a visor shows them. `small` sets
 * the dots closer to touching, for words a dot of which is two or three pixels: they read as light and not as dust.
 */
export function Dots({ text, cols, rows, unlit = false, small = false }: { text: string; cols: number; rows: number; unlit?: boolean; small?: boolean }) {
  const lit = dots(text, cols, rows);
  return (
    <svg className={styles.led} data-small={small || undefined} viewBox={`0 0 ${cols} ${rows}`} aria-hidden="true" focusable="false">
      {unlit ? (
        <>
          <defs>
            <pattern id={`unlit-${cols}`} width="1" height="1" patternUnits="userSpaceOnUse">
              <circle cx="0.5" cy="0.5" r="0.34" className={styles.ledOff} />
            </pattern>
          </defs>
          <rect width={cols} height={rows} fill={`url(#unlit-${cols})`} />
        </>
      ) : null}
      {lit ? [styles.ledHalo, styles.ledGlow, styles.ledDot, styles.ledCore].map((c) => <path key={c} className={c} d={lit} />) : null}
    </svg>
  );
}

/** How many dots wide `text` is, set in the LED face. */
export const dotsWide = (text: string): number => Math.max(0, ...strip(text).map((row) => row.lastIndexOf('#') + 1));

/** The lit dots of `text`, in the middle of a `cols` × `rows` panel. What does not fit is cut at the panel's edge. */
function dots(text: string, cols: number, rows: number): string {
  const map: Bitmap = onRows(strip(text), rows);
  const width = Math.max(0, ...map.map((r) => r.lastIndexOf('#') + 1));
  const left = Math.floor((cols - width) / 2);
  let d = '';
  map.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] === '#' && x + left >= 0 && x + left < cols) d += `M${x + left + 0.5} ${y + 0.5}h0`;
  });
  return d;
}
