'use client';

import { type CSSProperties, useId, useMemo, useState } from 'react';
import type { DeskPagePrice } from '@inrp2p/traders';
import { Money } from '@inrp2p/kernel';
import { inr, previewDeal, rate as rateText, usdt } from '../../(client)/desk/_ui/format.ts';
import { amountField } from '../../../components/amount-field.ts';
import { wideEms } from '../../../components/figure.ts';
import { Dots, dotsWide } from '../../../components/window/Dots.tsx';
import w from '../../../components/window/window.module.css';
import s from '../desk.module.css';
import { DeskState } from './DeskState.tsx';

type Side = 'SELL_USDT' | 'BUY_USDT';
export type DeskPrices = Readonly<Record<Side, DeskPagePrice | null>>;

/**
 * The desk's prices on a board of lights and, on the slip under their window, which way, how much, and what the client
 * gets at the price they chose — rounded against the client exactly as the quote will be. It holds nothing: asking for the
 * firm price happens in the client's workspace, where they sign in, and that price is held for a minute.
 */
export function DeskTicket({ handle, displayName, prices, appOrigin, no }: { handle: string; displayName: string; prices: DeskPrices; appOrigin: string; no: string | null }) {
  const [side, setSide] = useState<Side>(prices.SELL_USDT ? 'SELL_USDT' : 'BUY_USDT');
  const [fixed, setFixed] = useState<'BASE' | 'QUOTE'>('BASE');
  const [amount, setAmount] = useState('1000');
  const amountId = useId();
  const price = prices[side];
  const sells = side === 'SELL_USDT';

  const deal = useMemo(() => (price ? previewDeal({ direction: side, fixedSide: fixed, amount, rate: price.rate, feeBps: 0 }) : null), [price, side, fixed, amount]);
  const priced = deal && typeof deal !== 'string' ? deal : null;
  const base = priced?.base.minor ?? null;
  const tooSmall = price && base !== null && base < Money.parse(price.min, 'USDT').minor;
  const tooLarge = price && base !== null && base > Money.parse(price.max, 'USDT').minor;
  const ok = price !== null && priced !== null && !tooSmall && !tooLarge;

  const next = new URL(`/desks/${encodeURIComponent(handle)}`, appOrigin);
  next.searchParams.set('direction', side);
  next.searchParams.set('fixed', fixed);
  if (amount) next.searchParams.set('amount', amount);

  const top = sells ? (fixed === 'BASE' ? 'You send' : 'You receive') : fixed === 'BASE' ? 'You receive' : 'You pay';
  const bottom = sells ? (fixed === 'BASE' ? 'You receive' : 'You send') : fixed === 'BASE' ? 'You pay' : 'You receive';
  const inRupees = fixed === 'BASE';
  const result = priced ? (inRupees ? inr(priced.clientInr.toDecimalString()) : usdt(priced.base.toDecimalString(), false)) : '—';
  const wrong = typeof deal === 'string' ? deal : tooSmall ? `The smallest deal here is ${usdt(price!.min)}.` : tooLarge ? `The largest deal here is ${usdt(price!.max)}.` : null;

  return (
    <section className={s.ticket} aria-label="Prices">
      <div className={s.board} role="group" aria-label="I want to">
        {(['SELL_USDT', 'BUY_USDT'] as const).map((way) => {
          const at = prices[way];
          const lit = at ? rateText(at.rate) : '';
          return (
            <button key={way} type="button" aria-pressed={side === way} disabled={!at} onClick={() => setSide(way)}>
              <span>{way === 'SELL_USDT' ? 'Sell USDT' : 'Buy USDT'}</span>
              {at ? <Dots text={lit} cols={Math.max(42, dotsWide(lit) + 1)} rows={9} small /> : <span className={s.none}>Not offered</span>}
              {at ? <span className="ix-visually-hidden"> {lit} per USDT</span> : null}
            </button>
          );
        })}
      </div>

      <div className={`${w.slip} ${s.slip}`}>
        <DeskState is="open" no={no} />
        <div className={s.deal}>
          {/* Named for the field: without it the box would belong to the button inside, and a tap beside the amount would turn USDT into rupees. */}
          <label className={s.field} htmlFor={amountId}>
            <span className={s.legHead}>
              {top}
              <button type="button" onClick={() => setFixed(fixed === 'BASE' ? 'QUOTE' : 'BASE')}>
                {fixed === 'BASE' ? 'Enter rupees instead' : 'Enter USDT instead'}
              </button>
            </span>
            <span className={s.figure}>
              {fixed === 'QUOTE' ? <b>₹</b> : null}
              <input id={amountId} aria-label={`${top}, in ${fixed === 'BASE' ? 'USDT' : 'rupees'}`} {...amountField(fixed === 'BASE' ? 'USDT' : 'INR', amount, setAmount)} />
              {fixed === 'BASE' ? <span>USDT</span> : null}
            </span>
          </label>

          <p className={s.gets} aria-live="polite">
            <span>{bottom}</span>
            <b className={w.wide} style={{ '--ems': Math.max(3.4, inRupees ? wideEms(result.replace('₹', ''), true) : wideEms(result) + 1.7).toFixed(2) } as CSSProperties}>
              {result}
              {!inRupees && priced ? <small> USDT</small> : null}
            </b>
          </p>

          {price ? (
            <p className={s.rate}>
              <span>
                Rate <strong>{rateText(price.rate)}</strong> per USDT
              </span>
              <span>
                {usdt(price.min, false)}–{usdt(price.max)} per deal
              </span>
            </p>
          ) : null}
          {wrong ? <p className={s.wrong}>{wrong}</p> : null}

          <a className={`${w.key} ${s.key}`} href={ok ? next.toString() : undefined} aria-disabled={!ok}>
            {sells ? 'Sell' : 'Buy'} with {displayName}
          </a>
          <p className={s.fine}>Sign in with your email to get a firm price, held for a minute. Nothing is charged to you on top of it.</p>
        </div>
        <span className={w.zig} aria-hidden="true" />
      </div>
    </section>
  );
}
