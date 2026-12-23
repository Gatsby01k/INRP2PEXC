import { describe, expect, it } from 'vitest';
import {
  MARKET_RATE_STEP_MICRO, P2P_CROSS_BPS, P2P_DRIFT_BPS, Rate, carriedSides, crossedTooFar, isDomainError, meetableSides, peerMeeting, withinP2pBand,
} from '../src/index.ts';

const r = (decimal: string) => Rate.parse(decimal, 'REFERENCE').micro;
const sides = (bid: string, ask: string) => ({ bidMicro: r(bid), askMicro: r(ask) });

describe('what is published of India’s P2P market (ADR 0053)', () => {
  it('publishes a market that asks a buyer more than it pays a seller as it was read', () => {
    expect(meetableSides(sides('103.2', '103.375'))).toEqual(sides('103.2', '103.375'));
    // One rate for both, on the paisa: they meet on it.
    expect(meetableSides(sides('103.2', '103.2'))).toEqual(sides('103.2', '103.2'));
    // Half a paisa apart, with a whole paisa between them.
    expect(meetableSides(sides('103.195', '103.2'))).toEqual(sides('103.195', '103.2'));
  });

  it('publishes the middle, for both, of a market whose buyers pay more than its sellers ask', () => {
    // Buyers pay ₹103.25, sellers ask ₹102.27.
    expect(meetableSides(sides('103.25', '102.27'))).toEqual(sides('102.76', '102.76'));
    // A middle between two paise is published a paisa apart: the seller’s side down, the buyer’s up.
    expect(meetableSides(sides('102.85', '102.145'))).toEqual(sides('102.49', '102.5'));
  });

  it('does the same for a market closer than a paisa: its two sides leave no price to meet on', () => {
    expect(meetableSides(sides('102.3525', '102.3575'))).toEqual(sides('102.35', '102.36'));
    expect(meetableSides(sides('102.3525', '102.3525'))).toEqual(sides('102.35', '102.36'));
  });

  it('always lets a client selling and one buying at the market meet, whoever asks first and whatever the fee', () => {
    let changed = 0;
    // Every pair a quarter of a paisa apart, from two paise crossed to two paise open.
    for (let bid = r('102.34'); bid <= r('102.36'); bid += 2_500n) {
      for (let ask = r('102.34'); ask <= r('102.36'); ask += 2_500n) {
        const at = meetableSides({ bidMicro: bid, askMicro: ask });
        const shown = `${bid}/${ask} → ${at.bidMicro}/${at.askMicro}`;
        for (const feeBps of [0, 25, 100]) {
          for (const [taker, maker] of [['BUY_USDT', 'SELL_USDT'], ['SELL_USDT', 'BUY_USDT']] as const) {
            const meeting = peerMeeting({ direction: taker, limitMicro: null }, { direction: maker, limitMicro: null }, at, feeBps);
            expect(meeting.kind, `${shown} at ${feeBps} bps, ${taker} first`).toBe('CROSS');
          }
        }
        if (at.bidMicro === bid && at.askMicro === ask) continue;
        changed += 1;
        // The middle, within a paisa of it either side.
        expect(at.askMicro - at.bidMicro === 0n || at.askMicro - at.bidMicro === MARKET_RATE_STEP_MICRO, shown).toBe(true);
        expect(at.bidMicro * 2n <= bid + ask && bid + ask <= at.askMicro * 2n, shown).toBe(true);
      }
    }
    expect(changed).toBeGreaterThan(30);
  });

  it('takes a market crossed by up to two percent for a market, and further for two lists that are not one', () => {
    expect(P2P_CROSS_BPS).toBe(200n);
    expect(crossedTooFar(sides('103.2', '103.375'))).toBe(false);
    expect(crossedTooFar(sides('102', '100'))).toBe(false);
    expect(crossedTooFar(sides('102.000001', '100'))).toBe(true);
  });

  it('refuses a price that is not one', () => {
    expect(() => meetableSides({ bidMicro: 0n, askMicro: r('100') })).toThrow(expect.objectContaining({ code: 'INVALID_RATE' }));
    try {
      meetableSides({ bidMicro: r('100'), askMicro: -1n });
      throw new Error('accepted');
    } catch (e) {
      expect(isDomainError(e, 'INVALID_RATE')).toBe(true);
    }
  });
});

describe('the P2P market against the exchanges’ books', () => {
  it('may stand 2% below to 6% above them, both ends included', () => {
    expect(withinP2pBand(r('98'), r('100'))).toBe(true);
    expect(withinP2pBand(r('97.999999'), r('100'))).toBe(false);
    expect(withinP2pBand(r('106'), r('100'))).toBe(true);
    expect(withinP2pBand(r('106.000001'), r('100'))).toBe(false);
  });

  it('may stand above that by a drift from where the market last stood, never by a jump, and never past 12%', () => {
    expect(P2P_DRIFT_BPS).toEqual({ step: 300n, ceiling: 1_200n });
    const was = (p2p: string) => ({ p2pMicro: r(p2p), booksMicro: r('100') });
    // Last read 5.5% above the books: 8.5% is as far as it can have drifted, a hair more is a jump.
    expect(withinP2pBand(r('108.5'), r('100'), was('105.5'))).toBe(true);
    expect(withinP2pBand(r('108.500001'), r('100'), was('105.5'))).toBe(false);
    // The same premium on books that have moved since: it is the distance that is compared, not the rupees.
    expect(withinP2pBand(r('97.65'), r('90'), was('105.5'))).toBe(true);
    expect(withinP2pBand(r('97.650001'), r('90'), was('105.5'))).toBe(false);
    // On its way back it is still the market, however fast.
    expect(withinP2pBand(r('106.5'), r('100'), was('112'))).toBe(true);
    // However it got there, 12% is the end of it.
    expect(withinP2pBand(r('112'), r('100'), was('111'))).toBe(true);
    expect(withinP2pBand(r('112.000001'), r('100'), was('111'))).toBe(false);
  });

  it('is judged by the band alone inside it, below it, and where the market was never read', () => {
    const under = { p2pMicro: r('98'), booksMicro: r('100') };
    expect(withinP2pBand(r('106'), r('100'), under)).toBe(true);
    expect(withinP2pBand(r('97.999999'), r('100'), under)).toBe(false);
    expect(withinP2pBand(r('106.000001'), r('100'), null)).toBe(false);
  });

  const last = { ...sides('102.35', '102.36'), books: sides('98.205', '98.355'), ageMs: 0 };

  it('is carried on them as far above as it last stood: books that did not move give the market back exactly', () => {
    expect(carriedSides(last.books, last)).toEqual(sides('102.35', '102.36'));
    // The books one percent up, the market one percent up with them.
    expect(carriedSides(sides('99.18705', '99.33855'), last)).toEqual(sides('103.3735', '103.3836'));
    // A market under its books is carried under them; the bid is rounded down, the ask up.
    expect(carriedSides(sides('101', '101'), { ...sides('99', '99.1'), books: sides('100', '100'), ageMs: 0 })).toEqual(sides('99.99', '100.091'));
    expect(carriedSides(sides('98.7', '98.8'), { ...sides('102.49', '102.5'), books: sides('98.2', '98.3'), ageMs: 0 })).toEqual({ bidMicro: 103_011_843n, askMicro: 103_021_364n });
  });

  it('still lets clients at the market meet once the books it is carried on have moved', () => {
    // The books’ own spread is gone: ₹102.449 for the seller, ₹102.303 for the buyer — so both get the middle.
    expect(carriedSides(sides('98.3', '98.3'), last)).toEqual(sides('102.37', '102.38'));
  });
});
