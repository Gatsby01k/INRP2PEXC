import 'server-only';
import { unstable_cache } from 'next/cache';
import { cache } from 'react';
import { Rate } from '@inrp2p/kernel';
import { type MarketDay, marketDays } from '@inrp2p/pricing';
import { dayOf } from '@inrp2p/robot/super-over';
import { appDatabase } from './database.ts';
import { type MarketsDay, type MarketsNow, marketsDays, marketsFirst, marketsNow } from './market-days.ts';
import { type DollarFix, fixFor, monthsBetween, parseEcbDollar, parseEcbFile, premiumHundredths } from './premium-math.ts';

/**
 * India's USDT premium for the public premium page and its CSV: USDT's rupee price in India against the dollar's.
 *
 * - USDT in India has two prices, and the page has both (ADR 0053 §8): the P2P market's, which is the reference the
 *   converter and the rate guides show (ADR 0025), and the exchanges' books it is checked against. Each is the mid of
 *   buying and selling — now, and as each day's average in India's time (`market-days.ts`).
 * - The dollar is the European Central Bank's reference rates: rupees per euro over dollars per euro, published each
 *   working day. Nothing of INRP2P's own goes into any of the three.
 *
 * None of them is allowed to hold a page up for long: past its wait, the page is drawn with its words and without the
 * figures, as the converter does without a rate.
 */

/** The ECB's reference rates of the last ninety days as the file it keeps ready, and the same rates from its data API. */
const ECB_FILE = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml';
const ECB_API = 'https://data-api.ecb.europa.eu/service/data/EXR/D.USD+INR.EUR.SP00.A';
/** Every rate it has published, in a file of the same form: a megabyte, asked for only for a month the short one no longer reaches. */
const ECB_HISTORY = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist.xml';
/**
 * The terms the figures are published under: Creative Commons Attribution — anyone may use them, with a link back. It is
 * what the page says in words, and what its structured data, its CSV and its licence link all name.
 */
export const PREMIUM_LICENSE_URL = 'https://creativecommons.org/licenses/by/4.0/';

/** The days the page's chart shows and the rate pages look back over. The CSV has every day since the first on record. */
export const PREMIUM_DAYS = 90;

/**
 * The ECB publishes once a working day, so its answer is kept in the framework's data cache — one copy for every server,
 * kept across cold starts — for three hours, and served while a fresh one is fetched behind it. Only the first read ever,
 * or one after the cache is lost, waits on the ECB.
 *
 * That read asks for the file: it comes in a fraction of a second. The API puts the same rates together on request, which
 * has taken it from two seconds to more than fifty, so it is asked only when the file is not given.
 */
const DOLLAR_REVALIDATE_SECONDS = 3 * 3600;
const ECB_FILE_WAIT_MS = 3_000;
const DOLLAR_WAIT_MS = 8_000;
const ECB_HISTORY_WAIT_MS = 8_000;
/** After the ECB has failed, this server does not ask again for a while. */
const DOLLAR_MISS_MS = 2 * 60_000;
/** The days change with every recorded reference; the database is never waited on for long. */
const DAYS_FRESH_MS = 10 * 60_000;
const DAYS_MISS_MS = 60_000;
const DAYS_WAIT_MS = 1_500;
/** The days before those move on by one a day, and what is read of them goes two weeks further than it has to. */
const PAST_FRESH_MS = 12 * 3600_000;
const PAST_OVERLAP_DAYS = 14;
/** The two markets now are read once a minute, and are nobody's "now" once the reading is this old. */
const NOW_FRESH_MS = 60_000;
const NOW_MISS_MS = 15_000;
const NOW_WAIT_MS = 1_200;
const NOW_OLD_MS = 10 * 60_000;
/** No reading of the database is waited for longer than this, by anyone. */
const READ_GIVEN_UP_MS = 10_000;

interface Held<T> {
  readonly value: T | null;
  readonly until: number;
}
let dollarRetryAt = 0;
let daysHeld: Held<readonly MarketDay[]> | null = null;

const timeout = <T,>(ms: number) => new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)) as Promise<T | null>;

