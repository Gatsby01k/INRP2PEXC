'use client';

import { useEffect, useRef } from 'react';
import { Money } from '@inrp2p/kernel';
import type { TraderOrderDetail } from '@inrp2p/traders';
import { CopyButton, QrCode } from '@inrp2p/ui';
import { formatInr } from '@inrp2p/ui/format';
import { robotCues } from '../../../../(public)/_landing/robot/cues.ts';
import { Amount } from '../../../../../components/Amount.tsx';
import { Scout } from '../../../../../components/FieldDepth.tsx';
import { RailMark } from '../../../../../components/PayMarks.tsx';
import { RobotFigure } from '../../../_assistant/RobotFigure.tsx';
import { RobotSays } from '../../../_robot/RobotSays.tsx';
import { orderSpeech } from '../../../_robot/speech.ts';
import { StateRing } from '../../../_workspace/StateRing.tsx';
import { SuccessMark } from '../../../_workspace/SuccessMark.tsx';
import { Countdown } from '../../../exchange/QuoteCard.tsx';
import { useServerClock } from '../../../exchange/useServerClock.ts';
import { CheckGlyph, exactUsdt } from '../../../trades/[tradeRef]/DealStage.tsx';
import { usdt as usdtOf } from '../../_ui/format.ts';
import shell from '../../../shell.module.css';
import stage from '../../../exchange/stage.module.css';
import ds from '../../../trades/[tradeRef]/deal-stage.module.css';

/** Who the order waits on now: the trader, the other side, INRP2P, or nobody any more. */
type Beat = 'mine' | 'theirs' | 'moving' | 'done' | 'trouble' | 'over';

/** The order's stops, as short as a glance needs them (the steps' own words stay in the map under the stage). */
const STOPS = {
  SELL_USDT: ['Accepted', 'Escrow', 'Rupees', 'Confirm', 'Done'],
  BUY_USDT: ['Accepted', 'Escrow', 'You pay', 'Confirm', 'USDT'],
} as const;

/**
 * A trader's P2P order (ADR 0019) as the stage a client's deal has (`trades/[tradeRef]/DealStage.tsx`) — the same
 * deal, seen from its other side, so it is drawn the same way: on the mark's orange, whose move it is, the figure that
 * moves as the monument, the step's time on the visor ring, the escrow's address as a ticket when the move is to send
 * to it, Bhai answering the state of record, and the stops along the foot. Longer moves (paying a seller, confirming a
 * buyer's rupees) continue on the sheet right under it (`P2pOrderAction staged`). Nothing here decides anything.
 */
