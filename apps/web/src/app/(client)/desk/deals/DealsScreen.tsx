'use client';

import Link from 'next/link';
import type { DeskDeal, DeskPeriod } from '@inrp2p/traders';
import { useCommand } from '../../../../components/useCommand.tsx';
import { dayMonth, monthName, monthOf } from '../../../../i18n/clock.ts';
import { revokeDeskDealLinkAction } from '../../../../server/actions/desks.ts';
import t from '../../_own/papers.module.css';
import { EmptyState } from '../../_workspace/EmptyState.tsx';
import { type RingState, StateRing } from '../../_workspace/StateRing.tsx';
import tag from '../../_workspace/workspace.module.css';
import { useServerClock } from '../../exchange/useServerClock.ts';
import { DealLine, DoneLine } from '../_ui/DealBook.tsx';
import { inr, rate, relative, sentence, usdt } from '../_ui/format.ts';
import shell from '../../shell.module.css';

interface LinkRow {
  readonly linkId: string;
  readonly ref: string;
  readonly direction: 'SELL_USDT' | 'BUY_USDT';
  readonly amount: string;
  readonly rate: string;
  readonly note: string | null;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly state: 'OPEN' | 'TAKEN' | 'DONE' | 'EXPIRED' | 'REVOKED';
  readonly clientName: string | null;
  readonly tradeRef: string | null;
}

const LINK_STATE: Record<LinkRow['state'], { label: string; tone: string; ring: RingState }> = {
  OPEN: { label: 'Waiting', tone: 'waiting', ring: 'wait' },
  TAKEN: { label: 'Taken', tone: 'turn', ring: 'turn' },
  DONE: { label: 'Became a deal', tone: 'done', ring: 'done' },
  EXPIRED: { label: 'Expired', tone: 'neutral', ring: 'off' },
  REVOKED: { label: 'Revoked', tone: 'neutral', ring: 'off' },
};

const TABS = [
  { key: 'open', label: 'Open', href: '/desk/deals' },
  { key: 'done', label: 'Finished', href: '/desk/deals?tab=done' },
  { key: 'links', label: 'Links you sent', href: '/desk/deals?tab=links' },
] as const;

const NONE = {
  open: { title: 'Nothing is open', body: 'A deal appears here the moment a client takes your price, from your page or a link you sent.' },
  done: { title: 'No finished deals yet', body: 'Every deal your clients finish with you stays here, with its rupees and INRP2P’s fee.' },
  links: { title: 'No links yet', body: 'A link carries one deal at your rate. Make one with New deal, and send it in the chat your client is already in.' },
} as const;

/** "1500.000000 USDT" / "100000.00 INR" as a person reads it. */
const linkAmount = (text: string) => {
  const [value = '0', unit] = text.split(' ');
  return unit === 'INR' ? inr(value) : usdt(value);
};

/** The desk's deals: open, finished month by month as a passbook prints them, and the links it sent. */
export function DealsScreen({
  tab,
  deals,
  periods,
  links,
  now: serverNow,
  canCommit,
}: {
  tab: 'open' | 'done' | 'links';
  deals: readonly DeskDeal[];
  periods: { today: DeskPeriod; week: DeskPeriod; month: DeskPeriod };
  links: readonly LinkRow[] | null;
  now: string;
  canCommit: boolean;
}) {
  const now = useServerClock(serverNow, tab === 'open' && deals.some((d) => d.dueBy !== null));
  const none = tab === 'links' ? !links?.length : deals.length === 0;
  return (
    <>
      <main className={shell.main}>
        <section className={`${shell.card} ${t.book}`} aria-label="Deals">
          <nav className={t.filters} aria-label="Which deals">
            {TABS.map((x) => (
              <Link key={x.key} href={x.href} {...(tab === x.key ? { 'aria-current': 'page' as const } : {})}>
                {x.label}
              </Link>
            ))}
          </nav>
          {none ? (
            <EmptyState title={NONE[tab].title} body={NONE[tab].body} />
          ) : tab === 'links' ? (
            <Links links={links!} now={now} canCommit={canCommit} />
          ) : tab === 'open' ? (
            <div className={t.part}>
              <ul>
                {deals.map((d) => (
                  <DealLine key={d.ref} deal={d} now={now} />
                ))}
              </ul>
            </div>
          ) : (
            <Finished deals={deals} year={monthOf(serverNow).slice(0, 4)} />
          )}
        </section>
      </main>
      <aside className={shell.aside} aria-label="Through your desk">
        <section className={`${shell.card} ${t.money}`}>
          <Pile label="Today" period={periods.today} />
          <Pile label="30 days" period={periods.month} fees />
        </section>
      </aside>
    </>
  );
}

function Pile({ label, period: p, fees = false }: { label: string; period: DeskPeriod; fees?: boolean }) {
  return (
    <div className={t.pile}>
      <span>{label}</span>
      <b className={t.figure}>{usdt(p.usdt)}</b>
      <small>
        {p.deals} {p.deals === 1 ? 'deal' : 'deals'}
        {fees ? `, ${usdt(p.fees)} to INRP2P` : ''}
      </small>
    </div>
  );
}

function Finished({ deals, year }: { deals: readonly DeskDeal[]; year: string }) {
  const at = (d: DeskDeal) => monthOf(d.completedAt ?? d.at);
  return [...new Set(deals.map(at))].map((m) => (
    <div key={m} className={t.part}>
      <h2>{monthName(m, 'en', year)}</h2>
      <ul>
        {deals.filter((d) => at(d) === m).map((d) => (
          <DoneLine key={d.ref} deal={d} />
        ))}
      </ul>
    </div>
  ));
}

function Links({ links, now, canCommit }: { links: readonly LinkRow[]; now: number; canCommit: boolean }) {
  const { run, busy, error } = useCommand();
  return (
    <div className={t.part}>
      <ul>
        {links.map((l) => {
          const s = LINK_STATE[l.state];
          const waits = l.state === 'OPEN' || l.state === 'TAKEN';
          return (
            <li key={l.linkId} className={t.line} data-done="">
              <time dateTime={l.createdAt}>{dayMonth(l.createdAt)}</time>
              <span className={t.what}>
                <b>{l.note ?? l.clientName ?? l.ref}</b>
                <small>
                  {l.direction === 'SELL_USDT' ? 'They sell' : 'They buy'} {linkAmount(l.amount)} at {rate(l.rate).replace('₹', '')}
                </small>
              </span>
              <span className={t.step}>
                {waits ? `Good for ${relative(Date.parse(l.expiresAt), now).replace('in ', '')} more` : l.note && l.clientName ? l.clientName : null}
                {canCommit && waits ? (
                  <button
                    type="button"
                    className={shell.textAction}
                    aria-label={`Revoke ${l.note ?? l.ref}`}
                    disabled={busy}
                    onClick={() => void run(`Revoke ${l.ref}`, (key) => revokeDeskDealLinkAction({ linkId: l.linkId, reason: 'revoked from the desk workspace' }, key))}
                  >
                    Revoke
                  </button>
                ) : null}
              </span>
              <span className={t.end}>
                <span className={tag.pill} data-tone={s.tone}>
                  <StateRing state={s.ring} className={tag.pillIcon} />
                  {s.label}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      {error ? (
        <p className={shell.error} role="alert">
          {sentence(error)}
        </p>
      ) : null}
    </div>
  );
}
