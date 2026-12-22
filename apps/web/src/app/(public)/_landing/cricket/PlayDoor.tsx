'use client';

import { type CSSProperties, lazy, type ReactNode, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import w from '../../../../components/window/window.module.css';
import type { KitId } from '../../../(client)/_play/kits.ts';
import { takeTelegramPass } from '../../../(client)/_play/telegram.ts';
import c from './cricket.module.css';

const HeroGame = lazy(() => import('./HeroGame.tsx'));
const fetchGame = () => void import('./HeroGame.tsx');

/** A side to bat for on a match day: its crest is drawn on the server, so the sides' drawings stay off the page's script. */
export interface Side {
  readonly id: KitId;
  readonly name: string;
  readonly crest: ReactNode;
  /** Its shirt, which its key is painted in. */
  readonly colour: string;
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
          <span aria-hidden="true">Bat for</span>
          {sides.map((side) => (
            <button key={side.id} type="button" className={`${w.key} ${c.sideKey}`} style={{ '--side': side.colour } as CSSProperties} onClick={() => setOpen({ side: side.id })} data-play="supercricket" data-side={side.id}>
              {side.crest}
              {side.name}
            </button>
          ))}
        </div>
      ) : (
        <button type="button" className={w.key} data-tone="black" onClick={() => setOpen({ side: undefined })} onPointerEnter={fetchGame} onFocus={fetchGame} data-play="supercricket">
          {label}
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
