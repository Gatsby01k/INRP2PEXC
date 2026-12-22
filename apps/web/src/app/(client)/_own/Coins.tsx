import type { CSSProperties } from 'react';
import { wideEms } from '../../../components/figure.ts';
import w from '../../../components/window/window.module.css';
import t from './papers.module.css';

/** USDT as large as the slip carries it, its unit small beside it. */
export function Coins({ amount }: { amount: string }) {
  return (
    <>
      {amount.replace(' USDT', '')}
      <span className={w.unit}> USDT</span>
    </>
  );
}

/** The one sum of a slip, on one line however many digits it has: `1,234.567891 USDT`, `₹1,02,550`. */
export function Sum({ value }: { value: string }) {
  const coins = value.endsWith(' USDT');
  const ems = coins ? wideEms(value.replace(' USDT', '')) + 1.75 : wideEms(value.replace('₹', ''), true);
  return (
    <p className={`${w.wide} ${t.sum}`} style={{ '--ems': ems.toFixed(2) } as CSSProperties}>
      {coins ? <Coins amount={value} /> : value}
    </p>
  );
}
