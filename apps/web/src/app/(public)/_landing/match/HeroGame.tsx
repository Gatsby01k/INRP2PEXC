'use client';

import DayGame from '../../../(client)/_play/DayGame.tsx';
import type { KitId } from '../../../(client)/_play/kits.ts';

/**
 * The day's game, opened from a public page — the home page's card, the game's page, a match's: today's balls, the day's
 * table, and the side chosen there. `onTable` is told when an innings went on the table, so a page that shows it reads it again.
 */
export default function HeroGame({ side, serverNow, signIn, onClose, onTable }: { side: KitId | undefined; serverNow: number; signIn: string; onClose: () => void; onTable?: (() => void) | undefined }) {
  return (
    <DayGame
      search={null}
      promise="Same balls for everybody today. Top score wears the Orange Cap."
      intro="Today’s balls"
      arrival={null}
      onMove={onClose}
      onClose={onClose}
      serverNow={serverNow}
      signIn={signIn}
      side={side}
      onTable={onTable}
    />
  );
}