/** One of the ECB's two answers, read and checked. It throws rather than return nothing, so that a failure is never cached. */
async function readEcb(url: string, accept: string, parse: (body: string) => DollarFix[], waitMs: number): Promise<DollarFix[]> {
  const res = await fetch(url, { headers: { accept }, cache: 'no-store', signal: AbortSignal.timeout(waitMs) });
  if (!res.ok) throw new Error(`ECB answered ${res.status}`);
  const fixes = parse(await res.text());
  if (fixes.length === 0) throw new Error('ECB answered without a dollar');
  return fixes;
}

/** The ECB's dollar for as many days as the page shows, and a few more. The data cache keeps JSON: the micro-rupees travel as text. */
async function readDollar(): Promise<readonly { readonly date: string; readonly micro: string }[]> {
  const fixes = await readEcb(ECB_FILE, 'text/xml', parseEcbFile, ECB_FILE_WAIT_MS).catch(() => {
    // A few days more than the page shows, so its first day still finds the last working day's fix before it.
    const from = new Date(Date.now() - (PREMIUM_DAYS + 10) * 86_400_000).toISOString().slice(0, 10);
    return readEcb(`${ECB_API}?startPeriod=${from}&format=csvdata&detail=dataonly`, 'text/csv', parseEcbDollar, DOLLAR_WAIT_MS);
  });
  return fixes.map((f) => ({ date: f.date, micro: f.micro.toString() }));
}

/**
 * The framework names what it keeps by the function's compiled text, and the page, its CSV and the masthead's ticker are
 * each compiled apart: left to that, each would keep a dollar of its own, and for hours after the ECB publishes the file
 * would not agree with the page it is downloaded from. A text of its own gives them all the same one.
 */
const named = <F extends () => unknown>(name: string, read: F): F => Object.assign(read, { toString: () => name });
const cachedDollar = unstable_cache(named('ecb-usd-inr', readDollar), ['ecb-usd-inr', String(PREMIUM_DAYS)], { revalidate: DOLLAR_REVALIDATE_SECONDS });

/** The ECB's dollar in rupees for the last months, oldest first; null while it cannot be read. */
export async function dollarFixes(): Promise<readonly DollarFix[] | null> {
  if (Date.now() < dollarRetryAt) return null;
  const read = cachedDollar().then(
    (rows) => rows.map((r) => ({ date: r.date, micro: BigInt(r.micro) })),
    () => {
      dollarRetryAt = Date.now() + DOLLAR_MISS_MS;
      return null;
    },
  );
  return Promise.race([read, timeout<readonly DollarFix[]>(DOLLAR_WAIT_MS + 500)]);
}

/** India's days on record, oldest first, today so far included; null when the database does not answer in time. */
export async function marketHistory(): Promise<readonly MarketDay[] | null> {
  const now = Date.now();
  if (daysHeld && daysHeld.until > now) return daysHeld.value;
  const value = await Promise.race([marketDays(appDatabase(), PREMIUM_DAYS).catch(() => null), timeout<readonly MarketDay[]>(DAYS_WAIT_MS)]);
  daysHeld = { value, until: now + (value ? DAYS_FRESH_MS : DAYS_MISS_MS) };
  return value;
}

/** `work`'s answer, or a failure when it has not come by then. */
function within<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`not read within ${ms} ms`)), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/**
 * A reading that every page of this server shares: kept while it is fresh, and made once however many pages ask for it.
 * A page waits for it no longer than `waitMs`, or its own `patience`; past that it is given the one before, or none, and
 * the reading is left to finish for the next page. One that never comes back — a connection lost while the server slept —
 * is given up, so that another is made. `read` is handed the one before.
 */
function shared<T>(read: (last: T | null) => Promise<T>, { freshMs, missMs, waitMs }: { freshMs: number; missMs: number; waitMs: number }): (patience?: number) => Promise<T | null> {
  let value: T | null = null;
  let until = 0;
  let running: Promise<void> | null = null;
  return async (patience = waitMs) => {
    if (!running && Date.now() >= until) {
      running = within(read(value), READ_GIVEN_UP_MS)
        .then(
          (next) => {
            value = next;
            until = Date.now() + freshMs;
          },
          () => {
            until = Date.now() + missMs;
          },
        )
        .finally(() => {
          running = null;
        });
    }
    if (running) await Promise.race([running, timeout(patience)]);
    return value;
  };
}

