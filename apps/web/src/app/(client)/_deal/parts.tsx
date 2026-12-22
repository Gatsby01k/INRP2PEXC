'use client';

import type { ReactNode } from 'react';
import { Serial } from '../../../components/window/Slip.tsx';
import w from '../../../components/window/window.module.css';
import { clock, dayMonth } from '../../../i18n/clock.ts';
import { say } from '../../../i18n/lang.ts';
import { legAmount } from '../exchange/amounts.ts';
import { openRobot } from '../_robot/open.ts';
import { Key, Keys } from '../_window/Key.tsx';
import { useWindow } from '../../../components/window/words.tsx';
import { useBankSms } from '../_workspace/useBankSms.ts';
import { CopyValue } from './Copy.tsx';
import { useDeal } from './deal.tsx';
import { accountTail } from './facts.ts';
import { filedOf } from './moment.ts';
import { printed, tell } from './print.ts';
import d from './deal.module.css';

export const TITLE_ID = 'slip-title';

/** The slip's first line: what it is now, and its number in red. */
export function Head({ children }: { children: ReactNode }) {
  const { f } = useDeal();
  return (
    <div className={w.head}>
      <h2 id={TITLE_ID} className={w.title}>
        {children}
      </h2>
      <Serial of={f.ref} />
    </div>
  );
}

/** What went wrong with the last press, in the server's own words. */
export function Trouble({ children }: { children: ReactNode }) {
  return children ? (
    <p className={d.trouble} role="alert">
      {children}
    </p>
  ) : null;
}

/**
 * USDT at the deal's address that is not counted to it: more than it needs, or from someone else's wallet. INRP2P looks
 * at it beside the deal, and nothing of the slip changes for it: who has to send, or to look in the bank, still does.
 */
export function Apart() {
  const { f, x } = useDeal();
  if (!f.apart) return null;
  const locked = f.deal.escrowFunded;
  return (
    <p className={d.apart} role="status" data-testid="apart">
      <b>{say(locked ? x.apart.after : x.apart.before, { usdt: legAmount(f.apart, 'USDT') })}</b>
      {locked ? x.apart.afterNote : x.apart.beforeNote}
    </p>
  );
}

/** A transaction where anyone can look it up. */
export const onTron = (hash: string): string => `https://tronscan.org/#/transaction/${hash}`;

/** Under the slip: the other person, and Bhai. A wide screen has the chat beside the slip already. */
export function DealKeys({ note, onChat, fresh }: { note?: string; onChat: () => void; fresh: number }) {
  const { f, x } = useDeal();
  const { frame } = useWindow();
  return (
    <div className={d.under}>
      <Keys pair>
        {note ? <p>{note}</p> : null}
        <Key tone="paper" size="md" onClick={onChat} aria-haspopup="dialog" data-testid="open-chat">
          {x.chat.title[f.side]}
          {fresh > 0 ? <span className={d.fresh}>{fresh}</span> : null}
        </Key>
        <Key tone="paper" size="md" onClick={() => openRobot()} aria-haspopup="dialog">
          {frame.askBhai}
        </Key>
      </Keys>
    </div>
  );
}

