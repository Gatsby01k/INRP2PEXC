import { DomainError } from '@inrp2p/kernel';
import { type CredentialSource, amzDateOf, signSigV4 } from './aws-kms.ts';
import { type UsdtInrReading, rupeesMicro } from './usdt-inr-price.ts';

/**
 * India's P2P market for USDT (ADR 0053): what people pay a seller and ask a buyer for one USDT in rupees by UPI on
 * Binance P2P, the market most of India's USDT changes hands in. It is the market reference (ADR 0025) whenever it can
 * be read and the exchanges' books confirm it; the books alone are the reference only while it cannot be.
 *
 * Binance answers no request from the United States, where the worker runs, so the ads are read from Mumbai by a relay
 * in INRP2P's own AWS account (`deploy/aws/inrp2p-p2p-price.json`, DEPLOYMENT §47): a function that asks one fixed
 * search and passes on, for each ad, only what a price is read from — never who posted it. The worker calls it as its
 * own task role, which the relay's resource policy names; no key, no address of the worker's own is involved.
 */

/** Where the relay runs and what it is called: fixed, so the worker needs no setting to find it. */
export const P2P_RELAY = { region: 'ap-south-1', functionName: 'inrp2p-p2p-price' } as const;

/**
 * The deal the market is read for: ₹10,000 by UPI, the size of a typical deal on INRP2P (the median request is 100 USDT),
 * both sides at the same amount, so the two references are one market's and a buyer and a seller "at the market" can meet.
 */
export const P2P_DEAL_INR = '10000';

/** How many of a side's best ads the price is the middle of, and how few still make a market. */
export const P2P_BEST_ADS = 10;
export const P2P_MIN_ADS = 5;

/** A side as Binance's search takes it: the side of the person searching (`BUY` lists the ads of people selling USDT). */
export type P2pTradeType = 'BUY' | 'SELL';

/** One ad as the relay passes it on: what the price is read from, unchecked until it is read here. */
export interface P2pAd {
  /** The advertiser's own side: the opposite of the search's. */
  readonly tradeType: unknown;
  readonly asset: unknown;
  readonly fiatUnit: unknown;
  readonly price: unknown;
  readonly isTradable: unknown;
  /** The payment methods' identifiers (`UPI`, `IMPS`, …). */
  readonly methods: unknown;
}

/** What Binance answered one search with, through the relay. */
export interface P2pAnswer {
  readonly tradeType: P2pTradeType;
  /** Binance's HTTP status; 0 when it did not answer. */
  readonly status: number;
  /** Binance's own result code: `000000` is a result. */
  readonly code?: unknown;
  readonly ads?: readonly P2pAd[];
  readonly error?: string;
}

export type P2pRelay = (tradeTypes: readonly P2pTradeType[]) => Promise<{ readonly region: string | null; readonly answers: readonly P2pAnswer[] }>;

/** India's P2P market as read now: what it pays a seller (the bid) and asks a buyer (the ask), and where it was read. */
export interface P2pReading {
  readonly bidMicro: bigint;
  readonly askMicro: bigint;
  readonly detail: string;
}

