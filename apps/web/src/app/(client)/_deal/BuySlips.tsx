'use client';

import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { type InrRail, Money, NEW_PAYEE_CAUTION_INR, checkUtrShape, normalizeUtr, railsForUtr } from '@inrp2p/kernel';
import type { P2pPayee } from '@inrp2p/settlement';
import { QrCode } from '@inrp2p/ui';
import { useCommand } from '../../../components/useCommand.tsx';
import { Line, Slip } from '../../../components/window/Slip.tsx';
import w from '../../../components/window/window.module.css';
import { clock } from '../../../i18n/clock.ts';
import { say } from '../../../i18n/lang.ts';
import { robotCues } from '../../(public)/_landing/robot/cues.ts';
import { playSound } from '../_assistant/sound.ts';
import { exactInr, legAmount } from '../exchange/amounts.ts';
import { Rupees, Tether } from '../_window/Figure.tsx';
import { Key, Keys } from '../_window/Key.tsx';
import { useWindow } from '../../../components/window/words.tsx';
import { ATTACH_ACCEPT, prepareAttachment } from '../_workspace/attach.ts';
import { CopyIcon, CopyTile, CopyValue, useCopy } from './Copy.tsx';
import { useDeal } from './deal.tsx';
import { missedOf, paymentOf, upiNameOf, utrInFours } from './moment.ts';
import { Head, TITLE_ID, Trouble } from './parts.tsx';
import { LockedLine } from './SellSlips.tsx';
import { inWords, tell } from './print.ts';
import d from './deal.module.css';

/** The buyer's first wait: the seller's USDT is locked before a rupee is asked for. */
export function WaitSlip() {
  const { f, x } = useDeal();
  const { lang } = useWindow();
  const { dueBy } = f.deal;
  return (
    <Slip data-feed="" aria-labelledby={TITLE_ID} tone="hatch">
      <Head>{x.wait.title}</Head>
      <Tether value={legAmount(f.usdt, 'USDT')} />
      <p className={w.words}>{tell(f, x.wait.sub)}</p>
      <ol className={w.lines} role="status">
        <Line time={clock(f.openedAt, lang)} dateTime={f.openedAt} note={tell(f, x.wait.priceNote)}>
          {x.wait.price}
        </Line>
        <Line time={x.now} state="live" note={x.wait.sendsNote}>
          {tell(f, x.wait.sends)}
        </Line>
        <Line time={dueBy ? say(x.by, { time: clock(dueBy, lang) }) : x.then} state="next">
          {x.wait.locks}
        </Line>
        <Line time={x.then} state="next">
          {tell(f, x.wait.you)}
        </Line>
      </ol>
      <div className={w.hatch}>
        <b>{x.wait.dont}</b>
        {x.wait.dontNote}
      </div>
    </Slip>
  );
}

/**
 * The buyer pays the seller (ADR 0019, 0023), from their own app and their own account: the slip gives exactly what that
 * app asks for, in the order it asks, and nothing of it is typed by hand. Then the payment's own number is written on
 * the pink part, and that is what the seller looks for.
 *
 * The way to pay sets the time on the server. A UPI ID is paid only once the person's own app showed the seller's name
 * (ADR 0030): the slip prints that name first, and the key they press afterwards says it back.
 *
 * In the last minutes there is no account on the slip any more: who has paid writes the number, who has not should not.
 */
