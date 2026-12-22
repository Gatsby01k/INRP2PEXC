'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Money, Rate } from '@inrp2p/kernel';
import type { ClientDestinations, OpenRequest } from '@inrp2p/portal';
import type { ClientQuoteView } from '@inrp2p/quotes';
import { formatRate, rupeesInWords } from '@inrp2p/ui/format';
import { useCommand } from '../../../components/useCommand.tsx';
import { Serial, Slip } from '../../../components/window/Slip.tsx';
import w from '../../../components/window/window.module.css';
import type { ExchangeWords } from '../../../content/window/exchange.ts';
import { clock } from '../../../i18n/clock.ts';
import { say } from '../../../i18n/lang.ts';
import { acceptQuoteAction, rejectQuoteAction } from '../../../server/actions/client.ts';
import { robotCues } from '../../(public)/_landing/robot/cues.ts';
import { playSound } from '../_assistant/sound.ts';
import { openRobot } from '../_robot/open.ts';
import { Rupees } from '../_window/Figure.tsx';
import { Key, Keys, Sure } from '../_window/Key.tsx';
import { useWindow } from '../_window/words.tsx';
import { legAmount } from './amounts.ts';
import { placeOf } from './print.ts';
import s from './slip.module.css';

/**
 * The price Bhai holds, printed (UX_FLOWS F3): what it comes to, for how much, and the one key that takes it. The visor
 * over it counts the time left on the database's clock, the one acceptance is judged by.
 *
 * Taking it opens the deal and goes straight to it. Turning it down is an answer the traders are given, so it asks once.
 */
export function QuoteSlip({ quote, canAccept, request, destinations, words: x }: { quote: ClientQuoteView; canAccept: boolean; request: OpenRequest | null; destinations: ClientDestinations; words: ExchangeWords }) {
  const router = useRouter();
  const { lang, frame } = useWindow();
  const { run, busy, error, dialog } = useCommand();
  const [asking, setAsking] = useState(false);
  const side = quote.direction === 'SELL_USDT' ? 'sell' : 'buy';
  const usdt = legAmount(quote.base.amount, 'USDT');
  const to = placeOf(quote.destination, destinations);

  const take = async () => {
    robotCues.emit({ kind: 'wait', on: true });
    const out = await run(say(x.quote.go[side], { usdt }), (key) => acceptQuoteAction({ quoteRef: quote.ref }, key));
    robotCues.emit({ kind: 'wait', on: false });
    robotCues.emit(out.ok ? { kind: 'lock' } : { kind: 'problem' });
    if (!out.ok) return;
    playSound('success');
    router.push(`/trades/${out.result.tradeRef}?opened=1`);
  };
  const refuse = async () => {
    const out = await run(x.quote.no, (key) => rejectQuoteAction({ quoteRef: quote.ref }, key));
    if (!out.ok) robotCues.emit({ kind: 'problem' });
    setAsking(false);
  };

  return (
    <>
      <Slip data-feed="" data-ask="" aria-labelledby="slip-title" tone="hatch" key={quote.ref}>
        <div className={w.head}>
          <h2 id="slip-title" className={w.title}>
            {x.quote.title}
          </h2>
          <Serial of={quote.ref} />
        </div>
        <Rupees value={legAmount(quote.inr.amount, 'INR')} />
        <p className={w.words}>{rupeesInWords(Money.parse(quote.inr.amount, 'INR'), lang === 'hi' ? 'hi' : 'en')}</p>
        <p className={s.sub}>{say(x.quote.get[side], { to, usdt })}</p>
        <div className={s.go}>
          {canAccept ? (
            <Key onClick={() => void take()} busy={busy && !asking} busyLabel={say(x.quote.go[side], { usdt })} data-testid="take-price">
              {say(x.quote.go[side], { usdt })}
            </Key>
          ) : (
            <p className={s.cannot}>{x.quote.cannot}</p>
          )}
          {error ? (
            <p className={s.missing} role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <dl className={w.fields}>
          <div className={w.field}>
            <dt>{x.quote.rate}</dt>
            <dd className={w.num}>₹{formatRate(Rate.parse(quote.clientRate, 'CLIENT')).replace('₹', '')}</dd>
          </div>
          {quote.expiresAt ? (
            <div className={w.field}>
              <dt>{x.quote.until}</dt>
              <dd className={w.num}>{clock(quote.expiresAt, lang)}</dd>
            </div>
          ) : null}
          {quote.networkFee ? (
            <div className={w.field}>
              <dt>{x.quote.network}</dt>
              <dd className={w.num}>{legAmount(quote.networkFee.amount, 'USDT')} USDT</dd>
            </div>
          ) : null}
          {request?.targetRate ? (
            <div className={w.field}>
              <dt>{x.quote.asked}</dt>
              <dd className={w.num}>₹{formatRate(Rate.parse(request.targetRate, 'CLIENT')).replace('₹', '')}</dd>
            </div>
          ) : null}
        </dl>
        <div className={w.hatch}>
          <b>{x.quote.still}</b>
          {x.quote.next[side]}
        </div>
      </Slip>
      {asking ? (
        <Sure ask={x.quote.noAsk} yes={x.quote.noYes} keep={x.quote.noKeep} busy={busy} onYes={() => void refuse()} onKeep={() => setAsking(false)} />
      ) : (
        <Keys pair={canAccept}>
          {canAccept ? (
            <Key tone="paper" size="md" onClick={() => setAsking(true)} disabled={busy}>
              {x.quote.no}
            </Key>
          ) : null}
          <Key tone="paper" size="md" onClick={() => openRobot()}>
            {frame.askBhai}
          </Key>
        </Keys>
      )}
      {dialog}
    </>
  );
}
