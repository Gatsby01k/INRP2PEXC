'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { ExchangeView, HistoryRow } from '@inrp2p/portal';
import { useAssistantState } from '../_assistant/AssistantPanel.tsx';
import { exchangeAssistant, quoteLive, requestSteps } from '../_assistant/model.ts';
import { DealRail } from '../_workspace/DealRail.tsx';
import { useMarket } from '../_workspace/useMarket.ts';
import { rememberGreeted } from '../_robot/greeted.ts';
import { AskBhai, RobotSays } from '../_robot/RobotSays.tsx';
import { type Speech, idleSpeech } from '../_robot/speech.ts';
import { DayGame, GameBoundary } from '../_play/PlayStrip.tsx';
import { legAmount } from './amounts.ts';
import { StateRing } from '../_workspace/StateRing.tsx';
import { Activity } from './ExchangeAside.tsx';
import { StagePanel } from './StagePanel.tsx';
import { LiveMarket } from './LiveMarket.tsx';
import { PricingCard } from './PricingCard.tsx';
import { QuoteCard } from './QuoteCard.tsx';
import { RequestForm, type Who } from './RequestForm.tsx';
import { SetupGuide } from './SetupGuide.tsx';
import { useServerClock } from './useServerClock.ts';
import { WaitingCard, type WaitingAlerts } from './WaitingCard.tsx';
import { arrivalOf, playNote } from './waiting.ts';
import shell from '../shell.module.css';
import stage from './stage.module.css';

export type Direction = 'SELL_USDT' | 'BUY_USDT';

/** A request the client started somewhere else — the home page's quote module. */
export interface RequestDraft {
  readonly direction: Direction;
  readonly amount?: string;
  /** ADR 0033 "Keep looking": the same terms again — which currency was fixed, and the client's own price. */
  readonly fixedSide?: 'BASE' | 'QUOTE';
  readonly targetRate?: string;
}

/** What the page does, as the stage shows it before there is a request. */
const HOW = [
  { label: 'Ask for a price', status: 'current' },
  { label: 'Accept a firm quote', status: 'pending' },
  { label: 'Settle and get paid', status: 'pending' },
] as const;

/** How long a memory waits for today's market, so that it says its two lines once rather than one and then two. */
const MEMORY_WAIT_MS = 1500;

/**
 * What the robot says on the Exchange before a request (`idleSpeech`). Whether this browser has had his hello is known
 * to the server (`GREETED_COOKIE`), so the page is drawn with his words already in it.
 *
 * `phone` is his line above the request sheet on a phone: only what the server can say on its own — the hello, the last
 * deal without today's market (the rate stands right above it), or nothing — so nothing he says moves the sheet under the
 * thumb once the page has drawn. `wide` is his line on the stage beside the sheet, where a memory waits a moment for
 * today's market and says its two lines at once.
 */
function useIdleSpeech(recent: readonly HistoryRow[], remembered: HistoryRow | null, greetedBefore: boolean): { wide: Speech | null; phone: Speech } {
  const market = useMarket();
  // What the page was drawn with holds for the visit: the hello is not taken back when the cookie it leaves is read.
  const [greeted] = useState(greetedBefore);
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setWaited(true), MEMORY_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, []);
  const rows = remembered ? [remembered, ...recent] : recent;
  const speech = idleSpeech({ recent: rows, market, greeted });
  useEffect(() => {
    if (speech.key === 'intro') rememberGreeted();
  }, [speech.key]);
  return {
    wide: speech.key.startsWith('memory:') && market === null && !waited ? null : speech,
    phone: idleSpeech({ recent: rows, market: null, greeted }),
  };
}

/** How often the screen looks for the desk's quote while a request is being priced. */
const PRICING_POLL_MS = 8_000;
/** ADR 0032: while a request waits for a trader the exchange looks every minute, and the client is messaged: no need to ask more. */
const WAITING_POLL_MS = 30_000;
/** How long to wait before looking again at a quote whose time is up but which the expiry job has not yet closed. */
const EXPIRY_LAG_POLL_MS = 5_000;

/**
 * One screen, four states, and the screen decides which by looking at what the desk has said — never by
 * remembering what the client last clicked. A reloaded page therefore shows the truth, which for a countdown that
 * decides whether money moves is the only acceptable behaviour.
 *
 * - a live firm quote: accept it, or decline it;
 * - a request with the desk (or a quote that just ran out): wait, or withdraw it;
 * - otherwise: ask for a price — after, for a new client, the two steps that make that possible.
 *
 * Every state has the same shape — the request on its sheet, and beside it the stage the robot stands on — so the
 * page does not rearrange itself as the deal moves. The state is also what the robot rests in and what may make a
 * sound (`useAssistantState`), from the same data and the same clock.
 */
