import { describe, expect, it } from 'vitest';
import type { DollarFix } from '../src/server/premium-math.ts';
import { PREMIUM_FIGURES, RATE_FIGURES, cutToPaisa, fillFigures, lastDays, premiumFigures, rateFigures, rupeesFor, sayFirst, usdtFor } from '../src/server/rate-figures.ts';

/** 23 December 2026, 23:31 in India. */
const AT = new Date('2026-12-23T18:01:00.000Z');
const DOLLAR: DollarFix = { date: '2026-12-21', micro: 92_384_617n };
/** What the premium page is told: P2P 10.66% over that dollar, the exchanges 6.09%. */
const P2P = { micro: 102_235_000n, hundredths: 1066n };
const EXCHANGES = { micro: 98_010_000n, hundredths: 609n };

describe('the figures a rate page’s words name', () => {
  it('for a seller: the rate, a thousand USDT at it, and what the dollar’s rate leaves out', () => {
    expect(rateFigures('SELL_USDT', 102_237_500n, AT, DOLLAR)).toEqual({
      rate: '₹102.23',
      rupees: '₹102',
      sample: '1,000 USDT',
      worth: '₹1,02,230',
      day: '23 Dec 2026',
      when: '23:31 IST, 23 Dec 2026',
      dollar: '₹92.38',
      dollarRupees: '₹92',
      dollarWorth: '₹92,380',
      dollarDay: '21 Dec 2026',
      more: '₹9,850',
    });
  });

  it('for a buyer: the rate and what ten thousand rupees buy — never the dollar, which would only say India costs more', () => {
    expect(rateFigures('BUY_USDT', 102_240_000n, AT, DOLLAR)).toEqual({
      rate: '₹102.24',
      rupees: '₹102',
      sample: '₹10,000',
      worth: '97.81 USDT',
      day: '23 Dec 2026',
      when: '23:31 IST, 23 Dec 2026',
    });
  });

  it('leaves the dollar out while it is unknown, or while India pays about the same', () => {
    const plain = ['rate', 'rupees', 'sample', 'worth', 'day', 'when'];
    expect(Object.keys(rateFigures('SELL_USDT', 102_230_000n, AT, null))).toEqual(plain);
    // 2.99% over the dollar is not said; 3% is. Under the dollar is never said.
    expect(Object.keys(rateFigures('SELL_USDT', 102_990_000n, AT, { date: '2026-12-21', micro: 100_000_000n }))).toEqual(plain);
    expect(rateFigures('SELL_USDT', 103_000_000n, AT, { date: '2026-12-21', micro: 100_000_000n })['more']).toBe('₹3,000');
    expect(Object.keys(rateFigures('SELL_USDT', 90_000_000n, AT, DOLLAR))).toEqual(plain);
  });

  it('adds up on paper: the two worths differ by exactly the amount said', () => {
    const rupees = (text: string | undefined) => Number(text!.replace(/\D/g, ''));
    for (const rate of [95_160_001n, 99_999_999n, 102_237_500n, 109_005_000n]) {
      const f = rateFigures('SELL_USDT', rate, AT, DOLLAR);
      expect(rupees(f['worth']) - rupees(f['dollarWorth']), String(rate)).toBe(rupees(f['more']));
    }
  });

  it('never prints a rate over the market’s: it is cut to the paisa, as the sign over the window is', () => {
    expect(cutToPaisa(102_239_999n)).toBe(102_230_000n);
    expect(rateFigures('SELL_USDT', 102_239_999n, AT, null)['rate']).toBe('₹102.23');
  });

  it('never lets a title say more than the page gives a seller; a buyer’s rupees and the dollar’s are the nearest', () => {
    expect(rateFigures('SELL_USDT', 102_510_000n, AT, { date: '2026-12-23', micro: 92_849_800n })).toMatchObject({ rate: '₹102.51', rupees: '₹102', dollarRupees: '₹93' });
    expect(rateFigures('SELL_USDT', 102_999_999n, AT, null)['rupees']).toBe('₹102');
    expect(rateFigures('BUY_USDT', 103_105_000n, AT, null)['rupees']).toBe('₹103');
    expect(rateFigures('BUY_USDT', 103_510_000n, AT, null)['rupees']).toBe('₹104');
  });

  it('gives every name the words may use, and no other', () => {
    expect(new Set(Object.keys(rateFigures('SELL_USDT', 102_230_000n, AT, DOLLAR)))).toEqual(new Set(RATE_FIGURES));
    expect(new Set(Object.keys(premiumFigures({ p2p: P2P, exchanges: EXCHANGES, dollar: DOLLAR, at: AT })))).toEqual(new Set(PREMIUM_FIGURES));
  });
});

