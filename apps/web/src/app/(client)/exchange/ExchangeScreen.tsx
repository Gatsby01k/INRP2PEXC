'use client';

import { type ReactNode, Suspense, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Money } from '@inrp2p/kernel';
import type { ExchangeView, HistoryRow } from '@inrp2p/portal';
import { formatUsdtHeadline } from '@inrp2p/ui/format';
import { laterReading } from '../../../components/later-reading.ts';
import { Window, visorTime } from '../../../components/window/Window.tsx';
import type { ExchangeWords, Says } from '../../../content/window/exchange.ts';
import { clock, dayMonth, hourOf } from '../../../i18n/clock.ts';
import { say } from '../../../i18n/lang.ts';
import type { Recent } from '../../../server/live-deal.ts';
import { useAssistantState } from '../_assistant/state.ts';
import { exchangeAssistant, quoteLive } from '../_assistant/model.ts';
import { DayGame, GameBoundary } from '../_play/PlayStrip.tsx';
import { rememberGreeted } from '../_robot/greeted.ts';
import { BhaiSlip } from '../_window/BhaiSlip.tsx';
import { Board, Corner } from '../_window/Board.tsx';
import { Passbook } from '../_window/Passbook.tsx';
import { RateBoard } from '../_window/RateBoard.tsx';
import { useTop } from '../_window/useTop.ts';
import { useWindow } from '../../../components/window/words.tsx';
import { useMarket } from '../_workspace/useMarket.ts';
import { AskingSlip } from './AskingSlip.tsx';
import { QuoteSlip } from './QuoteSlip.tsx';
import { paise } from './print.ts';
import { type Meeting, type PadField, SellForm, type Who } from './SellForm.tsx';
import { usePush } from './usePush.ts';
import { useServerClock } from './useServerClock.ts';
import { type Wait, WaitSlip, type WaitingAlerts, useWait } from './WaitSlip.tsx';
import { arrivalOf, playNote } from './waiting.ts';

export type Direction = 'SELL_USDT' | 'BUY_USDT';

/** A request the client started somewhere else — the home page's slip, Bhai's answer, a wait that ended. */
export interface RequestDraft {
  readonly direction: Direction;
  readonly amount?: string;
  /** ADR 0033 "Keep looking": the same terms again — which currency was fixed, and the client's own price. */
  readonly fixedSide?: 'BASE' | 'QUOTE';
  readonly targetRate?: string;
  /** Opened to write a price of one's own on it. */
  readonly own?: boolean;
}

/** How often the screen looks for a price while a request is being priced. */
const PRICING_POLL_MS = 8_000;
/** ADR 0032: while a request waits for a trader the exchange looks every minute, and the client is messaged: no need to ask more. */
const WAITING_POLL_MS = 30_000;
/** How long to wait before looking again at a quote whose time is up but which the expiry job has not yet closed. */
const EXPIRY_LAG_POLL_MS = 5_000;

export interface ExchangeProps {
  readonly view: ExchangeView;
  readonly words: ExchangeWords;
  /** ADR 0032: where a waiting client hears of its price; read only while it waits. */
  readonly alerts: WaitingAlerts;
  readonly canAccept: boolean;
  readonly serverTime: string;
  readonly draft?: RequestDraft | undefined;
  readonly who: Who;
  readonly recent: Recent;
  /** The client's last completed deal, for Bhai to remember (it may be older than `recent`). */
  readonly remembered: HistoryRow | null;
  /** This browser has had his hello (`GREETED_COOKIE`). */
  readonly greeted: boolean;
  /** The market's rate for each side as the server read it, and when; the page keeps it fresh from there. */
  readonly rates: (Readonly<Record<Direction, string | null>> & { readonly at: string }) | null;
  readonly meeting: Meeting | null;
  /** What a slip not sent yet carries where its number will be: the day it is written. */
  readonly serial: string;
}

/**
 * Selling and buying at Bhai's window (UX_FLOWS F1, F3; DECISIONS D-47). One slip, and the server decides what is on it —
 * never what the person last pressed: the slip to write; a price on its way; a price Bhai holds; a wait. A reloaded page
 * therefore shows the truth, which for a countdown that decides whether money moves is the only acceptable behaviour.
 *
 * Bhai is over the slip in every state: his visor counts what is counting, and otherwise he makes the face the moment
 * calls for. What he has to say about it hangs beside the slip where there is room for it.
 */
