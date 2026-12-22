'use client';

import { Dots, dotsWide } from '../../../components/window/Dots.tsx';
import { useWindow } from '../../../components/window/words.tsx';
import b from './board.module.css';

/** A rate in lights over the wall, on a screen wide enough to hang it: the market's, or a deal's own (`label` says which). */
export function RateBoard({ rate, label }: { rate: string | null; label?: string }) {
  const { frame } = useWindow();
  if (!rate) return null;
  const text = `1 USDT = ₹${rate}`;
  return (
    <p className={b.rate}>
      <Dots text={text} cols={dotsWide(text)} rows={9} small />
      <span className="ix-visually-hidden">
        {label ?? frame.rateBoard}: 1 USDT = ₹{rate}
      </span>
    </p>
  );
}
