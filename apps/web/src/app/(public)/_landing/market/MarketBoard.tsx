'use client';

import type { CSSProperties } from 'react';
import type { Direction } from '@inrp2p/kernel';
import { Coin, RupeeGlyph } from '../../../../components/Coin.tsx';
import type { MARKET } from '../../../../content/site.ts';
import { ArrowIcon } from '../icons.tsx';
import { marketMid, midText, rateFor, useMarket } from '../market.ts';
import { dayLine, dollarFrom, percentText, tenthsText } from './chart.ts';
import styles from './market.module.css';

/** The chart's own box, in its drawing's units; the SVG stretches to the sheet and the line keeps its weight. */
const CHART = { width: 640, height: 200 } as const;
const DIRECTIONS: readonly Direction[] = ['SELL_USDT', 'BUY_USDT'];

/** A rate to the paisa, with its rupee drawn as the mark draws it. */
function Rupees({ value, className }: { value: string; className?: string | undefined }) {
  const [whole = '', fraction = ''] = value.split('.');
  return (
    <span className={className}>
      <span className="ix-visually-hidden">₹</span>
      <RupeeGlyph className={styles.rupee} />
      {whole}
      {fraction ? <span className={styles.fraction}>.{fraction}</span> : null}
    </span>
  );
}

/**
 * The market section's two instruments, drawn from the page's one reading of the market (market.ts): the board — the
 * rate now, its last day as a line with the day's high and low, and the rate for each direction as the way into a
 * request — and India's premium on the mark's orange: one USDT here beside the dollar behind it, the slice between
 * them lit. Every figure is the market's reference (ADR 0025), never a price of ours.
 *
 * Until the market is read — and while there is no fresh rate — both keep their size and say so in words: the board a
 * still baseline, the premium its sentence. Nothing on the page moves when the figures arrive.
 */
export function MarketBoard({ copy, appOrigin, premiumPath }: { copy: Pick<typeof MARKET, 'board' | 'premium'>; appOrigin: string; premiumPath: string }) {
  const market = useMarket();
  const mid = marketMid(market);
  const day = dayLine(market?.trail ?? [], CHART.width, CHART.height);
  const { board, premium } = copy;
  const gap = typeof market?.premium === 'number' && mid !== null ? market.premium : null;
  const dollar = gap !== null && mid !== null ? dollarFrom(mid, gap) : null;
  // The dollar's share of the USDT's bar: what is left of it is the premium, lit.
  const share = dollar !== null && mid !== null ? Math.max(0.5, Math.min(1, dollar / mid)) : 0.9;

  return (
    <>
      <figure className={styles.board} data-live={mid !== null ? '' : undefined} aria-label={board.note}>
        <div className={styles.boardHead}>
          <span className={styles.pair}>
            <span className={styles.coins} aria-hidden="true">
              <Coin currency="USDT" size={30} />
              <Coin currency="INR" size={18} className={styles.coinBadge} />
            </span>
            {board.pair}
          </span>
          <span className={styles.live}>
            <i className={styles.liveDot} aria-hidden="true" />
            {mid !== null ? board.live : board.waiting}
          </span>
        </div>

        <div className={styles.monument}>
          {mid !== null ? (
            <Rupees value={midText(mid)} className={`${styles.figure} ix-num`} />
          ) : (
            <span className={`${styles.figure} ${styles.figureWaiting}`} aria-hidden="true">
              <RupeeGlyph className={styles.rupee} />
              <i className={styles.blank} />
            </span>
          )}
          <span className={styles.unit}>{board.perUsdt}</span>
          {day ? (
            <span className={styles.change} data-trend={day.change < 0 ? 'down' : 'up'}>
              <svg viewBox="0 0 10 8" aria-hidden="true" focusable="false">
                <path d="M5 0.6 9.4 7.4H0.6Z" />
              </svg>
              <b className="ix-num">{percentText(day.change)}</b>
              <span>{board.day}</span>
            </span>
          ) : null}
        </div>

        <div className={styles.chart} style={day ? ({ '--end-x': day.end.x, '--end-y': day.end.y } as CSSProperties) : undefined}>
          <svg viewBox={`0 0 ${CHART.width} ${CHART.height}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <defs>
              <linearGradient id="market-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="currentColor" stopOpacity="0.26" />
                <stop offset="1" stopColor="currentColor" stopOpacity="0" />
              </linearGradient>
            </defs>
            {day ? (
              <>
                <path className={styles.area} d={day.area} fill="url(#market-fill)" />
                <path className={styles.line} d={day.line} pathLength={1} />
              </>
            ) : (
              <path className={styles.baseline} d={`M0 ${CHART.height * 0.62}H${CHART.width}`} />
            )}
          </svg>
          {day ? (
            <>
              <i className={styles.endDot} aria-hidden="true" />
              <span className={`${styles.extreme} ${styles.high}`}>
                {board.high} <b className="ix-num">₹{midText(day.high)}</b>
              </span>
              <span className={`${styles.extreme} ${styles.low}`}>
                {board.low} <b className="ix-num">₹{midText(day.low)}</b>
              </span>
            </>
          ) : null}
        </div>

        <div className={styles.sides}>
          {DIRECTIONS.map((d) => {
            const rate = rateFor(market, d);
            return (
              <a key={d} className={styles.side} href={`${appOrigin}/exchange?direction=${d === 'SELL_USDT' ? 'sell' : 'buy'}`} data-direction={d}>
                <span className={styles.sideLabel}>{board.sides[d].label}</span>
                {rate ? <Rupees value={midText(Number(rate))} className={`${styles.sideRate} ix-num`} /> : <span className={`${styles.sideRate} ${styles.sideWaiting}`}>{board.perUsdt}</span>}
                <span className={styles.sideCta}>
                  {board.sides[d].cta}
                  <ArrowIcon />
                </span>
              </a>
            );
          })}
        </div>
        <figcaption className={styles.note}>{board.note}</figcaption>
      </figure>

      <aside className={styles.premium} data-field="" aria-label={premium.gap}>
        <span className={styles.sun} aria-hidden="true" />
        <p className={styles.premiumLabel}>{premium.gap}</p>
        {gap !== null ? (
          <p className={`${styles.gap} ix-num`}>
            {tenthsText(gap)}
            <span className={styles.gapSign}>%</span>
          </p>
        ) : null}
        {/* Without the figure, the sentence is the field's monument. */}
        <h3 className={gap !== null ? styles.premiumTitle : `${styles.premiumTitle} ${styles.premiumTitleAlone}`}>{premium.title}</h3>
        <p className={styles.premiumBody}>{premium.body}</p>

        <dl className={styles.bars} style={{ '--share': share } as CSSProperties} data-known={dollar !== null ? '' : undefined}>
          <div className={styles.bar} data-kind="usdt">
            <dt>{premium.usdt}</dt>
            <dd className="ix-num">{mid !== null ? `₹${midText(mid)}` : '—'}</dd>
            <span className={styles.track} aria-hidden="true">
              <i className={styles.base} />
              <i className={styles.extra} />
            </span>
          </div>
          <div className={styles.bar} data-kind="dollar">
            <dt>
              {premium.dollar} <small>{premium.dollarNote}</small>
            </dt>
            <dd className="ix-num">{dollar !== null ? `₹${midText(dollar)}` : '—'}</dd>
            <span className={styles.track} aria-hidden="true">
              <i className={styles.base} />
            </span>
          </div>
        </dl>

        <a className={styles.more} href={premiumPath}>
          {premium.more}
          <ArrowIcon />
        </a>
      </aside>
    </>
  );
}