/** Both markets' prices now, and when they were read. */
const marketsRead = shared<MarketsNow & { readonly at: Date }>(async () => ({ ...(await marketsNow(appDatabase())), at: new Date() }), {
  freshMs: NOW_FRESH_MS, missMs: NOW_MISS_MS, waitMs: NOW_WAIT_MS,
});

/**
 * Both markets' last ninety days, oldest first, today so far included. A day that is over never changes, so a server reads
 * them all once, and from then on only from the last one it has: that one may not have been over.
 */
const marketsHistory = shared<readonly MarketsDay[]>(
  async (kept) => {
    const last = kept?.at(-1);
    const read = await marketsDays(appDatabase(), last ? { from: last.day } : { days: PREMIUM_DAYS });
    return [...(kept ?? []).filter((d) => d.day < (read[0]?.day ?? '~')), ...read].slice(-PREMIUM_DAYS);
  },
  { freshMs: DAYS_FRESH_MS, missMs: DAYS_MISS_MS, waitMs: DAYS_WAIT_MS },
);

/** A day with the dollar of its day, as the data cache keeps it: the cache knows JSON alone, so micro-rupees travel as text. */
type KeptDay = MarketsDay & { readonly dollar: { readonly date: string; readonly micro: string } };

/** The dollars from a day on, for the months being put together. */
type DollarsFrom = (day: string) => Promise<readonly DollarFix[]>;

/**
 * The `last` dollars, which the server has anyway, if they go back to the day asked for: so they do for a week and more
 * after its month first falls due. Only a month put together later than that, once its copy is lost, needs the ECB's long
 * file, and that is read once for all of them, whether it is given or not.
 */
function dollarsFrom(last: readonly DollarFix[]): DollarsFrom {
  let every: Promise<readonly DollarFix[]> | null = null;
  return async (day) => {
    if (last.length > 0 && last[0]!.date <= day) return last;
    every ??= readEcb(ECB_HISTORY, 'text/xml', parseEcbFile, ECB_HISTORY_WAIT_MS);
    return every;
  };
}

/** A whole month of both markets, each day with its own dollar. It throws rather than return half of it. */
async function readMonth(month: string, dollars: DollarsFrom): Promise<readonly KeptDay[]> {
  const [days, fixes] = await Promise.all([marketsDays(appDatabase(), { month }), dollars(`${month}-01`)]);
  return days.map((d) => {
    const dollar = fixFor(d.day, fixes);
    if (!dollar) throw new Error(`no dollar for ${d.day}`);
    return { ...d, dollar: { date: dollar.date, micro: dollar.micro.toString() } };
  });
}

/** A month that is long over, read once for every server and kept: under the record it is of, so that no other database is given it. */
const keptMonth = (record: string, month: string, dollars: DollarsFrom) =>
  unstable_cache(named('india-usdt-month', () => readMonth(month, dollars)), ['india-usdt-month', record, month], { revalidate: false })();

/**
 * The days before those, back to the first on record; none while the record is younger than they are. Neither the prices
 * nor the dollar of such a day change any more, so they are read a whole month at a time and kept for good: however long
 * the record grows, a server reads no more of it than its last ninety days. The months go some way into those, whose first
 * days the ECB's short file does not reach.
 */
const marketsPast = shared<readonly PremiumDay[]>(
  async () => {
    const first = await marketsFirst(appDatabase());
    const months = first ? monthsBetween(first.day, dayOf(Date.now() - (PREMIUM_DAYS - PAST_OVERLAP_DAYS) * 86_400_000)) : [];
    if (!first || months.length === 0) return [];
    const dollars = dollarsFrom((await dollarFixes()) ?? []);
    const read = await Promise.all(months.map((month) => keptMonth(first.id, month, dollars)));
    return read.flat().flatMap((d) => measured(d, { date: d.dollar.date, micro: BigInt(d.dollar.micro) }));
  },
  { freshMs: PAST_FRESH_MS, missMs: DAYS_MISS_MS, waitMs: DAYS_WAIT_MS },
);

