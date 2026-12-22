'use client';

import { Fragment, lazy, type ReactNode, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { KitId } from '../../../(client)/_play/kits.ts';
import { takeTelegramPass } from '../../../(client)/_play/telegram.ts';
import s from '../../../supercricket/supercricket.module.css';
import c from './cricket.module.css';

const HeroGame = lazy(() => import('./HeroGame.tsx'));
const fetchGame = () => void import('./HeroGame.tsx');

/** A side to bat for on a match day: its crest is drawn on the server, so the sides' drawings stay off the page's script. */
export interface Side {
  readonly id: KitId;
  readonly name: string;
  readonly crest: ReactNode;
}

/**
 * The way into the game from its public pages (ADR 0051), and their one island: a button that plays today's balls, or —
 * on India's match day — the two sides, each a button that opens the game batting for it (their crests are drawn on the
 * server). The game's code is fetched on the tap, or as the pointer comes to the button, never with the page.
 *
 * Opened from Telegram's Play button (`#tg=…`, `_play/telegram.ts`) the game opens at once, as the button promised. When
 * it closes after an innings went on the table, the page reads the table again.
 */
export function PlayDoor({ sides, label, serverNow, signIn }: { readonly sides: readonly Side[] | null; readonly label: string; readonly serverNow: number; readonly signIn: string }) {
  const router = useRouter();
  const [open, setOpen] = useState<{ side: KitId | undefined } | null>(null);
  const changed = useRef(false);

  useEffect(() => {
    if (takeTelegramPass()) setOpen({ side: undefined });
  }, []);

  const close = useCallback(() => {
    setOpen(null);
    if (changed.current) {
      changed.current = false;
      router.refresh();
    }
  }, [router]);
  const onTable = useCallback(() => {
    changed.current = true;
  }, []);

  return (
    <>
      {sides ? (
        <div className={c.sides} role="group" aria-label="Bat for" onPointerEnter={fetchGame} onFocus={fetchGame}>
          <span className={c.batFor} aria-hidden="true">
            Bat for
          </span>
          {sides.map((side, i) => (
            <Fragment key={side.id}>
              {i === 1 ? (
                <span className={c.vs} aria-hidden="true">
                  v
                </span>
              ) : null}
              <button type="button" className={c.sideBtn} onClick={() => setOpen({ side: side.id })} data-play="supercricket" data-side={side.id}>
                {side.crest}
                <span>{side.name}</span>
              </button>
            </Fragment>
          ))}
        </div>
      ) : (
        <button type="button" className={s.cta} onClick={() => setOpen({ side: undefined })} onPointerEnter={fetchGame} onFocus={fetchGame} data-play="supercricket">
          {label}
          <svg viewBox="0 0 20 20" aria-hidden="true" className={s.arrow}>
            <path d="M4 10h11M11 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}
      {open ? (
        <Suspense fallback={null}>
          <HeroGame side={open.side} serverNow={serverNow} signIn={signIn} onClose={close} onTable={onTable} />
        </Suspense>
      ) : null}
    </>
  );
}