describe('the premium page’s figures', () => {
  const when = { dollar: '₹92.38', day: '23\u00a0Dec\u00a02026', when: '23:31 IST, 23 Dec 2026' };
  const p2p = { premium: '10.66%', usdt: '₹102.24' };
  const exchanges = { exchangesPremium: '6.09%', exchanges: '₹98.01' };

  it('are each market’s premium without its sign, its price, and the dollar’s', () => {
    expect(premiumFigures({ p2p: P2P, exchanges: EXCHANGES, dollar: DOLLAR, at: AT })).toEqual({ ...p2p, ...exchanges, ...when });
  });

  it('are those of the one market that is known', () => {
    expect(premiumFigures({ p2p: P2P, exchanges: null, dollar: DOLLAR, at: AT })).toEqual({ ...p2p, ...when });
    expect(premiumFigures({ p2p: null, exchanges: EXCHANGES, dollar: DOLLAR, at: AT })).toEqual({ ...exchanges, ...when });
  });

  it('are none of a market with no premium: “costs more” would not be true of it', () => {
    const under = { micro: 92_000_000n, hundredths: -41n };
    expect(premiumFigures(null)).toEqual({});
    expect(premiumFigures({ p2p: P2P, exchanges: under, dollar: DOLLAR, at: AT })).toEqual({ ...p2p, ...when });
    expect(premiumFigures({ p2p: under, exchanges: { micro: DOLLAR.micro, hundredths: 0n }, dollar: DOLLAR, at: AT })).toEqual({});
  });
});

describe('saying a sentence with its figures', () => {
  it('fills every name, or says nothing: braces are never printed', () => {
    expect(fillFigures('1 USDT is {rate} today', { rate: '₹102.23' })).toBe('1 USDT is ₹102.23 today');
    expect(fillFigures('{rate}, not {dollar}', { rate: '₹102.23' })).toBeNull();
    expect(fillFigures('no figure at all', {})).toBe('no figure at all');
  });

  it('takes the first version whose figures are all known, then the page’s own words', () => {
    const versions = ['{rate}, not {dollar}', '{rate} in India'];
    expect(sayFirst(versions, { rate: 'R', dollar: 'D' }, 'own')).toBe('R, not D');
    expect(sayFirst(versions, { rate: 'R' }, 'own')).toBe('R in India');
    expect(sayFirst(versions, {}, 'own')).toBe('own');
    expect(sayFirst([], { rate: 'R' }, 'own')).toBe('own');
  });
});

describe('amounts at the market’s rate', () => {
  it('are rupees to the paisa in lakhs, and USDT to the cent in thousands', () => {
    expect(rupeesFor(1, 102_230_000n)).toBe('₹102.23');
    expect(rupeesFor(10_000, 102_230_000n)).toBe('₹10,22,300.00');
    expect(usdtFor(1_000, 102_240_000n)).toBe('9.78 USDT');
    expect(usdtFor(1_000_000, 102_240_000n)).toBe('9,780.91 USDT');
  });
});

describe('the last days of the rate', () => {
  const history = [
    { day: '2026-12-19', mid: '102.570000' },
    { day: '2026-12-20', mid: '102.666000' },
    { day: '2026-12-22', mid: '101.349000' },
    { day: '2026-12-23', mid: '101.349900' },
  ];

  it('are newest first, each with its move from the day before, taken between the figures shown', () => {
    expect(lastDays(history, 7)).toEqual([
      { day: '2026-12-23', rate: '₹101.35', change: '₹0.00' },
      // Nothing is recorded for the 21st, so the 22nd has no day before it to move from.
      { day: '2026-12-22', rate: '₹101.35', change: null },
      { day: '2026-12-20', rate: '₹102.67', change: '+₹0.10' },
      { day: '2026-12-19', rate: '₹102.57', change: null },
    ]);
  });

  it('are as many as asked for, the oldest of them still moved from the day before it', () => {
    expect(lastDays(history, 3).map((d) => [d.day, d.change])).toEqual([
      ['2026-12-23', '₹0.00'],
      ['2026-12-22', null],
      ['2026-12-20', '+₹0.10'],
    ]);
    expect(lastDays([], 7)).toEqual([]);
  });

  it('say a fall with a true minus', () => {
    expect(lastDays([{ day: '2026-12-22', mid: '102.67' }, { day: '2026-12-23', mid: '101.35' }], 1)[0]?.change).toBe('−₹1.32');
  });
});