export function PaySlip() {
  const { f, x, acts } = useDeal();
  const { lang } = useWindow();
  const { payWindow: slot, payTo: payee, dueBy } = f.deal;
  const picking = useCommand();
  const open = (slot?.methods ?? []).filter((m) => m.possible);
  const [picked, setMethod] = useState<InrRail>(slot?.method ?? 'IMPS');
  const method = open.length === 0 || open.some((m) => m.rail === picked) ? picked : slot!.method;
  const current = open.find((m) => m.rail === method);
  const final = slot?.final === true;
  const missed = missedOf(f);
  const upiName = upiNameOf(f, method);

  const choose = async (m: (typeof open)[number]) => {
    setMethod(m.rail);
    // The deadline follows the way the buyer pays, while that way's own time from the lock is still open.
    if (slot && m.rail !== slot.method && m.open && slot.changesLeft > 0) await picking.run(`${x.pay.how}: ${m.rail}`, (key) => acts.choose(m.rail, key));
  };

  return (
    <Slip data-feed="" aria-labelledby={TITLE_ID} tone={payee || final ? 'pink' : undefined}>
      <Head>{final ? x.pay.final : dueBy ? say(x.pay.title, { time: clock(dueBy, lang) }) : x.pay.open}</Head>
      <div className={d.figure}>
        <Rupees value={legAmount(f.inr, 'INR')} />
        {final ? null : <CopyTile value={exactInr(f.inr)} label={x.send.copyAmount} />}
      </div>
      <p className={w.words}>{inWords(f.inr, lang)}</p>

      {missed ? <p className={d.late}>{say(x.pay.missed, { utr: missed.utr ? utrInFours(missed.utr) : missed.ref })}</p> : null}
      {final ? (
        <p className={d.rule}>{x.pay.finalNote}</p>
      ) : payee ? (
        <>
          {open.length > 1 ? (
            <div className={d.how}>
              <label htmlFor="pay-how">{x.pay.how}</label>
              <span>
                <select id="pay-how" value={method} onChange={(e) => void choose(open.find((m) => m.rail === e.target.value)!)} disabled={picking.busy}>
                  {open.map((m) => (
                    <option key={m.rail} value={m.rail}>
                      {m.rail}, {m.minutes >= 120 && m.minutes % 60 === 0 ? say(x.pay.hours, { n: m.minutes / 60 }) : say(x.pay.minutes, { n: m.minutes })}
                    </option>
                  ))}
                </select>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 6l5 5 5-5" />
                </svg>
              </span>
              {slot && current && method !== slot.method && (!current.open || slot.changesLeft === 0) ? <p>{x.pay.sameTime}</p> : null}
              <Trouble>{picking.error}</Trouble>
            </div>
          ) : null}
          {upiName ? <ToUpi payee={payee} name={upiName} onMoved={setMethod} /> : <ToBank payee={payee} rail={open.length > 1 ? null : method} />}
          {Money.parse(f.inr, 'INR').minor >= BigInt(NEW_PAYEE_CAUTION_INR) * 100n ? <p className={d.aside}>{x.pay.large}</p> : null}
        </>
      ) : (
        <p className={d.sub}>{x.pay.preparing}</p>
      )}
      {payee || final ? <Utr rail={method} rails={open.map((m) => m.rail)} name={upiName} /> : null}
      {picking.dialog}
    </Slip>
  );
}

/** One thing the bank's app asks for, its name over it; pressed, it is copied. */
function Ask({ name, value, copy = false, note }: { name: string; value: string; copy?: boolean; note?: ReactNode }) {
  return (
    <div className={d.ask}>
      <dt>{name}</dt>
      <dd>
        {copy ? (
          <CopyValue value={value} label={name}>
            {value}
          </CopyValue>
        ) : (
          value
        )}
        {note ? <small>{note}</small> : null}
      </dd>
    </div>
  );
}

const UTR_PART = 'deal-utr';

/**
 * Copies what the next app needs first, and says where it goes there. Whoever comes back from that app has paid, or is
 * looking at the name once more: the page moves just far enough for the part they write on to be on the screen too.
 */
