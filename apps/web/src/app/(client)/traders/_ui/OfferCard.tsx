'use client';

import { useId, useState } from 'react';
import type { OrderSummary } from '@inrp2p/traders';
import { formatCountdown } from '@inrp2p/ui/format';
import { Serial } from '../../../../components/window/Slip.tsx';
import w from '../../../../components/window/window.module.css';
import { useCommand } from '../../../../components/useCommand.tsx';
import type { OrderWords } from '../../../../content/window/orders.ts';
import { clock } from '../../../../i18n/clock.ts';
import { type Lang, say } from '../../../../i18n/lang.ts';
import { acceptOrderAction, declineOrderAction } from '../../../../server/actions/traders.ts';
import { playSound } from '../../_assistant/sound.ts';
import { inr, plainRate, sentence, usdt } from './format.ts';
import { Sum } from '../../_own/Coins.tsx';
import shell from '../../shell.module.css';
import t from '../../_own/papers.module.css';

/**
 * A new order, offered privately, on a yellow slip: what it is at the trader's own rate, where the trader receives, and
 * the two answers. The time to answer is the backend's own, counted on the server's clock; when it runs out the keys
 * stop, because the server has stopped honouring them.
 */
export function OfferCard({
  order,
  now,
  canAct,
  receiveAt,
  words: x,
  lang = 'en',
}: {
  order: OrderSummary;
  now: number;
  canAct: boolean;
  /** Where the trader receives on this order: its own registered wallet (Buy USDT) or bank account (Sell USDT). */
  receiveAt: string;
  /** The words of the page it stands on, and the language they are in. */
  words: OrderWords['offer'];
  lang?: Lang;
}) {
  const { run, busy, error, dialog } = useCommand();
  const [declining, setDeclining] = useState(false);
  const titleId = useId();
  const side = order.side === 'BUY_USDT' ? 'buy' : 'sell';
  const remaining = Date.parse(order.offerExpiresAt) - now;
  const expired = remaining <= 0;

  const accept = async () => {
    const out = await run(`${x.accept} ${order.ref}`, (key) => acceptOrderAction({ ref: order.ref }, key));
    // The one sound a trader's own action earns: the order is theirs now.
    if (out.ok) playSound('success');
  };
  const decline = () => run(`${x.decline} ${order.ref}`, (key) => declineOrderAction({ ref: order.ref }, key));

  return (
    <section className={t.slip} data-tone="urgent" aria-labelledby={titleId}>
      <div className={w.head}>
        <h2 id={titleId} className={t.when}>
          {x.title[side]}
        </h2>
        <Serial of={order.ref} />
      </div>
      <Sum value={usdt(order.usdt)} />
      <p className={t.about}>
        <span>{say(x.sum[side], { inr: inr(order.inr), rate: plainRate(order.rate) })}</span>
        <b className={t.left} aria-live="off">
          {expired ? x.up : say(x.left, { time: formatCountdown(remaining) })}
        </b>
      </p>
      <dl className={w.fields}>
        <div className={w.field}>
          <dt>{x.how[side]}</dt>
          <dd>{x.by[side]}</dd>
        </div>
        <div className={w.field}>
          <dt>{x.receive}</dt>
          <dd>{receiveAt}</dd>
        </div>
      </dl>
      <p className={t.small}>
        {x.first[side]} {say(x.answer, { time: clock(order.offerExpiresAt, lang) })}
      </p>

      {!canAct ? (
        <p className={t.small}>{x.cannot}</p>
      ) : declining ? (
        <div className={t.keys} data-pair="">
          <button type="button" className={w.key} data-tone="paper" disabled={busy} onClick={() => setDeclining(false)}>
            {x.keep}
          </button>
          <button type="button" className={w.key} data-tone="black" disabled={busy || expired} onClick={() => void decline()}>
            {x.sure}
          </button>
        </div>
      ) : (
        <div className={t.keys} data-pair="">
          <button type="button" className={w.key} data-tone="paper" disabled={busy || expired} onClick={() => setDeclining(true)}>
            {x.decline}
          </button>
          <button type="button" className={w.key} disabled={busy || expired} aria-busy={busy || undefined} onClick={() => void accept()}>
            {busy ? x.accepting : x.accept}
          </button>
        </div>
      )}
      {error ? (
        <p className={shell.error} role="alert">
          {sentence(error)}
        </p>
      ) : null}
      {dialog}
    </section>
  );
}
