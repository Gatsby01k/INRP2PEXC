import { describe, expect, it } from 'vitest';
import {
  type RateAlertAsk, mayTellRate, ratePriceWords, rateAlertPayload, rateAlertStart, rateAlertStep, rateReached, readRateAlertPayload,
} from '../src/rate-alert.ts';

const RUPEE = 1_000_000n;
/** Rupees to the paisa, in micro-rupees. */
const rs = (rupees: bigint, paise = 0n): bigint => rupees * RUPEE + paise * 10_000n;
/** An instant said in India's own time. */
const ist = (day: string, time: string): Date => new Date(`${day}T${time}:00+05:30`);

describe('what a rate alert’s link carries (ADR 0056)', () => {
  const asks: readonly RateAlertAsk[] = [
    { direction: 'SELL_USDT', priceMicro: rs(104n), lang: 'en', amount: null },
    { direction: 'SELL_USDT', priceMicro: rs(104n, 50n), lang: 'hi', amount: { currency: 'USDT', minor: 500_000_000n } },
    { direction: 'BUY_USDT', priceMicro: rs(103n), lang: 'hg', amount: { currency: 'INR', minor: 1_000_000n } },
    { direction: 'BUY_USDT', priceMicro: rs(99n, 1n), lang: 'en', amount: { currency: 'USDT', minor: 10_000n } },
    // The most it can say: the highest price and the largest amounts four and seven digits of base 36 hold.
    { direction: 'SELL_USDT', priceMicro: 1_679_615n * 10_000n, lang: 'hi', amount: { currency: 'INR', minor: 78_364_164_095n } },
  ];

  it('comes back as it was asked: the side, the price, the language and the deal on the slip', () => {
    for (const ask of asks) expect(readRateAlertPayload(rateAlertPayload(ask)!)).toEqual(ask);
    expect(rateAlertPayload(asks[0]!)).toBe('rse080w');
    expect(rateAlertPayload(asks[1]!)).toBe('rsh082au12kw');
  });

  it('is what Telegram takes, and never what the bot reads as a link code or as the game', () => {
    for (const ask of asks) {
      const payload = rateAlertPayload(ask)!;
      expect(payload).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
      expect(payload.length).toBeLessThanOrEqual(15);
      expect(payload).not.toMatch(/^[A-Za-z0-9_-]{16,64}$/);
      expect(payload).not.toBe('play');
    }
    expect(rateAlertPayload(asks[4]!)).toHaveLength(15);
  });

  it('cuts an amount past two decimals, and leaves out one it cannot hold — the price still goes', () => {
    const with_ = (amount: RateAlertAsk['amount']) => readRateAlertPayload(rateAlertPayload({ direction: 'SELL_USDT', priceMicro: rs(104n), lang: 'en', amount })!);
    expect(with_({ currency: 'USDT', minor: 12_345_678n })!.amount).toEqual({ currency: 'USDT', minor: 12_340_000n });
    expect(with_({ currency: 'USDT', minor: 9_999n })!.amount).toBeNull();
    expect(with_({ currency: 'INR', minor: 0n })!.amount).toBeNull();
    expect(with_({ currency: 'INR', minor: 78_364_164_096n })).toEqual({ direction: 'SELL_USDT', priceMicro: rs(104n), lang: 'en', amount: null });
  });

  it('has no link for a price that is none, or longer than it can write', () => {
    for (const priceMicro of [0n, -RUPEE, 9_999n, 1_679_616n * 10_000n]) expect(rateAlertPayload({ direction: 'SELL_USDT', priceMicro, lang: 'en', amount: null })).toBeNull();
  });

  it('reads nothing into anything else', () => {
    const code = 'rse080wu0dw2kQx9ZbT_a1'; // 22 characters, as a link code is, and it begins like an alert
    for (const other of ['', 'play', 'r', 'rs', 'rse', 'rse080', 'rse0000', 'rxe080w', 'rsx080w', 'RSE080W', 'rse080wu', 'rse080wu0', 'rse080wu00dw', 'rse080wx1', 'rse080wu12345678', 'rse080w ', ' rse080w', 'rse080w\n', 'rse08-w', code]) {
      expect(readRateAlertPayload(other), JSON.stringify(other)).toBeNull();
    }
  });
});

describe('when the market has come to the price', () => {
  it('is at or over it for somebody selling USDT', () => {
    expect(rateReached('SELL_USDT', rs(104n), rs(103n, 99n))).toBe(false);
    expect(rateReached('SELL_USDT', rs(104n), rs(104n))).toBe(true);
    expect(rateReached('SELL_USDT', rs(104n), rs(105n, 20n))).toBe(true);
    // A micro-rupee short is short: nobody is told of a price that is not there.
    expect(rateReached('SELL_USDT', rs(104n), rs(104n) - 1n)).toBe(false);
  });

  it('is at or under it for somebody buying', () => {
    expect(rateReached('BUY_USDT', rs(103n), rs(103n, 1n))).toBe(false);
    expect(rateReached('BUY_USDT', rs(103n), rs(103n))).toBe(true);
    expect(rateReached('BUY_USDT', rs(103n), rs(101n, 90n))).toBe(true);
    expect(rateReached('BUY_USDT', rs(103n), rs(103n) + 1n)).toBe(false);
  });
});

