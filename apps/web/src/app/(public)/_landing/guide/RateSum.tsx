'use client';

import { type CSSProperties, useId, useState } from 'react';
import type { Direction } from '@inrp2p/kernel';
import { groupDigits, groupRupees } from '@inrp2p/ui/format';
import { amountField } from '../../../../components/amount-field.ts';
import { wideEms } from '../../../../components/figure.ts';
import w from '../../../../components/window/window.module.css';
import { say } from '../../../../i18n/lang.ts';
import { type AlertOffer, RateAlert } from '../alert/RateAlert.tsx';
import { DealBar } from '../bar/DealBar.tsx';
import { marketEstimate, usdtEstimate } from '../estimate.ts';
import { type OpenedMarket, useMarketSince } from '../market.ts';
import { requestHref } from '../request.ts';
import g from './guide.module.css';

/** The longest amount the key names; past it the line over the key says it alone. */
const NAMED = 11;

/**
 * The sum on a rate guide's slip: how much, what it comes to at the market's rate, and the key that asks for that very
 * deal. A seller types USDT and reads rupees; a buyer types the rupees and reads USDT, as each of them thinks of it. It
 * is written out in the server's HTML with the amount it opens with, and its key works there without a script. Under the
 * key, for whoever came only to look, is a price to be told of on Telegram (ADR 0056).
 *
 * On a phone the slip is long gone by the middle of the article, so the same sum and the same key wait at the foot of the
 * screen (`DealBar`, D-52).
 */
export function RateSum({
  direction,
  opened,
  amount: first,
  words,
  plain,
  bar,
  app,
  tail,
  alert,
}: {
  direction: Direction;
  /** The market as the page was drawn with it. */
  opened: OpenedMarket;
  amount: string;
  words: { readonly give: string; readonly get: string; readonly go: string };
  /** What the key says while there is no amount to name. */
  plain: string;
  /** The strip at the foot of a phone's screen: its name, and what it says while there is no figure. */
  bar: { readonly name: string; readonly line: string; readonly lang: string };
  app: string;
  /** What the link to the exchange carries besides the deal: the page's language. */
  tail: string;
  /** Null where there is no bot to write. */
  alert: AlertOffer | null;
}) {
  const [amount, setAmount] = useState(first);
  const id = useId();
  const market = useMarketSince(opened);
  const selling = direction === 'SELL_USDT';
  const currency = selling ? 'USDT' : 'INR';
  // Worked out at the rate as it is shown, to the paisa: somebody who checks the sum by hand gets the same figure.
  const rate = marketEstimate('1', market[direction] ?? opened[direction])?.rate ?? null;
  const result = selling ? marketEstimate(amount, rate)?.rupees : usdtEstimate(amount, rate);
  const [whole = '', fraction] = amount.split('.');
  const named = /[1-9]/.test(amount) ? `${(selling ? groupDigits : groupRupees)(whole || '0')}${fraction ? `.${fraction}` : ''}` : '';
  const go = named && named.length <= NAMED ? say(words.go, { amount: named }) : plain;
  const href = `${requestHref(app, direction, amount, currency)}${tail}`;
  return (
    <>
      <div className={g.sum}>
        <label className={g.give} htmlFor={id}>
          <span>{words.give}</span>
          <span className={g.typed}>
            {selling ? null : <i>₹</i>}
            <input id={id} spellCheck={false} placeholder="0" {...amountField(currency, amount, setAmount)} />
            {selling ? <i>USDT</i> : null}
          </span>
        </label>
        <output className={g.get} htmlFor={id}>
          <span>{words.get}</span>{' '}
          <b className={w.wide} style={{ '--ems': (wideEms(result ?? '0', selling) + (selling ? 0 : 1.9)).toFixed(2) } as CSSProperties} data-empty={result ? undefined : ''}>
            {selling ? '₹' : null}
            {result ?? '0'}
            {selling ? null : <i> USDT</i>}
          </b>
        </output>
      </div>
      <a className={`${w.key} ${g.lead}`} href={href} data-testid="rate-go" data-deal-key="">
        {go}
      </a>
      {alert && rate ? <RateAlert direction={direction} rate={rate} amount={amount} currency={currency} offer={alert} className={g.waiting} /> : null}
      <DealBar name={bar.name} line={result ? words.get : bar.line} figure={result ? (selling ? `₹${result}` : `${result} USDT`) : undefined} label={go} href={href} lang={bar.lang} />
    </>
  );
}
