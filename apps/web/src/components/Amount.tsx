import type { CSSProperties } from 'react';
import { RupeeGlyph } from './Coin.tsx';
import styles from './amount.module.css';

/**
 * A figure set the way a statement sets it: the rupee drawn as the mark draws it and sitting on the line with the
 * digits, the whole number in full, the paise or cents a step smaller and quieter, a unit after it quieter still. The
 * digits arrive one after another, once, as the figure appears. It takes the string already formatted (the format
 * helpers decide every digit) and only sets its parts, so its text is exactly the figure it was given.
 */
export function Amount({ value, className }: { value: string; className?: string | undefined }) {
  const m = /^([₹$€]?)(-?[\d,]+)(\.\d+)?(\s.*)?$/.exec(value.trim());
  if (!m) return <span className={className}>{value}</span>;
  const [, cur, whole = '', fraction, unit] = m;
  // The figure's width in em, near enough to fit it (`--fit`, amount.module.css): a digit is 0.58 of the size it is
  // set in, a separator a quarter, the rupee a little more than a digit; the unit is set smaller.
  const ems =
    (cur ? 0.66 : 0) +
    [...whole].reduce((w, c) => w + (c === ',' ? 0.26 : 0.58), 0) +
    (fraction ? 0.26 + (fraction.length - 1) * 0.58 : 0) +
    (unit ? 0.18 + 0.44 * unit.trim().length * 0.66 : 0);
  let i = 0;
  const chars = (text: string) =>
    [...text].map((c) => (
      <span key={i} className={styles.ch} style={{ '--i': i++ } as CSSProperties}>
        {c}
      </span>
    ));
  return (
    <span className={`${styles.amount} ${className ?? ''}`} data-amount="" style={{ '--ems': ems.toFixed(2) } as CSSProperties}>
      {cur === '₹' ? (
        <span className={styles.cur} data-part="cur">
          <span className="ix-visually-hidden">₹</span>
          <RupeeGlyph className={styles.rupee} />
        </span>
      ) : cur ? (
        <span className={styles.cur} data-part="cur">{cur}</span>
      ) : null}
      {chars(whole)}
      {fraction ? <span className={styles.fraction} data-part="fraction">{chars(fraction)}</span> : null}
      {unit ? <span className={styles.unit} data-part="unit">{unit}</span> : null}
    </span>
  );
}
