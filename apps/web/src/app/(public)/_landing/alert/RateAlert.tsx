'use client';

import { useId, useState } from 'react';
import { type Direction, Money, type RateAlertAsk, Rate, rateAlertPayload, rateAlertStart, rateAlertStep, ratePriceWords, rateReached } from '@inrp2p/kernel';
import type { AlertWords } from '../../../../content/window/alert.ts';
import { type Lang, say } from '../../../../i18n/lang.ts';
import a from './alert.module.css';

/** What a page needs to offer it: the bot's name in Telegram, and the words, in the language Bhai will write in too. */
export interface AlertOffer {
  readonly bot: string;
  readonly words: AlertWords;
  readonly lang: Lang;
}

/** What stands on the slip, to go with the alert; nothing while it is not a whole amount. */
function onSlip(amount: string, currency: 'USDT' | 'INR'): RateAlertAsk['amount'] {
  try {
    return /[1-9]/.test(amount) ? { currency, minor: Money.parse(amount.replace(/\.$/, ''), currency).minor } : null;
  } catch {
    return null;
  }
}

function marketMicro(rate: string): bigint | null {
  try {
    return Rate.parse(rate, 'REFERENCE').micro;
  } catch {
    return null;
  }
}

/**
 * For somebody who came to look at the price and is not ready to deal (ADR 0056): the price they wait for, a little
 * better than today's, between two steps of half a rupee, and one tap that opens Bhai's chat with it. No account and no
 * form — what the bot needs is in the link itself, which is in the server's HTML and works before any script does.
 *
 * It stands under a page's keys and is quieter than any of them. The price keeps ahead of a market that moves: one the
 * visitor chose stays until the market has reached it.
 */
export function RateAlert({ direction, rate, amount, currency = 'USDT', offer: { bot, words, lang }, onWall = false, className }: {
  direction: Direction;
  /** The market's rate for this side, as the page shows it. */
  rate: string;
  amount: string;
  currency?: 'USDT' | 'INR' | undefined;
  offer: AlertOffer;
  /** Written on the orange wall in one line, not on a slip in two. */
  onWall?: boolean | undefined;
  className?: string | undefined;
}) {
  const how = useId();
  const [chosen, setChosen] = useState<{ readonly direction: Direction; readonly micro: bigint } | null>(null);
  const market = marketMicro(rate);
  if (market === null) return null;
  const price = chosen?.direction === direction && !rateReached(direction, chosen.micro, market) ? chosen.micro : rateAlertStart(direction, market);
  const payload = rateAlertPayload({ direction, priceMicro: price, lang, amount: onSlip(amount, currency) });
  if (payload === null) return null;
  const step = (way: 'DOWN' | 'UP', name: string) => {
    const micro = rateAlertStep(direction, price, market, way);
    return (
      <button type="button" className={a.step} data-way={way} aria-label={name} aria-disabled={micro === null || undefined} onClick={() => micro !== null && setChosen({ direction, micro })}>
        <svg viewBox="0 0 22 22" aria-hidden="true" focusable="false">
          <path d={way === 'UP' ? 'M4 11h14M11 4v14' : 'M4 11h14'} />
        </svg>
      </button>
    );
  };
  return (
    <div className={`${a.alert} ${className ?? ''}`} data-wall={onWall || undefined} data-testid="rate-alert">
      {step('DOWN', words.less)}
      <a className={a.tell} href={`https://t.me/${bot}?start=${payload}`} rel="nofollow noopener" aria-describedby={how} data-longest={onWall ? say(words.tell, { rate: '₹100.50' }) : undefined}>
        <span aria-live="polite">{say(words.tell, { rate: `₹${ratePriceWords(price)}` })}</span>
      </a>
      {step('UP', words.more)}
      <span id={how} className={a.how}>
        {words.how}
      </span>
    </div>
  );
}
