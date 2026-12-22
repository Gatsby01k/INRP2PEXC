'use client';

import Link from 'next/link';
import { Money } from '@inrp2p/kernel';
import type { ClientDeskDeal } from '@inrp2p/quotes';
import { formatInr } from '@inrp2p/ui/format';
import w from '../../../../components/window/window.module.css';
import { dealName } from '../../../../content/window/deal-name.ts';
import { dayMonth } from '../../../../i18n/clock.ts';
import b from '../../_window/board.module.css';
import { useWindow } from '../../../../components/window/words.tsx';

/** What this client and this trader have done together, as the passbook prints it. */
export function DealsHere({ title, deals }: { title: string; deals: readonly ClientDeskDeal[] }) {
  const { lang, frame } = useWindow();
  return (
    <section className={b.slip} data-tilt="left" aria-labelledby="deals-here">
      <h2 id="deals-here" className={b.slipTitle}>
        {title}
      </h2>
      <ul className={b.rows}>
        {deals.map((d) => {
          const state = d.state === 'COMPLETED' ? null : d.state === 'CANCELLED' ? frame.cancelled : d.state === 'REFUNDED' ? frame.returned : frame.open;
          return (
            <li key={d.tradeRef}>
              <Link href={`/trades/${d.tradeRef}`}>
                <time dateTime={d.openedAt}>{dayMonth(d.openedAt, lang)}</time>
                <span>
                  {dealName(frame, { direction: d.direction, status: d.state, usdt: d.usdt })}
                  {state ? <small>{state}</small> : null}
                </span>
                <b className={w.num}>{formatInr(Money.parse(d.inr, 'INR'))}</b>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