const shown = (micro: bigint): string => {
  const whole = micro / 1_000_000n;
  const frac = (micro % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : whole.toString();
};

const fail = (message: string): never => {
  throw new DomainError('CHAIN_PROVIDER_ERROR', message, { transient: true });
};

/**
 * The prices of the ads one search answered with, as Binance ranked them. Every ad must be one for USDT in rupees from
 * the other side of the search — anything else means the search was not the one asked, and nothing of it is used. An ad
 * Binance marks untradable, or one that does not take UPI, is left out.
 */
export function p2pAdPrices(answer: P2pAnswer, searched: P2pTradeType): bigint[] {
  if (answer.error) fail(`binance p2p ${searched}: ${answer.error}`);
  if (answer.status !== 200) fail(`binance p2p ${searched}: answered ${answer.status}`);
  if (answer.code !== '000000') fail(`binance p2p ${searched}: answered code ${String(answer.code)}`);
  const advertiser = searched === 'BUY' ? 'SELL' : 'BUY';
  const prices: bigint[] = [];
  for (const ad of answer.ads ?? []) {
    if (ad.tradeType !== advertiser || ad.asset !== 'USDT' || ad.fiatUnit !== 'INR') {
      fail(`binance p2p ${searched}: an ad of another market (${String(ad.tradeType)} ${String(ad.asset)}/${String(ad.fiatUnit)})`);
    }
    if (ad.isTradable === false) continue;
    if (!Array.isArray(ad.methods) || !ad.methods.includes('UPI')) continue;
    try {
      prices.push(rupeesMicro(ad.price, 'price'));
    } catch (e) {
      fail(`binance p2p ${searched}: ${(e as Error).message}`);
    }
  }
  return prices;
}

/**
 * A side's price: the middle of its best `P2P_BEST_ADS` ads — for a client buying, the cheapest sellers; for a client
 * selling, the highest buyers — so one ad far from the rest moves nothing. Rounded towards the client's side, as the
 * books' middle is: an ask up, a bid down. Fewer than `P2P_MIN_ADS` ads are not a market.
 */
export function p2pSideMicro(prices: readonly bigint[], client: 'BUYS' | 'SELLS'): bigint {
  if (prices.length < P2P_MIN_ADS) fail(`binance p2p: ${prices.length} UPI ads for a client who ${client === 'BUYS' ? 'buys' : 'sells'}, fewer than ${P2P_MIN_ADS}`);
  const best = [...prices].sort((a, b) => (client === 'BUYS' ? (a < b ? -1 : a > b ? 1 : 0) : (a > b ? -1 : a < b ? 1 : 0))).slice(0, P2P_BEST_ADS);
  const s = best.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  if (s.length % 2 === 1) return s[(s.length - 1) / 2]!;
  const sum = s[s.length / 2 - 1]! + s[s.length / 2]!;
  return client === 'SELLS' ? sum / 2n : (sum + 1n) / 2n;
}

/**
 * India's P2P market now: one relay call for both sides at `P2P_DEAL_INR`. A market that pays a seller more than it asks
 * a buyer is not published — a buyer and a seller "at the market" could not meet on it (ADR 0033) — and the reading
 * fails like one that did not answer.
 */
export async function readBinanceP2p(relay: P2pRelay): Promise<P2pReading> {
  const out = await relay(['BUY', 'SELL']);
  const answer = (t: P2pTradeType) => out.answers.find((a) => a.tradeType === t) ?? fail(`binance p2p: the relay did not answer ${t}`);
  const askMicro = p2pSideMicro(p2pAdPrices(answer('BUY'), 'BUY'), 'BUYS');
  const bidMicro = p2pSideMicro(p2pAdPrices(answer('SELL'), 'SELL'), 'SELLS');
  if (bidMicro > askMicro) {
    throw new DomainError('INVALID_RATE', `binance p2p crossed: buyers pay ${shown(bidMicro)}, above the ${shown(askMicro)} sellers ask`);
  }
  return { bidMicro, askMicro, detail: `binance p2p upi ₹${P2P_DEAL_INR} ${shown(bidMicro)}/${shown(askMicro)}${out.region ? ` from ${out.region}` : ''}` };
}

/**
 * The relay, called through Lambda's Invoke API with Signature Version 4 as the process's own AWS identity (the worker's
 * task role) — no SDK, as for KMS. A relay that is not there yet (404), refuses (403) or fails answers as a failed read.
 */
export function lambdaP2pRelay(opts: {
  readonly credentials: CredentialSource;
  readonly region?: string;
  readonly functionName?: string;
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
  readonly now?: () => Date;
}): P2pRelay {
  const region = opts.region ?? P2P_RELAY.region;
  const name = opts.functionName ?? P2P_RELAY.functionName;
  const fetchImpl = opts.fetchImpl ?? globalThis.fetch;
  return async (tradeTypes) => {
    const url = new URL(`https://lambda.${region}.amazonaws.com/2015-03-31/functions/${encodeURIComponent(name)}/invocations`);
    const body = JSON.stringify({ transAmount: P2P_DEAL_INR, tradeTypes });
    const headers = signSigV4({
      method: 'POST', url, headers: { 'content-type': 'application/json' }, body, region, service: 'lambda',
      credentials: await opts.credentials(), amzDate: amzDateOf(opts.now?.() ?? new Date()),
    });
    let res: Response;
    try {
      res = await fetchImpl(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(opts.timeoutMs ?? 25_000) });
    } catch (e) {
      return fail(`the P2P relay (${name} in ${region}) did not answer: ${(e as Error).message}`);
    }
    const text = await res.text();
    if (!res.ok) {
      const type = res.headers.get('x-amzn-errortype')?.split(':')[0] ?? '';
      return fail(`the P2P relay (${name} in ${region}) answered ${res.status}${type ? ` ${type}` : ''}`);
    }
    if (res.headers.get('x-amz-function-error')) return fail(`the P2P relay (${name} in ${region}) failed: ${text.slice(0, 160)}`);
    let j: { region?: unknown; answers?: unknown };
    try {
      j = JSON.parse(text) as typeof j;
    } catch {
      return fail(`the P2P relay (${name} in ${region}) answered something other than JSON`);
    }
    if (!Array.isArray(j.answers)) return fail(`the P2P relay (${name} in ${region}) answered without answers`);
    return { region: typeof j.region === 'string' ? j.region : null, answers: j.answers as P2pAnswer[] };
  };
}

