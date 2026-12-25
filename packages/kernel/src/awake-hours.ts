/**
 * India's waking hours (ADR 0047). A clock that waits for a person's answer runs only while India is awake, 08:00 to
 * 23:00 IST: an hour given at 00:05 starts at 08:00 and ends at 09:00; one given at 22:30 runs half an hour before the
 * night and half an hour after it. Nobody is phoned in the night either — the same hours decide when Bhai calls.
 *
 * IST is UTC+05:30 the year round, so this is arithmetic on the instant, with no time zone database: the browser, the
 * worker and the database's clock agree to the millisecond.
 */
export const IST_OFFSET_MINUTES = 330;
/** 08:00 IST, as minutes of the day. */
export const AWAKE_FROM_MINUTE = 8 * 60;
/** 23:00 IST, as minutes of the day. */
export const AWAKE_UNTIL_MINUTE = 23 * 60;

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
const OFFSET = IST_OFFSET_MINUTES * MINUTE;
const FROM = AWAKE_FROM_MINUTE * MINUTE;
const UNTIL = AWAKE_UNTIL_MINUTE * MINUTE;

const ms = (at: Date | number): number => (typeof at === 'number' ? at : at.getTime());
/** The IST midnight a local instant falls on or after: whole milliseconds, so the remainder is all there is to take off. */
const dayOf = (local: number): number => local - (((local % DAY) + DAY) % DAY);

/** Whether India is awake at this instant. */
export function isAwakeIst(at: Date | number): boolean {
  const local = ms(at) + OFFSET;
  const ofDay = local - dayOf(local);
  return ofDay >= FROM && ofDay < UNTIL;
}

/** This instant when India is awake, or else the 08:00 IST that follows it. */
export function nextAwakeIst(at: Date | number): Date {
  const local = ms(at) + OFFSET;
  const day = dayOf(local);
  const ofDay = local - day;
  if (ofDay < FROM) return new Date(day + FROM - OFFSET);
  if (ofDay >= UNTIL) return new Date(day + DAY + FROM - OFFSET);
  return new Date(ms(at));
}

/** When the night India is in began, its 23:00 IST; null while India is awake. */
export function nightSinceIst(at: Date | number): Date | null {
  if (isAwakeIst(at)) return null;
  const local = ms(at) + OFFSET;
  const day = dayOf(local);
  return new Date((local - day >= UNTIL ? day : day - DAY) + UNTIL - OFFSET);
}

/** The instant `minutes` of India's waking time after `from`: the night is skipped, however the minutes fall round it. */
export function addAwakeMinutes(from: Date | number, minutes: number): Date {
  if (!Number.isFinite(minutes) || minutes < 0) throw new RangeError('minutes must be zero or more');
  let left = minutes * MINUTE;
  let local = nextAwakeIst(from).getTime() + OFFSET;
  for (;;) {
    const end = dayOf(local) + UNTIL;
    if (left <= end - local) return new Date(local + left - OFFSET);
    left -= end - local;
    local = end + (DAY - UNTIL) + FROM;
  }
}

/** The waking milliseconds between two instants — what is left of an answer's clock, which stands still in the night. */
export function awakeMsBetween(from: Date | number, to: Date | number): number {
  const a = ms(from) + OFFSET;
  const b = ms(to) + OFFSET;
  if (!(b > a)) return 0;
  let total = 0;
  for (let day = dayOf(a); day < b; day += DAY) {
    total += Math.max(0, Math.min(b, day + UNTIL) - Math.max(a, day + FROM));
  }
  return total;
}
