import { strip } from './font.ts';
import styles from './led.module.css';

/**
 * Words as the robot's visor shows them, as large as a sign: the LED face (`font.ts`) drawn as one small SVG — a board of
 * faint lamps, and over it the letters' pixels filled with lit ones — so it is crisp at any width, needs no script and
 * costs a few elements, not a thousand. Each pixel is `grain` × `grain` lamps, as a board has more lamps than its letters
 * have pixels. Each column of lit pixels is one path that knows its place (`--c`), so where scroll-driven animation
 * exists the sign switches on from left to right as it comes into view. Decorative: the words are on the page already.
 *
 * Its patterns are named by `id`: a page with more than one sign gives each its own.
 */
export function LedSign({ text, grain = 2, id = 'led-sign', className }: { text: string; grain?: number; id?: string; className?: string | undefined }) {
  const rows = strip(text.trim());
  const cols = Math.max(...rows.map((r) => r.length)) - 1;
  const lamp = 10 / grain;
  const columns: string[] = [];
  for (let x = 0; x < cols; x++) {
    columns.push(rows.map((row, y) => (row[x] === '#' ? `M${x * 10} ${y * 10}h10v10h-10z` : '')).join(''));
  }
  return (
    <svg className={`${styles.sign}${className ? ` ${className}` : ''}`} viewBox={`0 0 ${cols * 10} ${rows.length * 10}`} aria-hidden="true" focusable="false">
      <defs>
        <pattern id={`${id}-dark`} width={lamp} height={lamp} patternUnits="userSpaceOnUse">
          <circle cx={lamp / 2} cy={lamp / 2} r={lamp * 0.26} className={styles.signDark} />
        </pattern>
        <pattern id={`${id}-lit`} width={lamp} height={lamp} patternUnits="userSpaceOnUse">
          <circle cx={lamp / 2} cy={lamp / 2} r={lamp * 0.33} className={styles.signLamp} />
        </pattern>
      </defs>
      <rect width={cols * 10} height={rows.length * 10} fill={`url(#${id}-dark)`} />
      <g className={styles.signLit}>
        {columns.map((d, x) => (d ? <path key={x} d={d} fill={`url(#${id}-lit)`} style={{ ['--c' as string]: x }} /> : null))}
      </g>
    </svg>
  );
}