export function OrderStage({ detail }: { detail: TraderOrderDetail }) {
  const deal = detail.p2p!;
  const o = detail.order;
  const sells = o.side === 'SELL_USDT';
  const now = useServerClock(deal.now, deal.dueBy !== null);
  const usdt = usdtOf(o.usdt);
  const inrExact = formatInr(Money.parse(deal.inr, 'INR'), { fraction: 'always' });
  const Other = sells ? 'Buyer' : 'Seller';
  const disputed = deal.dispute?.status === 'OPEN';
  const mineTurn = !disputed && ((sells && (deal.step === 'ESCROW' || deal.step === 'CONFIRM')) || (!sells && deal.step === 'PAY'));
  const stopAt = detail.steps.findIndex((s) => s.status === 'current' || s.status === 'exception');
  const of = detail.steps.length;
  const n = stopAt >= 0 ? stopAt + 1 : of;
  const filed = deal.payments.findLast((p) => p.status === 'PROCESSING');
  const method = deal.payWindow?.method ?? deal.payments.at(-1)?.rail ?? null;
  const final = deal.step === 'PAY' && deal.payWindow?.final === true;

  const beat: Beat = o.status === 'COMPLETED' || deal.step === 'DONE'
    ? 'done'
    : deal.step === 'CANCELLED'
      ? 'over'
      : disputed || deal.step === 'REFUND'
        ? 'trouble'
        : deal.step === 'RELEASE'
          ? 'moving'
          : mineTurn
            ? 'mine'
            : 'theirs';

  // The step's window, for the ring: from the buyer's filing when the trader confirms it, else from the order's start.
  const began = deal.step === 'CONFIRM' && filed ? filed.filedAt : (o.startedAt ?? o.offeredAt);
  const ringLabel = beat === 'mine' ? (deal.step === 'ESCROW' ? 'Send within' : deal.step === 'PAY' ? 'Pay within' : 'Confirm within') : `${Other} expected within`;
  const ring = deal.dueBy && (beat === 'mine' || beat === 'theirs') ? <Countdown sentAt={new Date(began)} expiresAt={new Date(deal.dueBy)} now={now} variant="ring" label={ringLabel} /> : null;

  const chip =
    beat === 'mine' ? `Your move · ${n} of ${of}` : beat === 'theirs' ? `${Other}’s move · ${n} of ${of}` : beat === 'moving' ? 'Releasing' : beat === 'done' ? 'Completed' : beat === 'over' ? 'Closed' : disputed ? 'With INRP2P' : 'Going back';

  // Selling into the escrow: the address is on the stage once it has been issued (the sheet under it issues it).
  const ticket = sells && deal.step === 'ESCROW' && detail.sendTo && detail.youOwe && beat === 'mine' ? { address: detail.sendTo, exact: exactUsdt(Money.parse(detail.youOwe, 'USDT')) } : null;

  let label: string;
  let figure: React.ReactNode;
  let line: React.ReactNode;
  let question = false;
  if (disputed) {
    label = sells ? 'You said it has not arrived' : 'The seller says your payment has not arrived';
    figure = <Amount value={inrExact} />;
    line = sells ? 'Your USDT stays locked while INRP2P checks with your bank.' : `Your ${usdt} stays locked for you while INRP2P checks.`;
  } else if (deal.step === 'REFUND') {
    label = 'Going back to the seller';
    figure = <Amount value={usdt} />;
    line = 'Do not pay now — a payment would not count.';
  } else if (deal.step === 'CANCELLED') {
    label = deal.escrowReturn ? (deal.escrowReturn.status === 'SENT' ? 'Back in your wallet' : 'Coming back to your wallet') : 'Cancelled';
    figure = <Amount value={deal.escrowReturn ? usdtOf(deal.escrowReturn.amount) : sells ? usdt : inrExact} />;
    line = deal.escrowReturn ? 'The buyer did not pay. Nothing of yours is kept.' : (o.closeNote ?? 'Nothing is held for this order.');
  } else if (beat === 'done') {
    label = 'You received';
    figure = <Amount value={sells ? inrExact : usdt} />;
    line = sells ? `for ${usdt}` : `for ${inrExact}`;
  } else if (deal.step === 'RELEASE') {
    label = sells ? 'Releasing the escrow to the buyer' : 'On its way to your wallet';
    figure = <Amount value={usdt} />;
    line = sells ? 'Nothing more to do.' : 'Payment confirmed.';
  } else if (deal.step === 'ESCROW') {
    if (sells) {
      label = 'Send to this order’s escrow';
      figure = <Amount value={ticket ? `${ticket.exact.shown} USDT` : usdt} />;
      line = 'From your registered wallet only. USDT on TRON (TRC20).';
    } else {
      label = 'The seller is locking it for you';
      figure = <Amount value={usdt} />;
      line = 'You pay only once it is in escrow.';
    }
  } else if (deal.step === 'PAY') {
    label = sells ? 'The buyer is paying you' : 'Pay the seller';
    figure = <Amount value={inrExact} />;
    line = sells
      ? final
        ? 'Their time is up — if they do not file now, your USDT comes back.'
        : <>{method ? <RailMark rail={method} /> : null}<span>to {detail.youReceiveAt}</span></>
      : final
        ? 'Final minutes to file your payment.'
        : 'Exactly this amount, in one payment, from your own account.';
  } else if (sells) {
    // CONFIRM, the trader's to answer.
    question = true;
    label = 'The buyer says they paid';
    figure = null;
    const ago = filed ? Math.max(0, Math.floor((now - Date.parse(filed.filedAt)) / 60_000)) : 0;
    line = filed ? <>{filed.rail ? <RailMark rail={filed.rail} /> : null}<span>{ago < 1 ? 'just now' : `${ago} min ago`} · to {detail.youReceiveAt}</span></> : null;
  } else {
    label = 'The seller is checking your payment';
    figure = <Amount value={usdt} />;
    line = deal.receiptLate ? `${method ?? 'This rail'} is taking longer — INRP2P is following it up.` : 'Released to you the moment they confirm.';
  }

  const mood = beat === 'mine' ? 'focused' : beat === 'theirs' ? 'waiting' : beat === 'moving' ? 'verifying' : beat === 'done' ? 'success' : beat === 'trouble' ? 'alert' : 'ready';

  // The robot answers the moments, not the polling: a new move of the trader's draws its eye; a deal coming right locks in.
  const moment = `${deal.step}:${beat}:${ticket ? 'ticket' : ''}`;
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (last.current !== null && last.current !== moment) {
      if (beat === 'mine') robotCues.emit({ kind: 'rate' });
      else if (beat === 'moving' || beat === 'done') robotCues.emit({ kind: 'lock' });
      else if (beat === 'trouble') robotCues.emit({ kind: 'problem' });
    }
    last.current = moment;
  }, [moment, beat]);

  const speech = orderSpeech({ ref: o.ref, sells, usdt: o.usdt, toSend: detail.youOwe, addressShown: detail.sendTo !== null, deal }, now);
  const stops = STOPS[o.side];

  return (
    <section className={`${shell.brandField} ${stage.stage} ${ds.stage}`} data-beat={beat} aria-labelledby="order-move" data-robot-target="panel">
      <div className={`${stage.halo} ${ds.halo}`} aria-hidden="true">
        <i />
        {beat === 'theirs' || beat === 'moving' ? (
          <>
            <span className={stage.radar} />
            <span className={stage.radar} />
          </>
        ) : null}
        <svg className={stage.haloArcs} viewBox="0 0 400 400" focusable="false">
          <path d="M 27.6 230.4 A 175 175 0 0 1 117.8 45.5" />
          <path d="M 282.2 45.5 A 175 175 0 0 1 372.4 230.4" />
          <path d="M 297.9 345 A 175 175 0 0 1 102.1 345" />
        </svg>
        <svg className={stage.haloOrbit} viewBox="0 0 400 400" focusable="false">
          <circle cx="200" cy="200" r="194" />
          <circle className={stage.haloNode} cx="32" cy="297" r="6" />
          <circle className={stage.haloNode} cx="368" cy="297" r="6" />
        </svg>
        <Scout className={stage.scout} />
      </div>
      <RobotFigure mood={mood} className={`${stage.robot} ${ds.robot}`} />

      <header className={ds.head}>
        <span className={`${stage.chip} ${ds.chip}`} data-beat={beat}>
          {beat === 'done' ? <SuccessMark size={18} /> : <StateRing state={beat === 'mine' ? 'turn' : beat === 'theirs' ? 'wait' : beat === 'moving' ? 'lock' : beat === 'trouble' ? 'check' : 'off'} className={ds.chipRing} />}
          {chip}
        </span>
      </header>

      <div className={ds.move}>
        {question ? (
          <h2 id="order-move" className={ds.question}>
            Did <span className={ds.questionFigure}><Amount value={inrExact} /></span> arrive?
          </h2>
        ) : (
          <>
            <h2 id="order-move" className={ds.label}>{label}</h2>
            {figure ? <p className={ds.figure}>{figure}</p> : null}
          </>
        )}
        {question ? <p className={ds.label}>{label}</p> : null}
        {line ? <p className={ds.line}>{line}</p> : null}
        {ring ? <div className={ds.timer}>{ring}</div> : null}
      </div>

      {ticket ? (
        <div className={ds.ticket} aria-label="Deposit instructions" role="group">
          <QrCode value={ticket.address} label={`QR code for the escrow address ${ticket.address}`} className={ds.qr} />
          <div className={ds.ticketText}>
            <span className={ds.ticketCap}>Escrow address · TRC20 · this order only</span>
            <span className={ds.address}>
              <code>{ticket.address}</code>
              <CopyButton value={ticket.address} label="escrow address" />
            </span>
            <span className={ds.exact}>
              <span className={ds.ticketCap}>Send exactly</span>
              <span className={ds.exactValue}>
                <span className="ix-num">{ticket.exact.shown} USDT</span>
                <CopyButton value={ticket.exact.copy} label="exact USDT amount" />
              </span>
            </span>
          </div>
        </div>
      ) : null}

      {speech ? <RobotSays speech={speech} ask={beat !== 'done' && beat !== 'over'} className={ds.says} /> : null}

      <ol className={ds.stops} role="group" aria-label="Order progress" style={{ '--stops': of } as React.CSSProperties}>
        {detail.steps.map((s, i) => {
          const status = (beat === 'over' || beat === 'trouble') && s.status === 'current' ? 'exception' : s.status;
          return (
            <li key={s.label} className={ds.stop} data-status={status} aria-current={status === 'current' ? 'step' : undefined}>
              <span className={ds.stopNode} aria-hidden="true">
                {status === 'done' ? <CheckGlyph /> : status === 'exception' ? '!' : i + 1}
              </span>
              <span className={ds.stopLabel}>{(of === stops.length ? stops[i] : undefined) ?? s.label}</span>
            </li>
          );
        })}
      </ol>
      <span className="ix-visually-hidden">
        {sells ? 'Selling' : 'Buying'} {usdt}
      </span>
    </section>
  );
}
