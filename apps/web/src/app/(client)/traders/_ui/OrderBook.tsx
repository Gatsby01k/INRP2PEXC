'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { OrderSummary } from '@inrp2p/traders';
import { formatCountdown } from '@inrp2p/ui/format';
import type { OrderSteps } from '../../../../content/window/orders.ts';
import { Serial } from '../../../../components/window/Slip.tsx';
import { OrderPill } from './OrderPill.tsx';
import { inr, plainRate, usdt } from './format.ts';
import { nextStepText } from './steps.ts';
import shell from '../../shell.module.css';
import t from '../../_own/papers.module.css';

/** The book's three parts, in the order a trader reads them. */
const PARTS: readonly { key: string; title: string; stages: readonly string[] }[] = [
  { key: 'turn', title: 'Wait for you', stages: ['OFFER', 'YOUR_TURN'] },
  { key: 'wait', title: 'With the other side', stages: ['HELD', 'AWAITING_FUNDING'] },
  { key: 'check', title: 'Being checked', stages: ['CHECKING_YOURS', 'CHECKING_INRP2P', 'INRP2P_SENDING', 'REVIEW'] },
];

/** How many lines a part prints on the trader's home before it says how many more there are. */
const LINES = 5;

/** The orders in the book's parts; a stage no part names is being looked at by someone. */
function parted(orders: readonly OrderSummary[]) {
  const known = new Set(PARTS.flatMap((p) => p.stages));
  return PARTS.map((p) => ({ ...p, orders: orders.filter((o) => p.stages.includes(o.stage) || (p.key === 'check' && !known.has(o.stage))) })).filter((p) => p.orders.length > 0);
}

/** One order as a line of the book: its number, what it is, what happens next, and its time or its state. */
export function OrderLine({ order: o, now, steps }: { order: OrderSummary; now: number; steps: OrderSteps }) {
  const due = o.stage === 'YOUR_TURN' || o.stage === 'OFFER';
  const left = o.dueBy ? Math.max(0, Date.parse(o.dueBy) - now) : null;
  return (
    <li>
      <Link className={t.line} href={`/traders/orders/${o.ref}`} data-due={due || undefined}>
        <Serial of={o.ref} />
        <span className={t.what}>
          <b>
            {o.side === 'BUY_USDT' ? 'Buy' : 'Sell'} {usdt(o.usdt)}
          </b>
          <small>
            {inr(o.inr)} at {plainRate(o.rate)}
          </small>
        </span>
        <span className={t.step}>{nextStepText(o, steps)}</span>
        <span className={t.end}>
          {left !== null && (due || o.stage === 'AWAITING_FUNDING') ? (
            <span className={t.time} data-due={due || undefined} role="timer" aria-label={`${formatCountdown(left)} left`}>
              {due ? formatCountdown(left) : `${Math.max(1, Math.ceil(left / 60_000))} min`}
            </span>
          ) : (
            <OrderPill stage={o.stage} status={o.status} />
          )}
        </span>
      </Link>
    </li>
  );
}

/** Orders held or in progress as the pages of one book: what waits for the trader, for the other side, for a check. */
export function OrderBook({ orders, now, steps }: { orders: readonly OrderSummary[]; now: number; steps: OrderSteps }) {
  const [whole, setWhole] = useState<readonly string[]>([]);
  if (orders.length === 0) return null;
  return (
    <section className={`${shell.card} ${t.book}`} aria-labelledby="active-orders-title">
      <div className={shell.cardHead}>
        <h2 id="active-orders-title" className={shell.cardTitle}>
          Open orders
        </h2>
        <Link className={shell.textAction} href="/traders/orders">
          All orders
        </Link>
      </div>
      {parted(orders).map((p) => {
        const shown = whole.includes(p.key) ? p.orders : p.orders.slice(0, LINES);
        return (
          <div key={p.key} className={t.part} data-part={p.key}>
            <h3>
              {p.title} <span>{p.orders.length}</span>
            </h3>
            <ul>
              {shown.map((o) => (
                <OrderLine key={o.ref} order={o} now={now} steps={steps} />
              ))}
            </ul>
            {shown.length < p.orders.length ? (
              <button type="button" className={shell.textAction} onClick={() => setWhole((x) => [...x, p.key])}>
                {p.orders.length - shown.length} more
              </button>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}

/** The whole book, every line of every part: the page of its own. */
export function WholeBook({ orders, now, steps }: { orders: readonly OrderSummary[]; now: number; steps: OrderSteps }) {
  return (
    <section className={`${shell.card} ${t.book}`} aria-label="Open orders">
      {parted(orders).map((p) => (
        <div key={p.key} className={t.part} data-part={p.key}>
          <h2>
            {p.title} <span>{p.orders.length}</span>
          </h2>
          <ul>
            {p.orders.map((o) => (
              <OrderLine key={o.ref} order={o} now={now} steps={steps} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
