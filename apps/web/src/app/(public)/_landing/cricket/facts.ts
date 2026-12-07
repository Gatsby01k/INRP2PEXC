import { type Prize, prizeOn } from '@inrp2p/robot/prize';
import { dayLabel } from '@inrp2p/robot/super-over';
import { type MatchFacts, type MatchPage, matchStatus } from '../../../../content/cricket.ts';

/**
 * What a match's public page says besides its fixture (ADR 0051): when it is, as a line and as a sentence says it, and
 * the prize of its day if the prize list has one. Pure: the page, its metadata and the sitemap read the same.
 */

/** "Sun 13 Dec", or a Test's "Thu 21 Jan – Mon 25 Jan". */
export function whenOf(page: MatchPage): string {
  const first = page.days[0]!;
  const last = page.days.at(-1)!;
  return first === last ? dayLabel(first) : `${dayLabel(first)} – ${dayLabel(last)}`;
}

/** The prize one of the match's days carries, if any. */
export function prizeOfMatch(page: MatchPage): Prize | null {
  for (const day of page.days) {
    const prize = prizeOn(day);
    if (prize) return prize;
  }
  return null;
}

export function factsOf(page: MatchPage, today: string): MatchFacts {
  const prize = prizeOfMatch(page);
  return {
    status: matchStatus(page, today),
    when: `${page.days.length > 1 ? 'from' : 'on'} ${dayLabel(page.days[0]!)}`,
    prize: prize ? { places: prize.places, usdt: prize.usdt } : null,
  };
}
