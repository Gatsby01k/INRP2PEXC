'use client';

import { Money } from '@inrp2p/kernel';
import { QrCode } from '@inrp2p/ui';
import { shortenAddress } from '@inrp2p/ui/format';
import { useCommand } from '../../../components/useCommand.tsx';
import { Line, Slip } from '../../../components/window/Slip.tsx';
import w from '../../../components/window/window.module.css';
import { clock } from '../../../i18n/clock.ts';
import { say } from '../../../i18n/lang.ts';
import { exactUsdt, legAmount } from '../exchange/amounts.ts';
import { Rupees, Tether } from '../_window/Figure.tsx';
import { Key } from '../_window/Key.tsx';
import { useWindow } from '../../../components/window/words.tsx';
import { CopyIcon, CopyTile, useCopy } from './Copy.tsx';
import { useDeal } from './deal.tsx';
import { missedOf } from './moment.ts';
import { Apart, BankSms, Head, TITLE_ID, Trouble, onTron } from './parts.tsx';
import { tell } from './print.ts';
import d from './deal.module.css';

/** The USDT is in the deal's own address, final: the line every slip after it starts with. */
export function LockedLine({ brief = false }: { brief?: boolean }) {
  const { f, x, since } = useDeal();
  const { lang } = useWindow();
  const at = f.deal.escrowedAt;
  if (!at) return null;
  return (
    <Line time={clock(at, lang)} dateTime={at} fresh={Date.parse(at) > since} note={brief ? null : x.pays.lockedNote}>
      {brief || f.side === 'buy' ? tell(f, x.done.locked) : tell(f, x.pays.locked)}
    </Line>
  );
}

/**
 * The seller's first move: their USDT goes to the address made for this deal alone. The whole address is on the slip,
 * because it is what a careful person compares; and nothing has to be pressed after sending, because the chain tells.
 *
 * Once the time is up the address is gone from the slip: nobody should send to a deal that is closing. One that has a part
 * of its USDT is not closed for the time: its slip keeps the address, and asks for exactly the rest.
 */
export function SendSlip() {
  const { f, x, acts, canAct, now, since } = useDeal();
  const { lang } = useWindow();
  const cmd = useCommand();
  const { send, sent } = f;
  const dueBy = f.deal.dueBy;
  const over = dueBy !== null && now >= Date.parse(dueBy);
  const exact = send ? exactUsdt(Money.parse(send.left ?? send.amount, 'USDT')) : null;
  const { copied, copy } = useCopy(send?.address ?? '');

  return (
    <Slip data-feed="" aria-labelledby={TITLE_ID} tone="hatch">
      <Head>
        {sent
          ? x.send.rest
          : over
            ? x.send.over
            : dueBy
              ? say(x.send.title, { time: clock(dueBy, lang) })
              : tell(f, x.send.open)}
      </Head>
      <div className={d.figure}>
        <Tether value={exact?.shown ?? legAmount(f.usdt, 'USDT')} />
        {exact && !over ? <CopyTile value={exact.copy} label={x.send.copyAmount} /> : null}
      </div>
      <p className={w.words}>{x.send.to}</p>
      {sent ? (
        <ol className={w.lines} role="status" data-testid="part">
          <Line time={clock(sent.at, lang)} dateTime={sent.at} fresh={Date.parse(sent.at) > since} note={x.send.partNote}>
            {say(x.send.part, { usdt: legAmount(sent.amount, 'USDT') })}
          </Line>
        </ol>
      ) : null}
      <Apart />

      {over ? (
        <div className={d.notes}>
          <p>
            <b>{x.send.late}</b>
            {x.send.lateNote}
          </p>
        </div>
      ) : send ? (
        <>
          <div className={d.address}>
            <div>
              <span>{x.send.address}</span>
              <code>
                <b>{send.address.slice(0, 6)}</b>
                {send.address.slice(6, -6)}
                <b>{send.address.slice(-6)}</b>
              </code>
            </div>
            <QrCode value={send.address} label={x.send.qr} className={d.qr} />
          </div>
          <Key onClick={() => void copy()} data-testid="copy-address">
            <CopyIcon done={copied} />
            <span aria-live="polite">{copied ? x.copied : x.send.copyAddress}</span>
          </Key>
          <div className={d.notes}>
            <p data-warn="">
              <b>{x.send.net}</b>
              {x.send.netNote}
            </p>
            {send.from.length > 0 ? (
              <p>
                <b>{say(x.send.only, { wallet: send.from.map((a) => shortenAddress(a, 4, 4)).join(', ') })}</b>
                {x.send.onlyNote}
              </p>
            ) : (
              <p>
                <b>{x.send.from}</b>
                {x.send.fromNote}
              </p>
            )}
            {f.networkFee ? <p>{say(x.send.fee, { fee: legAmount(f.networkFee, 'USDT') })}</p> : null}
          </div>
        </>
      ) : (
        <>
          <p className={d.sub}>{x.send.showNote}</p>
          {canAct && acts.address ? (
            <Key onClick={() => void cmd.run(x.send.show, acts.address!)} busy={cmd.busy} busyLabel={x.send.show} data-testid="show-address">
              {x.send.show}
            </Key>
          ) : (
            <p className={d.cannot}>{x.cannot}</p>
          )}
          <Trouble>{cmd.error}</Trouble>
        </>
      )}

      {over ? null : (
        <div className={w.hatch}>
          <b>{x.send.after}</b>
          {tell(f, x.send.afterNote)}
        </div>
      )}
      {cmd.dialog}
    </Slip>
  );
}

