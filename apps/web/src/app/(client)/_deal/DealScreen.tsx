'use client';

import { type ComponentType, Fragment, type ReactNode, Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Face } from '../../../components/window/pictures.ts';
import { Window, visorTime } from '../../../components/window/Window.tsx';
import w from '../../../components/window/window.module.css';
import type { DealWords } from '../../../content/window/deal.ts';
import type { Recent } from '../../../server/live-deal.ts';
import { useAssistantState } from '../_assistant/state.ts';
import type { AssistantState } from '../_assistant/model.ts';
import { paise } from '../exchange/print.ts';
import { useServerClock } from '../exchange/useServerClock.ts';
import { DayGame, GameBoundary, PlayStrip } from '../_play/PlayStrip.tsx';
import { Board, Corner } from '../_window/Board.tsx';
import { Passbook } from '../_window/Passbook.tsx';
import { RateBoard } from '../_window/RateBoard.tsx';
import { useWindow } from '../../../components/window/words.tsx';
import { dealActs } from './acts.ts';
import { ComingSlip, PaidSlip, PaySlip, WaitSlip } from './BuySlips.tsx';
import { Chat, useChat } from './Chat.tsx';
import { CheckSlip } from './CheckSlip.tsx';
import { DealProvider } from './deal.tsx';
import { AgainKeys, BackSlip, ClosedSlip, DoneKeys, DoneSlip, HeldSlip, ReviewSlip } from './EndSlips.tsx';
import type { DealFacts } from './facts.ts';
import { type Moment, endsAt, filedOf, isMoving, momentOf } from './moment.ts';
import { DealKeys, More } from './parts.tsx';
import { DEAL_GOES_ON, dealArrival, dealNote, spareTime } from './play.ts';
import { PaysSlip, SeenSlip, SendSlip } from './SellSlips.tsx';
import { tell } from './print.ts';
import d from './deal.module.css';

const SLIPS: Record<Exclude<Moment, 'done'>, ComponentType> = {
  send: SendSlip,
  seen: SeenSlip,
  pays: PaysSlip,
  check: CheckSlip,
  wait: WaitSlip,
  pay: PaySlip,
  paid: PaidSlip,
  coming: ComingSlip,
  review: ReviewSlip,
  held: HeldSlip,
  back: BackSlip,
  closed: ClosedSlip,
};

/** How often the page looks again while money is still moving, or a finished deal's receipt is still to come. */
const POLL_MS = 8_000;
/** While the buyer reads what to pay Bhai looks down at the slip with them; for the last of it he counts. */
const COUNT_FROM_MS = 5 * 60_000;

/** What Bhai's visor says over a slip, or the face he makes there. */
function visorOf(m: Moment, left: number | null): { readonly words?: string; readonly face?: Face } {
  if (m === 'done') return { face: 'love' };
  if (m === 'closed' || m === 'back') return { face: 'down' };
  if (m === 'check') return { words: '₹ ?' };
  if (m === 'pay' && (left === null || left > COUNT_FROM_MS)) return { face: 'down' };
  if (left !== null) return { words: visorTime(left) };
  return m === 'send' ? { face: 'smile' } : { words: '...' };
}

/**
 * A deal, from its first minute to its stamp, on one slip under Bhai's window (UX_FLOWS F1 step 6; DECISIONS D-47).
 * The same screen for the client whose request it came from, for the one who met it (ADR 0033) and for a trader.
 *
 * The server decides which slip it is and what is written on it; the page looks again while money can still move, and at
 * the moment a time runs out. The two people, and Bhai, talk beside it.
 */
