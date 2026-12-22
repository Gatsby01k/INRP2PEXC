'use client';

import { Rate } from '@inrp2p/kernel';
import { formatRate } from '@inrp2p/ui/format';
import { Dots, dotsWide } from '../../../components/window/Dots.tsx';
import { marketMid, useMarket } from './useMarket.ts';
import styles from './ticker.module.css';

/**
 * The market's rate in lights over a counter, on a screen with a wall for it (DECISIONS D-47): the market's reference
 * (ADR 0025), not a price — a firm price comes from Bhai's window. It is read after the page has drawn, so the page waits
 * for nothing, and while the reference is too old to price on, nothing hangs there. A trader deals both ways and reads
 * its middle; a client reads what one USDT brings, the number on the home page and over the window where they sell.
 */
export function Ticker({ label, className, middle }: { label: string; className?: string | undefined; middle: boolean }) {
  const market = useMarket();
  const rate = !middle && market?.SELL_USDT ? Number(market.SELL_USDT) : marketMid(market);
  if (rate === null) return null;
  const text = `1 USDT = ${formatRate(Rate.parse(rate.toFixed(6), 'REFERENCE'))}`;
  return (
    <p className={`${styles.board} ${className ?? ''}`}>
      <Dots text={text} cols={dotsWide(text)} rows={9} small />
      <span className="ix-visually-hidden">
        {label}: {text}
      </span>
    </p>
  );
}
