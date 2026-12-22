import { Money } from '@inrp2p/kernel';
import { formatUsdtHeadline } from '@inrp2p/ui/format';
import { say } from '../../i18n/lang.ts';
import type { FrameWords } from './frame.ts';

/** A deal as a passbook's line names it: "Sold 500 USDT" once it is done, and "Sell 500 USDT" while it runs or if it never came to be. */
export function dealName(frame: Pick<FrameWords, 'sold' | 'bought' | 'sale' | 'purchase'>, deal: { readonly direction: 'SELL_USDT' | 'BUY_USDT'; readonly status: string; readonly usdt: string }): string {
  const sell = deal.direction === 'SELL_USDT';
  const words = deal.status === 'COMPLETED' ? (sell ? frame.sold : frame.bought) : sell ? frame.sale : frame.purchase;
  return say(words, { amount: formatUsdtHeadline(Money.parse(deal.usdt, 'USDT'), { unit: false }) });
}
