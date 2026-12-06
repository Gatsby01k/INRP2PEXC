import { type Prize, prizeOn } from '@inrp2p/robot/prize';
import { INDIA_MATCH_DAYS } from '../../../content/match-days.ts';
import { KITS, type RivalId, rivalKit } from './kits.ts';
import type { MatchStage } from './engine.ts';

/** A day India plays, as the game has it (ADR 0050): the side India meets, the match, and what the day's best share. */
export interface Match {
  readonly rival: RivalId;
  /** The match as the boards name it: "1st ODI · Delhi". */
  readonly name: string;
  /** What the day's best innings share (`@inrp2p/robot/prize`), or null for a day without a prize. */
  readonly prize: Prize | null;
}

/** India's match on an India calendar day (`YYYY-MM-DD`), if it plays one against a side the game has a kit for. */
export function matchOn(day: string): Match | null {
  const fixture = INDIA_MATCH_DAYS.find((m) => m.date === day);
  const rival = fixture ? rivalKit(fixture.rival) : null;
  if (!fixture || !rival) return null;
  return { rival, name: `${fixture.match} · ${fixture.city}`, prize: prizeOn(day) };
}

/** The prize as Bhai says it under Play. */
export const prizeLine = (prize: Prize): string => `Free to play. Today’s top ${prize.places} share ${prize.usdt} USDT.`;

/** The ground dressed for a match: the board names it, the boards carry it and the prize, the stands wear both sides. */
export function matchStage(match: Match): MatchStage {
  const home = KITS.india;
  const away = KITS[match.rival];
  return {
    board: `${home.short} v ${away.short}`,
    boards: `MATCH DAY · ${home.name} v ${away.name} · ${match.name} · ${match.prize ? `TOP ${match.prize.places} SHARE ${match.prize.usdt} USDT · ` : ''}NEVER PAY FIRST · `,
    home,
    away,
  };
}