export function DealScreen({ facts: f, words: x, status, canAct, recent, left, site, opened = false }: {
  facts: DealFacts;
  words: DealWords;
  status: AssistantState;
  canAct: boolean;
  recent: Recent;
  /** What hangs left of the slip instead of the passbook: a trader's other orders, what a desk agreed. */
  left?: ReactNode;
  /** The site's own address, for a slip shown to a friend. */
  site: string;
  /** Straight from taking the price: said once in the address, and not again on a reload. */
  opened?: boolean;
}) {
  const router = useRouter();
  const { inKit } = useWindow();
  const moment = momentOf(f);
  const end = endsAt(f, moment);
  const now = useServerClock(f.deal.now, end !== null);
  // What the page was opened with: anything later is news, and is printed while it is looked at.
  const [first] = useState({ at: Date.parse(f.deal.now), moment });
  const [notice, setNotice] = useState<string | null>(null);
  const chat = useChat(f);
  const acts = useMemo(() => dealActs(f), [f]);
  useAssistantState(status);

  useEffect(() => {
    if (opened) window.history.replaceState(null, '', window.location.pathname);
  }, [opened]);

  const looking = isMoving(f) || (f.kind === 'trade' && f.done && !f.receipt);
  useEffect(() => {
    if (!looking) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [looking, router]);

  // ADR 0048: SuperCricket, played while the deal waits on somebody else. Held here, over the page, so it is still on the
  // screen when the deal comes to the person and can stop for it itself; `known` is what there was when it was opened.
  const [playing, setPlaying] = useState<{ readonly known: string | null } | null>(null);
  const came = playing ? dealArrival(f) : null;
  const arrival = came && came.key !== playing?.known ? came : null;
  const note = playing ? dealNote(f) : null;

  const Main = moment === 'done' ? null : SLIPS[moment];
  const visor = visorOf(moment, end === null ? null : end - now);
  const over = moment === 'done' || moment === 'back' || moment === 'closed';
  const rate = paise(f.rate);

  return (
    <DealProvider value={{ f, x, moment, acts, canAct, now, since: first.at, onNotice: setNotice }}>
      <Board
        picture={<Window face={visor.face ?? 'smile'} words={visor.words ?? null} inKit={inKit} thud={moment === 'done' && first.moment !== 'done'} />}
        rate={<RateBoard rate={rate} label={x.more.rateBoard} />}
        corner={<Corner kind={moment === 'done' ? 'close' : 'back'} href={f.list ?? (over || f.kind === 'peer' ? '/exchange' : '/history')} />}
        left={left ?? (recent.rows.some((r) => r.ref !== f.ref) ? <Passbook of={recent} current={f.ref} /> : undefined)}
        right={<Chat open={chat.open} onClose={chat.hide} />}
      >
        <Fragment key={`${moment}:${filedOf(f)?.ref ?? ''}`}>{Main ? <Main /> : <DoneSlip live={first.moment !== 'done'} />}</Fragment>
        {notice ? (
          <p className={d.notice} role="status">
            {notice}
          </p>
        ) : null}
        {moment === 'done' ? <DoneKeys site={site} /> : moment === 'back' || moment === 'closed' ? <AgainKeys /> : null}
        {moment === 'done' ? (
          <button type="button" className={`${w.text} ${d.chatLink}`} onClick={chat.show} aria-haspopup="dialog">
            {x.chat.title[f.side]}
          </button>
        ) : (
          <DealKeys {...(moment === 'pay' ? { note: tell(f, x.pay.locked) } : {})} onChat={chat.show} fresh={chat.fresh} />
        )}
        <More />
        {spareTime(f) ? (
          <div className={d.play}>
            <PlayStrip onPlay={() => setPlaying({ known: dealArrival(f)?.key ?? null })} />
          </div>
        ) : null}
      </Board>
      {playing && note ? (
        <GameBoundary onError={() => setPlaying(null)}>
          <Suspense fallback={null}>
            <DayGame
              search={note.chip}
              promise={note.promise}
              arrival={arrival}
              gone={DEAL_GOES_ON}
              serverNow={Date.parse(f.deal.now)}
              onMove={() => {
                setPlaying(null);
                window.scrollTo({ top: 0 });
              }}
              onClose={() => setPlaying(null)}
            />
          </Suspense>
        </GameBoundary>
      ) : null}
    </DealProvider>
  );
}
