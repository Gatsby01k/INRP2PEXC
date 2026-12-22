'use client';

import Link from 'next/link';
import type { OrderSummary } from '@inrp2p/traders';
import { useWindow } from '../../../../components/window/words.tsx';
import w from '../../../../components/window/window.module.css';
import type { OrderWords } from '../../../../content/window/orders.ts';
import { clock } from '../../../../i18n/clock.ts';
import { say } from '../../../../i18n/lang.ts';
import b from '../../_window/board.module.css';
import { inr, usdt } from './format.ts';
import { nextStepText } from './steps.ts';

const ROWS = 5;
const waits = (o: OrderSummary) => o.stage === 'OFFER' || o.stage === 'YOUR_TURN';

/** The trader's other open orders beside the one on the slip, those that wait for the trader first: a trader works several at once. */
export function OtherOrders({ orders, current, words: x }: { orders: readonly OrderSummary[]; current: string; words: Pick<OrderWords, 'others' | 'step'> }) {
  const { lang } = useWindow();
  const others = orders.filter((o) => o.ref !== current).sort((one, two) => Number(waits(two)) - Number(waits(one)));
  if (others.length === 0) return null;
  return (
    <section className={b.slip} data-tilt="left" data-keep="" aria-labelledby="other-orders">
      <div className={w.head}>
        <h2 id="other-orders" className={b.slipTitle}>
          {x.others.title}
        </h2>
        <Link className={b.more} href="/traders/orders">
          {x.others.all}
        </Link>
      </div>
      <ul className={b.rows}>
        {others.slice(0, ROWS).map((o) => (
          <li key={o.ref}>
            <Link href={`/traders/orders/${o.ref}`} data-turn={waits(o) || undefined}>
              <time dateTime={o.dueBy ?? o.startedAt ?? o.offeredAt}>{clock(o.dueBy ?? o.startedAt ?? o.offeredAt, lang)}</time>
              <span>
                {say(x.others.kind[o.side === 'BUY_USDT' ? 'buy' : 'sell'], { usdt: usdt(o.usdt).replace(' USDT', '') })}
                <small>{nextStepText(o, x.step)}</small>
              </span>
              <b className={w.num}>{inr(o.inr)}</b>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
