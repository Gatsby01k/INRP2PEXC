import 'server-only';
import { unstable_cache } from 'next/cache';
import { cache } from 'react';
import { Rate } from '@inrp2p/kernel';
import { type MarketDay, marketDays } from '@inrp2p/pricing';
import { appDatabase } from './database.ts';
import { type MarketsDay, type MarketsNow, marketsDays, marketsNow } from './market-days.ts';
import { type DollarFix, fixFor, parseEcbDollar, parseEcbFile, premiumHundredths } from './premium-math.ts';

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
/**
 * The terms the figures are published under: Creative Commons Attribution — anyone may use them, with a link back. It is
 * what the page says in words, and what its structured data, its CSV and its licence link all name.
 */
export const PREMIUM_LICENSE_URL = 'https://creativecommons.org/licenses/by/4.0/';

/** How far back the page and its CSV look. The reference has been recorded since ADR 0025 went live. */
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
/** After the ECB has failed, this server does not ask again for a while. */
const DOLLAR_MISS_MS = 2 * 60_000;
/** The days change with every recorded reference; the database is never waited on for long. */
const DAYS_FRESH_MS = 10 * 60_000;
const DAYS_MISS_MS = 60_000;
const DAYS_WAIT_MS = 1_500;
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
const cachedDollar = unstable_cache(Object.assign(readDollar, { toString: () => 'ecb-usd-inr' }), ['ecb-usd-inr', String(PREMIUM_DAYS)], { revalidate: DOLLAR_REVALIDATE_SECONDS });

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
 * A page waits for it no longer than `waitMs`; past that it is given the one before, or none, and the reading is left
 * to finish for the next page. One that never comes back — a connection lost while the server slept — is given up, so
 * that another is made. `read` is handed the one before.
 */
function shared<T>(read: (last: T | null) => Promise<T>, { freshMs, missMs, waitMs }: { freshMs: number; missMs: number; waitMs: number }): () => Promise<T | null> {
  let value: T | null = null;
  let until = 0;
  let running: Promise<void> | null = null;
  return async () => {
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
    if (running) await Promise.race([running, timeout(waitMs)]);
    return value;
  };
}

/** Both markets' prices now, and when they were read. */
const marketsRead = shared<MarketsNow & { readonly at: Date }>(async () => ({ ...(await marketsNow(appDatabase())), at: new Date() }), {
  freshMs: NOW_FRESH_MS, missMs: NOW_MISS_MS, waitMs: NOW_WAIT_MS,
});

/**
 * Both markets' days on record, oldest first, today so far included. A day that is over never changes, so a server reads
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

/** The premium now and day by day; null when there is no dollar to measure against, or nothing to measure. */
export const premiumReading = cache(async (): Promise<PremiumReading | null> => {
  const [fixes, read, history] = await Promise.all([dollarFixes(), marketsRead(), marketsHistory()]);
  if (!fixes || fixes.length === 0) return null;
  const markets = read && Date.now() - read.at.getTime() < NOW_OLD_MS ? read : null;
  const point = markets && overDollar(midMicro(markets.p2p.SELL_USDT, markets.p2p.BUY_USDT), midMicro(markets.exchanges.SELL_USDT, markets.exchanges.BUY_USDT), fixes[fixes.length - 1]!);
  const now = markets && point ? { ...point, at: markets.at } : null;
  const days = (history ?? []).flatMap((d): PremiumDay[] => {
    const dollar = fixFor(d.day, fixes);
    const of = dollar && overDollar(microOf(d.p2p), microOf(d.exchanges), dollar);
    return of ? [{ day: d.day, ...of }] : [];
  });
  if (!now && days.length === 0) return null;
  return { now, days };
});
