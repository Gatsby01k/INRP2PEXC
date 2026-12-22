'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { useCommand } from '../../../components/useCommand.tsx';
import { Line, Slip } from '../../../components/window/Slip.tsx';
import { Stamp } from '../../../components/window/Stamp.tsx';
import w from '../../../components/window/window.module.css';
import { clock } from '../../../i18n/clock.ts';
import { say } from '../../../i18n/lang.ts';
import { robotCues } from '../../(public)/_landing/robot/cues.ts';
import { legAmount } from '../exchange/amounts.ts';
import { Rupees, Tether } from '../_window/Figure.tsx';
import { Key, Keys } from '../_window/Key.tsx';
import { stampDay } from '../_window/Passbook.tsx';
import { useWindow } from '../../../components/window/words.tsx';
import { Utr } from './BuySlips.tsx';
import { Claimed, Stub, Verdict, useRelease } from './CheckSlip.tsx';
import { useDeal } from './deal.tsx';
import type { DealWords } from '../../../content/window/deal.ts';
import type { DealFacts } from './facts.ts';
import { closedNote, filedOf, fromSomeoneElse, minutesTaken, paymentOf, returnOf, upiNameOf, utrInFours, whyClosed } from './moment.ts';
import { BankSms, Head, TITLE_ID, Trouble } from './parts.tsx';
import { LockedLine } from './SellSlips.tsx';
import { inWords, tell } from './print.ts';
import d from './deal.module.css';

/**
 * The seller says the rupees are not there, and INRP2P looks (ADR 0020 §2.15). Each side sees that it is being looked
 * into and what is asked of them; neither reads what the other wrote.
 *
 * The seller's money may still arrive meanwhile: then the same slip is torn as it would have been.
 */
export function ReviewSlip() {
  const { f, x, since } = useDeal();
  const { lang } = useWindow();
  const release = useRelease();
  const [came, setCame] = useState(false);
  const dispute = f.deal.dispute!;
  const sell = f.side === 'sell';
  const paid = paymentOf(f);
  const canAnswer = !sell && release.can;
  return (
    <>
      <Slip data-feed="" aria-labelledby={TITLE_ID} edge={came ? 'none' : 'zig'} tone={canAnswer ? 'pink' : 'hatch'}>
        <Head>{x.review.title[f.side]}</Head>
        <Rupees value={legAmount(f.inr, 'INR')} />
        <p className={w.words}>{tell(f, x.review.sub[f.side])}</p>
        {came ? (
          <>
            <Claimed name={release} />
            <BankSms onSender={release.suggest} />
            <Verdict of={release.verdict} />
            <p className={d.rule}>
              <b>{x.check.look}</b> {x.check.rule}
            </p>
            <Trouble>{release.error}</Trouble>
          </>
        ) : (
          <>
            <ol className={w.lines} role="status">
              {!sell && paid ? (
                <Line time={clock(paid.filedAt, lang)} dateTime={paid.filedAt} note={paid.utr ? `UTR ${utrInFours(paid.utr)}` : null}>
                  {say(x.paid.you, { rail: paid.rail ?? 'UPI' })}
                </Line>
              ) : null}
              <Line time={clock(dispute.openedAt, lang)} dateTime={dispute.openedAt} state={sell ? 'done' : 'plain'} fresh={Date.parse(dispute.openedAt) > since} note={sell ? dispute.yourNote : null}>
                {(sell ? x.review.said : x.review.theySaid)[dispute.reason]}
              </Line>
              {sell ? (
                <Line time={x.now} state={dispute.buyerAnswered ? 'done' : 'plain'}>
                  {dispute.buyerAnswered ? x.review.answered : x.review.waiting}
                </Line>
              ) : null}
              <Line time={x.now} state="live">
                {x.review.checking}
              </Line>
              {sell ? (
                <Line time={x.then} state="next">
                  {x.review.decides}
                </Line>
              ) : null}
            </ol>
            {canAnswer ? (
              <Answer key={dispute.ref} />
            ) : (
              <div className={w.hatch}>
                <b>{x.review.rest}</b>
                {x.review.restNote}
              </div>
            )}
          </>
        )}
        {release.dialog}
      </Slip>
      {sell && release.can && filedOf(f) ? (
        came ? (
          <Stub release={release}>
            <Key tone="paper" size="md" className={d.notYet} onClick={() => setCame(false)}>
              {x.review.keep}
            </Key>
          </Stub>
        ) : (
          <Keys>
            <Key tone="paper" size="md" onClick={() => setCame(true)}>
              {x.review.after}
            </Key>
          </Keys>
        )
      ) : null}
    </>
  );
}