export function ExchangeScreen({
  view,
  canAccept,
  serverTime,
  draft,
  who,
  recent,
  remembered = null,
  greeted,
  alerts,
}: {
  view: ExchangeView;
  /** ADR 0032: where a waiting client hears of its price; read only while it waits. */
  alerts?: WaitingAlerts | undefined;
  canAccept: boolean;
  serverTime: string;
  draft?: RequestDraft;
  who: Who;
  recent: readonly HistoryRow[];
  /** The client's last completed deal, for the robot to remember (it may be older than `recent`). */
  remembered?: HistoryRow | null;
  /** This browser has had the robot's hello (`GREETED_COOKIE`). */
  greeted: boolean;
}) {
  const router = useRouter();
  const { quote, request } = view;
  const withDesk = request !== null && (request.status === 'OPEN' || request.status === 'QUOTED');
  const waiting = withDesk && request.waitingUntil !== null;
  // The clock runs for a countdown, and for a wait — its time is on the stage.
  const now = useServerClock(serverTime, quote?.status === 'SENT' || waiting);
  const live = quote !== null && quoteLive(quote, now);
  const firstRun = !withDesk && view.destinations.banks.length === 0 && view.destinations.wallets.filter((w) => w.purpose !== 'SOURCE').length === 0;
  useAssistantState(exchangeAssistant(view, { canAccept, now }));
  const idle = useIdleSpeech(recent, remembered, greeted);

  // SuperCricket, played while a request waits, on the day's balls and for the day's table (ADR 0048). The game is held
  // here, above the cards, so it is still on the screen when the wait turns into a price or a deal and can say so itself.
  // `known` is what there already was to act on when it was opened: that is not news, and the game does not stop for it.
  const [playing, setPlaying] = useState<{ readonly known: string | null } | null>(null);
  const came = playing ? arrivalOf(view, live) : null;
  const arrival = came && came.key !== playing?.known ? came : null;
  const note = playing ? playNote(request, now) : null;

  // The page has to notice what changes on the desk's side. A live quote runs out on its own: look again the
  // moment it does, so the accept button stops at the instant the server stops honouring it. A quote whose time is
  // up but which the expiry job has not closed yet is looked at again every few seconds — not in a loop. And while
  // the desk prices a request, the page checks for its quote, so it appears here without a reload.
  useEffect(() => {
    if (quote?.status === 'SENT' && quote.expiresAt) {
      const ms = Date.parse(quote.expiresAt) - Date.parse(serverTime);
      const timer = window.setTimeout(() => router.refresh(), ms > 0 ? ms + 500 : EXPIRY_LAG_POLL_MS);
      return () => window.clearTimeout(timer);
    }
    if (!withDesk) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, waiting ? WAITING_POLL_MS : PRICING_POLL_MS);
    return () => window.clearInterval(timer);
  }, [quote, withDesk, waiting, serverTime, router]);

  return (
    <>
      <main className={shell.main}>
        {firstRun ? <SetupGuide who={who} /> : null}
        {quote && live ? (
          <>
            <QuoteCard quote={quote} canAccept={canAccept} now={now} request={view.request} destinations={view.destinations} />
            {/* What accepting starts, as the same picture the trade then carries to its receipt — a picture, not a list. */}
            <section className={`${shell.card} ${stage.ahead}`} aria-label="After you accept">
              <span className={shell.idx} aria-hidden="true">
                After you accept
              </span>
              <DealRail
                viewer={quote.direction === 'SELL_USDT' ? 'seller' : 'buyer'}
                step="AHEAD"
                usdt={`${legAmount(quote.base.amount, 'USDT')} USDT`}
                inr={`₹${legAmount(quote.inr.amount, 'INR')}`}
                destination={quote.destination.replace(' Bank', '')}
                label="After you accept: the USDT goes into INRP2P’s escrow, the rupees are paid bank to bank, and the escrow releases once they are confirmed."
              />
            </section>
            {recent.length > 0 ? <Activity recent={recent} /> : null}
          </>
        ) : withDesk && request.waitingUntil ? (
          <>
            <WaitingCard
              view={view}
              alerts={alerts ?? { telegram: { on: false, username: null }, email: null }}
              now={now}
              onPlay={() => setPlaying({ known: arrivalOf(view, live)?.key ?? null })}
            />
            {recent.length > 0 ? <Activity recent={recent} /> : null}
          </>
        ) : withDesk ? (
          <>
            <PricingCard view={view} steps={requestSteps(view, now) ?? undefined} />
            {recent.length > 0 ? <Activity recent={recent} /> : null}
          </>
        ) : (
          <>
            <div className={stage.deal} data-even="">
              <RequestForm view={view} who={who} {...(draft ? { draft } : {})} />
              <StagePanel
                mini={
                  <>
                    <LiveMarket />
                    {/* On a phone the stage is short: the robot speaks there only to say hello or to remember — and
                        either way the box to ask him is there, under the rate, beside him. */}
                    {idle.phone.key !== 'idle' ? (
                      <div className={`${stage.mini} ${stage.miniSays}`}>
                        <RobotSays speech={idle.phone} />
                      </div>
                    ) : (
                      <div className={`${stage.mini} ${stage.miniAsk}`}>
                        <AskBhai />
                      </div>
                    )}
                  </>
                }
                robot={idle.wide ? <RobotSays speech={idle.wide} /> : undefined}
                mood={idle.phone.tone === 'happy' ? 'success' : 'ready'}
                chip={
                  <>
                    <StateRing state="live" />
                    <span>Ready for your request</span>
                  </>
                }
                title="One firm price for the whole amount"
                body="In USDT or in rupees. Held for you — nothing moves until you accept."
                steps={HOW}
              />
            </div>
            {recent.length > 0 ? <Activity recent={recent} /> : null}
          </>
        )}
      </main>
      {playing && note ? (
        <GameBoundary onError={() => setPlaying(null)}>
          <Suspense fallback={null}>
            <DayGame
              search={note.chip}
              promise={note.promise}
              arrival={arrival}
              serverNow={Date.parse(serverTime)}
              onMove={() => {
                setPlaying(null);
                // To what came: the deal's own page, or this page from its top, where the stage and its one move are.
                if (arrival?.href) router.push(arrival.href);
                else window.scrollTo({ top: 0 });
              }}
              onClose={() => setPlaying(null)}
            />
          </Suspense>
        </GameBoundary>
      ) : null}
    </>
  );
}
