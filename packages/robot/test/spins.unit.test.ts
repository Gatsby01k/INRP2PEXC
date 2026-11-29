import { describe, expect, it } from 'vitest';
import { COINS, ODDS_PER_MILLION, REEL_SYMBOLS, drawSpin, istDay, payFor } from '../src/spins.ts';

/**
 * Bhai Pot's reels (ADR 0037), held to their promises: the odds are what is published, every spin pays something, a pair
 * looks like a pair and a miss like a miss, and money is paid only where a prize is set — or a pot exists.
 */

/** A script for the server's dice: the first number decides the payout, the rest which symbols show it. */
const script = (...xs: number[]) => {
  let i = 0;
  return (n: number) => {
    const x = xs[i++] ?? 0;
    if (x < 0 || x >= n) throw new Error(`scripted ${x} outside 0..${n - 1}`);
    return x;
  };
};

const o = ODDS_PER_MILLION;
const policy = { prizeSixMinor: 500_000_000n, prizeRupeesMinor: 2_000_000n };

describe('the draw', () => {
  it('keeps the published odds as the boundaries of one number out of a million', () => {
    expect(drawSpin(script(0)).outcome).toBe('JACKPOT');
    expect(drawSpin(script(o.JACKPOT - 1)).outcome).toBe('JACKPOT');
    expect(drawSpin(script(o.JACKPOT)).outcome).toBe('SIX');
    expect(drawSpin(script(o.JACKPOT + o.SIX)).outcome).toBe('RUPEES');
    expect(drawSpin(script(o.JACKPOT + o.SIX + o.RUPEES, 1)).outcome).toBe('TRIPLE');
    expect(drawSpin(script(o.JACKPOT + o.SIX + o.RUPEES + o.TRIPLE, 0, 0, 0)).outcome).toBe('PAIR');
    expect(drawSpin(script(999_999, 0, 0, 0)).outcome).toBe('SPIN');
    expect(o.JACKPOT + o.SIX + o.RUPEES + o.TRIPLE + o.PAIR).toBeLessThan(1_000_000);
  });

  it('shows three Bhai for the jackpot, three sixes, three rupees', () => {
    expect(drawSpin(script(0)).reels).toEqual(['BHAI', 'BHAI', 'BHAI']);
    expect(drawSpin(script(o.JACKPOT)).reels).toEqual(['SIX', 'SIX', 'SIX']);
    expect(drawSpin(script(o.JACKPOT + o.SIX)).reels).toEqual(['RUPEE', 'RUPEE', 'RUPEE']);
  });

  it('never shows a money symbol as a plain three alike, a pair as three, or a miss as a pair', () => {
    for (let k = 0; k < 3; k++) expect(['HEART', 'STAR', 'USDT']).toContain(drawSpin(script(o.JACKPOT + o.SIX + o.RUPEES, k)).reels[0]);
    const pairAt = o.JACKPOT + o.SIX + o.RUPEES + o.TRIPLE;
    for (let s = 0; s < REEL_SYMBOLS.length; s++) {
      for (let odd = 0; odd < REEL_SYMBOLS.length - 1; odd++) {
        for (let at = 0; at < 3; at++) {
          const reels = drawSpin(script(pairAt, s, odd, at)).reels;
          expect(new Set(reels).size).toBe(2);
        }
      }
    }
    for (let a = 0; a < 6; a++) for (let b = 0; b < 5; b++) for (let c = 0; c < 4; c++) expect(new Set(drawSpin(script(999_999, a, b, c)).reels).size).toBe(3);
  });
});

describe('what a spin pays', () => {
  it('pays coins every time, never nothing', () => {
    expect(payFor(drawSpin(script(999_999, 0, 0, 0)), policy, 0n)).toEqual({ outcome: 'SPIN', coins: COINS.SPIN, prizeMinor: 0n });
    expect(payFor(drawSpin(script(o.JACKPOT + o.SIX + o.RUPEES + o.TRIPLE, 0, 0, 0)), policy, 0n)).toEqual({ outcome: 'PAIR', coins: COINS.PAIR, prizeMinor: 0n });
  });

  it('pays the prizes in USDT that are set, and the whole pot for three Bhai', () => {
    expect(payFor(drawSpin(script(o.JACKPOT)), policy, 0n)).toEqual({ outcome: 'SIX', coins: 0, prizeMinor: 500_000_000n });
    expect(payFor(drawSpin(script(o.JACKPOT + o.SIX)), policy, 0n)).toEqual({ outcome: 'RUPEES', coins: 0, prizeMinor: 2_000_000n });
    expect(payFor(drawSpin(script(0)), policy, 1_250_000_000n)).toEqual({ outcome: 'JACKPOT', coins: 0, prizeMinor: 1_250_000_000n });
  });

  it('pays a money combination with no prize set, or a jackpot on an empty pot, as three alike', () => {
    const none = { prizeSixMinor: 0n, prizeRupeesMinor: 0n };
    expect(payFor(drawSpin(script(o.JACKPOT)), none, 0n)).toEqual({ outcome: 'TRIPLE', coins: COINS.TRIPLE, prizeMinor: 0n });
    expect(payFor(drawSpin(script(o.JACKPOT + o.SIX)), none, 0n)).toEqual({ outcome: 'TRIPLE', coins: COINS.TRIPLE, prizeMinor: 0n });
    expect(payFor(drawSpin(script(0)), policy, 0n)).toEqual({ outcome: 'TRIPLE', coins: COINS.TRIPLE, prizeMinor: 0n });
  });
});

describe('the day in India', () => {
  it('turns at midnight IST, not UTC', () => {
    expect(istDay(new Date('2026-11-29T18:29:00Z'))).toBe('2026-11-29');
    expect(istDay(new Date('2026-11-29T18:31:00Z'))).toBe('2026-11-30');
  });
});
