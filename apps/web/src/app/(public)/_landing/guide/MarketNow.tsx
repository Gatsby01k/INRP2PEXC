'use client';

import { type CSSProperties, useEffect, useState } from 'react';
import type { Direction } from '@inrp2p/kernel';
import { Rate } from '@inrp2p/kernel';
import { formatIstTime, formatRate } from '@inrp2p/ui/format';
import { GUIDES } from '../../../../content/site.ts';
import { wideEms } from '../../../../components/figure.ts';
import w from '../../../../components/window/window.module.css';
import { type Market, useMarket } from '../market.ts';
import g from './guide.module.css';

const W = 300;
const H = 42;

/** The day's line, scaled into the box, with a point of air above and below; null when there is no line to draw. */
function line(trail: readonly string[]): { readonly d: string; readonly end: string } | null {
  const v = trail.map(Number).filter((n) => Number.isFinite(n));
  if (v.length < 2) return null;
  const lo = Math.min(...v);
  const span = Math.max(...v) - lo || 1;
  const at = v.map((n, i) => `${((i / (v.length - 1)) * W).toFixed(1)} ${(H - 5 - ((n - lo) / span) * (H - 10)).toFixed(1)}`);
  return { d: `M${at.join('L')}`, end: `M${at.at(-1)}h0` };
}

const shown = (rate: string | null): string | null => (rate ? formatRate(Rate.parse(rate, 'REFERENCE')) : null);

/**
 * The market's USDT/INR rate on a rate guide's slip: the side the page is about as its figure, both sides as a client
 * would meet them, and the last day in ink. It is the market's reference (ADR 0025), never a price of ours — the slip
 * says so.
 *
 * `initial` is the reading the page was opened with, so every figure is in the HTML, for a person before the script runs
 * and for a search engine; from then on the slip keeps to the reading the rest of the page shares, and nothing moves.
 */
export function MarketNow({ direction, initial, at }: { direction: Direction; initial: Market; at: string }) {
  const live = useMarket();
  const [readAt, setReadAt] = useState(at);
  useEffect(() => {
    if (live) setReadAt(new Date().toISOString());
  }, [live]);
  const market = live ?? initial;
  const figure = shown(market[direction]);
  const day = line(market.trail ?? initial.trail ?? []);
  const sides = (
    [
      [GUIDES.rate.sell, shown(market.SELL_USDT)],
      [GUIDES.rate.buy, shown(market.BUY_USDT)],
    ] as const
  ).filter(([, rate]) => rate);
  return (
    <>
      {figure ? (
        <p className={g.now}>
          <span>{GUIDES.rate.title}</span>
          <time dateTime={readAt}>{formatIstTime(new Date(readAt))}</time>
          <b className={`${w.wide} ${g.figure}`} style={{ '--ems': wideEms(figure.replace('₹', ''), true).toFixed(2) } as CSSProperties} data-rate={market[direction]}>
            {figure}
          </b>
          <span className={g.unit}>{GUIDES.now[direction]}</span>
        </p>
      ) : null}
      <dl className={g.sides}>
        {sides.map(([label, rate]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{rate}</dd>
          </div>
        ))}
      </dl>
      {day ? (
        <svg className={g.day} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <path d={day.d} />
          <path className={g.dayEnd} d={day.end} />
        </svg>
      ) : null}
      <p className={g.fine}>{GUIDES.rate.note}</p>
    </>
  );
}
