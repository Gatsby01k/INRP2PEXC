'use client';

import { useState } from 'react';
import { Money, type Direction } from '@inrp2p/kernel';
import { formatUsdtCompact, groupDigits } from '@inrp2p/ui/format';
import { Coin, RupeeGlyph } from '../../../../components/Coin.tsx';
import type { OTC } from '../../../../content/site.ts';
import { marketEstimate } from '../estimate.ts';
import { ArrowIcon, CheckIcon } from '../icons.tsx';
import { Led } from '../led/Led.tsx';
import { rateFor, useMarket } from '../market.ts';
import { requestHref } from '../request.ts';
import styles from './otc.module.css';

const DIRECTIONS: readonly Direction[] = ['SELL_USDT', 'BUY_USDT'];

/**
 * The OTC desk's ticket: a large deal the visitor sizes themselves — the side, the amount — and what it comes to at the
 * market's own rate (ADR 0025's reference, the page's one reading), on a paper ticket with Bhai behind it, the deal's
 * size in his LEDs. "Price this deal" opens the Exchange with exactly that side and amount.
 *
 * The rupees are an estimate at the market's rate and say so; without a fresh rate the ticket says what the price will
 * be instead. Nothing here moves by itself: the visor and the figures change when the visitor changes the deal.
 */
export function OtcTicket({
  copy,
  sides,
  robot,
  appOrigin,
}: {
  copy: (typeof OTC)['ticket'];
  /** The words that change with the side, as the hero's converter says them. */
  sides: { amount: Record<Direction, string>; counter: Record<Direction, string>; option: Record<Direction, string>; label: string };
  /** Bhai's still, as `getImageProps` gives it. */
  robot: { src: string; srcSet?: string | undefined; sizes?: string | undefined; width: number | string | undefined; height: number | string | undefined };
  appOrigin: string;
}) {
  const [direction, setDirection] = useState<Direction>('SELL_USDT');
  const [amount, setAmount] = useState<number>(copy.amounts[2] ?? copy.amounts[0]!);
  const market = useMarket();
  const estimate = marketEstimate(String(amount), rateFor(market, direction));
  const compact = (n: number) => formatUsdtCompact(Money.parse(String(n), 'USDT'));

  return (
    <div className={styles.stage}>
      <div className={styles.robot} aria-hidden="true">
        <img src={robot.src} srcSet={robot.srcSet} sizes={robot.sizes} width={robot.width} height={robot.height} alt="" className={styles.still} loading="lazy" decoding="async" />
        <span className={styles.visor}>
          <span className={styles.led} data-for="desk">
            <Led text={compact(amount).toUpperCase()} pitch={6} rows={13} />
          </span>
          <span className={styles.led} data-for="phone">
            <Led text={compact(amount).toUpperCase()} pitch={3.5} rows={13} />
          </span>
        </span>
      </div>

      <div className={styles.ticket}>
        <div className={styles.ticketTop}>
          <div className={styles.ticketHead}>
            <span className={styles.held}>
              <i className={styles.heldLed} aria-hidden="true" />
              {copy.held}
            </span>
            <div className={styles.direction} role="group" aria-label={sides.label}>
              {DIRECTIONS.map((d) => (
                <button key={d} type="button" className={styles.directionOption} aria-pressed={direction === d} onClick={() => setDirection(d)}>
                  {sides.option[d]}
                </button>
              ))}
            </div>
          </div>
          <span className={styles.label}>{sides.amount[direction]}</span>
          <p className={styles.amount}>
            <b className="ix-num">{groupDigits(String(amount))}</b>
            <span className={styles.chip}>
              <Coin currency="USDT" size={24} />
              USDT
            </span>
          </p>
          <div className={styles.sizes} role="group" aria-label={copy.amountsLabel}>
            {copy.amounts.map((n) => (
              <button key={n} type="button" className={`${styles.size} ix-num`} aria-pressed={amount === n} onClick={() => setAmount(n)}>
                {compact(n)}
                <span className="ix-visually-hidden"> USDT</span>
              </button>
            ))}
          </div>
        </div>

        <div className={styles.tear} aria-hidden="true" />

        <div className={styles.ticketBottom}>
          <span className={styles.label}>{sides.counter[direction]}</span>
          <p className={styles.receive} aria-live="polite">
            {estimate ? (
              <span className={`${styles.rupees} ix-num`}>
                <span className={styles.about}>≈</span>
                <span className="ix-visually-hidden">₹</span>
                <RupeeGlyph className={styles.rupee} />
                {estimate.rupees}
              </span>
            ) : (
              <span className={styles.words}>{copy.words}</span>
            )}
          </p>
          <p className={styles.rate}>{estimate ? copy.market.replace('{rate}', estimate.rate) : copy.next}</p>
          <a className={styles.cta} href={requestHref(appOrigin, direction, String(amount))}>
            {copy.cta}
            <ArrowIcon />
          </a>
        </div>
      </div>

      <ul className={styles.stamps}>
        {copy.stamps.map((stamp) => (
          <li key={stamp} className={styles.stamp}>
            <span className={styles.stampTick}>
              <CheckIcon />
            </span>
            {stamp}
          </li>
        ))}
      </ul>
    </div>
  );
}
