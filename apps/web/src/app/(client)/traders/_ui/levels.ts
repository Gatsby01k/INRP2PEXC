import type { LevelView, TraderHome } from '@inrp2p/traders';
import { isZero } from './format.ts';

/**
 * ADR 0040: how a trader starts under the programme as it stands — read from the projection alone, so every screen says
 * the same. With no reserve to start, the first level's own limit is what a new trader deals within; the next level that
 * allows more is what completed deals lead to. Otherwise the reserve is the way in, as before.
 */
export interface StartTerms {
  /** The programme asks for no Security Reserve to start, and its first level lets a trader deal without one. */
  readonly noReserve: boolean;
  /** One deal a new trader may take with no reserve, as a decimal; null when the programme asks for a reserve first. */
  readonly startDeal: string | null;
  /** The next level that allows more without a reserve, and what it asks for. */
  readonly next: { readonly deal: string; readonly deals: number; readonly days: number } | null;
  /** What each USDT of reserve adds to one deal at the first level. */
  readonly dealX: number | null;
}

export function startTermsOf(levels: readonly LevelView[] | null, programmeReserve: string | null): StartTerms {
  const first = levels?.[0] ?? null;
  const noReserve = programmeReserve !== null && isZero(programmeReserve) && first !== null && !isZero(first.baseDeal);
  if (!noReserve) return { noReserve: false, startDeal: null, next: null, dealX: first?.dealX ?? null };
  const higher = levels!.slice(1).find((l) => Number(l.baseDeal) > Number(first.baseDeal));
  return {
    noReserve: true,
    startDeal: first.baseDeal,
    next: higher ? { deal: higher.baseDeal, deals: higher.deals, days: higher.days } : null,
    dealX: first.dealX,
  };
}

export const startTerms = (home: TraderHome): StartTerms => startTermsOf(home.levels, home.programmeReserve);

/** "10 deals and 7 days", "10 deals", "7 days" — what a level asks for, as a person says it. */
export function levelAsk(deals: number, days: number): string {
  const d = deals > 0 ? `${deals} ${deals === 1 ? 'deal' : 'deals'}` : '';
  const t = days > 0 ? `${days} ${days === 1 ? 'day' : 'days'}` : '';
  return d && t ? `${d} and ${t}` : d || t;
}