describe('the price the site offers', () => {
  it('starts at the nearest half-rupee that is at least half a rupee better than today’s', () => {
    expect(rateAlertStart('SELL_USDT', rs(103n, 2n))).toBe(rs(104n));
    expect(rateAlertStart('SELL_USDT', rs(103n))).toBe(rs(103n, 50n));
    expect(rateAlertStart('SELL_USDT', rs(103n, 50n))).toBe(rs(104n));
    expect(rateAlertStart('SELL_USDT', rs(103n, 51n))).toBe(rs(104n, 50n));
    expect(rateAlertStart('BUY_USDT', rs(103n, 72n))).toBe(rs(103n));
    expect(rateAlertStart('BUY_USDT', rs(103n))).toBe(rs(102n, 50n));
    expect(rateAlertStart('BUY_USDT', rs(103n, 49n))).toBe(rs(102n, 50n));
  });

  it('is better than today’s at every paisa of a rupee, by half a rupee at least and under a whole one', () => {
    for (let paise = 0n; paise < 100n; paise++) {
      const market = rs(103n, paise);
      for (const direction of ['SELL_USDT', 'BUY_USDT'] as const) {
        const price = rateAlertStart(direction, market);
        const better = direction === 'SELL_USDT' ? price - market : market - price;
        expect(better >= rs(0n, 50n) && better < rs(1n), `${direction} at 103.${paise}`).toBe(true);
        expect(price % rs(0n, 50n)).toBe(0n);
        expect(rateReached(direction, price, market)).toBe(false);
      }
    }
  });

  it('moves by half a rupee, never to a price the market gives already and never more than ten rupees away', () => {
    const market = rs(103n, 2n);
    expect(rateAlertStep('SELL_USDT', rs(104n), market, 'UP')).toBe(rs(104n, 50n));
    expect(rateAlertStep('SELL_USDT', rs(104n), market, 'DOWN')).toBe(rs(103n, 50n));
    expect(rateAlertStep('SELL_USDT', rs(103n, 50n), market, 'DOWN')).toBeNull();
    expect(rateAlertStep('SELL_USDT', rs(113n), market, 'UP')).toBeNull();
    expect(rateAlertStep('BUY_USDT', rs(102n, 50n), market, 'DOWN')).toBe(rs(102n));
    expect(rateAlertStep('BUY_USDT', rs(102n, 50n), market, 'UP')).toBe(rs(103n));
    expect(rateAlertStep('BUY_USDT', rs(103n), market, 'UP')).toBeNull();
    expect(rateAlertStep('BUY_USDT', rs(93n, 50n), market, 'DOWN')).toBeNull();
    expect(rateAlertStep('BUY_USDT', rs(0n, 50n), rs(1n), 'DOWN')).toBeNull();
    // The market moved off while the page was open: the way back to it is there, the way further is not.
    expect(rateAlertStep('SELL_USDT', rs(113n), rs(102n, 40n), 'DOWN')).toBe(rs(112n, 50n));
    expect(rateAlertStep('SELL_USDT', rs(113n), rs(102n, 40n), 'UP')).toBeNull();
    expect(rateAlertStep('BUY_USDT', rs(93n), rs(104n), 'UP')).toBe(rs(93n, 50n));
    expect(rateAlertStep('BUY_USDT', rs(93n), rs(104n), 'DOWN')).toBeNull();
  });

  it('is said with paise only where there are any', () => {
    expect(ratePriceWords(rs(104n))).toBe('104');
    expect(ratePriceWords(rs(104n, 50n))).toBe('104.50');
    expect(ratePriceWords(rs(99n, 5n))).toBe('99.05');
    expect(ratePriceWords(rs(1_240n))).toBe('1,240');
  });
});

describe('when somebody may be written to', () => {
  it('is any hour India is awake, whenever they asked', () => {
    expect(mayTellRate(ist('2026-12-27', '08:00'), ist('2026-12-25', '14:00'))).toBe(true);
    expect(mayTellRate(ist('2026-12-27', '22:59'), ist('2026-12-26', '02:00'))).toBe(true);
  });

  it('is not the night for somebody who asked by day', () => {
    expect(mayTellRate(ist('2026-12-25', '23:00'), ist('2026-12-25', '22:55'))).toBe(false);
    expect(mayTellRate(ist('2026-12-26', '03:00'), ist('2026-12-25', '14:00'))).toBe(false);
    expect(mayTellRate(ist('2026-12-26', '07:59'), ist('2026-12-25', '14:00'))).toBe(false);
  });

  it('is the very night they asked in, and no later one', () => {
    const asked = ist('2026-12-26', '01:10');
    expect(mayTellRate(ist('2026-12-26', '01:15'), asked)).toBe(true);
    expect(mayTellRate(ist('2026-12-26', '07:55'), asked)).toBe(true);
    expect(mayTellRate(ist('2026-12-26', '23:30'), asked)).toBe(false);
    expect(mayTellRate(ist('2026-12-27', '01:10'), asked)).toBe(false);
    // Asked at 23:40, before midnight: the same night runs on till 08:00.
    expect(mayTellRate(ist('2026-12-26', '04:00'), ist('2026-12-25', '23:40'))).toBe(true);
  });
});
