'use client';

import Link from 'next/link';
import type { TraderHome } from '@inrp2p/traders';
import w from '../../../../components/window/window.module.css';
import { useCommand } from '../../../../components/useCommand.tsx';
import { clock, dayMonth } from '../../../../i18n/clock.ts';
import { setAvailabilityAction } from '../../../../server/actions/traders.ts';
import { sentence, toSendUsdt, usdt } from './format.ts';
import { levelAsk, startTerms } from './levels.ts';
import { startProgress, startStates } from './standing.ts';
import { Way, type WayStep } from '../../_own/Way.tsx';
import shell from '../../shell.module.css';
import t from '../../_own/papers.module.css';

/**
 * The way to a first order, one step at a time and in the order it happens (ADR 0024, 0028): the application, the Security
 * Reserve from the trader's own wallet — which proves the wallet and is what gets it approved, so it is the move to make
 * the moment it has applied — its prices, and going online. Its own page is there to open beside them, at the `address` it
 * typed before it came in while that is still free (ADR 0052). Each step says what it needs and has the one action that
 * does it.
 */
export function StartChecklist({ home, address }: { home: TraderHome; address: string | null }) {
  const { run, busy, error, dialog } = useCommand();
  const p = startProgress(home);
  const review = home.review;
  const wallet = home.registered?.wallet ?? null;
  const goOnline = () => run('Go online', (key) => setAvailabilityAction({ available: true }, key));

  // The first step not done is the one to act on; the reserve can be sent while the application is still being read.
  const states = startStates(p);
  // Without a reserve step the list is three: application, prices, online.
  const shown = p.reserveDue ? states : [states[0], states[2], states[3]];
  const doneCount = shown.filter((s) => s === 'done').length;
  const start = startTerms(home);
  const limit = home.limits;

  const steps: WayStep[] = [
    {
      state: states[0],
      title: p.working ? 'Approved' : 'Application sent',
      text: (
        <>
          {p.working
            ? 'Your bank account and wallet are verified.'
            : review?.waitingOn === 'RULES'
              ? 'Being checked now, a minute. No deposit is needed: you are approved as soon as your details check out.'
              : review?.automatic && review.waitingOn === 'RESERVE'
                ? 'You are approved automatically the moment your reserve lands.'
                : review?.automatic
                  ? 'A person at INRP2P is checking one of your details. You are told here and in Notifications.'
                  : 'INRP2P reviews it and tells you here and in Notifications. Send your reserve meanwhile: you can open the minute you are approved.'}
          {!p.working && home.application ? ` Sent ${dayMonth(home.application.appliedAt)}, ${clock(home.application.appliedAt)}.` : null}
        </>
      ),
    },
    ...(p.reserveDue
      ? [
          {
            state: states[1],
            title: p.required ? `Security Reserve · ${usdt(p.required)}` : 'Security Reserve',
            text: p.reserveIn ? (
              'In, and yours: it is released when you stop and your orders are finished.'
            ) : (
              <>
                Send {p.toSend ? toSendUsdt(p.toSend) : 'it'} on TRON (TRC20) from your registered wallet{wallet ? ` ${wallet}` : ''}. That proves the wallet is yours, and it stays yours: it is not
                spent on deals.
              </>
            ),
            key: p.reserveIn ? null : (
              <Link className={w.key} data-tone="black" href="/traders/reserve">
                Send the reserve
              </Link>
            ),
          },
        ]
      : []),
    {
      state: states[2],
      title: 'Your prices',
      text: p.pricesSet ? 'Both sides set.' : 'A minute for both sides: follow the market by your own margin, and say how much you can take on.',
      key:
        states[2] === 'now' ? (
          <Link className={w.key} data-tone="black" href="/traders/setup">
            Set your prices
          </Link>
        ) : null,
    },
    {
      state: states[3],
      title: 'Go online',
      text: 'Your window opens, and orders come to you at your prices and within your limits.',
      key:
        states[3] === 'now' && home.canAct ? (
          <button type="button" className={w.key} data-tone="black" onClick={() => void goOnline()} disabled={busy} aria-busy={busy || undefined}>
            Go online
          </button>
        ) : null,
    },
  ];

  return (
    <section className={shell.card} aria-labelledby="start-title">
      <div className={shell.cardHead}>
        <h2 id="start-title" className={shell.cardTitle}>
          {p.working ? 'Start taking orders' : 'Your way to the first order'}
        </h2>
        <span className={shell.muted}>
          {doneCount} of {shown.length} done
        </span>
      </div>
      <Way steps={steps} />
      {/* ADR 0040: what a deal may be now, what completed deals make it, and the reserve as the way to more at once. */}
      {!p.reserveDue && (limit || start.startDeal) ? (
        <p className={t.under}>
          {limit ? `One deal up to ${usdt(limit.maxDeal)} now` : `Your first deals go up to ${usdt(start.startDeal!)} each`}
          {limit?.next && (limit.next.deals > 0 || limit.next.days > 0)
            ? `; more after ${levelAsk(limit.next.deals, limit.next.days)}. `
            : !limit && start.next
              ? `; ${usdt(start.next.deal)} after ${levelAsk(start.next.deals, start.next.days)}. `
              : '. '}
          {p.working ? (
            <>
              Larger deals now: <Link href="/traders/reserve">add a reserve</Link>
            </>
          ) : (
            'No deposit to start.'
          )}
        </p>
      ) : null}
      {address ? (
        <p className={t.under}>
          Your own page at <strong>{address}</strong> is still free. {p.working ? <Link href="/desk">Open it</Link> : 'You open it as soon as you are approved.'}
        </p>
      ) : p.working ? (
        <p className={t.under}>
          {home.desk ? 'Your own page is open: ' : 'Your own page, prices and clients, beside INRP2P’s orders: '}
          <Link href="/desk">{home.desk ? 'Your desk' : 'Open your page'}</Link>
        </p>
      ) : null}
      {error ? (
        <p className={shell.error} role="alert">
          {sentence(error)}
        </p>
      ) : null}
      {dialog}
    </section>
  );
}
