'use client';

import Link from 'next/link';
import { Money } from '@inrp2p/kernel';
import type { HistoryCounts, HistoryMonth, HistoryRow } from '@inrp2p/portal';
import { formatInr, formatUsdtHeadline } from '@inrp2p/ui/format';
import { Serial, Slip } from '../../../components/window/Slip.tsx';
import { Stamp } from '../../../components/window/Stamp.tsx';
import { Window } from '../../../components/window/Window.tsx';
import w from '../../../components/window/window.module.css';
import { dealName } from '../../../content/window/deal-name.ts';
import type { PassbookWords } from '../../../content/window/passbook.ts';
import { dayMonth, monthName, monthOf } from '../../../i18n/clock.ts';
import { say } from '../../../i18n/lang.ts';
import { useAssistantState } from '../_assistant/state.ts';
import { historyAssistant, isOpenTrade } from '../_assistant/model.ts';
import { BhaiSlip } from '../_window/BhaiSlip.tsx';
import { Board } from '../_window/Board.tsx';
import { Rupees, Tether } from '../_window/Figure.tsx';
import { useWindow } from '../../../components/window/words.tsx';
import p from './passbook.module.css';

const FILTERS = [
  { key: 'all', href: '/history', word: 'all' },
  { key: 'open', href: '/history?filter=open', word: 'running' },
  { key: 'completed', href: '/history?filter=completed', word: 'finished' },
] as const;

const plain = (amount: string) => formatInr(Money.parse(amount, 'INR')).replace('₹', '');
const tether = (amount: string) => formatUsdtHeadline(Money.parse(amount, 'USDT'), { unit: false });
/**
 * The passbook under the window: what came to the bank this month, large, and then every deal on its own line, as a
 * bank's passbook is printed. A deal still running says what it waits for; a finished one opens its receipt.
 */
export function PassbookScreen({ rows, open, yours, counts, months, filter, month, words: x }: { rows: readonly HistoryRow[]; open: readonly HistoryRow[]; /** The deals that wait on this person now, as each deal says it. */ yours: readonly string[]; counts: HistoryCounts; months: readonly HistoryMonth[]; filter: 'all' | 'open' | 'completed'; month: string; words: PassbookWords }) {
  const { lang, frame, inKit } = useWindow();
  useAssistantState(historyAssistant(open, counts, yours));

  const latest = months[0];
  const year = month.slice(0, 4);
  const waiting = yours.length;
  const held = open.find((r) => r.onHold);
  const says = waiting > 1 ? x.says.yours : waiting === 1 ? x.says.yoursOne : held ? x.says.held : open.length > 0 ? x.says.running : x.says.quiet;
  const told = { count: waiting || open.length, ref: held?.ref ?? '' };
  const groups = byMonth(rows);

  return (
    <Board
      picture={<Window face={counts.all === 0 ? 'smile' : 'down'} inKit={inKit} />}
      left={months.length > 0 ? <Months months={months} year={year} words={x} /> : null}
      right={counts.all > 0 ? <BhaiSlip says={{ led: say(says[0], told), line: say(says[1], told) }} /> : null}
    >
      <Slip>
        <div className={w.head}>
          <p className={w.title} aria-hidden="true">
            {x.title}
          </p>
          {counts.completed > 0 ? (
            <a className={p.file} href="/api/passbook" download="INRP2P-passbook.csv">
              {x.file}
            </a>
          ) : null}
        </div>
        {latest ? <Came month={latest} year={year} words={x} /> : null}

        {counts.all === 0 ? (
          <div className={p.empty}>
            <p>
              <b>{x.empty.title}</b>
              {x.empty.body}
            </p>
            <Link className={w.key} href="/exchange">
              {x.empty.key}
            </Link>
          </div>
        ) : (
          <>
            <nav className={p.filters} aria-label={x.show}>
              {FILTERS.map((f) => (
                <Link key={f.key} href={f.href} {...(filter === f.key ? { 'aria-current': 'page' as const } : {})}>
                  {x[f.word]} <span className={w.num}>{f.key === 'all' ? counts.all : counts[f.key]}</span>
                </Link>
              ))}
            </nav>
            {rows.length === 0 ? (
              <p className={p.none}>
                {filter === 'open' ? x.noneRunning : x.noneFinished}{' '}
                <Link href="/history" className={w.text}>
                  {x.showAll}
                </Link>
              </p>
            ) : (
              groups.map(([key, deals]) => (
                <section key={key} className={p.month} aria-label={monthName(key, lang, year)}>
                  {groups.length > 1 || key !== month ? <h2>{monthName(key, lang, year)}</h2> : null}
                  <ul>
                    {deals.map((r) => (
                      <Row key={r.ref} deal={r} yours={yours.includes(r.ref)} words={x} />
                    ))}
                  </ul>
                </section>
              ))
            )}
            <p className={p.foot} data-stamped={latest ? '' : undefined}>
              {x.foot}
              {filter !== 'open' && counts[filter === 'completed' ? 'completed' : 'all'] > rows.length ? ` ${x.more}` : ''}
            </p>
            {latest ? <Stamp word={frame.paid} date={`${monthName(latest.month).slice(0, 3).toUpperCase()} ${latest.month.slice(0, 4)}`} /> : null}
          </>
        )}
      </Slip>
    </Board>
  );
}

