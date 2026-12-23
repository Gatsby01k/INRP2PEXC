'use client';

import type { CSSProperties, ReactNode } from 'react';
import type { Direction } from '@inrp2p/kernel';
import { formatIstTime } from '@inrp2p/ui/format';
import { wideEms } from '../../../../components/figure.ts';
import { Dots } from '../../../../components/window/Dots.tsx';
import w from '../../../../components/window/window.module.css';
import type { RateLabels } from '../../../../content/site.ts';
import { marketEstimate } from '../estimate.ts';
import { type OpenedMarket, useMarketSince } from '../market.ts';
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

/** A rate to the paisa, as the sign over the window has it. */
const shown = (rate: string | null): string | null => marketEstimate('1', rate)?.rate ?? null;

/**
 * The market's USDT/INR rate on a rate guide's slip: the side the page is about as its figure, then what the visitor does
 * with it (`children`: the sum and the keys), both sides as a client would meet them, and the last day in ink. It is the
 * market's reference (ADR 0025), never a price of ours — the slip says so.
 *
 * `opened` is the reading the page was drawn with, so every figure is in the HTML, for a person before the script runs
 * and for a search engine; the slip keeps to it until the browser is given a later one, and says when that was read. The
 * words come as props: they are the site's, and the site's words are not shipped to the browser.
 */
export function MarketNow({
  direction,
  opened,
  labels,
  children,
}: {
  direction: Direction;
  opened: OpenedMarket;
  labels: Pick<RateLabels, 'title' | 'sell' | 'buy' | 'note'> & { readonly per: string };
  children: ReactNode;
}) {
  const market = useMarketSince(opened);
  const rate = market[direction] ?? opened[direction];
  const figure = shown(rate);
  const day = line(market.trail ?? opened.trail ?? []);
  const sides = (
    [
      [labels.sell, shown(market.SELL_USDT)],
      [labels.buy, shown(market.BUY_USDT)],
    ] as const
  ).filter(([, rate]) => rate);
  return (
    <>
      {figure ? (
        <p className={g.now}>
          <span>{labels.title}</span>
          <time dateTime={market.at}>{formatIstTime(new Date(market.at))}</time>
          <b className={`${w.wide} ${g.figure}`} style={{ '--ems': wideEms(figure, true).toFixed(2) } as CSSProperties} data-rate={rate}>
            ₹{figure}
          </b>
          <span className={g.unit}>{labels.per}</span>
        </p>
      ) : null}
      {children}
      <dl className={g.sides}>
        {sides.map(([label, rate]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>₹{rate}</dd>
          </div>
        ))}
      </dl>
      {day ? (
        <svg className={g.day} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
          <path d={day.d} />
          <path className={g.dayEnd} d={day.end} />
        </svg>
      ) : null}
      <p className={g.fine}>{labels.note}</p>
    </>
  );
}

/** The sign over a rate guide's window, on `cols` × `rows` dots: the slip's own rate, and it moves when the slip does. */
export function RateLights({ direction, opened, cols, rows }: { direction: Direction; opened: OpenedMarket; cols: number; rows: number }) {
  const market = useMarketSince(opened);
  return <Dots text={`1 USDT = ₹${shown(market[direction] ?? opened[direction])}`} cols={cols} rows={rows} />;
}
