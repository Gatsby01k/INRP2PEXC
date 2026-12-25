import { describe, expect, it } from 'vitest';
import { addAwakeMinutes, awakeMsBetween, isAwakeIst, nextAwakeIst, nightSinceIst } from '../src/awake-hours.ts';

/** An instant said in India's own time. */
const ist = (day: string, time: string): Date => new Date(`${day}T${time}:00+05:30`);

describe('India’s waking hours (ADR 0047)', () => {
  it('is awake from 08:00 to 23:00 IST, the end not included', () => {
    expect(isAwakeIst(ist('2026-12-06', '07:59'))).toBe(false);
    expect(isAwakeIst(ist('2026-12-06', '08:00'))).toBe(true);
    expect(isAwakeIst(ist('2026-12-06', '22:59'))).toBe(true);
    expect(isAwakeIst(ist('2026-12-06', '23:00'))).toBe(false);
    expect(isAwakeIst(ist('2026-12-06', '00:05'))).toBe(false);
  });

  it('gives the next 08:00 for an instant in the night, and the instant itself by day', () => {
    expect(nextAwakeIst(ist('2026-12-06', '00:05'))).toEqual(ist('2026-12-06', '08:00'));
    expect(nextAwakeIst(ist('2026-12-06', '23:30'))).toEqual(ist('2026-12-07', '08:00'));
    expect(nextAwakeIst(ist('2026-12-06', '14:20'))).toEqual(ist('2026-12-06', '14:20'));
  });

  it('says when the night began — last evening’s 23:00 after midnight, and no night by day', () => {
    expect(nightSinceIst(ist('2026-12-06', '23:00'))).toEqual(ist('2026-12-06', '23:00'));
    expect(nightSinceIst(ist('2026-12-06', '23:59'))).toEqual(ist('2026-12-06', '23:00'));
    expect(nightSinceIst(ist('2026-12-07', '00:00'))).toEqual(ist('2026-12-06', '23:00'));
    expect(nightSinceIst(ist('2026-12-07', '07:59'))).toEqual(ist('2026-12-06', '23:00'));
    expect(nightSinceIst(ist('2026-12-07', '08:00'))).toBeNull();
    expect(nightSinceIst(ist('2026-12-07', '22:59'))).toBeNull();
  });

  it('runs an hour by day as an hour', () => {
    expect(addAwakeMinutes(ist('2026-12-06', '14:20'), 60)).toEqual(ist('2026-12-06', '15:20'));
  });

  it('starts an hour given in the night at 08:00 — the first real meeting, 00:05 IST on 6 December', () => {
    // PM-000022 was made at 18:37Z on 5 December and ended, unanswered, an hour later while its buyer slept.
    expect(addAwakeMinutes(new Date('2026-12-05T18:37:00Z'), 60)).toEqual(ist('2026-12-06', '09:00'));
  });

  it('splits an hour that meets the night: what did not run before 23:00 runs from 08:00', () => {
    expect(addAwakeMinutes(ist('2026-12-06', '22:30'), 60)).toEqual(ist('2026-12-07', '08:30'));
    expect(addAwakeMinutes(ist('2026-12-06', '22:00'), 60)).toEqual(ist('2026-12-06', '23:00'));
  });

  it('skips as many nights as the minutes need', () => {
    // 15 waking hours a day: 20 hours from 08:00 end at 13:00 the next day.
    expect(addAwakeMinutes(ist('2026-12-06', '08:00'), 20 * 60)).toEqual(ist('2026-12-07', '13:00'));
    expect(addAwakeMinutes(ist('2026-12-06', '10:00'), 0)).toEqual(ist('2026-12-06', '10:00'));
    expect(() => addAwakeMinutes(ist('2026-12-06', '10:00'), -1)).toThrow(RangeError);
  });

  it('counts only waking time between two instants, so a clock in the night stands still', () => {
    const until = addAwakeMinutes(ist('2026-12-06', '00:05'), 60);
    expect(awakeMsBetween(ist('2026-12-06', '00:05'), until)).toBe(3_600_000);
    expect(awakeMsBetween(ist('2026-12-06', '03:00'), until)).toBe(3_600_000);
    expect(awakeMsBetween(ist('2026-12-06', '08:15'), until)).toBe(2_700_000);
    expect(awakeMsBetween(ist('2026-12-06', '22:45'), ist('2026-12-07', '08:30'))).toBe(2_700_000);
    expect(awakeMsBetween(until, ist('2026-12-06', '08:15'))).toBe(0);
    expect(awakeMsBetween(ist('2026-12-06', '08:00'), ist('2026-12-08', '08:00'))).toBe(2 * 15 * 3_600_000);
  });

  it('agrees with itself: the waking time up to an answer’s end is the minutes it was given', () => {
    for (const start of ['00:00', '07:59', '08:00', '12:34', '22:01', '22:59', '23:00', '23:59']) {
      for (const minutes of [1, 10, 60, 90, 900, 1000]) {
        const from = ist('2026-12-06', start);
        expect(awakeMsBetween(from, addAwakeMinutes(from, minutes))).toBe(minutes * 60_000);
      }
    }
  });
});
