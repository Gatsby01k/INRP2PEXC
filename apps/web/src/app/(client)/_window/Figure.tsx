import type { CSSProperties } from 'react';
import { wideEms } from '../../../components/figure.ts';
import w from '../../../components/window/window.module.css';

/** The rupees a slip is about, as large as its paper carries them. */
export function Rupees({ value }: { value: string }) {
  return (
    <p className={`${w.wide} ${w.figure}`} style={{ '--ems': wideEms(value, true).toFixed(2) } as CSSProperties}>
      ₹{value}
    </p>
  );
}

/** The same for an amount of USDT, its unit beside it in the text's own size. */
export function Tether({ value }: { value: string }) {
  return (
    <p className={`${w.wide} ${w.figure}`} style={{ '--ems': (wideEms(value) + 1.75).toFixed(2) } as CSSProperties}>
      {value}
      <span className={w.unit}> USDT</span>
    </p>
  );
}