/** What the buyer can add for INRP2P: when they paid, from where. */
function Answer() {
  const { f, x, acts } = useDeal();
  const cmd = useCommand();
  const id = useId();
  const written = f.deal.dispute!.yourNote;
  const [note, setNote] = useState(written ?? '');
  const [writing, setWriting] = useState(written === null);
  const send = async () => {
    const out = await cmd.run(x.review.go, (key) => acts.answer(note.trim(), key));
    if (out.ok) setWriting(false);
    else robotCues.emit({ kind: 'problem' });
  };
  return (
    <div className={`${w.part} ${d.utr}`}>
      {writing ? (
        <>
          <label htmlFor={id}>{x.review.yours}</label>
          <textarea id={id} className={d.note} rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} placeholder={x.review.example} aria-label={x.review.label} />
          <p>{x.review.private}</p>
          <Trouble>{cmd.error}</Trouble>
          <div className={d.filed}>
            <Key onClick={() => void send()} disabled={note.trim().length < 3} busy={cmd.busy} busyLabel={x.review.go}>
              {x.review.go}
            </Key>
            {written !== null ? (
              <button type="button" className={w.text} onClick={() => setWriting(false)}>
                {x.review.keep}
              </button>
            ) : null}
          </div>
        </>
      ) : (
        <>
          <b className={d.cannotHere}>{x.review.sent}</b>
          <p className={d.quote}>{written ?? note}</p>
          <button type="button" className={w.text} onClick={() => setWriting(true)}>
            {x.review.change}
          </button>
        </>
      )}
      {cmd.dialog}
    </div>
  );
}

/**
 * Something is being looked at, and the deal waits where it stands. A buyer is told not to pay meanwhile: their account to
 * pay is off the slip, and the server takes no payment of a trader's until it goes on. A client who paid before can still
 * say so here.
 */
export function HeldSlip() {
  const { f, x } = useDeal();
  const stranger = fromSomeoneElse(f);
  const sell = f.side === 'sell';
  const { step } = f.deal;
  const paying = !sell && step === 'PAY' && f.kind === 'trade' ? f.deal.payWindow : null;
  const paid = paymentOf(f);
  const { lang } = useWindow();
  const came = f.deal.escrowedAt ? null : f.sent;
  const needs = came && f.send && Number(came.amount) !== Number(f.send.amount) ? say(x.held.needs, { usdt: legAmount(f.send.amount, 'USDT') }) : null;
  const [rest, restNote] = stranger
    ? [x.held.note, sell ? x.check.wrong : x.held.notYours]
    : sell || step === 'CONFIRM'
      ? [x.held.note, x.held.chat]
      : step === 'ESCROW'
        ? [x.wait.dont, x.wait.dontNote]
        : [x.held.dont, x.held.dontNote];
  return (
    <Slip data-feed="" aria-labelledby={TITLE_ID} tone={paying ? 'pink' : 'hatch'}>
      <Head>{x.held.title}</Head>
      {sell ? <Rupees value={legAmount(f.inr, 'INR')} /> : <Tether value={legAmount(f.usdt, 'USDT')} />}
      <ol className={w.lines} role="status">
        <LockedLine brief />
        {came ? (
          <Line time={clock(came.at, lang)} dateTime={came.at} note={needs}>
            {say(x.seen.landed, { usdt: legAmount(came.amount, 'USDT') })}
          </Line>
        ) : null}
        {paid ? (
          <Line time={clock(paid.filedAt, lang)} dateTime={paid.filedAt} state="plain" note={paid.utr ? `UTR ${utrInFours(paid.utr)}` : null}>
            {x.done.paid[f.side]}
          </Line>
        ) : null}
        <Line time={x.now} state="live">
          {x.held.noteBody}
        </Line>
      </ol>
      {paying ? (
        <>
          <p className={d.late}>
            <b>{x.held.dont}</b>
          </p>
          <Utr rail={paying.method} rails={paying.methods.filter((m) => m.possible).map((m) => m.rail)} name={upiNameOf(f, paying.method)} />
        </>
      ) : (
        <div className={w.hatch}>
          <b>{rest}</b>
          {restNote}
        </div>
      )}
    </Slip>
  );
}

/** `Done in 10 minutes`; past three hours the number says nothing good or useful, so it is just done. */
function doneWords(f: DealFacts, x: DealWords): string {
  const minutes = minutesTaken(f);
  return minutes === null || minutes > 180 ? x.done.plain : minutes < 2 ? x.done.quick : say(x.done.title, { minutes });
}

/**
 * Done: the slip that is left once its end is torn off, stamped. It is the seller's the moment they tear it — their
 * rupees are there, and the USDT is INRP2P's to send — and the buyer's once the USDT is in their wallet.
 */