/**
 * A market reference to record: India's P2P market (`P2P`, read or carried) or the exchanges' books alone (`BOOKS`) —
 * the pricing module records each under its own feed — and what went wrong on the way, for the log.
 */
export interface MarketReading extends UsdtInrReading {
  readonly feed: 'P2P' | 'BOOKS';
  readonly notes: readonly string[];
}

/**
 * How far above the exchanges' books India's P2P market stood at its last good reading, in millionths, per side — kept
 * by the worker's process, so a short gap in the P2P read carries the reference on the books instead of dropping it.
 */
export interface P2pPremiumMemory {
  last: { readonly bidPpm: bigint; readonly askPpm: bigint; readonly at: number } | null;
}

export const p2pPremiumMemory = (): P2pPremiumMemory => ({ last: null });

/** The P2P market may stand this far from the books before it is taken for a broken read: 2% below, 6% above. */
export const P2P_BAND_BPS = { below: 200n, above: 600n } as const;

/** How long the last P2P premium carries the reference over a gap in the P2P read. */
export const P2P_CARRY_MS = 6 * 3_600_000;

const ppmOver = (micro: bigint, base: bigint): bigint => (micro * 1_000_000n) / base - 1_000_000n;
const withPpm = (base: bigint, ppm: bigint, down: boolean): bigint => {
  const n = base * (1_000_000n + ppm);
  return down ? n / 1_000_000n : (n + 999_999n) / 1_000_000n;
};
const bps = (ppm: bigint): string => `${ppm >= 0n ? '+' : ''}${(Number(ppm) / 100).toFixed(0)} bps`;

/**
 * The market reference (ADR 0053), read every five minutes:
 * - the exchanges' books first (`readUsdtInrReference`): without them nothing confirms anything, and nothing is published;
 * - India's P2P market, when there is a relay and it answers, recorded as itself while each side sits
 *   within `P2P_BAND_BPS` of the books' — a price far from both books is a broken read, not a market;
 * - otherwise, for `P2P_CARRY_MS` after the last good P2P reading, the books moved by that reading's premium (still the
 *   P2P market's level, so a gap in the read does not drop the rupees a seller is offered);
 * - otherwise the books, as before ADR 0053.
 */
export async function readMarketReference(deps: {
  readonly books: () => Promise<UsdtInrReading>;
  readonly p2p: (() => Promise<P2pReading>) | null;
  readonly memory: P2pPremiumMemory;
  readonly now?: () => number;
}): Promise<MarketReading> {
  const now = deps.now ?? Date.now;
  const books = await deps.books();
  if (!deps.p2p) return { ...books, feed: 'BOOKS', notes: [] };
  let why: string;
  try {
    const p2p = await deps.p2p();
    const outside = ([['bid', p2p.bidMicro, books.bidMicro], ['ask', p2p.askMicro, books.askMicro]] as const).filter(([, p, b]) =>
      p * 10_000n < b * (10_000n - P2P_BAND_BPS.below) || p * 10_000n > b * (10_000n + P2P_BAND_BPS.above));
    if (outside.length === 0) {
      deps.memory.last = { bidPpm: ppmOver(p2p.bidMicro, books.bidMicro), askPpm: ppmOver(p2p.askMicro, books.askMicro), at: now() };
      return {
        bidMicro: p2p.bidMicro, askMicro: p2p.askMicro, feed: 'P2P', notes: [],
        source: `${p2p.detail}; books ${shown(books.bidMicro)}/${shown(books.askMicro)}`.slice(0, 200),
      };
    }
    why = `${p2p.detail} is outside the books' band (${outside.map(([side, p, b]) => `${side} ${bps(ppmOver(p, b))}`).join(', ')})`;
  } catch (e) {
    why = e instanceof Error ? e.message : String(e);
  }
  const last = deps.memory.last;
  if (last && now() - last.at <= P2P_CARRY_MS) {
    const bidMicro = withPpm(books.bidMicro, last.bidPpm, true);
    const askMicro = withPpm(books.askMicro, last.askPpm, false);
    const minutes = Math.round((now() - last.at) / 60_000);
    return {
      bidMicro, askMicro: askMicro < bidMicro ? bidMicro : askMicro, feed: 'P2P',
      notes: [`${why}: carried on the books at the last P2P premium (${bps(last.bidPpm)}/${bps(last.askPpm)}, ${minutes} min old)`],
      source: `books at the last p2p premium ${bps(last.bidPpm)}/${bps(last.askPpm)} (${minutes} min): ${books.source}`.slice(0, 200),
    };
  }
  return { ...books, feed: 'BOOKS', notes: [`${why}: the books alone`] };
}
