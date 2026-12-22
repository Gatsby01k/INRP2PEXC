'use client';

import type { Direction } from '@inrp2p/kernel';
import { Dots, dotsWide } from '../../../components/window/Dots.tsx';
import { rateFor, useMarket } from '../../(public)/_landing/market.ts';

/** The market's rate for one direction, to the paisa, or null while there is none. */
function useLive(direction: Direction): string | null {
  const rate = rateFor(useMarket(), direction);
  if (!rate) return null;
  const [whole = '0', fraction = ''] = rate.split('.');
  return `₹${whole}.${`${fraction}00`.slice(0, 2)}`;
}

/** The rate as print, or `fallback`'s words while there is none. */
export function LivePrice({ direction, fallback }: { direction: Direction; fallback: string }) {
  return <>{useLive(direction) ?? <span data-words="">{fallback}</span>}</>;
}

/** The rate in lights, on `cols` dots of a price board. */
export function LiveLights({ direction, fallback, cols }: { direction: Direction; fallback: string; cols: number }) {
  const text = useLive(direction) ?? fallback;
  return <Dots text={text} cols={Math.max(cols, dotsWide(text) + 2)} rows={9} small />;
}