export function DoneSlip({ live }: { live: boolean }) {
  const { f, x, since } = useDeal();
  const { lang, frame } = useWindow();
  const paid = paymentOf(f);
  const sell = f.side === 'sell';
  const at = f.completedAt ?? paid?.confirmedAt ?? null;
  const fresh = (time: string) => Date.parse(time) > since;
  return (
    <Slip {...(live ? {} : { 'data-feed': '' })} aria-labelledby={TITLE_ID} edge="none" className={d.torn}>
      <Head>{doneWords(f, x)}</Head>
      {sell ? <Rupees value={legAmount(f.inr, 'INR')} /> : <Tether value={legAmount(f.usdt, 'USDT')} />}
      <p className={w.words}>{sell ? inWords(f.inr, lang) : tell(f, x.done.to.buy)}</p>
      <ol className={w.lines} role="status">
        <LockedLine brief />
        {paid ? (
          <Line time={clock(paid.filedAt, lang)} dateTime={paid.filedAt} note={paid.utr ? `UTR ${utrInFours(paid.utr)}` : null}>
            {x.done.paid[f.side]}
          </Line>
        ) : null}
        {paid?.confirmedAt ? (
          <Line time={clock(paid.confirmedAt, lang)} dateTime={paid.confirmedAt} state="plain" fresh={fresh(paid.confirmedAt)}>
            {x.done.tore[f.side]}
          </Line>
        ) : null}
      </ol>
      <div className={d.foot}>
        <p>
          {tell(f, x.done.each)}
          {sell ? <span>{f.to}</span> : null}
          {sell && !f.done ? <b>{tell(f, x.done.going)}</b> : null}
        </p>
        {at ? <Stamp word={frame.paid} date={stampDay(at)} hit={live} className={d.stamp} /> : null}
      </div>
    </Slip>
  );
}

const WhatsApp = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" aria-hidden="true">
    <path d="M3.4 20.6l1.3-4.7a8.6 8.6 0 1 1 3.3 3.3z" />
    <path fill="currentColor" stroke="none" d="M9.1 7.3c.3 0 .5 0 .7.5l.7 1.7c.1.2 0 .4-.1.6l-.6.8c.6 1.3 1.7 2.3 3.1 2.9l.9-.9c.2-.2.4-.2.6-.1l1.7.8c.4.2.4.4.4.7-.2 1.3-1.3 2-2.4 1.9-3.5-.5-6.3-3.2-6.8-6.6-.1-1.1.7-2.2 1.8-2.3z" />
  </svg>
);

/** What a finished slip is good for next: shown to a friend, or written again. */
export function DoneKeys({ site }: { site: string }) {
  const { f, x } = useDeal();
  const text = tell(f, x.done.text[f.side], { done: doneWords(f, x), link: site });
  return (
    <Keys>
      <a className={w.key} data-tone="black" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
        <WhatsApp />
        {x.done.share}
      </a>
      <Again tone="paper" />
      {f.kind === 'trade' && f.done && !f.receipt ? <p>{x.done.receiptSoon}</p> : null}
    </Keys>
  );
}

/** What comes after a slip: a new one for a client, the list of the others for whoever works a list. */
function Again({ tone }: { tone: 'paper' | 'black' }) {
  const { f, x } = useDeal();
  if (f.list) {
    return (
      <Link className={w.key} data-tone={tone} href={f.list}>
        {x.done.list[f.list === '/desk/deals' ? 'deals' : 'orders']}
      </Link>
    );
  }
  return (
    <Link className={w.key} data-tone={tone} href={`/exchange?direction=${f.side}`}>
      {x.done.again[f.side]}
    </Link>
  );
}

/** The buyer never paid, so the seller's USDT goes back, all of it. */
export function BackSlip() {
  const { f, x } = useDeal();
  const back = returnOf(f)!;
  return (
    <Slip data-feed="" aria-labelledby={TITLE_ID} tone="hatch">
      <Head>{back.sent ? x.back.done : x.back.title}</Head>
      <Tether value={legAmount(back.amount, 'USDT')} />
      <p className={w.words}>{x.back.to}</p>
      <ol className={w.lines} role="status">
        <LockedLine brief />
        <Line time={x.then} state="plain">
          {back.unpaid ? x.back.unpaid : x.back.late}
        </Line>
        <Line time={x.now} state={back.sent ? 'done' : 'live'}>
          {say(back.sent ? x.back.went : x.back.goes, { usdt: legAmount(back.amount, 'USDT') })}
        </Line>
      </ol>
      <div className={w.hatch}>
        <b>{x.back.rest}</b>
        {x.back.restNote}
      </div>
    </Slip>
  );
}

/** The deal did not happen, and why. */
export function ClosedSlip() {
  const { f, x } = useDeal();
  return (
    <Slip data-feed="" aria-labelledby={TITLE_ID} tone="hatch">
      <Head>{x.closed.title}</Head>
      <div className={d.off}>
        <Tether value={legAmount(f.usdt, 'USDT')} />
      </div>
      <p className={d.why}>{x.closed[whyClosed(f)]}</p>
      <div className={w.hatch}>{x.closed[closedNote(f)]}</div>
    </Slip>
  );
}

/** Under a slip that came to nothing: what comes after it. */
export function AgainKeys() {
  return (
    <Keys>
      <Again tone="black" />
    </Keys>
  );
}