export function ExchangeScreen(props: ExchangeProps) {
  const { view, words: x, alerts, canAccept, serverTime, draft, who, recent, remembered, greeted: greetedBefore, meeting, serial } = props;
  const router = useRouter();
  const { lang, frame, inKit } = useWindow();
  const { quote, request } = view;
  const withDesk = request !== null && (request.status === 'OPEN' || request.status === 'QUOTED');
  const waiting = withDesk && request.waitingUntil !== null;
  const now = useServerClock(serverTime, quote?.status === 'SENT' || waiting);
  const live = quote !== null && quoteLive(quote, now);
  useTop(quote && live ? quote.ref : withDesk ? request.ref : null);
  useAssistantState(exchangeAssistant(view, { canAccept, now }));

  // The rate the slip reckons with: what the page was drawn with, then what the market says while it is looked at.
  const given = useMarket();
  const market = props.rates ? laterReading(props.rates, given) : given;
  const rates = { SELL_USDT: paise(market?.SELL_USDT ?? props.rates?.SELL_USDT), BUY_USDT: paise(market?.BUY_USDT ?? props.rates?.BUY_USDT) };
  const direction = withDesk ? request.direction : (draft?.direction ?? 'SELL_USDT');

  // The window's own keys are up (a phone): the slip has the whole screen.
  const [pad, setPad] = useState<PadField | null>(null);
  const writing = !withDesk && !(quote && live);
  const typing = writing ? pad : null;

  // SuperCricket, played while a request waits (ADR 0048). It is held here, above the slips, so it is still on the screen
  // when the wait turns into a price or a deal and can say so itself. `known` is what there already was to act on when it
  // was opened: that is not news, and the game does not stop for it.
  const [playing, setPlaying] = useState<{ readonly known: string | null } | null>(null);
  const came = playing ? arrivalOf(view, live) : null;
  const arrival = came && came.key !== playing?.known ? came : null;
  const note = playing ? playNote(request, now) : null;

  // The page has to notice what changes on the other side. A live quote runs out on its own: look again the moment it
  // does, so the key stops at the instant the server stops honouring it. A quote whose time is up but which the expiry
  // job has not closed yet is looked at again every few seconds. And while a price is asked for, the page checks for it.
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

  const push = usePush(waiting ? (alerts.pushKey ?? null) : null);
  // What the page was drawn with holds for the visit: his hello is not taken back when the cookie it leaves is read.
  const [greeted] = useState(greetedBefore);
  const hello = writing && recent.rows.length === 0 && !greeted;
  useEffect(() => {
    if (hello) rememberGreeted();
  }, [hello]);

  const idle = (): Says => {
    if (hello) return x.bhai.hello;
    const today = remembered ? rates[remembered.direction] : null;
    if (!remembered || !today) return x.bhai.idle;
    const deal = say(remembered.direction === 'SELL_USDT' ? frame.sold : frame.bought, { amount: formatUsdtHeadline(Money.parse(remembered.base, 'USDT'), { unit: false }) });
    return { led: say(x.bhai.memory.led, { rate: paise(remembered.clientRate)! }), line: say(x.bhai.memory.line, { deal, date: dayMonth(remembered.closedAt ?? remembered.openedAt, lang), today }) };
  };

  const slip = (picture: { words?: string | null; face?: 'smile' | 'down' }, says: Says, main: ReactNode) => (
    <Board
      pad={typing ?? undefined}
      picture={<Window face={picture.face ?? 'smile'} words={picture.words ?? null} inKit={inKit} />}
      rate={<RateBoard rate={rates[direction]} />}
      corner={typing ? <Corner onClick={() => setPad(null)} /> : undefined}
      left={recent.rows.length > 0 ? <Passbook of={recent} /> : undefined}
      right={<BhaiSlip says={says} />}
    >
      {main}
    </Board>
  );

  let page: ReactNode;
  if (quote && live) {
    const until = clock(quote.expiresAt!, lang);
    const says = canAccept ? x.bhai.quote : x.bhai.quoteView;
    page = slip({ words: visorTime(Date.parse(quote.expiresAt!) - now) }, { led: says.led, line: say(says.line, { time: until }) }, <QuoteSlip quote={quote} canAccept={canAccept} request={request} destinations={view.destinations} words={x} />);
  } else if (waiting) {
    page = <Waiting view={view} alerts={alerts} push={push} now={now} rate={rates[direction]} words={x} draw={slip} onPlay={() => setPlaying({ known: arrivalOf(view, live)?.key ?? null })} />;
  } else if (withDesk) {
    page = slip({ words: quote ? '00:00' : null }, quote ? x.bhai.expired : x.bhai.asking, <AskingSlip view={view} words={x} />);
  } else {
    page = slip({}, idle(), <SellForm view={view} draft={draft} who={who} words={x} rates={rates} meeting={meeting} serial={serial} pad={pad} onPad={setPad} />);
  }

  return (
    <>
      {page}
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
                // To what came: the deal's own page, or this page from its top, where the slip and its one key are.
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

/** A slip that waits: what leads it decides both the slip and what Bhai says beside it. */
function Waiting({ view, alerts, push, now, rate, words: x, draw, onPlay }: {
  view: ExchangeView;
  alerts: WaitingAlerts;
  push: ReturnType<typeof usePush>;
  now: number;
  rate: string | null;
  words: ExchangeWords;
  draw: (picture: { words?: string | null; face?: 'smile' | 'down' }, says: Says, main: ReactNode) => ReactNode;
  onPlay: () => void;
}) {
  const { lang } = useWindow();
  const wait = useWait({ view, alerts, push });
  return draw({ words: onVisor(wait, now) }, saysOf(wait, x, lang), <WaitSlip wait={wait} view={view} alerts={alerts} push={push} now={now} rate={rate} words={x} onPlay={onPlay} />);
}

/** What his visor counts while a slip waits: a yes that is this person's to give, and nothing that is not. */
const onVisor = (wait: Wait, now: number): string | null => (wait.kind === 'maker' ? visorTime(Date.parse(wait.meeting!.yesUntil) - now) : wait.kind === 'missed' ? '?' : null);

function saysOf(wait: Wait, x: ExchangeWords, lang: Parameters<typeof hourOf>[1]): Says {
  const other = x.other[wait.request.direction === 'SELL_USDT' ? 'sell' : 'buy'];
  const time = wait.bazaar ? hourOf(wait.bazaar.at, lang) : '';
  const says = {
    maker: x.bhai.maker,
    taker: x.bhai.taker,
    missed: x.bhai.missed,
    ready: x.bhai.offer,
    near: x.bhai.offer,
    offer: x.bhai.seat,
    seated: x.bhai.seated,
    part: x.bhai.waiting,
    market: x.bhai.waiting,
    looking: x.bhai.waiting,
  }[wait.kind];
  const line = say(says.line, { other, time });
  return { led: say(says.led, { other: other.toUpperCase(), clock: time.toUpperCase() }), line: line.charAt(0).toUpperCase() + line.slice(1) };
}
