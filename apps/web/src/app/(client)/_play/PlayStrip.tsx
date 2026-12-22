'use client';

import { Component, type ReactNode, lazy, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ArcLoader } from '@inrp2p/ui';
import { useWindow } from '../../../components/window/words.tsx';
import { say } from '../../../i18n/lang.ts';
import ball from '../../(public)/_landing/robot/stills/cricket-ball.webp';
import { bestScore } from './best.ts';
import styles from './play-strip.module.css';

const load = () => import('./DayGame.tsx');

/**
 * The game on the day's balls, with its table (ADR 0048): its code, its styles and Bhai's frames are fetched when
 * somebody asks to play, not before.
 */
export const DayGame = lazy(load);

/** Fetches the game ahead of opening it, for a way in that is not this strip (the game's own page, ADR 0048). */
export const loadGame = load;

/**
 * The way in to SuperCricket, on a stage where a request or a deal waits: a labelled button with the ball on it, in the dark of the
 * game's own scoreboard. A batter who has played is shown the score to beat. The game's code starts on its way as a
 * finger or a pointer reaches the button, and the game is opened (`onPlay`) once it is here — so a connection that drops
 * it leaves the person on the page with a button to try again, never on a broken one.
 *
 * `className` is the place the stage gives it: the strip fills that width and drops what it has no room for.
 */
export function PlayStrip({ onPlay, className }: { onPlay: () => void; className?: string | undefined }) {
  const x = useWindow().frame.play;
  const best = useSyncExternalStore(bestScore.subscribe, bestScore.read, bestScore.server);
  const [state, setState] = useState<'idle' | 'opening' | 'failed'>('idle');
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const warm = () => void load().catch(() => {});
  const play = () => {
    if (state === 'opening') return;
    setState('opening');
    load().then(
      () => {
        // The stage may have moved on while the game was on its way — to a price, to a question: then it is not opened.
        if (!here.current) return;
        setState('idle');
        onPlay();
      },
      () => {
        if (here.current) setState('failed');
      },
    );
  };
  return (
    <div className={className ? `${styles.slot} ${className}` : styles.slot}>
      <button type="button" className={styles.strip} onClick={play} onPointerEnter={warm} onFocus={warm} aria-busy={state === 'opening' || undefined} data-play="supercricket">
        <img className={styles.ball} src={ball.src} alt="" width={40} height={40} loading="lazy" decoding="async" />
        <span className={styles.words}>
          <span className={styles.name}>SuperCricket</span>
          <span className={styles.sub}>{state === 'failed' ? x.failed : best > 0 ? say(x.best, { runs: best }) : x.wait}</span>
        </span>
        <span className={styles.go}>{state === 'opening' ? <ArcLoader size="sm" tone="inherit" label={x.opening} /> : state === 'failed' ? x.again : x.go}</span>
      </button>
    </div>
  );
}

/**
 * The game is a pastime on a page where money moves. If it breaks — a phone that cannot draw it, a frame that will not
 * decode — it leaves (`onError`), and the page under it stays exactly as it was.
 */
export class GameBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(): void {
    this.props.onError();
  }

  override render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}
