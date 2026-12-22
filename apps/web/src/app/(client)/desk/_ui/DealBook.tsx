'use client';

import Link from 'next/link';
import type { DeskDeal } from '@inrp2p/traders';
import { formatCountdown } from '@inrp2p/ui/format';
import { Serial } from '../../../../components/window/Slip.tsx';
import w from '../../../../components/window/window.module.css';
import { clock, dayMonth } from '../../../../i18n/clock.ts';
import { Sum } from '../../_own/Coins.tsx';
import t from '../../_own/papers.module.css';
import { DealStatus } from './DeskStatus.tsx';
import { toSendUsdt } from '../../traders/_ui/format.ts';
import { inr, isZero, rate, usdt } from './format.ts';

const HOUR = 3_600_000;

/** What the desk does next on a deal that waits on it, in one line. */
export function nextMove(d: DeskDeal): string {
  const sells = d.direction === 'BUY_USDT';
  if (d.step === 'ESCROW' && sells) return `Fund the escrow for ${d.clientName}`;
  if (d.step === 'PAY' && !sells) return `Pay ${d.clientName}`;
  if (d.step === 'CONFIRM' && sells) return `Confirm ${d.clientName}’s rupees`;
  return `Continue with ${d.clientName}`;
}

/** What a deal waits for, beside the client's name. */
function stepText(d: DeskDeal): string {
  const buys = d.direction === 'SELL_USDT';
  if (d.state === 'ASKING') return 'Looking at your price';
  if (d.stage === 'REVIEW') return 'INRP2P is looking into it';
  switch (d.step) {
    case 'ESCROW':
      return d.yourMove ? `Lock ${usdt(d.deskUsdt)}` : buys ? 'Sending you USDT' : 'Your USDT is being checked';
    case 'PAY':
      return d.yourMove ? `Pay ${inr(d.inr)}` : `Paying you ${inr(d.inr)}`;
    case 'CONFIRM':
      return d.yourMove ? `Look for ${inr(d.inr)} in your bank` : `Checking your ${inr(d.inr)}`;
    case 'RELEASE':
      return buys ? 'USDT is on its way to you' : 'USDT is on its way to them';
    case 'REFUND':
      return buys ? 'Their USDT is going back' : 'Your USDT is coming back';
    default:
      return d.yourMove ? 'Open the deal' : 'Under way';
  }
}

/** The client's side of a deal, small under its name: "Sells 1,500 USDT at 104.60, by your link". */
const terms = (d: DeskDeal, word: { readonly sell: string; readonly buy: string }) => `${d.direction === 'SELL_USDT' ? word.sell : word.buy} ${usdt(d.usdt)} at ${rate(d.rate).replace('₹', '')}${d.via === 'LINK' ? ', by your link' : ''}`;

function Left({ dueBy, now, mine }: { dueBy: string; now: number; mine: boolean }) {
  const left = Math.max(0, Date.parse(dueBy) - now);
  return (
    <span className={t.time} data-due={mine || undefined} role="timer" aria-label={`${formatCountdown(left)} left`}>
      {mine && left < HOUR ? formatCountdown(left) : left < HOUR ? `${Math.max(1, Math.ceil(left / 60_000))} min` : `${Math.round(left / HOUR)} h`}
    </span>
  );
}

/** One deal as a line of the desk's book: its number, the client, what happens next, and its time or its state. */
export function DealLine({ deal: d, now, move = false }: { deal: DeskDeal; now: number; move?: boolean }) {
  return (
    <li>
      <Link className={t.line} href={`/desk/deals/${encodeURIComponent(d.ref)}`} data-due={d.yourMove || undefined}>
        <Serial of={d.ref} />
        <span className={t.what}>
          <b>{move ? nextMove(d) : d.clientName}</b>
          <small>{terms(d, { sell: 'Sells', buy: 'Buys' })}</small>
        </span>
        <span className={t.step}>{stepText(d)}</span>
        <span className={t.end}>{d.dueBy && d.stage !== 'REVIEW' ? <Left dueBy={d.dueBy} now={now} mine={d.yourMove} /> : <DealStatus deal={d} />}</span>
      </Link>
    </li>
  );
}

/** One finished deal, as a passbook prints it: its day, the client, INRP2P's fee, and the rupees. */
export function DoneLine({ deal: d }: { deal: DeskDeal }) {
  const at = d.completedAt ?? d.at;
  const done = d.state === 'COMPLETED';
  return (
    <li>
      <Link className={t.line} data-done="" href={`/desk/deals/${encodeURIComponent(d.ref)}`}>
        <time dateTime={at}>{dayMonth(at)}</time>
        <span className={t.what}>
          <b>{d.clientName}</b>
          <small>{terms(d, done ? { sell: 'Sold you', buy: 'Bought' } : { sell: 'Sell of', buy: 'Buy of' })}</small>
        </span>
        <span className={t.step}>{done && !isZero(d.fee) ? `${usdt(d.fee)} to INRP2P` : null}</span>
        <span className={t.end}>{done ? <b className={t.sumEnd}>{inr(d.inr)}</b> : <DealStatus deal={d} />}</span>
      </Link>
    </li>
  );
}

/** Why the deal on the yellow slip waits, and for what. */
function about(d: DeskDeal) {
  if (d.step === 'ESCROW') return `Into the escrow for ${d.clientName}${isZero(d.fee) ? '' : `, with INRP2P’s ${usdt(d.fee)}`}. They then pay you ${inr(d.inr)}.`;
  if (d.step === 'PAY') return `To ${d.clientName}. ${usdt(d.deskUsdt)} is locked for you in the escrow.`;
  if (d.step === 'CONFIRM') return `From ${d.clientName}. Look in your bank, then release the USDT.`;
  return `${d.clientName}, ${terms(d, { sell: 'sells', buy: 'buys' })}.`;
}

/**
 * The yellow slip: the deal that waits on the desk soonest, with its sum, its time and the one key into it; the others
 * that wait are lines under it.
 */
export function WaitingSlip({ deals, now }: { deals: readonly DeskDeal[]; now: number }) {
  const [first, ...rest] = deals;
  if (!first) return null;
  const left = first.dueBy ? Math.max(0, Date.parse(first.dueBy) - now) : null;
  return (
    <section className={t.slip} data-tone="urgent" aria-labelledby="move-title">
      <div className={w.head}>
        <h2 id="move-title" className={t.when}>
          Waiting on you{first.dueBy && left !== null && left < 24 * HOUR ? <span className={t.by}>, by {clock(first.dueBy)}</span> : null}
        </h2>
        <Serial of={first.ref} />
      </div>
      <Sum value={first.step === 'ESCROW' ? toSendUsdt(first.youOwe ?? first.deskUsdt) : inr(first.inr)} />
      <p className={t.about}>
        <span>{about(first)}</span>
        {left !== null ? (
          <b className={t.left} role="timer" aria-label={`${formatCountdown(left)} left`}>
            {formatCountdown(left)} left
          </b>
        ) : null}
      </p>
      <div className={t.keys}>
        <Link className={w.key} data-tone="black" href={`/desk/deals/${encodeURIComponent(first.ref)}`}>
          {nextMove(first)}
        </Link>
      </div>
      {rest.length > 0 ? (
        <ul className={t.others}>
          {rest.map((d) => (
            <DealLine key={d.ref} deal={d} now={now} move />
          ))}
        </ul>
      ) : null}
    </section>
  );
}