/** Everything else there is to know about the deal, folded under it: what a person looks up once. */
export function More() {
  const { f, x } = useDeal();
  const { lang } = useWindow();
  const p = printed(f);
  const receipt = `/api/receipts/${encodeURIComponent(f.ref)}`;
  const tx = f.sent?.txHash ?? f.got;
  return (
    <details className={d.more}>
      <summary>{x.more.title}</summary>
      <div>
        <dl className={w.fields}>
          <div className={w.field}>
            <dt>{x.more.ref}</dt>
            <dd>
              <CopyValue value={f.ref} label={x.more.ref}>
                <span className={w.num}>{f.ref}</span>
              </CopyValue>
            </dd>
          </div>
          <div className={w.field}>
            <dt>{x.more.rate}</dt>
            <dd className={w.num}>₹{p.rate}</dd>
          </div>
          {f.networkFee ? (
            <div className={w.field}>
              <dt>{x.more.fee}</dt>
              <dd className={w.num}>{legAmount(f.networkFee, 'USDT')} USDT</dd>
            </div>
          ) : null}
          <div className={w.field}>
            <dt>{x.more.opened}</dt>
            <dd className={w.num}>
              {dayMonth(f.openedAt, lang)}, {clock(f.openedAt, lang)}
            </dd>
          </div>
          <div className={w.field}>
            <dt>{x.more.to[f.side]}</dt>
            <dd>{f.to}</dd>
          </div>
          {tx ? (
            <div className={w.field}>
              <dt>{x.more.tx}</dt>
              <dd>
                <a href={onTron(tx)} target="_blank" rel="noreferrer noopener">
                  {tx.slice(0, 6)}…{tx.slice(-6)}
                </a>
              </dd>
            </div>
          ) : null}
        </dl>
        {f.receipt ? (
          <a className={w.text} href={`${receipt}?format=pdf`} download>
            {x.done.receipt}
          </a>
        ) : null}
      </div>
    </details>
  );
}

/**
 * The bank's own SMS, read by Bhai on an Android phone with the app (ADR 0036): what it says beside what the slip says.
 * It is a help with the looking, never the answer. Nothing is drawn where no phone can do it.
 */
export function BankSms({ onSender }: { onSender?: (name: string) => void }) {
  const { f, x } = useDeal();
  const filed = filedOf(f);
  const sms = useBankSms({
    dealRef: f.ref,
    amount: f.inr,
    reference: filed?.utr ?? null,
    accountTail: accountTail(f.to),
    onRead: (c) => {
      if (c.verdict === 'MATCH' && c.sms.senderName) onSender?.(c.sms.senderName);
    },
  });
  if (!sms) return null;
  const { check, unasked, watch } = sms;
  const go = (label: string) =>
    watch ? (
      <a className={`${w.key} ${d.smsKey}`} data-tone="paper" data-size="sm" href={watch.href} onClick={watch.onClick} data-testid="bank-sms-watch">
        {label}
      </a>
    ) : null;

  if (!check) {
    return (
      <div className={d.sms} data-tone={unasked ? 'bad' : undefined} role={unasked ? 'status' : undefined} data-testid="bank-sms">
        <b>{unasked ? x.sms.unasked : x.sms.offer}</b>
        <p>{unasked ? x.sms.unaskedNote : x.sms.offerNote}</p>
        {go(x.sms.wait)}
      </div>
    );
  }
  const { verdict, sms: read, referenceMatches, accountMatches } = check;
  const money = verdict === 'MATCH' || verdict === 'AMOUNT_DIFFERS';
  const got = read.amount ? `₹${legAmount(read.amount, 'INR')}` : '';
  const from = read.senderName ?? read.senderVpa;
  const same = (matches: boolean | null) => (matches === null ? null : <small data-bad={!matches || undefined}>{matches ? x.sms.same : x.sms.notSame}</small>);
  return (
    <div className={d.sms} data-tone={verdict === 'MATCH' ? 'good' : verdict === 'AMOUNT_DIFFERS' ? 'bad' : undefined} role="status" data-testid="bank-sms">
      <b>{verdict === 'MATCH' ? tell(f, x.sms.match, { inr: got }) : verdict === 'AMOUNT_DIFFERS' ? tell(f, x.sms.differs, { inr: got, expected: printed(f).inr }) : x.sms.notThis}</b>
      {money ? (
        <dl>
          {from ? (
            <div>
              <dt>{x.sms.from}</dt>
              <dd>{from}</dd>
            </div>
          ) : null}
          {read.reference ? (
            <div>
              <dt>{x.check.utr}</dt>
              <dd className={w.num}>
                {read.reference}
                {same(referenceMatches)}
              </dd>
            </div>
          ) : null}
          {read.accountTail ? (
            <div>
              <dt>{x.sms.account}</dt>
              <dd className={w.num}>
                ••{read.accountTail}
                {same(accountMatches)}
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      <p>{x.sms.care}</p>
      {go(x.sms.again)}
    </div>
  );
}
