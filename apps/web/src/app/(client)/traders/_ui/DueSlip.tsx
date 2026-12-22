'use client';

import Link from 'next/link';
import type { TraderHome } from '@inrp2p/traders';
import { formatCountdown } from '@inrp2p/ui/format';
import { Serial } from '../../../../components/window/Slip.tsx';
import w from '../../../../components/window/window.module.css';
import { clock } from '../../../../i18n/clock.ts';
import { Sum } from '../../_own/Coins.tsx';
import { inr, toSendUsdt, usdt } from './format.ts';
import t from '../../_own/papers.module.css';

/** The order that waits on the trader soonest, if one does. */
export const dueFirst = (home: TraderHome) =>
  home.active
    .filter((o) => o.stage === 'YOUR_TURN')
    .sort((a, b) => (a.dueBy ? Date.parse(a.dueBy) : Infinity) - (b.dueBy ? Date.parse(b.dueBy) : Infinity))[0];

/**
 * The yellow slip: the one thing this trader does next. An order that waits on it, soonest first — what to send or to look
 * for in the bank, by when, and the way into it. With none, people who wait for a trader's price on a side it has (ADR 0032).
 */
export function DueSlip({ home, now }: { home: TraderHome; now: number }) {
  const first = dueFirst(home);
  if (!first) return <DemandSlip home={home} />;
  const buy = first.side === 'BUY_USDT';
  // The buyer says they paid: nothing is sent any more, the rupees are looked for in the bank.
  const look = !buy && first.p2pStep === 'CONFIRM';
  const left = first.dueBy ? Math.max(0, Date.parse(first.dueBy) - now) : null;
  const more = home.active.filter((o) => o.stage === 'YOUR_TURN').length - 1;
  return (
    <section className={t.slip} data-tone="urgent" aria-labelledby="move-title">
      <div className={w.head}>
        <h2 id="move-title" className={t.when}>
          {look ? 'Did it come?' : `${buy ? 'Pay' : 'Send'}${first.dueBy ? ` by ${clock(first.dueBy)}` : ' now'}`}
        </h2>
        <Serial of={first.ref} />
      </div>
      <Sum value={look ? inr(first.inr) : buy ? inr(first.youOwe ?? first.inr) : toSendUsdt(first.youOwe ?? first.usdt)} />
      <p className={t.about}>
        <span>
          {look
            ? 'The buyer says it is sent. Look in your bank, then release the USDT.'
            : buy
              ? `${usdt(first.usdt)} is locked for you in escrow`
              : `To the escrow. The buyer then pays you ${inr(first.inr)}`}
        </span>
        {left !== null ? (
          <b className={t.left} role="timer" aria-label={`${formatCountdown(left)} left`}>
            {formatCountdown(left)} left
          </b>
        ) : null}
      </p>
      <div className={t.keys}>
        <Link className={w.key} data-tone="black" href={`/traders/orders/${first.ref}`}>
          {look ? 'Look and release' : buy ? 'Pay this order' : 'Open the order'}
        </Link>
        {more > 0 ? (
          <Link className={w.key} data-tone="paper" href="/traders/orders">
            All {more + 1}
          </Link>
        ) : null}
      </div>
    </section>
  );
}

function DemandSlip({ home }: { home: TraderHome }) {
  const demand = home.waiting.slice().sort((a, b) => b.count - a.count)[0];
  if (!demand) return null;
  const theyBuy = demand.side === 'SELL_USDT';
  return (
    <section className={t.slip} data-tone="urgent" aria-labelledby="move-title">
      <h2 id="move-title" className={t.when}>
        {demand.count === 1 ? 'Someone wants' : `${demand.count} people want`} to {theyBuy ? 'buy' : 'sell'}
      </h2>
      {demand.aboutUsdt ? <Sum value={usdt(demand.aboutUsdt)} /> : <p className={`${w.wide} ${t.sum}`}>USDT</p>}
      <p className={t.about}>
        <span>
          Nobody on INRP2P has a price for them. Put your {theyBuy ? 'selling' : 'buying'} price on, and the deal comes to you{home.available ? '.' : ' once your window is open.'}
        </span>
      </p>
      <div className={t.keys}>
        <Link className={w.key} data-tone="black" href="/traders/setup">
          Set my price
        </Link>
      </div>
    </section>
  );
}
