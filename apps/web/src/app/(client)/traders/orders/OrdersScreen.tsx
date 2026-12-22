'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { OrderSummary } from '@inrp2p/traders';
import w from '../../../../components/window/window.module.css';
import type { OrderSteps } from '../../../../content/window/orders.ts';
import { dayMonth, monthName, monthOf } from '../../../../i18n/clock.ts';
import { useAssistantState } from '../../_assistant/state.ts';
import { traderOrdersAssistant } from '../../_assistant/traders.ts';
import { useServerClock } from '../../exchange/useServerClock.ts';
import { EmptyState } from '../../_workspace/EmptyState.tsx';
import { WholeBook } from '../_ui/OrderBook.tsx';
import { OrderPill } from '../_ui/OrderPill.tsx';
import { inr, plainRate, usdt } from '../_ui/format.ts';
import shell from '../../shell.module.css';
import t from '../../_own/papers.module.css';

/**
 * The trader's order book on a page of its own: the open ones by whom they wait for, with their time, and the finished
 * ones as a passbook prints them, month by month. A line opens its order.
 */
export function OrdersScreen({ rows, open, counts, tab, serverNow, steps }: { rows: readonly OrderSummary[]; open: readonly OrderSummary[]; counts: { active: number; completed: number }; tab: 'active' | 'completed'; serverNow: string; steps: OrderSteps }) {
  const router = useRouter();
  const now = useServerClock(serverNow, tab === 'active' && rows.some((o) => o.dueBy !== null));
  useAssistantState(traderOrdersAssistant(open, counts));
  useEffect(() => {
    if (tab !== 'active') return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [tab, router]);

  return (
    <main className={shell.main}>
      {rows.length === 0 ? (
        <section className={shell.card} aria-label="Orders">
          <EmptyState
            title={tab === 'active' ? 'No open orders' : 'Nothing finished yet'}
            body={tab === 'active' ? 'A request that fits your prices lands here, and Bhai writes to you at once.' : 'Every order you finish stays here, with its rate and its rupees.'}
            action={
              <Link className={w.key} data-tone="black" data-size="md" href="/traders">
                Your window
              </Link>
            }
          />
        </section>
      ) : tab === 'active' ? (
        <WholeBook orders={rows} now={now} steps={steps} />
      ) : (
        <Finished rows={rows} year={monthOf(serverNow).slice(0, 4)} />
      )}
    </main>
  );
}

/** When an order's part in the trader's day ended: its completion, or the moment it came to nothing. */
const endOf = (o: OrderSummary) => o.completedAt ?? o.startedAt ?? o.offeredAt;

function Finished({ rows, year }: { rows: readonly OrderSummary[]; year: string }) {
  const months = [...new Set(rows.map((o) => monthOf(endOf(o))))];
  return (
    <section className={`${shell.card} ${t.book}`} aria-label="Finished orders">
      {months.map((m) => (
        <div key={m} className={t.part}>
          <h2>{monthName(m, 'en', year)}</h2>
          <ul>
            {rows.filter((o) => monthOf(endOf(o)) === m).map((o) => (
              <li key={o.ref}>
                <Link className={t.line} data-done="" href={`/traders/orders/${o.ref}`}>
                  <time dateTime={endOf(o)}>{dayMonth(endOf(o))}</time>
                  <span className={t.what}>
                    <b>
                      {o.status === 'COMPLETED' ? (o.side === 'BUY_USDT' ? 'Bought' : 'Sold') : o.side === 'BUY_USDT' ? 'Buy' : 'Sell'} {usdt(o.usdt)}
                    </b>
                    <small>
                      at {plainRate(o.rate)}, {o.ref}
                    </small>
                  </span>
                  <span className={t.step}>{o.status === 'COMPLETED' ? null : o.closeNote}</span>
                  <span className={t.end}>{o.status === 'COMPLETED' ? <b className={t.sumEnd}>{inr(o.inr)}</b> : <OrderPill stage={o.stage} status={o.status} />}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
