'use client';

import { Fragment, type ReactNode, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from '../_workspace/icons.tsx';
import { type Bowling, type Game, type Played, mount } from './engine.ts';
import { Crest } from './Crest.tsx';
import { DEFAULT_KIT, KITS, KIT_IDS, type KitId, keptKit } from './kits.ts';
import { type Match, matchStage } from './match.ts';
import { PICTURES } from './pictures.ts';
import s from './super-over.module.css';

/** What came for the person while they were playing: the game makes way for it, once. */
export interface Arrival {
  /** Names what arrived, so it is announced once however often the page looks again. */
  readonly key: string;
  /** What the LED board says, widest wording first: it takes the first it has room for. */
  readonly board: readonly string[];
  readonly title: string;
  /** The one button: where it takes the person, in their words. */
  readonly move: string;
}

/** What the game says when what came went again before the person answered it: a price that ran out, a buyer who left. */
export interface Gone {
  /** What the LED board says, widest wording first. */
  readonly board: readonly string[];
  readonly title: string;
  readonly move: string;
}

/** A request's wait: what came is gone, and the search goes on. */
const STILL_LOOKING: Gone = { board: ['STILL LOOKING', 'LOOKING'], title: 'That one is gone. I’m still looking.', move: 'Back to my request' };

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * SuperCricket with Bhai, played while a request waits for its price or a deal waits on the other side.
 *
 * A game here has one job besides being a game: never to cost the person the deal they came for. So the wait stays in
 * sight (`search`, the stage's own chip), Bhai says that the search goes on (`promise`), and the moment something comes
 * (`arrival`) the ball in the air is called off, the runs are kept, and the board, a title and one button say what came.
 *
 * It is a modal dialog over the page — the whole screen on a phone. The markup below is the stage the game plays on
 * (`engine.ts`): the game fills the elements named with `data-so` and leaves the rest alone, and this component never
 * writes into those. It arrives only when asked for (`PlayStrip`).
 *
 * ADR 0048: the same stage plays a day's balls on the game's own page (`/supercricket`), where nothing is waited for.
 * There `search` is null, `promise` says what the day is, and the innings is told (`onInnings`) for the day's table; what
 * the table answers lies on the sheet after the innings (`result`), and a posted innings can be sent to a friend to beat
 * (`share`), which takes the place of Done — the bar's close is always there.
 *
 * ADR 0050: on a day India plays (`match`) the sides offered are India and its rival, face to face, and the ground is
 * dressed for the match — the board names it, the boards carry it and the day's prize, the stands wear both sides.
 */
export default function SuperOver({
  search,
  promise,
  arrival,
  gone = STILL_LOOKING,
  onMove,
  onClose,
  bowling,
  scams = true,
  intro,
  onInnings,
  result,
  resultKey,
  share,
  match = null,
  side: asked,
}: {
  /** The wait, as the stage's chip says it — "Searching · 12:05" — or null once there is none. */
  search: string | null;
  /** Bhai's word under the Play button: that the search goes on while the person bats, or what the day's balls are. */
  promise: string;
  arrival: Arrival | null;
  /** What it says when what came went again before the person answered: on a request's wait, that the search goes on. */
  gone?: Gone | undefined;
  /** The arrival's button. */
  onMove: () => void;
  onClose: () => void;
  /** The balls, asked as each innings begins: a day's seed, and whether the day has scams. Left out, every innings has its own. */
  bowling?: (() => Bowling) | undefined;
  /** Whether the balls about to be bowled have scams (ADR 0049): the intro names the red ball only then. */
  scams?: boolean | undefined;
  /** The line over the game's name before an innings. */
  intro?: string | undefined;
  /** Each innings that had a ball bowled, as it ends or makes way. */
  onInnings?: ((played: Played, side: KitId) => void) | undefined;
  /** What the day's table made of the innings, under its runs. */
  result?: ReactNode;
  /** Changes when `result` does, so the sheet is measured again. */
  resultKey?: string | undefined;
  /** Sending the innings to a friend to beat; null while there is nothing to send. */
  share?: { readonly onShare: () => void; readonly label: string } | null | undefined;
  /** India's match today, or null: then India and its rival are the only sides. */
  match?: Match | null | undefined;
  /** The side the person already chose on the way in (the home page's card), over the one this phone kept. */
  side?: KitId | undefined;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const game = useRef<Game | null>(null);
  const leave = useRef(onClose);
  leave.current = onClose;
  const told = useRef(onInnings);
  told.current = onInnings;
  const balls = useRef(bowling);
  balls.current = bowling;
  // The sides on offer: India and its rival on a match day, India and the cities on any other.
  const matchDay = match !== null;
  const [sides] = useState<readonly KitId[]>(() => (match ? [DEFAULT_KIT, match.rival] : KIT_IDS));
  // The side Bhai bats for: the one chosen on the way in, else this phone's pick, kept for next time.
  const [side, setSide] = useState<KitId>(() => {
    const kept = asked ?? keptKit.read(matchDay);
    return sides.includes(kept) ? kept : DEFAULT_KIT;
  });
  const sideRef = useRef(side);
  sideRef.current = side;
  useEffect(() => {
    if (asked) keptKit.save(sideRef.current, matchDay);
  }, [asked, matchDay]);
  const pick = useCallback(
    (id: KitId) => {
      setSide(id);
      keptKit.save(id, matchDay);
      game.current?.dress(PICTURES[id], KITS[id]);
    },
    [matchDay],
  );
  const ground = useRef(match ? matchStage(match) : undefined);
  const picker = useRef<HTMLDivElement>(null);
  // The picked side is in sight in the row, wherever it sits.
  useLayoutEffect(() => {
    const row = picker.current;
    const chosen = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!row || !chosen) return;
    row.scrollLeft = Math.max(0, chosen.offsetLeft - (row.clientWidth - chosen.offsetWidth) / 2);
  }, []);

  useLayoutEffect(() => {
    const root = stage.current;
    if (!root) return;
    const made = mount({
      root,
      pictures: PICTURES[sideRef.current],
      kit: KITS[sideRef.current],
      classes: { plus: s.plus ?? 'plus', tag: s.tag ?? 'tag', stamp: s.stamp ?? 'stamp' },
      onCrash: () => leave.current(),
      bowling: balls.current === undefined ? undefined : () => balls.current?.() ?? { seed: Math.floor(Math.random() * 2 ** 31), scams: true },
      intro,
      onInnings: (played) => told.current?.(played, sideRef.current),
      match: ground.current,
    });
    game.current = made;
    return () => {
      game.current = null;
      made.destroy();
    };
    // The stage is mounted once; what changes later is read through the refs above.
  }, []);

  // The table answered, or the person named themselves: the sheet holds something new, and is measured again.
  useLayoutEffect(() => {
    game.current?.refit();
  }, [resultKey, share]);

  // Something came: the game makes way for it. By its key, so a page that looks again does not announce it twice. If it
  // goes again before the person answers — a price that ran out, a buyer who left — the board says the search is on.
  const board = useRef(arrival?.board);
  board.current = arrival?.board;
  const went = useRef(gone.board);
  went.current = gone.board;
  const arrived = arrival?.key ?? null;
  const stopped = useRef(false);
  useEffect(() => {
    if (arrived && board.current) {
      stopped.current = true;
      game.current?.makeWay(board.current);
    } else if (stopped.current) game.current?.makeWay(went.current);
  }, [arrived]);

  // A modal: the page behind stays still, Escape leaves, and focus goes back to what opened the game.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const { overflow, paddingRight } = document.body.style;
    const gap = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = 'hidden';
    if (gap > 0) document.body.style.paddingRight = `${gap}px`;
    stage.current?.querySelector<HTMLElement>('[data-so="play"]')?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') leave.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      document.body.style.paddingRight = paddingRight;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={s.root}
      role="dialog"
      aria-modal="true"
      aria-label="SuperCricket with Bhai"
      onKeyDown={(e) => {
        if (e.key !== 'Tab') return;
        const items = [...(stage.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].filter((n) => n.offsetParent !== null);
        const first = items[0];
        const last = items[items.length - 1];
        if (!first || !last) return;
        if (e.shiftKey && (document.activeElement === first || document.activeElement === stage.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }}
    >
      <div className={s.scrim} onClick={onClose} aria-hidden="true" />
      <div ref={stage} className={s.stage} tabIndex={-1}>
        <canvas className={s.scene} data-so="scene" aria-hidden="true" />

        <header className={s.bar}>
          {search ? (
            <span className={s.search}>
              <i className={s.dot} aria-hidden="true" />
              {search}
            </span>
          ) : null}
          <span className={s.tools}>
            <button type="button" className={s.tool} data-so="sound" aria-label="Sound">
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5Z" />
                <path className={s.on} d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11" />
                <path className={s.off} d="m16 9.5 5 5m0-5-5 5" />
              </svg>
            </button>
            <button type="button" className={s.tool} onClick={onClose} aria-label="Close the game">
              <CloseIcon />
            </button>
          </span>
        </header>

        {/* The innings: the runs on the ground, the over's six balls and the wickets on the strip. */}
        <div className={s.score}>
          <span className={`${s.label} ${s.need}`} data-so="need" />
          <div className={s.line}>
            <div className={s.heat}>
              <b className={s.mult} data-so="mult" hidden />
              <span className={s.pips} data-so="pips">
                <i />
                <i />
                <i />
              </span>
            </div>
            <b className={s.runs} data-so="runs" />
          </div>
          <span className={s.label} data-so="best" />
        </div>
        <div className={s.live}>
          <ol className={s.slots} data-so="slots" />
          <span className={s.wkts} data-so="wkts" role="img">
            <i />
            <i />
            <i />
          </span>
        </div>
        <p className={s.hint} data-so="hint">
          Tap when the ball reaches the ring ↓
        </p>
        {/* Bhai's word at the crease: a line a moment, from the ground under him. */}
        <p className={s.say} data-so="say" aria-live="polite" />

        <section className={s.sheet} data-sheet="intro">
          <div className={s.fit} data-so-fit="">
            <p className={s.eyebrow} data-so="eyebrow" data-spare="" />
            <h2 className={s.title}>SuperCricket with&nbsp;Bhai</h2>
            <p className={s.lede}>
              {scams ? (
                <>
                  Hit the white ball. A <b className={s.red}>red ball is a scam</b>: leave it alone. Three wickets.
                </>
              ) : (
                'Hit the white ball. Chase every over. Three wickets.'
              )}
            </p>
            <div className={matchDay ? `${s.kits} ${s.versus}` : s.kits} ref={picker} role="group" aria-label="Bat for">
              {sides.map((id, i) => (
                <Fragment key={id}>
                  {matchDay && i === 1 ? (
                    <span className={s.vs} aria-hidden="true">
                      v
                    </span>
                  ) : null}
                  <button type="button" className={s.kit} aria-pressed={id === side} onClick={() => pick(id)}>
                    <Crest kit={KITS[id]} className={s.crest} />
                    <span>{KITS[id].name}</span>
                  </button>
                </Fragment>
              ))}
            </div>
            <button type="button" className={s.go} data-so="play">
              Play
            </button>
            <p className={s.promise}>{promise}</p>
          </div>
        </section>

        <section className={s.sheet} data-sheet="done">
          <div className={s.fit} data-so-fit="">
            <p className={s.eyebrow} data-so="how" />
            <p className={s.total}>
              <b data-so="total" />
              <span className={`${s.label} ${s.side}`} data-so="side" />
            </p>
            {result ? <div className={s.result}>{result}</div> : null}
            <p className={s.verdict} data-so="verdict" data-spare={result ? '' : undefined} />
            <p className={s.stats} data-so="stats" data-spare="" />
            <div className={s.row}>
              <button type="button" className={s.go} data-so="again">
                Play again
              </button>
              {share ? (
                <button type="button" className={s.ghost} onClick={share.onShare} data-so-share="">
                  <svg className={s.shareIcon} viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                    <path d="M10 2.5v10M6 6.2 10 2.5l4 3.7M4.5 9.5v6.5a1.5 1.5 0 0 0 1.5 1.5h8a1.5 1.5 0 0 0 1.5-1.5V9.5" />
                  </svg>
                  {share.label}
                </button>
              ) : (
                <button type="button" className={s.ghost} onClick={onClose}>
                  Done
                </button>
              )}
            </div>
          </div>
        </section>

        {/* What came while the game was on. The one button takes the person to it. */}
        <section className={s.sheet} data-sheet="away">
          <div className={s.fit} data-so-fit="">
            <p className={s.eyebrow} data-so="kept" />
            <h2 className={s.title} role="alert">
              {arrival?.title ?? gone.title}
            </h2>
            <button type="button" className={s.go} data-so="move" onClick={onMove}>
              {arrival?.move ?? gone.move}
            </button>
          </div>
        </section>
      </div>
    </div>,
    document.body,
  );
}
