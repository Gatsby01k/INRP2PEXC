import { describe, expect, it } from 'vitest';
import { CLAIM_DAYS, PRIZE_DAYS, claimBy, prizeAhead, prizeAt, prizeOn, prizeSteps, prizesSince } from '../src/prize.ts';
import { isSide, prizeWords } from '../src/play.ts';

/**
 * SuperCricket's prize days (ADR 0050), the parts that need no database: what a day promises and to how many, what each
 * place is paid, by when it is asked for, what the home page announces and for how long the results stay, the side an
 * innings is batted for, and the words of the winner's notes.
 */

describe('a prize day', () => {
  it('13 Dec pays 500 USDT to the top 30: 150, 80, 50, then 20 to #4–10 and 4 to #11–30', () => {
    const p = prizeOn('2026-12-13')!;
    expect(p).toMatchObject({ day: '2026-12-13', usdt: 500, places: 30 });
    expect(prizeSteps(p)).toEqual([
      { from: 1, to: 1, usdt: 150 },
      { from: 2, to: 2, usdt: 80 },
      { from: 3, to: 3, usdt: 50 },
      { from: 4, to: 10, usdt: 20 },
      { from: 11, to: 30, usdt: 4 },
    ]);
    expect([1, 2, 3, 4, 10, 11, 30].map((n) => prizeAt(p, n))).toEqual([150, 80, 50, 20, 20, 4, 4]);
    expect([0, 31, 1.5, -1, Number.NaN].map((n) => prizeAt(p, n))).toEqual([null, null, null, null, null]);
  });

  it('every one is a real day, listed once, paying whole USDT that never rises down the table', () => {
    const days = PRIZE_DAYS.map((d) => d.day);
    expect(new Set(days).size).toBe(days.length);
    for (const d of PRIZE_DAYS) {
      expect(new Date(`${d.day}T00:00:00Z`).toISOString().slice(0, 10)).toBe(d.day);
      // play_award's places run from 1 to 100.
      expect(d.amounts.length).toBeGreaterThan(0);
      expect(d.amounts.length).toBeLessThanOrEqual(100);
      d.amounts.forEach((usdt, i) => {
        expect(Number.isInteger(usdt) && usdt > 0).toBe(true);
        if (i > 0) expect(usdt).toBeLessThanOrEqual(d.amounts[i - 1]!);
      });
    }
  });

  it('a day without one has none', () => {
    expect(prizeOn('2026-12-12')).toBeNull();
    expect(prizeOn('2026-12-14')).toBeNull();
    expect(prizeOn('13-12-2026')).toBeNull();
  });
});

describe('asking for a prize', () => {
  it('is open for seven India days after its day', () => {
    expect(CLAIM_DAYS).toBe(7);
    expect(claimBy('2026-12-13')).toBe('2026-12-20');
    expect(claimBy('2026-12-28')).toBe('2027-01-04');
  });
});

describe('what the pages announce', () => {
  it('the home page names the next prize day from a week before it, and not on the day, which has its own look', () => {
    expect(prizeAhead('2026-12-05')).toBeNull();
    expect(prizeAhead('2026-12-06')?.day).toBe('2026-12-13');
    expect(prizeAhead('2026-12-12')?.day).toBe('2026-12-13');
    expect(prizeAhead('2026-12-13')).toBeNull();
    expect(prizeAhead('2026-12-10', 2)).toBeNull();
    expect(prizeAhead('2026-12-11', 2)?.day).toBe('2026-12-13');
  });

  it('a prize day’s results stay on the game’s page for two weeks', () => {
    expect(prizesSince('2026-12-12', 14)).toEqual([]);
    expect(prizesSince('2026-12-13', 14).map((p) => p.day)).toEqual(['2026-12-13']);
    expect(prizesSince('2026-12-27', 14).map((p) => p.day)).toEqual(['2026-12-13']);
    expect(prizesSince('2026-12-28', 14)).toEqual([]);
  });
});

describe('the side an innings is batted for', () => {
  it('is the name of one of the game’s kits, or nothing', () => {
    for (const side of ['india', 'mumbai', 'sri-lanka', 'west-indies', 'papua-new-guinea']) expect(isSide(side)).toBe(true);
    for (const side of ['', 'i', 'India', 'sri_lanka', 'sri lanka', '-india', 'india-', 'a-b', 'x'.repeat(13), 'a-bb-cc-dd', 7, null, undefined]) expect(isSide(side)).toBe(false);
  });
});

describe('the winner’s notes', () => {
  it('say what was won, the place, and by when to ask for it', () => {
    expect(prizeWords({ kind: 'won', usdt: '150', day: '2026-12-13', place: 1 })).toEqual({
      title: 'You won 150 USDT in SuperCricket',
      body: 'You finished #1 on Sun 13 Dec. Ask for it by Sun 20 Dec and it goes to your USDT (TRC20) wallet.',
    });
  });

  it('say where it was sent', () => {
    expect(prizeWords({ kind: 'paid', usdt: '4', day: '2026-12-13', address: 'TXYZabcdefghijkmnopqrstuvwxyz12345' })).toEqual({
      title: '4 USDT is on its way',
      body: 'Your SuperCricket prize of Sun 13 Dec was sent to TXYZa…2345. You can sell it for rupees on INRP2P whenever you like.',
    });
  });
});
