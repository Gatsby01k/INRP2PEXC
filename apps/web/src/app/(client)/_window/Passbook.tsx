'use client';

import Link from 'next/link';
import { Money } from '@inrp2p/kernel';
import type { HistoryRow } from '@inrp2p/portal';
import { formatInr, formatUsdtHeadline } from '@inrp2p/ui/format';
import { Stamp } from '../../../components/window/Stamp.tsx';
import w from '../../../components/window/window.module.css';
import { dayMonth } from '../../../i18n/clock.ts';
import { say } from '../../../i18n/lang.ts';
import { isOpenTrade } from '../_assistant/model.ts';
import { useWindow } from './words.tsx';
import b from './board.module.css';

const ROWS = 4;

/** The day a stamp carries, in the letters every language's stamp has: `20 DEC 2026`. */
export const stampDay = (at: string): string => `${dayMonth(at).toUpperCase()} ${new Date(Date.parse(at) + 19_800_000).getUTCFullYear()}`;

/** The latest deals as a passbook's lines, the ones that wait on this person first; a finished one leaves its stamp. */
export function Passbook({ rows, current }: { rows: readonly HistoryRow[]; current?: string }) {
  const { lang, frame } = useWindow();
  const yours = (t: HistoryRow) => t.status === 'AWAITING_FIRST_LEG' && !t.onHold;
  const shown = rows.filter((t) => t.ref !== current).sort((a, c) => Number(yours(c)) - Number(yours(a))).slice(0, ROWS);
  if (shown.length === 0) return null;
  const last = shown.find((t) => t.status === 'COMPLETED');
  return (
    <section className={b.slip} data-tilt="left" aria-labelledby="passbook-title">
      <div className={w.head}>
        <h2 id="passbook-title" className={b.slipTitle}>
          {frame.passbook}
        </h2>
        <Link className={b.more} href="/history">
          {frame.allDeals}
        </Link>
      </div>
      <ul className={b.rows}>
        {shown.map((t) => {
          const state = yours(t) ? frame.yourMove : t.onHold && isOpenTrade(t.status) ? frame.held : isOpenTrade(t.status) ? frame.open : t.status === 'CANCELLED' ? frame.cancelled : t.status === 'REFUNDED' ? frame.returned : null;
          return (
            <li key={t.ref}>
              <Link href={t.peerDeal ? `/deals/${t.ref}` : `/trades/${t.ref}`} data-turn={yours(t) || undefined}>
                <time dateTime={t.openedAt}>{dayMonth(t.openedAt, lang)}</time>
                <span>
                  {say(t.direction === 'SELL_USDT' ? frame.sold : frame.bought, { amount: formatUsdtHeadline(Money.parse(t.base, 'USDT'), { unit: false }) })}
                  {state ? <small>{state}</small> : null}
                </span>
                <b className={w.num}>{formatInr(Money.parse(t.inr, 'INR'))}</b>
              </Link>
            </li>
          );
        })}
      </ul>
      {last ? <Stamp word={frame.paid} date={stampDay(last.closedAt ?? last.openedAt)} className={b.stamp} /> : null}
    </section>
  );
}
