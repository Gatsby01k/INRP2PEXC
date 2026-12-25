import 'server-only';
import { dealOnTheWay } from '../components/asked-deal.ts';
import { askedLines } from '../components/asked-lines.ts';
import { ASKED_WORDS, type AskedWords } from '../content/window/asked.ts';
import type { Lang } from '../i18n/lang.ts';
import { marketReading } from './market.ts';

/** A deal written on the site, as the doors on its way to a price print it (D-52). */
export interface AskedSlip {
  readonly side: 'sell' | 'buy';
  readonly lines: readonly (readonly [label: string, figure: string])[];
  readonly words: AskedWords;
}

/** The rate is worth a moment of a door's time and no more: past it, the slip says what was asked and not what it comes to. */
const RATE_WAIT_MS = 250;

/** The deal this person is on the way to (`?next=`), or null when they come with none that says how much. */
export async function askedSlip(next: string | null, lang: Lang): Promise<AskedSlip | null> {
  const deal = dealOnTheWay(next);
  if (deal?.amount === undefined) return null;
  const market = await Promise.race([marketReading(), new Promise<null>((r) => setTimeout(r, RATE_WAIT_MS, null))]);
  const words = ASKED_WORDS[lang];
  return { side: deal.direction === 'SELL_USDT' ? 'sell' : 'buy', lines: askedLines(deal, market, words), words };
}
