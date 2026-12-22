'use client';

import type { CSSProperties } from 'react';
import { wideEms } from '../../../components/figure.ts';
import { Dots, dotsWide } from '../../../components/window/Dots.tsx';
import w from '../../../components/window/window.module.css';
import { TRADER_TERMS } from '../../../content/site.ts';
import type { TradersPageCopy } from '../../../content/traders.ts';
import { PREMIUM_PAGE_PATH } from '../../../server/surface.ts';
import { marketMid, midText, useMarket } from '../../(public)/_landing/market.ts';
import s from './hero.module.css';

/** A percentage the way a trader says it: `6%`, `5.75%`. */
const pct = (n: number): string => `${Number(n.toFixed(2))}%`;

/** The sign over Bhai's own window: the market's rate, in lights, or whose window it is until there is one. */
export function BhaiSign({ className }: { className: string | undefined }) {
  const mid = marketMid(useMarket());
  const text = mid ? `1 USDT = ₹${midText(mid)}` : 'INRP2P';
  return (
    <span className={className}>
      <Dots text={text} cols={Math.max(66, dotsWide(text) + 6)} rows={11} small />
    </span>
  );
}

/**
 * The paper out of Bhai's window: the market's USDT/INR rate now (ADR 0025's reference, the one reading the page shares),
 * the price a trader sells at with the programme's typical margin over it, and what they keep of it beside INRP2P's fee.
 * Every figure is the market's rate and the programme's terms; nothing is a price of ours or anybody's record. Until the
 * rate is read the price is said in words, in the same room, so nothing on the page moves when it arrives.
 */
export function MarketSlip({ copy }: { copy: TradersPageCopy['hero']['board'] }) {
  const market = useMarket();
  const mid = marketMid(market);
  const margin = TRADER_TERMS.margin.typical;
  const fee = TRADER_TERMS.feeBps / 100;
  const price = mid ? `₹${(mid * (1 + margin / 100)).toFixed(2)}` : null;
  const premium = typeof market?.premium === 'number' ? market.premium / 100 : null;
  return (
    <figure className={s.market} aria-label={copy.note}>
      <p className={s.now}>
        <span>{copy.market}</span>
        <b>{mid ? `₹${midText(mid)}` : '—'}</b>
      </p>
      <p className={s.yours}>
        <span>
          {copy.yours} <i>+{margin}%</i>
        </span>
        <b className={w.wide} style={{ '--ems': wideEms(price?.slice(1) ?? '109.67', true).toFixed(2) } as CSSProperties}>
          {price ?? <span className={s.unread}>{copy.over}</span>}
        </b>
      </p>
      <p className={s.split}>
        <span>
          {copy.keep} <b>{pct(margin - fee)}</b>
        </span>
        <span>
          INRP2P <b>{pct(fee)}</b>
        </span>
      </p>
      <figcaption className={s.fine}>
        {copy.note}
        {premium !== null ? (
          <>
            {' '}
            <a href={PREMIUM_PAGE_PATH}>
              India’s USDT premium over the dollar: {premium < 0 ? '−' : '+'}
              {Math.abs(premium).toFixed(1)}%
            </a>
          </>
        ) : null}
      </figcaption>
      <span className={w.zig} aria-hidden="true" />
    </figure>
  );
}
