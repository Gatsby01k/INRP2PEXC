import {
  DomainError, type LastP2pReading, type MarketSides, P2P_CARRY_HOURS, P2P_CROSS_BPS, carriedSides, crossedTooFar, meetableSides, withinP2pBand,
} from '@inrp2p/kernel';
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

/** India's P2P market as published now — the bid a seller is paid, the ask a buyer pays — and what its ads said. */
export interface P2pReading extends MarketSides {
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
 * India's P2P market now: one relay call for both sides at `P2P_DEAL_INR`. Its buyers often pay a little more than its
 * sellers ask — each ad has its own limits and terms — and that is still the market: while the two have not passed each
 * other by more than `P2P_CROSS_BPS`, both sides are published at their middle, so a buyer and a seller "at the market"
 * still meet (`meetableSides`, ADR 0033). Further apart the two lists are not one market's, and the reading fails like
 * one that did not answer.
 */
export async function readBinanceP2p(relay: P2pRelay): Promise<P2pReading> {
  const out = await relay(['BUY', 'SELL']);
  const answer = (t: P2pTradeType) => out.answers.find((a) => a.tradeType === t) ?? fail(`binance p2p: the relay did not answer ${t}`);
  const askMicro = p2pSideMicro(p2pAdPrices(answer('BUY'), 'BUY'), 'BUYS');
  const bidMicro = p2pSideMicro(p2pAdPrices(answer('SELL'), 'SELL'), 'SELLS');
  if (crossedTooFar({ bidMicro, askMicro })) {
    throw new DomainError('INVALID_RATE', `binance p2p crossed: buyers pay ${shown(bidMicro)}, more than ${P2P_CROSS_BPS} bps above the ${shown(askMicro)} sellers ask`);
  }
  const market = meetableSides({ bidMicro, askMicro });
  const asRead = market.bidMicro === bidMicro && market.askMicro === askMicro;
  return {
    ...market,
    detail: `binance p2p upi ₹${P2P_DEAL_INR} ${shown(bidMicro)}/${shown(askMicro)}${out.region ? ` from ${out.region}` : ''}${asRead ? '' : `, the middle ${shown(market.bidMicro)}/${shown(market.askMicro)}`}`,
  };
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
 * A market reference to record: India's P2P market (`P2P`), its level carried on the exchanges' books over a gap in the
 * read (`CARRIED`), or the books alone (`BOOKS`) — the pricing module records each under its own feed — with the books it
 * was read against, and what went wrong on the way, for the log.
 */
export interface MarketReading extends UsdtInrReading {
  readonly feed: 'P2P' | 'CARRIED' | 'BOOKS';
  readonly books: MarketSides;
  readonly notes: readonly string[];
}

/** How far a price stands above another, in whole basis points, for the log. */
const over = (micro: bigint, base: bigint): string => {
  const bps = Math.round(Number(((micro - base) * 1_000_000n) / base) / 100);
  return `${bps >= 0 ? '+' : ''}${bps} bps`;
};
const age = (ms: number): string => {
  const minutes = Math.round(ms / 60_000);
  return minutes < 120 ? `${minutes} min` : `${Math.round(minutes / 60)} h`;
};

/** The sides of a P2P reading that are not the market's by the books now and by where it last stood over them. */
const outsideBand = (p2p: MarketSides, books: MarketSides, last: LastP2pReading | null) =>
  ([['bid', 'bidMicro'], ['ask', 'askMicro']] as const)
    .filter(([, side]) => !withinP2pBand(p2p[side], books[side], last && { p2pMicro: last[side], booksMicro: last.books[side] }))
    .map(([name, side]) => [name, p2p[side], books[side]] as const);

/**
 * The market reference (ADR 0053), read every five minutes:
 * - the exchanges' books first (`readUsdtInrReference`): without them nothing confirms anything, and nothing is published;
 * - India's P2P market, when there is a relay and it answers, recorded as itself while each side sits within the band of
 *   the books', or has drifted above it from where the market stood when it was last read (`withinP2pBand`) — a price that
 *   jumps far from both books is a broken read, not a market;
 * - otherwise, for `P2P_CARRY_HOURS` after the P2P market was last read, its level then carried on the books now
 *   (`carriedSides`), so a gap in the read does not drop the rupees a seller is offered;
 * - otherwise the books, as before ADR 0053.
 *
 * `lastP2p` is asked only when the market was not read within the band, and answers from what was recorded, not from this
 * process: a restart forgets nothing.
 */
export async function readMarketReference(deps: {
  readonly books: () => Promise<UsdtInrReading>;
  readonly p2p: (() => Promise<P2pReading>) | null;
  readonly lastP2p: () => Promise<LastP2pReading | null>;
}): Promise<MarketReading> {
  const read = await deps.books();
  const books: MarketSides = { bidMicro: read.bidMicro, askMicro: read.askMicro };
  if (!deps.p2p) return { ...read, feed: 'BOOKS', books, notes: [] };
  let p2p: P2pReading | null = null;
  let why = '';
  try {
    p2p = await deps.p2p();
  } catch (e) {
    why = e instanceof Error ? e.message : String(e);
  }
  const asMarket = (market: P2pReading, notes: readonly string[]): MarketReading => ({
    bidMicro: market.bidMicro, askMicro: market.askMicro, feed: 'P2P', books, notes,
    source: `${market.detail}; books ${shown(books.bidMicro)}/${shown(books.askMicro)}`.slice(0, 200),
  });
  if (p2p && outsideBand(p2p, books, null).length === 0) return asMarket(p2p, []);
  const recorded = await deps.lastP2p();
  const last = recorded && recorded.ageMs <= P2P_CARRY_HOURS * 3_600_000 ? recorded : null;
  if (p2p) {
    const outside = outsideBand(p2p, books, last);
    if (outside.length === 0) {
      return asMarket(p2p, [`${p2p.detail} is above the books' band (bid ${over(p2p.bidMicro, books.bidMicro)}, ask ${over(p2p.askMicro, books.askMicro)}) by a drift from its last reading: still the market`]);
    }
    why = `${p2p.detail} is outside the books' band (${outside.map(([side, p, b]) => `${side} ${over(p, b)}`).join(', ')})`;
  }
  if (last) {
    const premium = `${over(last.bidMicro, last.books.bidMicro)}/${over(last.askMicro, last.books.askMicro)}`;
    return {
      ...carriedSides(books, last), feed: 'CARRIED', books,
      notes: [`${why}: carried on the books at the last P2P premium (${premium}, ${age(last.ageMs)} old)`],
      source: `books at the last p2p premium ${premium} (${age(last.ageMs)}): ${read.source}`.slice(0, 200),
    };
  }
  return { ...read, feed: 'BOOKS', books, notes: [`${why}: the books alone`] };
}