/** Their USDT is on TRON, and only its confirmations are awaited. */
export function SeenSlip() {
  const { f, x, since } = useDeal();
  const { lang } = useWindow();
  const sent = f.sent!;
  const amount = legAmount(sent.amount, 'USDT');
  return (
    <Slip data-feed="" aria-labelledby={TITLE_ID}>
      <Head>{x.seen.title}</Head>
      <Tether value={amount} />
      <p className={w.words}>{x.seen.to}</p>
      <ol className={w.lines} role="status">
        <Line
          time={clock(sent.at, lang)}
          dateTime={sent.at}
          fresh={Date.parse(sent.at) > since}
          note={
            sent.txHash ? (
              <a href={onTron(sent.txHash)} target="_blank" rel="noreferrer noopener">
                {x.seen.look}
              </a>
            ) : null
          }
        >
          {say(x.seen.landed, { usdt: amount })}
        </Line>
        <Line time={x.now} state="live" note={x.seen.confirmingNote}>
          {x.seen.confirming}
        </Line>
        <Line time={x.then} state="next">
          {tell(f, x.seen.next)}
        </Line>
      </ol>
      <Apart />
    </Slip>
  );
}

/** The seller waits for the rupees: what is locked, who is paying, by when, and that nothing is to be torn yet. */
export function PaysSlip() {
  const { f, x } = useDeal();
  const { lang } = useWindow();
  const { payWindow, dueBy } = f.deal;
  const final = payWindow?.final === true;
  const by = final ? payWindow.finalUntil : dueBy;
  const time = by ? clock(by, lang) : null;
  const missed = missedOf(f);
  return (
    <Slip data-feed="" aria-labelledby={TITLE_ID} tone="hatch">
      <Head>{final ? x.pays.final : time ? say(x.pays.title, { time }) : x.pays.open}</Head>
      <Rupees value={legAmount(f.inr, 'INR')} />
      <p className={w.words}>{tell(f, x.pays.to)}</p>
      <ol className={w.lines} role="status">
        <LockedLine />
        {missed ? (
          <Line time={clock(missed.filedAt, lang)} dateTime={missed.filedAt} state="plain" note={x.pays.missedNote}>
            {x.pays.missed}
          </Line>
        ) : null}
        <Line time={x.now} state="live" note={payWindow?.chosen ? say(x.pays.payingBy, { rail: payWindow.method }) : x.pays.payingOwn}>
          {x.pays.paying}
        </Line>
        <Line time={time ? say(x.by, { time }) : x.then} state="next">
          {tell(f, x.pays.lands)}
        </Line>
        <Line time={x.then} state="next">
          {x.pays.look}
        </Line>
      </ol>
      {final ? null : <BankSms />}
      <Apart />
      <div className={w.hatch}>
        <b>{x.pays.wait}</b>
        {final ? tell(f, x.pays.finalNote, { time: time! }) : x.pays.waitNote}
      </div>
    </Slip>
  );
}
