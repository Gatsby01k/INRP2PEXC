/**
 * The days India's men play: on these Bhai wears his cricket kit in the pictures drawn for the day (`robot/kit.ts`,
 * `scripts/rate-card.ts`) — and on no other.
 *
 * Kept by hand from the board's published fixtures, a season at a time: the 2026-27 home season as the BCCI announced
 * it in March 2026 (bcci.tv, "Fixtures unveiled for Team India's international home season 2026-27"), read on
 * 2026-12-06. Fixtures move; check the list against the board's page before a series starts, and add the next season
 * when it is announced. A Test is listed for each of its scheduled days, whether or not it lasts them.
 */
export interface MatchDay {
  /** The calendar day in India, `YYYY-MM-DD`. */
  readonly date: string;
  readonly rival: string;
  /** The match as a scoreboard names it: "1st ODI", "2nd Test, day 3". */
  readonly match: string;
  readonly city: string;
}

const day = (date: string, rival: string, match: string, city: string): MatchDay => ({ date, rival, match, city });

/** A Test's scheduled days, from its first. */
function test(first: string, rival: string, match: string, city: string): MatchDay[] {
  const start = Date.parse(`${first}T00:00:00Z`);
  return Array.from({ length: 5 }, (_, i) => day(new Date(start + i * 86_400_000).toISOString().slice(0, 10), rival, `${match}, day ${i + 1}`, city));
}

export const INDIA_MATCH_DAYS: readonly MatchDay[] = [
  day('2026-12-13', 'Sri Lanka', '1st ODI', 'Delhi'),
  day('2026-12-16', 'Sri Lanka', '2nd ODI', 'Bengaluru'),
  day('2026-12-19', 'Sri Lanka', '3rd ODI', 'Ahmedabad'),
  day('2026-12-22', 'Sri Lanka', '1st T20I', 'Rajkot'),
  day('2026-12-24', 'Sri Lanka', '2nd T20I', 'Cuttack'),
  day('2026-12-27', 'Sri Lanka', '3rd T20I', 'Pune'),
  day('2027-01-03', 'Zimbabwe', '1st ODI', 'Kolkata'),
  day('2027-01-06', 'Zimbabwe', '2nd ODI', 'Hyderabad'),
  day('2027-01-09', 'Zimbabwe', '3rd ODI', 'Mumbai'),
  ...test('2027-01-21', 'Australia', '1st Test', 'Nagpur'),
  ...test('2027-01-29', 'Australia', '2nd Test', 'Chennai'),
  ...test('2027-02-11', 'Australia', '3rd Test', 'Guwahati'),
  ...test('2027-02-19', 'Australia', '4th Test', 'Ranchi'),
  ...test('2027-02-27', 'Australia', '5th Test', 'Ahmedabad'),
];

/** The calendar day in India at an instant: IST is UTC+05:30 the year round. */
export const istDay = (at: Date): string => new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 10);

/** India's match on the Indian calendar day of `at`, or none. */
export function indiaMatchOn(at: Date): MatchDay | null {
  const today = istDay(at);
  return INDIA_MATCH_DAYS.find((m) => m.date === today) ?? null;
}
