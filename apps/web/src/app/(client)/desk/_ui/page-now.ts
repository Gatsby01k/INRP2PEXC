import type { DeskPriceView, DeskSummary } from '@inrp2p/traders';

export type DeskPrices = Readonly<Record<'SELL_USDT' | 'BUY_USDT', DeskPriceView | null>>;

/** What whoever opens the desk's address finds there now. A draft has no page, and one INRP2P has hidden opens for nobody. */
export function pageNow({ status, pageHiddenReason }: Pick<DeskSummary, 'status' | 'pageHiddenReason'>, prices: DeskPrices): { readonly up: boolean; readonly says: string } {
  if (pageHiddenReason !== null) return { up: false, says: 'INRP2P has hidden it. Nobody can open it now.' };
  if (status === 'DRAFT') return { up: false, says: 'Nobody sees it until you take your desk live.' };
  if (status !== 'LIVE') return { up: true, says: 'Clients can open it. It says you take no deals now.' };
  if (!Object.values(prices).some((p) => p?.offered && p.rate !== null)) return { up: true, says: 'Clients can open it. It has no price of yours now.' };
  return { up: true, says: 'Whoever opens it gets your price at once and deals with you.' };
}
