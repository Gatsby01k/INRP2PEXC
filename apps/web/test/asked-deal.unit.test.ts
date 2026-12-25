import { describe, expect, it } from 'vitest';
import { Money, rateAlertPayload, readRateAlertPayload } from '@inrp2p/kernel';
import { rateDealPath } from '@inrp2p/robot';
import { requestHref } from '../src/app/(public)/_landing/request.ts';
import { askedAgain, askedDeal, dealOnTheWay, dealPath, keptExchangePath } from '../src/components/asked-deal.ts';
import { LANG_PARAM } from '../src/i18n/lang.ts';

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

describe('the deal behind a rate alert’s key (ADR 0056)', () => {
  /** From the site's slip through Telegram's link to the key under Bhai's message, and back onto the Exchange's slip. */
  const back = (direction: 'SELL_USDT' | 'BUY_USDT', currency: 'USDT' | 'INR', typed: string, lang: 'en' | 'hi' | 'hg' = 'en') => {
    const payload = rateAlertPayload({ direction, priceMicro: 104_000_000n, lang, amount: { currency, minor: Money.parse(typed, currency).minor } })!;
    return new URL(rateDealPath(readRateAlertPayload(payload)!), 'https://app.example');
  };

  it('is the one that stood on the site’s slip, whichever way it was typed', () => {
    for (const [direction, currency, typed, amount] of [
      ['SELL_USDT', 'USDT', '500', '500'], ['BUY_USDT', 'INR', '50000', '50000'], ['SELL_USDT', 'USDT', '1250.50', '1250.5'], ['BUY_USDT', 'USDT', '0.01', '0.01'],
      ['SELL_USDT', 'INR', '99999999.99', '99999999.99'], ['SELL_USDT', 'USDT', '783641640.96', undefined], ['SELL_USDT', 'USDT', '783641640.95', '783641640.95'],
    ] as const) {
      const link = back(direction, currency, typed);
      expect(askedDeal(Object.fromEntries(link.searchParams)), typed).toEqual({ direction, ...(amount === undefined ? {} : { amount, ...(currency === 'INR' ? { inr: true } : {}) }) });
      expect(`${link.pathname}${link.search}`, typed).toBe(dealPath({ direction, amount, inr: currency === 'INR' }));
    }
  });

  it('goes with the person through signing in, and brings the language of the site along', () => {
    const link = back('BUY_USDT', 'INR', '50000', 'hi');
    expect(link.searchParams.get(LANG_PARAM)).toBe('hi');
    expect(keptExchangePath(link.searchParams)).toBe('/exchange?direction=buy&amount=50000&in=inr');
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
