'use client';

import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Money, Rate } from '@inrp2p/kernel';
import type { ClientQuoteView } from '@inrp2p/quotes';
import { formatRate, rupeesInWords } from '@inrp2p/ui/format';
import { useCommand } from '../../../components/useCommand.tsx';
import { Serial, Slip } from '../../../components/window/Slip.tsx';
import w from '../../../components/window/window.module.css';
import type { ExchangeWords } from '../../../content/window/exchange.ts';
import { clock } from '../../../i18n/clock.ts';
import { say } from '../../../i18n/lang.ts';
import { acceptQuoteAction } from '../../../server/actions/client.ts';
import { robotCues } from '../../(public)/_landing/robot/cues.ts';
import { playSound } from '../_assistant/sound.ts';
import { Rupees } from '../_window/Figure.tsx';
import { Key } from '../_window/Key.tsx';
import { useWindow } from '../../../components/window/words.tsx';
import { legAmount } from './amounts.ts';
import s from './slip.module.css';

/**
 * A price held for this person, printed (UX_FLOWS F3): what it comes to, for how much, and the one key that takes it —
 * Bhai's own price, or a trader's at their window. The visor over it counts the time left on the database's clock, the
 * one acceptance is judged by. Taking it opens the deal and goes straight to it.
 */
export function PriceSlip({ quote, to, title, canAccept, asked = null, words: x, under }: {
  quote: ClientQuoteView;
  /** Where the money goes, as the person knows it. */
  to: string;
  title: string;
  canAccept: boolean;
  /** The price the person had named for themself. */
  asked?: string | null | undefined;
  words: ExchangeWords['quote'];
  /** The keys on the wall under the slip; `busy` while the price is being taken. */
  under?: (busy: boolean) => ReactNode;
}) {
  const router = useRouter();
  const { lang } = useWindow();
  const { run, busy, error, dialog } = useCommand();
  const side = quote.direction === 'SELL_USDT' ? 'sell' : 'buy';
  const usdt = legAmount(quote.base.amount, 'USDT');
  const go = say(x.go[side], { usdt });

  const take = async () => {
    robotCues.emit({ kind: 'wait', on: true });
    const out = await run(go, (key) => acceptQuoteAction({ quoteRef: quote.ref }, key));
    robotCues.emit({ kind: 'wait', on: false });
    robotCues.emit(out.ok ? { kind: 'lock' } : { kind: 'problem' });
    if (!out.ok) return;
    playSound('success');
    router.push(`/trades/${out.result.tradeRef}?opened=1`);
  };

  return (
    <>
      <Slip data-feed="" data-ask="" aria-labelledby="slip-title" tone="hatch" key={quote.ref}>
        <div className={w.head}>
          <h2 id="slip-title" className={w.title}>
            {title}
          </h2>
          <Serial of={quote.ref} />
        </div>
        <Rupees value={legAmount(quote.inr.amount, 'INR')} />
        <p className={w.words}>{rupeesInWords(Money.parse(quote.inr.amount, 'INR'), lang === 'hi' ? 'hi' : 'en')}</p>
        <p className={s.sub}>{say(x.get[side], { to, usdt })}</p>
        <div className={s.go}>
          {canAccept ? (
            <Key onClick={() => void take()} busy={busy} busyLabel={go} data-testid="take-price">
              {go}
            </Key>
          ) : (
            <p className={s.cannot}>{x.cannot}</p>
          )}
          {error ? (
            <p className={s.missing} role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <dl className={w.fields}>
          <div className={w.field}>
            <dt>{x.rate}</dt>
            <dd className={w.num}>₹{formatRate(Rate.parse(quote.clientRate, 'CLIENT')).replace('₹', '')}</dd>
          </div>
          {quote.expiresAt ? (
            <div className={w.field}>
              <dt>{x.until}</dt>
              <dd className={w.num}>{clock(quote.expiresAt, lang)}</dd>
            </div>
          ) : null}
          {quote.networkFee ? (
            <div className={w.field}>
              <dt>{x.network}</dt>
              <dd className={w.num}>{legAmount(quote.networkFee.amount, 'USDT')} USDT</dd>
            </div>
          ) : null}
          {asked ? (
            <div className={w.field}>
              <dt>{x.asked}</dt>
              <dd className={w.num}>₹{formatRate(Rate.parse(asked, 'CLIENT')).replace('₹', '')}</dd>
            </div>
          ) : null}
        </dl>
        <div className={w.hatch}>
          <b>{x.still}</b>
          {x.next[side]}
        </div>
      </Slip>
      {under?.(busy)}
      {dialog}
    </>
  );
}