function CopyThenPay({ value, label, paste }: { value: string; label: string; paste: string }) {
  const { x } = useDeal();
  const { copied, copy } = useCopy(value);
  const [once, setOnce] = useState(false);
  useEffect(() => {
    if (!once) return;
    const back = () => {
      if (document.visibilityState === 'visible') document.getElementById(UTR_PART)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [once]);
  return (
    <div className={d.then}>
      <Key
        onClick={() => {
          void copy().then((ok) => ok && setOnce(true));
        }}
        data-testid="copy-payee"
      >
        {copied ? <CopyIcon done /> : null}
        <span aria-live="polite">{copied ? x.copied : label}</span>
      </Key>
      {once ? <p>{paste}</p> : null}
    </div>
  );
}

/** The seller's UPI ID, under the one name the payer's app has to show for it. */
function ToUpi({ payee, name, onMoved }: { payee: P2pPayee; name: string; onMoved: (rail: InrRail) => void }) {
  const { x, canAct } = useDeal();
  const [other, setOther] = useState(false);
  if (other) return <OtherName onMoved={onMoved} onBack={() => setOther(false)} />;
  return (
    <>
      <div className={d.toUpi}>
        <dl className={d.asks}>
          <Ask name={x.pay.name} value={name} />
          <Ask name={x.pay.upi} value={payee.upiId!} />
        </dl>
        {payee.upiLink ? (
          <figure className={d.scan}>
            <QrCode value={payee.upiLink} label={x.pay.qr} className={d.qr} />
            <figcaption>{x.pay.qr}</figcaption>
          </figure>
        ) : null}
      </div>
      <CopyThenPay value={payee.upiId!} label={x.pay.copyUpi} paste={x.pay.pasteUpi} />
      {canAct ? (
        <button type="button" className={`${w.text} ${d.differs}`} onClick={() => setOther(true)}>
          {x.pay.different}
        </button>
      ) : null}
    </>
  );
}

/** The app shows someone else: nothing is paid there. The seller's bank account is paid instead, and INRP2P looks into it. */
function OtherName({ onMoved, onBack }: { onMoved: (rail: InrRail) => void; onBack: () => void }) {
  const { x, acts } = useDeal();
  const cmd = useCommand();
  const [shown, setShown] = useState('');
  const report = async () => {
    const out = await cmd.run(x.pay.bankInstead, (key) => acts.report(shown.trim(), key));
    if (!out.ok) return;
    onMoved(out.result.method as InrRail);
    onBack();
  };
  return (
    <div className={d.said}>
      <h3>{x.pay.dont}</h3>
      <p>{x.pay.dontNote}</p>
      <label className={d.write}>
        <span>{x.pay.shown}</span>
        <input value={shown} onChange={(e) => setShown(e.target.value)} maxLength={140} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
      </label>
      <Trouble>{cmd.error}</Trouble>
      <Keys pair>
        <Key tone="paper" size="md" onClick={onBack} disabled={cmd.busy}>
          {x.pay.back}
        </Key>
        <Key tone="black" size="md" onClick={() => void report()} disabled={shown.trim().length < 2} busy={cmd.busy} busyLabel={x.pay.bankInstead}>
          {x.pay.bankInstead}
        </Key>
      </Keys>
      {cmd.dialog}
    </div>
  );
}

/** The seller's bank account, as a bank's app takes a new payee. */
function ToBank({ payee, rail }: { payee: P2pPayee; rail: InrRail | null }) {
  const { x } = useDeal();
  return (
    <>
      <dl className={d.asks}>
        {rail ? <Ask name={x.pay.how} value={rail} /> : null}
        <Ask name={x.pay.holder} value={payee.holderName} copy />
        <Ask name={x.pay.number} value={payee.accountNumber} copy note={payee.bankName} />
        <Ask name={x.pay.ifsc} value={payee.ifsc} copy note={payee.ifscValid ? null : x.pay.ifscBad} />
        <Ask name={x.pay.remarks} value={payee.remarks} copy />
      </dl>
      <CopyThenPay value={payee.accountNumber} label={x.pay.copyNumber} paste={x.pay.pasteNumber} />
    </>
  );
}

const DIGITS = 12;

/**
 * The pink part a payment is written on: its own number (the UTR), from the account it left, and the receipt's photo if
 * there is one. The key appears once the number has the shape its bank gives, and says what pressing it says.
 *
 * Nothing written here counts as money. It is what the seller looks for in their bank.
 */
export function Utr({ rail, rails, name }: { rail: InrRail; rails: readonly InrRail[]; name: string | null }) {
  const { f, x, acts, canAct, onNotice } = useDeal();
  const cmd = useCommand();
  const id = useId();
  const go = useRef<HTMLDivElement>(null);
  const [utr, setUtr] = useState('');
  const [left, setLeft] = useState(false);
  const [from, setFrom] = useState(f.payFromFirst ?? '');
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const cells = rail === 'UPI' || rail === 'IMPS';
  const shape = utr === '' ? null : checkUtrShape(rail, utr);
  const elsewhere = shape?.ok === false ? railsForUtr(utr).find((r) => r !== rail && rails.includes(r)) : undefined;
  const account = f.payFrom?.find((a) => a.id === from) ?? null;
  const ready = shape?.ok === true && (f.payFrom === null || account !== null);

  useEffect(() => {
    if (ready) go.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [ready]);

  const write = (typed: string) => {
    const raw = typed.toUpperCase().replace(/[^0-9A-Z]/g, '');
    // Twelve digits go in the cells. Another rail's number, pasted, stays whole: the slip then says whose it looks like.
    setUtr(cells && railsForUtr(raw).length === 0 ? raw.replace(/\D/g, '').slice(0, DIGITS) : raw.slice(0, 26));
    setLeft(false);
  };
  const pick = async (file: File | undefined) => {
    setPhotoError(null);
    if (!file) return;
    const made = await prepareAttachment(file);
    if (made.ok) setPhoto(made.file);
    else setPhotoError(made.error);
  };
  const file = async () => {
    const out = await cmd.run(name ? say(x.pay.go, { name }) : tell(f, x.pay.goBank), (key) =>
      acts.claim({ rail, utr: normalizeUtr(utr), from: account, named: name ? true : null }, key),
    );
    if (!out.ok) {
      robotCues.emit({ kind: 'problem' });
      return;
    }
    playSound('success');
    if (!photo) return;
    // The photo goes to the chat, against this payment. The payment is on the slip whether or not it gets there.
    const sent = await cmd.run(x.chat.receipt, (key) => {
      const form = new FormData();
      form.set('key', key);
      form.set('legRef', out.result.paymentRef);
      form.set('file', photo);
      return acts.post(form);
    });
    if (!sent.ok) onNotice(x.pay.photoFailed);
  };

  if (!canAct) {
    return (
      <div className={`${w.part} ${d.utr}`}>
        <b className={d.cannotHere}>{x.cannot}</b>
      </div>
    );
  }
  const help = elsewhere ? say(x.pay.otherRail, { rail: elsewhere }) : left && shape?.ok === false ? say(x.pay.notYet, { rail }) : cells ? (rail === 'UPI' ? x.pay.digits : x.pay.where) : x.pay.letters;
  return (
    <div id={UTR_PART} className={`${w.part} ${d.utr}`}>
      <label htmlFor={id}>{x.pay.paid}</label>
      <span className={cells ? d.cells : d.plain}>
        <input
          id={id}
          value={utr}
          onChange={(e) => write(e.target.value)}
          onBlur={() => setLeft(true)}
          inputMode={cells ? 'numeric' : 'text'}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          enterKeyHint="done"
          aria-label={say(x.pay.utr, { rail })}
          aria-invalid={(left && shape?.ok === false) || undefined}
          aria-describedby={`${id}h`}
          data-testid="utr"
        />
        {cells ? (
          <span aria-hidden="true">
            {[0, 1, 2].map((group) => (
              <span key={group}>
                {[0, 1, 2, 3].map((i) => {
                  const at = group * 4 + i;
                  return (
                    <i key={i} data-next={at === Math.min(utr.length, DIGITS - 1) || undefined}>
                      {utr[at] ?? ''}
                    </i>
                  );
                })}
              </span>
            ))}
          </span>
        ) : null}
      </span>
      <p id={`${id}h`} aria-live="polite" data-bad={elsewhere !== undefined || (left && shape?.ok === false) || undefined}>
        {help}
      </p>

      {shape?.ok ? (
        <div ref={go} className={d.filed}>
          {f.payFrom && f.payFrom.length === 0 ? (
            <>
              <p>{x.pay.addFrom}</p>
              <Link className={w.key} data-tone="black" data-size="md" href="/destinations">
                {x.pay.addFromKey}
              </Link>
            </>
          ) : (
            <>
              {f.payFrom && f.payFrom.length > 1 ? (
                <div className={d.from}>
                  <h3 id={`${id}f`}>{x.pay.from}</h3>
                  <div role="radiogroup" aria-labelledby={`${id}f`}>
                    {f.payFrom.map((a) => (
                      <button key={a.id} type="button" role="radio" aria-checked={a.id === from} onClick={() => setFrom(a.id)}>
                        <b>{a.label.replace(/•{2,}\s*/, '••')}</b>
                        <small>{a.holderName}</small>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              {photo ? (
                <p className={d.photo}>
                  <span>{photo.name}</span>
                  <button type="button" className={w.text} onClick={() => setPhoto(null)}>
                    {x.pay.photoRemove}
                  </button>
                </p>
              ) : (
                <label className={`${w.text} ${d.photoAdd}`}>
                  {x.pay.photo}
                  <input
                    type="file"
                    accept={ATTACH_ACCEPT}
                    onChange={(e) => {
                      void pick(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
              )}
              <Trouble>{photoError}</Trouble>
              <Key onClick={() => void file()} disabled={!ready} busy={cmd.busy} busyLabel={x.pay.goBank} data-testid="i-paid">
                {name ? say(x.pay.go, { name }) : tell(f, x.pay.goBank)}
              </Key>
              <p>{name ? x.pay.say : x.pay.sayBank}</p>
            </>
          )}
          <Trouble>{cmd.error}</Trouble>
        </div>
      ) : null}
      {cmd.dialog}
    </div>
  );
}

/** Paid, and written on the slip. The seller looks; the slip cannot be taken back by anyone now. */
export function PaidSlip() {
  const { f, x, since } = useDeal();
  const { lang } = useWindow();
  const paid = paymentOf(f);
  const { dueBy, receiptLate } = f.deal;
  const rail = paid?.rail ?? 'UPI';
  return (
    <Slip data-feed="" aria-labelledby={TITLE_ID} tone="hatch">
      <Head>{x.paid.title}</Head>
      <Rupees value={legAmount(f.inr, 'INR')} />
      <p className={w.words}>{tell(f, x.paid.to)}</p>
      <ol className={w.lines} role="status">
        {paid ? (
          <Line time={clock(paid.filedAt, lang)} dateTime={paid.filedAt} fresh={Date.parse(paid.filedAt) > since} note={paid.utr ? `UTR ${utrInFours(paid.utr)}` : null}>
            {say(x.paid.you, { rail })}
          </Line>
        ) : null}
        {receiptLate ? (
          <Line time={x.now} state="live" note={say(x.paid.lateNote, { rail })}>
            {x.paid.late}
          </Line>
        ) : (
          <Line time={x.now} state="live">
            {x.paid.looks}
          </Line>
        )}
        {dueBy ? (
          <Line time={say(x.at, { time: clock(dueBy, lang) })} state="next">
            {x.paid.noAnswer}
          </Line>
        ) : null}
        <Line time={x.then} state="next">
          {tell(f, x.paid.tears)}
        </Line>
      </ol>
      <div className={w.hatch}>
        <b>{x.paid.stays}</b>
        {tell(f, x.paid.staysNote)}
      </div>
    </Slip>
  );
}

/** The seller tore the slip: what is left is TRON's. */
export function ComingSlip() {
  const { f, x, since } = useDeal();
  const { lang } = useWindow();
  const saw = paymentOf(f)?.confirmedAt ?? null;
  return (
    <Slip data-feed="" aria-labelledby={TITLE_ID}>
      <Head>{x.coming.title}</Head>
      <Tether value={legAmount(f.usdt, 'USDT')} />
      <p className={w.words}>{tell(f, x.coming.to)}</p>
      <ol className={w.lines} role="status">
        <LockedLine brief />
        {saw ? (
          <Line time={clock(saw, lang)} dateTime={saw} fresh={Date.parse(saw) > since}>
            {x.coming.saw}
          </Line>
        ) : null}
        <Line time={x.now} state="live" note={x.coming.sendsNote}>
          {tell(f, x.coming.sends)}
        </Line>
      </ol>
    </Slip>
  );
}
