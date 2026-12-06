'use client';

import DayGame from '../../../(client)/_play/DayGame.tsx';
import type { KitId } from '../../../(client)/_play/kits.ts';

/** The day's game, opened from the home page's card: today's balls, the day's table, and the side chosen on the card. */
export default function HeroGame({ side, serverNow, signIn, onClose }: { side: KitId | undefined; serverNow: number; signIn: string; onClose: () => void }) {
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
    />
  );
}
