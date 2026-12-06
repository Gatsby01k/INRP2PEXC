'use client';

import { Fragment, lazy, type ReactNode, Suspense, useState } from 'react';
import type { KitId } from '../../../(client)/_play/kits.ts';
import styles from './match.module.css';

const HeroGame = lazy(() => import('./HeroGame.tsx'));
const fetchGame = () => void import('./HeroGame.tsx');

/** A side the card offers on a match day: its crest is drawn on the server, so the sides' drawings stay off the page's script. */
export interface CardSide {
  readonly id: KitId;
  readonly name: string;
  readonly crest: ReactNode;
}

/** India's match today, as the card says it. */
export interface CardMatch {
  /** "Match day · 1st ODI · Delhi" */
  readonly eyebrow: string;
  /** India, then its rival. */
  readonly sides: readonly CardSide[];
  /** The day's prize — "Today’s top 30 share 500 USDT" — or null. */
  readonly prize: string | null;
}

/**
 * SuperCricket's way in from the home page, under the converter (ADR 0050): a card, and the game only once somebody
 * asks for it — its code is fetched on the tap (or as the pointer comes to the card), never with the page. On a normal
 * day it is two lines and Play — in the week before a prize day its first line says the day and the prize (`soon`). On
 * India's match day it is the match: India and its rival face to face, each a button that opens the game batting for that
 * side, and the day's prize.
 */
export function GameCard({ match, soon = null, serverNow, signIn }: { match: CardMatch | null; soon?: string | null; serverNow: number; signIn: string }) {
  const [open, setOpen] = useState<{ side: KitId | undefined } | null>(null);
  return (
    <div className={styles.card} data-match={match ? '' : undefined} data-testid="game-card" onPointerEnter={fetchGame} onFocus={fetchGame}>
      <p className={styles.cardEyebrow}>{match ? match.eyebrow : (soon ?? 'SuperCricket · Orange Cap')}</p>
      {match ? (
        <>
          <div className={styles.sides} role="group" aria-label="Bat for">
            {match.sides.map((side, i) => (
              <Fragment key={side.id}>
                {i === 1 ? <span className={styles.vs}>v</span> : null}
                <button type="button" className={styles.side} onClick={() => setOpen({ side: side.id })}>
                  {side.crest}
                  <span>{side.name}</span>
                </button>
              </Fragment>
            ))}
          </div>
          <p className={styles.cardLine}>
            Free to play.{match.prize ? <> <b>{match.prize}.</b></> : ' Same balls for everybody today.'}
          </p>
        </>
      ) : (
        <>
          <p className={styles.cardTitle}>Bat with Bhai</p>
          <button type="button" className={styles.play} onClick={() => setOpen({ side: undefined })}>
            Play
          </button>
        </>
      )}
      {open ? (
        <Suspense fallback={null}>
          <HeroGame side={open.side} serverNow={serverNow} signIn={signIn} onClose={() => setOpen(null)} />
        </Suspense>
      ) : null}
    </div>
  );
}
