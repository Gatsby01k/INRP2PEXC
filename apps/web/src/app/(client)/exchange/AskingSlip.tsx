'use client';

import { useState } from 'react';
import { Rate } from '@inrp2p/kernel';
import type { ExchangeView } from '@inrp2p/portal';
import { formatRate } from '@inrp2p/ui/format';
import { useCommand } from '../../../components/useCommand.tsx';
import { Line, Serial, Slip } from '../../../components/window/Slip.tsx';
import w from '../../../components/window/window.module.css';
import type { ExchangeWords } from '../../../content/window/exchange.ts';
import { clock } from '../../../i18n/clock.ts';
import { say } from '../../../i18n/lang.ts';
import { repriceAction, withdrawRequestAction } from '../../../server/actions/client.ts';
import { robotCues } from '../../(public)/_landing/robot/cues.ts';
import { openRobot } from '../_robot/open.ts';
import { Rupees, Tether } from '../_window/Figure.tsx';
import { Key, Keys, Sure } from '../_window/Key.tsx';
import { useWindow } from '../../../components/window/words.tsx';
import { legAmount } from './amounts.ts';
import { placeOf } from './print.ts';
import s from './slip.module.css';

/**
 * The slip while a price is on its way: the traders have it, or the best of several prices is being chosen. If the last
 * price ran out before it was taken, the slip says so and, where it can, one key asks for today's (ADR 0025).
 */
export function AskingSlip({ view, words: x }: { view: ExchangeView; words: ExchangeWords }) {
  const { lang, frame } = useWindow();
  const { run, busy, error, dialog } = useCommand();
  const [asking, setAsking] = useState(false);
  const request = view.request!;
  const gone = view.quote;
  const gathering = request.gatheringUntil;

  const close = async () => {
    const out = await run(x.wait.close, (key) => withdrawRequestAction({ requestRef: request.ref }, key));
    if (!out.ok) robotCues.emit({ kind: 'problem' });
    setAsking(false);
  };
  const again = async () => {
    const out = await run(x.asking.reprice, (key) => repriceAction({ requestRef: request.ref }, key));
    if (!out.ok) robotCues.emit({ kind: 'problem' });
  };

  return (
    <>
      <Slip data-feed="" data-ask="" aria-labelledby="slip-title" key={gone ? gone.ref : request.ref}>
        <div className={w.head}>
          <h2 id="slip-title" className={w.title}>
            {gone ? x.asking.expired : gathering ? x.asking.gathering : x.asking.title}
          </h2>
          <Serial of={request.ref} />
        </div>
        {request.currency === 'USDT' ? <Tether value={legAmount(request.amount, 'USDT')} /> : <Rupees value={legAmount(request.amount, 'INR')} />}
        <p className={s.sub}>{say(x.wait.to, { to: placeOf(request.destination, view.destinations) })}</p>
        {gone && request.canReprice ? (
          <div className={s.go}>
            <Key onClick={() => void again()} busy={busy && !asking} busyLabel={x.asking.reprice}>
              {x.asking.reprice}
            </Key>
          </div>
        ) : null}
        <ol className={w.lines} role="status">
          <Line time={clock(request.createdAt, lang)} dateTime={request.createdAt} note={x.wait.slipNote}>
            {x.wait.slip}
          </Line>
          {gone ? (
            <Line time={gone.expiresAt ? clock(gone.expiresAt, lang) : ''} state="plain" note={say(x.asking.expiredLine, { rate: formatRate(Rate.parse(gone.clientRate, 'CLIENT')).replace('₹', ''), time: gone.expiresAt ? clock(gone.expiresAt, lang) : '' })}>
              {x.asking.expired}
            </Line>
          ) : null}
          {gone && request.canReprice ? null : (
            <Line time={gathering ? clock(gathering, lang) : x.wait.now} state="live" note={gone ? x.asking.expiredNote : gathering ? x.asking.gatheringNote : x.asking.hereNote}>
              {gathering ? x.asking.best : x.asking.here}
            </Line>
          )}
        </ol>
        {error ? (
          <p className={s.missing} role="alert">
            {error}
          </p>
        ) : null}
      </Slip>
      {asking ? (
        <Sure ask={x.wait.closeAsk} yes={x.wait.closeYes} keep={x.wait.closeKeep} busy={busy} onYes={() => void close()} onKeep={() => setAsking(false)} />
      ) : (
        <Keys pair>
          <Key tone="paper" size="md" onClick={() => openRobot()}>
            {frame.askBhai}
          </Key>
          <Key tone="paper" size="md" onClick={() => setAsking(true)} disabled={busy}>
            {x.wait.close}
          </Key>
        </Keys>
      )}
      {dialog}
    </>
  );
}
