'use client';

import { useState } from 'react';
import type { ClientDestinations, OpenRequest } from '@inrp2p/portal';
import type { ClientQuoteView } from '@inrp2p/quotes';
import { useCommand } from '../../../components/useCommand.tsx';
import type { ExchangeWords } from '../../../content/window/exchange.ts';
import { rejectQuoteAction } from '../../../server/actions/client.ts';
import { robotCues } from '../../(public)/_landing/robot/cues.ts';
import { openRobot } from '../_robot/open.ts';
import { Key, Keys, Sure } from '../_window/Key.tsx';
import { useWindow } from '../../../components/window/words.tsx';
import { PriceSlip } from './PriceSlip.tsx';
import { placeOf } from './print.ts';
import s from './slip.module.css';

/** The price Bhai holds. Turning it down is an answer the traders are given, so it asks once. */
export function QuoteSlip({ quote, canAccept, request, destinations, words: x }: { quote: ClientQuoteView; canAccept: boolean; request: OpenRequest | null; destinations: ClientDestinations; words: ExchangeWords }) {
  const { frame } = useWindow();
  const { run, busy, error, dialog } = useCommand();
  const [asking, setAsking] = useState(false);

  const refuse = async () => {
    const out = await run(x.quote.no, (key) => rejectQuoteAction({ quoteRef: quote.ref }, key));
    if (!out.ok) robotCues.emit({ kind: 'problem' });
    setAsking(false);
  };

  return (
    <PriceSlip
      quote={quote}
      to={placeOf(quote.destination, destinations)}
      title={x.quote.title}
      canAccept={canAccept}
      asked={request?.targetRate}
      words={x.quote}
      under={(taking) => (
        <>
          {asking ? (
            <Sure ask={x.quote.noAsk} yes={x.quote.noYes} keep={x.quote.noKeep} busy={busy} onYes={() => void refuse()} onKeep={() => setAsking(false)} />
          ) : (
            <Keys pair={canAccept}>
              {canAccept ? (
                <Key tone="paper" size="md" onClick={() => setAsking(true)} disabled={busy || taking}>
                  {x.quote.no}
                </Key>
              ) : null}
              <Key tone="paper" size="md" onClick={() => openRobot()}>
                {frame.askBhai}
              </Key>
              {error ? (
                <p className={s.missing} role="alert">
                  {error}
                </p>
              ) : null}
            </Keys>
          )}
          {dialog}
        </>
      )}
    />
  );
}
