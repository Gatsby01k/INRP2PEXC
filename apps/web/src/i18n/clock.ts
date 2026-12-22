import type { Lang } from './lang.ts';

const IST_MS = 5.5 * 60 * 60 * 1000;
const MONTHS: Record<Lang, readonly string[]> = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  hi: ['जन', 'फ़र', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुल', 'अग', 'सित', 'अक्तू', 'नव', 'दिस'],
  hg: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};

const FULL_MONTHS: Record<Lang, readonly string[]> = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  hi: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्तूबर', 'नवंबर', 'दिसंबर'],
  hg: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};

const ms = (at: Date | number | string): number => (typeof at === 'number' ? at : typeof at === 'string' ? Date.parse(at) : at.getTime());
const india = (at: Date | number | string): Date => new Date(ms(at) + IST_MS);

/**
 * The time in India as a slip prints it: `2:40 pm`, and in Hindi `2:40` with the part of the day left to the line
 * around it. Worked out from the clock itself, not the browser's locale, so the server and the phone print one time.
 */
export function clock(at: Date | number | string, lang: Lang = 'en'): string {
  const d = india(at);
  const h = d.getUTCHours();
  const time = `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
  return lang === 'hi' ? time : `${time} ${h < 12 ? 'am' : 'pm'}`;
}

/** A whole hour said the short way, for the times buyers and sellers meet: `10 pm`, `रात 10`. */
export function hourOf(at: Date | number | string, lang: Lang = 'en'): string {
  const d = india(at);
  const h = d.getUTCHours();
  const twelve = h % 12 || 12;
  if (lang !== 'hi') return `${twelve} ${h < 12 ? 'am' : 'pm'}`;
  const part = h < 4 || h >= 20 ? 'रात' : h < 12 ? 'सुबह' : h < 16 ? 'दोपहर' : 'शाम';
  return `${part} ${twelve}`;
}

/** The day in India: `20 Dec`, `20 दिस`. */
export function dayMonth(at: Date | number | string, lang: Lang = 'en'): string {
  const d = india(at);
  return `${d.getUTCDate()} ${MONTHS[lang][d.getUTCMonth()]}`;
}

/** Whole days from one instant's day in India to another's: 0 the same day, 1 the next. */
export function daysBetween(from: Date | number | string, to: Date | number | string): number {
  const day = (at: Date | number | string) => Math.floor((ms(at) + IST_MS) / 86_400_000);
  return day(to) - day(from);
}

/** The month in India an instant is in, as a key that sorts: `2026-12`. */
export function monthOf(at: Date | number | string): string {
  const d = india(at);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** A month's own name, with the year when it is not this one: `December`, `December 2025`. */
export function monthName(key: string, lang: Lang = 'en', thisYear?: string): string {
  const [year, month] = key.split('-') as [string, string];
  const name = FULL_MONTHS[lang][Number(month) - 1] ?? key;
  return thisYear === undefined || year === thisYear ? name : `${name} ${year}`;
}
