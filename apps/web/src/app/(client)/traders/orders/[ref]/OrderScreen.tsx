'use client';

import { type ReactNode, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import type { OrderSummary, TraderOrderDetail } from '@inrp2p/traders';
import { Line, Serial, Slip } from '../../../../../components/window/Slip.tsx';
import { Window, visorTime } from '../../../../../components/window/Window.tsx';
import { useWindow } from '../../../../../components/window/words.tsx';
import w from '../../../../../components/window/window.module.css';
import type { OrderWords } from '../../../../../content/window/orders.ts';
import { clock } from '../../../../../i18n/clock.ts';
import { say } from '../../../../../i18n/lang.ts';
import { useAssistantState } from '../../../_assistant/state.ts';
import { traderOrderAssistant } from '../../../_assistant/traders.ts';
import { paise } from '../../../exchange/print.ts';
import { useServerClock } from '../../../exchange/useServerClock.ts';
import { BhaiSlip } from '../../../_window/BhaiSlip.tsx';
import { Board, Corner } from '../../../_window/Board.tsx';
import { Rupees, Tether } from '../../../_window/Figure.tsx';
import { RateBoard } from '../../../_window/RateBoard.tsx';
import { OfferCard } from '../../_ui/OfferCard.tsx';
import { inr, usdt } from '../../_ui/format.ts';

const sideOf = (o: OrderSummary) => (o.side === 'BUY_USDT' ? 'buy' : 'sell');

/**
 * An order before its deal is open, or one that never opened (its open deal is a slip of its own, `_deal/`): the offer to
 * answer, the minutes while the other side confirms, or why it closed. Built only from the trader projection: the other
 * side is "the other side", never a name, a rate or a reference.
 */
export function OrderScreen({ detail, canAct, words: x, why, left }: { detail: TraderOrderDetail; canAct: boolean; words: OrderWords; why: { readonly line: string; readonly note: string | null }; left?: ReactNode }) {
  const router = useRouter();
  const { inKit, lang } = useWindow();
  const o = detail.order;
  const at = o.status === 'OFFERED' ? 'offer' : o.status === 'ACCEPTED' ? 'held' : 'over';
  const until = at === 'offer' ? o.offerExpiresAt : at === 'held' ? o.holdUntil : null;
  const now = useServerClock(detail.now, until !== null);
  useAssistantState(traderOrderAssistant(detail));
  useEffect(() => {
    if (at === 'over') return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, 8_000);
    return () => window.clearInterval(timer);
  }, [at, router]);

  return (
    <Board
      picture={<Window face={at === 'over' ? 'down' : 'smile'} words={until ? visorTime(Date.parse(until) - now) : null} inKit={inKit} />}
      rate={<RateBoard rate={paise(o.rate)} label={x.price} />}
      corner={<Corner href="/traders/orders" />}
      left={left}
      right={<BhaiSlip says={x[at].says} />}
    >
      {at === 'offer' ? (
        <OfferCard order={o} now={now} canAct={canAct} receiveAt={detail.youReceiveAt} words={x.offer} lang={lang} />
      ) : at === 'held' ? (
        <HeldSlip order={o} words={x} />
      ) : (
        <OverSlip order={o} words={x} why={why} />
      )}
    </Board>
  );
}

function Top({ title, order: o, words: x }: { title: string; order: OrderSummary; words: OrderWords }) {
  const amount = usdt(o.usdt).replace(' USDT', '');
  return (
    <>
      <div className={w.head}>
        <h2 id="order-title" className={w.title}>
          {title}
        </h2>
        <Serial of={o.ref} />
      </div>
      {o.side === 'BUY_USDT' ? <Tether value={amount} /> : <Rupees value={inr(o.inr).replace('₹', '')} />}
      <p className={w.words}>{say(x.against[sideOf(o)], { usdt: amount, inr: inr(o.inr) })}</p>
    </>
  );
}

/** Taken, and held while the other side confirms its half. */
function HeldSlip({ order: o, words: x }: { order: OrderSummary; words: OrderWords }) {
  const { lang } = useWindow();
  return (
    <Slip data-feed="" aria-labelledby="order-title" tone="hatch">
      <Top title={x.held.title} order={o} words={x} />
      <ol className={w.lines} role="status">
        <Line time={clock(o.offeredAt, lang)} dateTime={o.offeredAt}>
          {x.held.took}
        </Line>
        <Line time={x.now} state="live" note={o.holdUntil ? say(x.held.until, { time: clock(o.holdUntil, lang) }) : null}>
          {x.held.confirming}
        </Line>
        <Line time={x.then} state="next">
          {x.held.next[sideOf(o)]}
        </Line>
      </ol>
      <div className={w.hatch}>
        <b>{x.held.nothing}</b>
        {x.held.free}
      </div>
    </Slip>
  );
}

/** It came to nothing, and why. */
function OverSlip({ order: o, words: x, why }: { order: OrderSummary; words: OrderWords; why: { readonly line: string; readonly note: string | null } }) {
  return (
    <Slip data-feed="" aria-labelledby="order-title" tone="hatch">
      <Top title={x.over.title} order={o} words={x} />
      <div className={w.hatch}>
        <b>{why.line}</b>
        {/* Written by hand, and in English whatever the page speaks. */}
        {why.note ? <span lang="en">{why.note} </span> : null}
        {x.over.note}
      </div>
    </Slip>
  );
}
