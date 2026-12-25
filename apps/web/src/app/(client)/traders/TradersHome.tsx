'use client';

import { type ReactNode, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { TraderHome, TraderNetworkView } from '@inrp2p/traders';
import type { OrderWords } from '../../../content/window/orders.ts';
import { useAssistantState } from '../_assistant/state.ts';
import { traderHomeAssistant } from '../_assistant/traders.ts';
import { useServerClock } from '../exchange/useServerClock.ts';
import { ApplicationStatus } from './_ui/ApplicationStatus.tsx';
import { DueSlip } from './_ui/DueSlip.tsx';
import { Issue } from './_ui/Issue.tsx';
import { NetworkCard } from './_ui/NetworkCard.tsx';
import { OfferCard } from './_ui/OfferCard.tsx';
import { Onboarding } from './_ui/Onboarding.tsx';
import { OrderBook } from './_ui/OrderBook.tsx';
import { ChangeSlip, Limit, Money, PaidAt } from './_ui/Papers.tsx';
import { PriceAskCard } from './_ui/PriceAskCard.tsx';
import { PricesCard } from './_ui/PricesCard.tsx';
import { ReserveCard } from './_ui/ReserveCard.tsx';
import { ReviewFront } from './_ui/ReviewFront.tsx';
import { StartChecklist } from './_ui/StartChecklist.tsx';
import { showStartChecklist } from './_ui/standing.ts';
import { TraderFront } from './_ui/TraderFront.tsx';
import { isZero } from './_ui/format.ts';
import { startTerms } from './_ui/levels.ts';
import shell from '../shell.module.css';

/** How often the working screen looks again: offers arrive, and orders move on the desk's side and the chain's. */
const LIVE_POLL_MS = 8_000;

/**
 * The Traders screen. What it shows is decided by the server's projection alone: not a trader yet, applied, or a
 * working trader — whose page is its own window (DECISIONS D-47), with what waits for it on yellow paper under the
 * counter, then the book of open orders and its prices; its money, its limit and where it is paid stand beside them.
 */
export function TradersHome({
  home,
  network,
  name,
  claim = null,
  known = null,
  words,
}: {
  home: TraderHome;
  network: TraderNetworkView | null;
  name: string;
  /** The address typed on the trader page (ADR 0052): its name as a sign writes it, and the address while it is free. */
  claim?: { readonly sign: string; readonly address: string | null } | null;
  /** For somebody with nothing here but their Telegram: the way back to an account an email opened them (ADR 0026 §6). */
  known?: ReactNode;
  words: Pick<OrderWords, 'offer' | 'step'>;
}) {
  const router = useRouter();
  const working = home.state === 'APPROVED' || home.state === 'PAUSED';
  const now = useServerClock(home.now, home.offers.length > 0 || home.priceAsks.length > 0 || home.active.some((o) => o.dueBy !== null));
  const [edit, setEdit] = useState(0);

  // New offers and moving orders appear without a reload, while the page is being looked at.
  useEffect(() => {
    if (!working && home.state !== 'UNDER_REVIEW') return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, LIVE_POLL_MS);
    return () => window.clearInterval(timer);
  }, [working, home.state, router]);

  const state = traderHomeAssistant(home);
  // The page's state reaches Bhai in the bar; the page itself says it on its own papers.
  useAssistantState(state);

  if (working) {
    return (
      <>
        <TraderFront
          home={home}
          name={name}
          now={now}
          onChange={() => {
            setEdit((n) => n + 1);
            document.getElementById('prices')?.scrollIntoView({ block: 'start' });
          }}
        />
        <main className={shell.main}>
          {showStartChecklist(home) ? <StartChecklist home={home} address={claim?.address ?? null} /> : null}
          <Issue home={home} />
          <ChangeSlip home={home} />
          {network?.short ? <NetworkCard network={network} /> : null}
          {home.offers.map((o) => (
            <OfferCard
              key={o.ref}
              order={o}
              now={now}
              canAct={home.canAct}
              receiveAt={o.side === 'BUY_USDT' ? `Your wallet ${home.registered!.wallet}` : home.registered!.bank}
              words={words.offer}
            />
          ))}
          <DueSlip home={home} now={now} />
          {home.priceAsks.map((a) => (
            <PriceAskCard key={a.ref} ask={a} now={now} canAct={home.canAct} />
          ))}
          <OrderBook orders={home.active} now={now} steps={words.step} />
          {home.blocks.length > 0 ? <PricesCard home={home} editSignal={edit} onEdit={() => setEdit((n) => n + 1)} /> : null}
        </main>
        <aside className={shell.aside} aria-label="Your money and limits">
          <Money home={home} />
          {home.reserve ? <Limit home={home} /> : null}
          {home.registered ? <PaidAt home={home} network={network} /> : null}
        </aside>
      </>
    );
  }

  // Not a trader yet: the window that can be theirs, shut, and the way to open it.
  if (home.state === 'NONE') return <Onboarding name={claim?.sign ?? name} canApply={home.canApply} reserve={home.programmeReserve} levels={home.levels} known={known} />;

  // Under review, or refused: what is happening on the wall, then the way to a first order, and what was applied for.
  return (
    <>
      <ReviewFront home={home} name={(home.state === 'UNDER_REVIEW' ? claim?.sign : null) ?? home.application?.fullName ?? name} state={state} />
      <main className={shell.main}>
        {showStartChecklist(home) ? <StartChecklist home={home} address={claim?.address ?? null} /> : null}
        {/* Topping up is not admission (D-17): the reserve is there from the day of the application. */}
        {/* ADR 0040: under a programme that asks for none to start, the card appears only once something was sent. */}
        {home.reserve && !(startTerms(home).noReserve && isZero(home.reserve.balance)) ? <ReserveCard reserve={home.reserve} /> : null}
        {network ? <NetworkCard network={network} /> : null}
      </main>
      <aside className={shell.aside} aria-label="Your application">
        <ApplicationStatus home={home} />
      </aside>
    </>
  );
}
