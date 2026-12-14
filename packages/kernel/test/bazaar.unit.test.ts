import { describe, expect, it } from 'vitest';
import { bazaarFor, bazaarOpenAt, isBazaarOpening, lastClosedBazaar, nextBazaar, seatBoundMicro } from '../src/bazaar.ts';

/** An instant said in India's own time. */
const ist = (day: string, time: string): Date => new Date(`${day}T${time}:00+05:30`);
const micro = (rupees: string): bigint => {
  const [whole = '0', frac = ''] = rupees.split('.');
  return BigInt(whole) * 1_000_000n + BigInt((frac + '000000').slice(0, 6));
};

describe('Bhai ka Bazaar: the minute of the deal (ADR 0054)', () => {
  it('opens at 13:00 and 22:00 IST — 07:30 and 16:30 UTC — for an hour', () => {
    expect(bazaarOpenAt(ist('2026-12-15', '12:59'))).toBeNull();
    expect(bazaarOpenAt(ist('2026-12-15', '13:00'))).toEqual(ist('2026-12-15', '13:00'));
    expect(bazaarOpenAt(ist('2026-12-15', '13:59'))).toEqual(ist('2026-12-15', '13:00'));
    expect(bazaarOpenAt(ist('2026-12-15', '14:00'))).toBeNull();
    expect(bazaarOpenAt(ist('2026-12-15', '22:30'))).toEqual(ist('2026-12-15', '22:00'));
    expect(bazaarOpenAt(ist('2026-12-15', '23:00'))).toBeNull();
    expect(ist('2026-12-15', '13:00').toISOString()).toBe('2026-12-15T07:30:00.000Z');
    expect(ist('2026-12-15', '22:00').toISOString()).toBe('2026-12-15T16:30:00.000Z');
  });

  it('names the next session — never the one open now — across midnight IST and UTC', () => {
    expect(nextBazaar(ist('2026-12-15', '09:00'))).toEqual(ist('2026-12-15', '13:00'));
    expect(nextBazaar(ist('2026-12-15', '13:00'))).toEqual(ist('2026-12-15', '22:00'));
    expect(nextBazaar(ist('2026-12-15', '22:10'))).toEqual(ist('2026-12-16', '13:00'));
    // 00:20 IST is 18:50 UTC the day before: still the next 13:00 IST.
    expect(nextBazaar(ist('2026-12-16', '00:20'))).toEqual(ist('2026-12-16', '13:00'));
    expect(nextBazaar(new Date('2026-12-31T23:59:00Z'))).toEqual(ist('2027-01-01', '13:00'));
  });

  it('gives a seat taken now the session open now, else the next', () => {
    expect(bazaarFor(ist('2026-12-15', '22:45'))).toEqual(ist('2026-12-15', '22:00'));
    expect(bazaarFor(ist('2026-12-15', '23:05'))).toEqual(ist('2026-12-16', '13:00'));
  });

  it('knows the last session whose hour is over', () => {
    expect(lastClosedBazaar(ist('2026-12-15', '14:00'))).toEqual(ist('2026-12-15', '13:00'));
    expect(lastClosedBazaar(ist('2026-12-15', '22:30'))).toEqual(ist('2026-12-15', '13:00'));
    expect(lastClosedBazaar(ist('2026-12-16', '01:00'))).toEqual(ist('2026-12-15', '22:00'));
  });

  it('tells a session’s opening from any other minute', () => {
    expect(isBazaarOpening(ist('2026-12-15', '22:00'))).toBe(true);
    expect(isBazaarOpening(ist('2026-12-15', '22:01'))).toBe(false);
  });

  it('keeps a seat with no price to the market, 1% to the worse, on the paisa', () => {
    // A buyer's ceiling, rounded up; a seller's floor, rounded down.
    expect(seatBoundMicro('BUY_USDT', micro('103.60'))).toBe(micro('104.64'));
    expect(seatBoundMicro('SELL_USDT', micro('103.20'))).toBe(micro('102.16'));
    expect(seatBoundMicro('BUY_USDT', micro('103.72'))).toBe(micro('104.76'));
    expect(seatBoundMicro('SELL_USDT', micro('103.725'))).toBe(micro('102.68'));
    expect(() => seatBoundMicro('BUY_USDT', 0n)).toThrow(RangeError);
  });
});