/** What came in the last month anything did: rupees for one who sells, USDT for one who only bought. */
function Came({ month, year, words: x }: { month: HistoryMonth; year: string; words: PassbookWords }) {
  const { lang } = useWindow();
  const sold = month.sold > 0;
  const count = sold ? month.sold : month.bought;
  const line = sold ? (count === 1 ? x.toBankOne : x.toBank) : count === 1 ? x.toWalletOne : x.toWallet;
  return (
    <>
      {sold ? <Rupees value={plain(month.inr)} /> : <Tether value={tether(month.usdt)} />}
      <p className={`${w.words} ${p.came}`}>{say(line, { month: monthName(month.month, lang, year), count })}</p>
    </>
  );
}

function Row({ deal: r, yours, words: x }: { deal: HistoryRow; yours: boolean; words: PassbookWords }) {
  const { lang, frame } = useWindow();
  const running = isOpenTrade(r.status);
  const state = yours ? frame.yourMove : r.onHold && running ? frame.held : running ? frame.open : r.status === 'CANCELLED' ? frame.cancelled : r.status === 'REFUNDED' ? frame.returned : null;
  return (
    <li className={p.row} data-state={yours ? 'yours' : running ? 'running' : r.status === 'COMPLETED' ? 'done' : 'off'}>
      <time dateTime={r.openedAt}>{dayMonth(r.openedAt, lang)}</time>
      <div>
        <Link href={r.peerDeal ? `/deals/${r.ref}` : `/trades/${r.ref}`}>{dealName(frame, { direction: r.direction, status: r.status, usdt: r.base })}</Link>
        <span className={p.under}>
          <Serial of={r.ref} />
          {state ? <span className={p.state}>{state}</span> : null}
          {r.receipt ? (
            <a className={p.receipt} href={`/api/receipts/${encodeURIComponent(r.ref)}`} target="_blank" rel="noreferrer" aria-label={say(x.receiptOf, { ref: r.ref })}>
              {x.receipt}
            </a>
          ) : null}
        </span>
      </div>
      <b className={w.num}>₹{plain(r.inr)}</b>
    </li>
  );
}

/** Beside the slip on a computer, and under it on a phone: each month in one line. */
function Months({ months, year, words: x }: { months: readonly HistoryMonth[]; year: string; words: PassbookWords }) {
  const { lang } = useWindow();
  return (
    <section className={p.months} aria-labelledby="months-title">
      <h2 id="months-title">{x.months}</h2>
      <dl>
        {months.slice(0, 6).map((m) => (
          <div key={m.month}>
            <dt>
              {monthName(m.month, lang, year)}
              <small>{m.sold + m.bought === 1 ? x.slipsOne : say(x.slips, { count: m.sold + m.bought })}</small>
            </dt>
            <dd className={w.num}>
              {m.sold > 0 ? <b>+₹{plain(m.inr)}</b> : null}
              {m.bought > 0 ? <span>+{tether(m.usdt)} USDT</span> : null}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** The lines as the passbook turns its pages: by the month in India each deal was opened in. */
function byMonth(rows: readonly HistoryRow[]): readonly (readonly [string, readonly HistoryRow[]])[] {
  const out = new Map<string, HistoryRow[]>();
  for (const r of rows) {
    const key = monthOf(r.openedAt);
    const at = out.get(key);
    if (at) at.push(r);
    else out.set(key, [r]);
  }
  return [...out];
}
