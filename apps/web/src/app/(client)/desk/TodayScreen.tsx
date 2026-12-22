'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { DeskPriceView, DeskToday } from '@inrp2p/traders';
import type { TelegramLinkView, TelegramView } from '@inrp2p/clients';
import { visorTime } from '../../../components/window/Window.tsx';
import w from '../../../components/window/window.module.css';
import { useCommand } from '../../../components/useCommand.tsx';
import { setDeskStatusAction } from '../../../server/actions/desks.ts';
import { OwnFront } from '../_own/OwnFront.tsx';
import { type BoardPrice, PriceBoard } from '../_own/PriceBoard.tsx';
import { Way } from '../_own/Way.tsx';
import f from '../_own/front.module.css';
import t from '../_own/papers.module.css';
import { TelegramCard } from '../_workspace/TelegramCard.tsx';
import { TelegramConnect } from '../_workspace/TelegramConnect.tsx';
import { InfoIcon } from '../_workspace/icons.tsx';
import { useServerClock } from '../exchange/useServerClock.ts';
import { DealLine, WaitingSlip } from './_ui/DealBook.tsx';
import { DeskNotice } from './_ui/DeskNotice.tsx';
import { DeskStatus } from './_ui/DeskStatus.tsx';
import { DeskTabs } from './_ui/DeskTabs.tsx';
import { NewDealSheet } from './_ui/NewDealSheet.tsx';
import { PageCard } from './_ui/PageCard.tsx';
import { inr, percent, rate, relative, sentence, usdt, usdtShort } from './_ui/format.ts';
import shell from '../shell.module.css';

/** Deals move on the client's side and the chain's: the screen looks again while it is being looked at. */
const LIVE_POLL_MS = 8_000;

type Readiness = DeskToday['readiness'];
type Check = { key: keyof Readiness; title: string; detail: string; href: string; fix: string };
/** ADR 0022: on GasFree each deal pays its own network in USDT — there is nothing to deposit. */
const GASFREE_CHECK: Check = {
  key: 'network', title: 'Network', detail: 'Each deal pays its own network in USDT, through GasFree. No TRX, nothing to deposit.', href: '/traders/network', fix: 'See how',
};
const CHECKS: readonly Check[] = [
  { key: 'approved', title: 'Approved as a trader', detail: 'INRP2P reviews your application once.', href: '/traders', fix: 'Traders' },
  { key: 'reserve', title: 'Security Reserve funded', detail: 'USDT from your registered wallet stands behind every deal.', href: '/traders/reserve', fix: 'Top up' },
  { key: 'destinations', title: 'Bank account and wallet verified', detail: 'Where your rupees and USDT come from and go to.', href: '/traders/settlement', fix: 'Check' },
  { key: 'liquidity', title: 'Money to fill deals', detail: 'Rupees to buy USDT, USDT to sell: set on Traders.', href: '/traders', fix: 'Set how much' },
  { key: 'network', title: 'TRX for the network', detail: 'Your network deposit pays each deal’s transfers.', href: '/traders/network', fix: 'Add TRX' },
  { key: 'prices', title: 'Your two prices', detail: 'What you pay for USDT and what you ask for it.', href: '/desk/prices', fix: 'Set prices' },
  { key: 'live', title: 'Open to clients', detail: 'Your page takes deals and your links work.', href: '/desk/settings', fix: 'Go live' },
];

const PERIODS = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: '7 days' },
  { key: 'month', label: '30 days' },
] as const;

/** One of the desk's prices as its board shows it: the rate, the size of a deal at it, and how long an own price stands. */
function onBoard(price: DeskPriceView | null, label: string, now: number): BoardPrice {
  if (!price) return { label, figure: null, none: 'No price yet' };
  const size = `${usdt(price.min, false)} – ${usdt(price.max)}`;
  return {
    label,
    figure: price.rate ? rate(price.rate).replace('₹', '') : null,
    none: 'Waiting for the market',
    note: !price.offered ? (
      'switched off'
    ) : price.validUntil ? (
      <>
        {size}
        <br />
        {relative(Date.parse(price.validUntil), now).replace('in ', '')} left
      </>
    ) : (
      size
    ),
    off: !price.offered,
  };
}

/**
 * The desk's "Today", in the order a desk works: its own window with its two prices, open or shut (DECISIONS D-47); under
 * the counter, what waits on it, and what else is open; beside them what it can fill, how it has been doing, and its page
 * to give out. Everything comes from the desk projection, read again every few seconds.
 */