/** One market's price of a USDT, in micro-rupees, and how far it stands over the dollar, in hundredths of a percent. */
export interface OverDollar {
  readonly micro: bigint;
  readonly hundredths: bigint;
}

/** India's two prices of a USDT against the same dollar. One of them may not be known; both never are. */
export interface PremiumPoint {
  readonly p2p: OverDollar | null;
  readonly exchanges: OverDollar | null;
  readonly dollar: DollarFix;
}

export interface PremiumNow extends PremiumPoint {
  readonly at: Date;
}

export interface PremiumDay extends PremiumPoint {
  /** `YYYY-MM-DD` in India's time. */
  readonly day: string;
}

export interface PremiumReading {
  /** Now: the markets' last reading against the latest dollar the ECB has published; null without a fresh one. */
  readonly now: PremiumNow | null;
  /** Each day's averages against that day's dollar, oldest first. */
  readonly days: readonly PremiumDay[];
  /** Whether `days` is the whole record, from its first day on. */
  readonly whole: boolean;
}

/** A price's micro-rupees; null for none, or for what is not a price. */
function microOf(rate: string | null): bigint | null {
  if (!rate) return null;
  try {
    return Rate.parse(rate, 'REFERENCE').micro;
  } catch {
    return null;
  }
}

/** The mid of a market's two directions, or the one there is. */
export function midMicro(sell: string | null, buy: string | null): bigint | null {
  const rates = [microOf(sell), microOf(buy)].filter((r) => r !== null);
  if (rates.length === 0) return null;
  return rates.reduce((a, b) => a + b, 0n) / BigInt(rates.length);
}

/** Two prices against a dollar; null when neither is known. */
export function overDollar(p2p: bigint | null, exchanges: bigint | null, dollar: DollarFix): PremiumPoint | null {
  if (p2p === null && exchanges === null) return null;
  const over = (micro: bigint | null): OverDollar | null => (micro === null ? null : { micro, hundredths: premiumHundredths(micro, dollar.micro) });
  return { p2p: over(p2p), exchanges: over(exchanges), dollar };
}

/** A day of both markets against a dollar, or no day at all when neither was read. */
function measured(d: MarketsDay, dollar: DollarFix | null): readonly PremiumDay[] {
  const point = dollar && overDollar(microOf(d.p2p), microOf(d.exchanges), dollar);
  return point ? [{ day: d.day, ...point }] : [];
}

/** The premium now and day by day, waiting for the days as long as a page does, or as `patience` says. */
async function measure(patience?: number): Promise<PremiumReading | null> {
  const [fixes, read, history, past] = await Promise.all([dollarFixes(), marketsRead(), marketsHistory(patience), marketsPast(patience)]);
  if (!fixes || fixes.length === 0) return null;
  const markets = read && Date.now() - read.at.getTime() < NOW_OLD_MS ? read : null;
  const point = markets && overDollar(midMicro(markets.p2p.SELL_USDT, markets.p2p.BUY_USDT), midMicro(markets.exchanges.SELL_USDT, markets.exchanges.BUY_USDT), fixes[fixes.length - 1]!);
  const now = markets && point ? { ...point, at: markets.at } : null;
  const recent = (history ?? []).flatMap((d) => measured(d, fixFor(d.day, fixes)));
  // What came before is of use only with the days that followed it: without them it would pass for the latest.
  const before = recent.length > 0 ? (past ?? []).filter((d) => d.day < recent[0]!.day) : [];
  if (!now && recent.length === 0) return null;
  return { now, days: [...before, ...recent], whole: recent.length > 0 && past !== null };
}

/** The premium now and day by day; null when there is no dollar to measure against, or nothing to measure. */
export const premiumReading = cache(() => measure());

/**
 * Every day on record, for the file: somebody keeps it and counts on it, so it waits for the days longer than a page
 * does, and is the whole record or nothing at all.
 */
export async function premiumRecord(): Promise<readonly PremiumDay[] | null> {
  const reading = await measure(READ_GIVEN_UP_MS);
  return reading?.whole ? reading.days : null;
}
