import { CLOSE_REASON_TEXT, type CloseReason, type OrderSummary } from '@inrp2p/traders';
import type { OrderWords } from '../../../../content/window/orders.ts';

/** Notes some paths write in place of a named reason, and the reason each of them is. */
const SAME: Readonly<Record<string, CloseReason>> = {
  'The other client is no longer waiting.': 'REQUEST_CLOSED',
  'A new quote replaced it.': 'REQUEST_CLOSED',
};

/** The reason an order closed for, where the system named it; null for a note somebody wrote. */
function reasonOf(o: Pick<OrderSummary, 'status' | 'closeNote'>): keyof OrderWords['over']['why'] | null {
  if (o.status === 'DECLINED') return 'DECLINED';
  if (o.status === 'EXPIRED') return 'OFFER_EXPIRED';
  if (!o.closeNote) return null;
  return SAME[o.closeNote] ?? (Object.keys(CLOSE_REASON_TEXT) as CloseReason[]).find((r) => CLOSE_REASON_TEXT[r] === o.closeNote) ?? null;
}

/**
 * Why an order closed, in the words the page speaks. A note somebody wrote by hand is kept beside it as it was written:
 * it says something no phrase of ours does.
 */
export function whyOver(o: Pick<OrderSummary, 'status' | 'closeNote'>, x: OrderWords['over']): { readonly line: string; readonly note: string | null } {
  const reason = reasonOf(o);
  return reason ? { line: x.why[reason], note: null } : { line: x.plain, note: o.closeNote };
}
