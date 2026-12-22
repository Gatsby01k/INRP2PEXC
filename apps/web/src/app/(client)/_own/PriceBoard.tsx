import type { CSSProperties, ReactNode } from 'react';
import { Dots, dotsWide } from '../../../components/window/Dots.tsx';
import f from './front.module.css';

const ROWS = 7;

/** One price of the window: whose it is, its figure for the lights, and what is printed under it. */
export interface BoardPrice {
  readonly label: string;
  /** "102.10"; null while the side has no price, and `none` says why. */
  readonly figure: string | null;
  readonly none?: string;
  readonly note?: ReactNode;
  readonly off?: boolean;
}

/** The black board of a window: what it buys at and what it sells at, in lights, with the key that changes them. */
export function PriceBoard({ label = 'Your prices', prices, children }: { label?: string; prices: readonly BoardPrice[]; children?: ReactNode }) {
  return (
    <section className={f.panel} aria-label={label}>
      <dl className={f.prices}>
        {prices.map((p) => (
          <div key={p.label} data-off={p.off || p.figure === null || undefined}>
            <dt>{p.label}</dt>
            <dd>
              {p.figure === null ? (
                <span className={f.none}>{p.none ?? 'No price'}</span>
              ) : (
                <span className={f.digits} style={{ aspectRatio: `${dotsWide(p.figure)} / ${ROWS}` } as CSSProperties}>
                  <Dots text={p.figure} cols={dotsWide(p.figure)} rows={ROWS} small />
                  <span className="ix-visually-hidden">₹{p.figure}</span>
                </span>
              )}
              {p.note ? <span className={f.note}>{p.note}</span> : null}
            </dd>
          </div>
        ))}
      </dl>
      {children ? <div className={f.panelKeys}>{children}</div> : null}
    </section>
  );
}
