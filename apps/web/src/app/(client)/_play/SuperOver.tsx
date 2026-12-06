'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from '../_workspace/icons.tsx';
import { type Game, mount } from './engine.ts';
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

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Super Over with Bhai, played while a request waits for its price.
 *
 * A game here has one job besides being a game: never to cost the person the deal they came for. So the wait stays in
 * sight (`search`, the stage's own chip), Bhai says that the search goes on (`promise`), and the moment something comes
 * (`arrival`) the ball in the air is called off, the runs are kept, and the board, a title and one button say what came.
 *
 * It is a modal dialog over the page — the whole screen on a phone. The markup below is the stage the game plays on
 * (`engine.ts`): the game fills the elements named with `data-so` and leaves the rest alone, and this component never
 * writes into those. It arrives only when asked for (`PlayStrip`).
 */
export default function SuperOver({
  search,
  promise,
  arrival,
  onMove,
  onClose,
}: {
  /** The wait, as the stage's chip says it — "Searching · 12:05" — or null once there is none. */
  search: string | null;
  /** Bhai's word that the search goes on while the person bats. */
  promise: string;
  arrival: Arrival | null;
  /** The arrival's button. */
  onMove: () => void;
  onClose: () => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const game = useRef<Game | null>(null);
  const leave = useRef(onClose);
  leave.current = onClose;

  useLayoutEffect(() => {
    const root = stage.current;
    if (!root) return;
    const made = mount({ root, pictures: PICTURES, classes: { plus: s.plus ?? 'plus', tag: s.tag ?? 'tag' }, onCrash: () => leave.current() });
    game.current = made;
    return () => {
      game.current = null;
      made.destroy();
    };
  }, []);

  // Something came: the game makes way for it. By its key, so a page that looks again does not announce it twice. If it
  // goes again before the person answers — a price that ran out, a buyer who left — the board says the search is on.
  const board = useRef(arrival?.board);
  board.current = arrival?.board;
  const arrived = arrival?.key ?? null;
  const stopped = useRef(false);
  useEffect(() => {
    if (arrived && board.current) {
      stopped.current = true;
      game.current?.makeWay(board.current);
    } else if (stopped.current) game.current?.makeWay(['STILL LOOKING', 'LOOKING']);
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
      aria-label="Super Over with Bhai"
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

        <section className={s.sheet} data-sheet="intro">
          <div className={s.fit} data-so-fit="">
            <p className={s.eyebrow} data-so="eyebrow" data-spare="" />
            <h2 className={s.title}>Super Over with&nbsp;Bhai</h2>
            <p className={s.lede}>Chase every over. Three wickets. How far can you go?</p>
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
            <p className={s.verdict} data-so="verdict" />
            <p className={s.stats} data-so="stats" data-spare="" />
            <div className={s.row}>
              <button type="button" className={s.go} data-so="again">
                Play again
              </button>
              <button type="button" className={s.ghost} onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        </section>

        {/* What came while the game was on. The one button takes the person to it. */}
        <section className={s.sheet} data-sheet="away">
          <div className={s.fit} data-so-fit="">
            <p className={s.eyebrow} data-so="kept" />
            <h2 className={s.title} role="alert">
              {arrival?.title ?? 'That one is gone. I’m still looking.'}
            </h2>
            <button type="button" className={s.go} data-so="move" onClick={onMove}>
              {arrival?.move ?? 'Back to my request'}
            </button>
          </div>
        </section>
      </div>
    </div>,
    document.body,
  );
}
