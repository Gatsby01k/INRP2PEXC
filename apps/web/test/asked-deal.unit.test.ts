import { describe, expect, it } from 'vitest';
import { requestHref } from '../src/app/(public)/_landing/request.ts';
import { askedAgain, askedDeal, dealOnTheWay, dealPath, keptExchangePath } from '../src/components/asked-deal.ts';

const kept = (query: string) => keptExchangePath(new URLSearchParams(query));

/**
 * The deal written on the public site goes with the person to the price (DECISIONS D-52): the gate keeps it, the doors
 * print it, the Exchange's slip starts from it. All of them read it with these.
 */
describe('a deal asked for before there is an account', () => {
  it('is read from the Exchange’s address as it was typed', () => {
    expect(askedDeal({ direction: 'sell', amount: '500' })).toEqual({ direction: 'SELL_USDT', amount: '500' });
    expect(askedDeal({ direction: 'buy', amount: '10000', in: 'inr' })).toEqual({ direction: 'BUY_USDT', amount: '10000', inr: true });
    expect(askedDeal({ direction: 'sell', amount: '50000', in: 'inr', rate: '92.5' })).toEqual({ direction: 'SELL_USDT', amount: '50000', inr: true, rate: '92.5' });
    // The direction alone is worth keeping: "Buy USDT" is not "Sell USDT".
    expect(askedDeal({ direction: 'buy' })).toEqual({ direction: 'BUY_USDT' });
    // An amount with no direction is a sale: that is what the slip opens as.
    expect(askedDeal({ amount: '250.5' })).toEqual({ direction: 'SELL_USDT', amount: '250.5' });
  });

  it('leaves out whatever is not a whole value, and is nothing when nothing is left', () => {
    for (const amount of ['0', '0.00', '-5', '1e6', '1,000', '12.', '.5', '1.1234567', '1'.repeat(16), '<b>', ' 5', '']) expect(askedDeal({ direction: 'sell', amount }), amount).toEqual({ direction: 'SELL_USDT' });
    expect(askedDeal({ direction: 'sell', amount: '100.555', in: 'inr' })).toEqual({ direction: 'SELL_USDT' });
    expect(askedDeal({ direction: 'sell', amount: ['5', '6'] })).toEqual({ direction: 'SELL_USDT' });
    expect(askedDeal({ direction: 'sideways' })).toBeNull();
    expect(askedDeal({})).toBeNull();
    // A price of one's own is of a deal: alone it names none.
    expect(askedDeal({ rate: '95' })).toBeNull();
    expect(askedDeal({ direction: 'sell', amount: '5', rate: '95.12345' })).toEqual({ direction: 'SELL_USDT', amount: '5' });
  });

  it('is written back the way it was read', () => {
    for (const path of ['/exchange?direction=sell&amount=500', '/exchange?direction=buy&amount=10000&in=inr', '/exchange?direction=sell&amount=12.5&rate=98.4', '/exchange?direction=buy']) {
      expect(dealPath(dealOnTheWay(path)!), path).toBe(path);
    }
    // What a form holds halfway through typing.
    expect(dealPath({ direction: 'SELL_USDT', amount: '12.', rate: '9' })).toBe('/exchange?direction=sell&amount=12');
    expect(dealPath({ direction: 'SELL_USDT', amount: '', inr: true })).toBe('/exchange?direction=sell');
  });

  it('is what the site’s own keys lead to', () => {
    for (const [amount, currency] of [['500', 'USDT'], ['100000', 'INR'], ['2500.5', 'USDT']] as const) {
      const link = new URL(requestHref('https://app.example', 'SELL_USDT', amount, currency));
      expect(`${link.pathname}${link.search}`).toBe(dealPath({ direction: 'SELL_USDT', amount, inr: currency === 'INR' }));
    }
  });
});

describe('what of the Exchange’s address is kept for after signing in', () => {
  it('is the deal on it, and nothing else a link may carry', () => {
    expect(kept('direction=sell&amount=500')).toBe('/exchange?direction=sell&amount=500');
    expect(kept('utm_source=x&direction=buy&amount=10000&in=inr&lang=hi&_rsc=1&next=//evil.example')).toBe('/exchange?direction=buy&amount=10000&in=inr');
    expect(kept('direction=sell&amount=%3Cscript%3E')).toBe('/exchange?direction=sell');
  });

  it('is the client’s own request to be written again (ADR 0033)', () => {
    expect(kept('again=TR-261225-0004&own=1')).toBe('/exchange?again=TR-261225-0004&own=1');
    expect(kept('again=TR-261225-0004')).toBe('/exchange?again=TR-261225-0004');
    expect(kept('again=../x')).toBeNull();
    expect(askedAgain({ again: 'TR-261225-0004' })).toBe('TR-261225-0004');
    expect(askedAgain({ again: ['TR-1', 'TR-2'] })).toBeNull();
  });

  it('is nothing for the Exchange itself, where signing in leads anyway', () => {
    for (const query of ['', 'lang=hi', 'telegram=linked', 'own=1', 'amount=0', 'direction=up']) expect(kept(query), query).toBeNull();
  });

  it('is told apart from any other way back', () => {
    expect(dealOnTheWay('/exchange?direction=sell&amount=500')).toEqual({ direction: 'SELL_USDT', amount: '500' });
    for (const next of [null, undefined, '/exchange', '/exchange?again=TR-1', '/desks/konkan?direction=sell&amount=5', '/exchangex?amount=5']) expect(dealOnTheWay(next), String(next)).toBeNull();
  });
});