export function TodayScreen({
  today,
  host,
  canAdmin,
  canCommit,
  telegram,
}: {
  today: DeskToday;
  host: string;
  canAdmin: boolean;
  canCommit: boolean;
  telegram: { mode: 'LOGIN'; view: TelegramView } | { mode: 'ALERTS'; view: TelegramLinkView; botConfigured: boolean };
}) {
  const router = useRouter();
  const { desk, readiness, prices, yourMove, open } = today;
  const now = useServerClock(today.now, [...yourMove, ...open].some((d) => d.dueBy !== null));

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, LIVE_POLL_MS);
    return () => window.clearInterval(timer);
  }, [router]);

  const checks = today.network.mode === 'GASFREE' ? CHECKS.map((c) => (c.key === 'network' ? GASFREE_CHECK : c)) : CHECKS;
  const done = checks.filter((c) => readiness[c.key]).length;
  const next = checks.find((c) => !readiness[c.key]);
  const dealing = done === checks.length;
  // A suspended desk is told why on its own paper; its own steps do not bring it back, so the checklist (and its “Go live”) waits.
  const suspended = desk.status === 'SUSPENDED';
  // Paused with nothing else missing: it has been open before, and one key opens it again.
  const paused = desk.status === 'PAUSED' && checks.every((c) => c.key === 'live' || readiness[c.key]);
  const waiting = yourMove.length;
  const due = yourMove[0]?.dueBy ? Date.parse(yourMove[0].dueBy) - now : null;

  // What the wall says: what waits on the desk, else the next step to dealing, else that it is open.
  const [says, sub] = suspended
    ? ['Your desk is suspended', 'Deals already started carry on.']
    : waiting > 0
      ? [waiting === 1 ? 'One deal waits for you' : `${waiting} deals wait for you`, open.length > 0 ? `${open.length} more ${open.length === 1 ? 'is' : 'are'} with your clients.` : 'Nothing else is open.']
      : dealing
        ? desk.pageHiddenReason !== null
          ? ['Your page is hidden', 'Clients can still deal with you by your links.']
          : ['Your page is open', open.length > 0 ? `${open.length} ${open.length === 1 ? 'deal is' : 'deals are'} with your clients.` : 'Whoever opens it gets your price at once.']
        : desk.status === 'PAUSED'
          ? ['Your page is paused', 'Clients see it, and cannot deal until you resume.']
          : ['Not open to clients yet', `${done} of ${checks.length} steps are done.`];

  return (
    <>
      <OwnFront
        title={desk.displayName}
        name={desk.displayName}
        deskNo={desk.no}
        shut={!dealing}
        words={due !== null && due > 0 ? visorTime(due) : null}
        says={says}
        sub={sub}
        told={waiting > 0}
        tag={desk.status === 'LIVE' && !dealing ? null : <DeskStatus status={desk.status} />}
        cta={paused && canAdmin ? <Resume version={desk.version} /> : null}
        keys={<NewDealSheet deskName={desk.displayName} feeBps={today.feeBps} networkFee={today.networkFee} prices={prices} status={desk.status} canCommit={canCommit} />}
        board={
          <PriceBoard label="Your board" prices={[onBoard(prices.SELL_USDT, 'You buy at', now), onBoard(prices.BUY_USDT, 'You sell at', now)]}>
            {canCommit ? (
              <Link className={w.key} data-tone="paper" data-size="sm" href="/desk/prices">
                Edit prices
              </Link>
            ) : null}
          </PriceBoard>
        }
        rail={<DeskTabs waiting={waiting} />}
      />
      <main className={shell.main}>
        <DeskNotice desk={desk} />
        <WaitingSlip deals={yourMove} now={now} />
        {!dealing && !suspended && !paused ? (
          <section className={shell.card} aria-labelledby="ready-title">
            <div className={shell.cardHead}>
              <h2 id="ready-title" className={shell.cardTitle}>
                {desk.status === 'LIVE' ? 'Clients cannot get a price right now' : done === checks.length - 1 ? 'Ready to open' : 'Before your desk opens'}
              </h2>
              <span className={shell.muted}>
                {done} of {checks.length} done
              </span>
            </div>
            <Way
              steps={checks.map((c) => {
                const state = readiness[c.key] ? 'done' : c === next ? 'now' : 'next';
                const canFix = state !== 'done' && (c.key === 'live' ? canAdmin : c.key === 'prices' ? canCommit : true);
                return {
                  state,
                  title: c.title,
                  text: state === 'done' ? null : c.detail,
                  key: !canFix ? null : (
                    <Link className={state === 'now' ? w.key : shell.textAction} {...(state === 'now' ? { 'data-tone': 'black' } : {})} href={c.href}>
                      {c.fix}
                    </Link>
                  ),
                };
              })}
            />
          </section>
        ) : null}
        <section className={`${shell.card} ${t.book}`} aria-labelledby="open-title">
          <div className={shell.cardHead}>
            <h2 id="open-title" className={shell.cardTitle}>
              Open deals
            </h2>
            <Link className={shell.textAction} href="/desk/deals">
              All deals
            </Link>
          </div>
          {open.length > 0 ? (
            <div className={t.part}>
              <ul>
                {open.map((d) => (
                  <DealLine key={d.ref} deal={d} now={now} />
                ))}
              </ul>
            </div>
          ) : (
            <p className={`${t.under} ${t.quiet}`}>
              {desk.status === 'LIVE' ? 'Nothing else is open. Send a client a deal, or share your page.' : desk.status === 'DRAFT' ? 'Deals appear here once your desk is live.' : 'No deal is open.'}
            </p>
          )}
          {today.openLinks > 0 ? (
            <p className={t.under}>
              {today.openLinks === 1 ? 'One link waits' : `${today.openLinks} links wait`} to be taken. <Link href="/desk/deals?tab=links">{today.openLinks === 1 ? 'See it' : 'See them'}</Link>
            </p>
          ) : null}
        </section>
      </main>
      <aside className={shell.aside} aria-label="Your desk’s money">
        <Turnover today={today} />
        <Fill today={today} />
        <PageCard host={host} desk={desk} prices={prices} />
        {telegram.mode === 'LOGIN' ? (
          <TelegramCard view={telegram.view} returnTo="/desk" title="Deal alerts in Telegram" />
        ) : (
          <TelegramConnect view={telegram.view} botConfigured={telegram.botConfigured} title="Deal alerts in Telegram" />
        )}
      </aside>
    </>
  );
}

