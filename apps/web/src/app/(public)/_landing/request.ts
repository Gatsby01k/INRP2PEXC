import type { Direction } from '@inrp2p/kernel';

/**
 * Where "Get a firm price" goes: the client app's Exchange screen, told the direction and amount the visitor already
 * chose — in USDT, or in rupees when that is what they typed. An empty or zero amount is left out rather than sent; the
 * screen asks for one.
 */
export function requestHref(appOrigin: string, direction: Direction, amount: string, currency: 'USDT' | 'INR' = 'USDT'): string {
  const params = new URLSearchParams({ direction: direction === 'SELL_USDT' ? 'sell' : 'buy' });
  if (/[1-9]/.test(amount)) {
    params.set('amount', amount);
    if (currency === 'INR') params.set('in', 'inr');
  }
  return `${appOrigin}/exchange?${params.toString()}`;
}
