'use client';

import type { CSSProperties } from 'react';
import { Dots, dotsWide } from '../../../components/window/Dots.tsx';
import { PREMIUM_PAGE_PATH } from '../../../server/surface.ts';
import { marketMid, midText, useMarket } from '../_landing/market.ts';
import s from './site.module.css';

/** Hundredths of a percent as the board shows them, to one place: `+12.4%`. */
function gap(hundredths: number): string {
  const tenths = Math.round(Math.abs(hundredths) / 10);
  return `${hundredths < 0 ? '−' : '+'}${Math.floor(tenths / 10)}.${tenths % 10}%`;
}

/**
 * What one USDT brings on India's market now, in the site's bar, in the lights of the sign over Bhai's window: the number
 * the home page opens with. It is the market's rate (ADR 0025's reference), never a price of ours; a firm price comes
 * from a quote. A page that shows the rate itself (`data-own-rate`) has no second one in its bar. Read after the page is
 * shown, so the page waits for nothing; while there is no fresh reference nothing is drawn, and nothing beside it moves.
 */
export function RateBoard() {
  const market = useMarket();
  const rate = market?.SELL_USDT ? Number(market.SELL_USDT) : marketMid(market);
  if (rate === null) return null;
  const shown = `₹${midText(rate)}`;
  const cols = dotsWide(shown);
  return (
    <span className={s.rate}>
      <span className={s.board} title="USDT/INR market rate now. Your firm price comes with your quote.">
        <span className="ix-visually-hidden">USDT/INR market rate {shown}</span>
        <span className={s.boardDots} style={{ '--cols': cols } as CSSProperties} aria-hidden="true">
          <Dots text={shown} cols={cols} rows={9} small />
        </span>
      </span>
      {/* India's premium over the dollar, from every page of the site to the page that shows it day by day. */}
      {typeof market?.premium === 'number' ? (
        <a className={s.gap} href={PREMIUM_PAGE_PATH} title="India’s USDT premium over the dollar — live, and day by day">
          India premium <b>{gap(market.premium)}</b>
        </a>
      ) : null}
    </span>
  );
}