/** Clients can deal again, from where the desk sees that they cannot. */
function Resume({ version }: { version: number }) {
  const { run, busy, error, dialog } = useCommand();
  return (
    <>
      <button type="button" className={w.key} data-tone="black" disabled={busy} aria-busy={busy || undefined} onClick={() => void run('Resume', (key) => setDeskStatusAction({ expectedVersion: version, status: 'LIVE' }, key))}>
        Resume deals
      </button>
      {error ? (
        <p className={f.error} role="alert">
          {sentence(error)}
        </p>
      ) : null}
      {dialog}
    </>
  );
}

/** How the desk has been doing: what went through it, large, then its deals and what INRP2P took. */
function Turnover({ today }: { today: DeskToday }) {
  const [period, setPeriod] = useState<(typeof PERIODS)[number]['key']>('today');
  const p = today.periods[period];
  return (
    <section className={shell.card} aria-labelledby="numbers-title">
      <h2 id="numbers-title" className={shell.cardTitle}>
        Turnover
      </h2>
      <div className={t.filters} role="group" aria-label="Period">
        {PERIODS.map((x) => (
          <button key={x.key} type="button" aria-pressed={period === x.key} onClick={() => setPeriod(x.key)}>
            {x.label}
          </button>
        ))}
      </div>
      <div className={t.pile}>
        <span>Volume</span>
        <b className={t.figure}>{usdt(p.usdt)}</b>
      </div>
      <dl className={w.fields}>
        <div className={w.field}>
          <dt>Deals completed</dt>
          <dd className={w.num}>{p.deals}</dd>
        </div>
        <div className={w.field}>
          <dt>INRP2P fees</dt>
          <dd className={w.num}>
            {usdt(p.fees)}
            <small>{percent(today.feeBps)} of each deal</small>
          </dd>
        </div>
        <div className={w.field}>
          <dt>Clients</dt>
          <dd className={w.num}>
            {today.clients.total}
            {today.clients.newThisWeek > 0 ? <small>{today.clients.newThisWeek} new this week</small> : null}
          </dd>
        </div>
      </dl>
    </section>
  );
}

/** What the desk can fill now: its rupees, its USDT, and how large one deal may be. */
function Fill({ today }: { today: DeskToday }) {
  const { capacity, reserveLimits, network } = today;
  return (
    <section className={shell.card} aria-labelledby="fill-title">
      <div className={shell.cardHead}>
        <h2 id="fill-title" className={shell.cardTitle}>
          You can fill now
        </h2>
        <Link className={shell.textAction} href="/traders">
          Change
        </Link>
      </div>
      <dl className={w.fields}>
        <div className={w.field}>
          <dt>Rupees to buy USDT</dt>
          <dd className={w.num}>{capacity.SELL_USDT ? inr(capacity.SELL_USDT.available) : 'Not offered'}</dd>
        </div>
        <div className={w.field}>
          <dt>USDT to sell</dt>
          <dd className={w.num}>{capacity.BUY_USDT ? usdtShort(capacity.BUY_USDT.available) : 'Not offered'}</dd>
        </div>
        {reserveLimits ? (
          <div className={w.field}>
            <dt>Largest deal now</dt>
            <dd className={w.num}>{usdtShort(reserveLimits.largestDeal)}</dd>
          </div>
        ) : null}
        <div className={w.field}>
          <dt>{network.mode === 'GASFREE' ? 'Network' : 'Network deposit'}</dt>
          <dd className={w.num}>
            {network.mode === 'GASFREE'
              ? today.networkFee
                ? `${usdtShort(today.networkFee)} in each deal`
                : 'In each deal, in USDT'
              : network.dealsCovered === null
                ? 'Not known yet'
                : network.dealsCovered === 1
                  ? 'For 1 more deal'
                  : `For ${network.dealsCovered} more deals`}
          </dd>
        </div>
      </dl>
      {network.short ? (
        <p className={shell.info} data-tone="warning">
          <InfoIcon className={shell.infoIcon} />
          <span>
            Not enough TRX for the next deal’s transfers.{' '}
            <Link className={shell.textAction} href="/traders/network">
              Add TRX
            </Link>
          </span>
        </p>
      ) : null}
    </section>
  );
}
