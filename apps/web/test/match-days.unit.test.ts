import { describe, expect, it } from 'vitest';
import { INDIA_MATCH_DAYS, indiaMatchOn, istDay } from '../src/content/match-days.ts';

describe('India’s match days', () => {
  it('are real calendar days, in order, each once', () => {
    const dates = INDIA_MATCH_DAYS.map((m) => m.date);
    for (const d of dates) expect(new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10)).toBe(d);
    expect([...dates].sort()).toEqual(dates);
    expect(new Set(dates).size).toBe(dates.length);
    for (const m of INDIA_MATCH_DAYS) expect(m.rival && m.match && m.city).toBeTruthy();
  });

  it('a Test is each of its five scheduled days', () => {
    const second = INDIA_MATCH_DAYS.filter((m) => m.match.startsWith('2nd Test'));
    expect(second.map((m) => m.date)).toEqual(['2027-01-29', '2027-01-30', '2027-01-31', '2027-02-01', '2027-02-02']);
    expect(second.at(-1)).toMatchObject({ rival: 'Australia', match: '2nd Test, day 5', city: 'Chennai' });
  });

  it('the day is India’s, not the server’s: it turns at midnight IST', () => {
    expect(istDay(new Date('2026-12-12T18:29:59Z'))).toBe('2026-12-12');
    expect(istDay(new Date('2026-12-12T18:30:00Z'))).toBe('2026-12-13');
    expect(indiaMatchOn(new Date('2026-12-12T18:29:59Z'))).toBeNull();
    expect(indiaMatchOn(new Date('2026-12-12T18:30:00Z'))).toMatchObject({ rival: 'Sri Lanka', match: '1st ODI', city: 'Delhi' });
    expect(indiaMatchOn(new Date('2026-12-13T18:29:59Z'))?.match).toBe('1st ODI');
    expect(indiaMatchOn(new Date('2026-12-13T18:30:00Z'))).toBeNull();
  });
});
