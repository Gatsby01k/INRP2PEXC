import { describe, expect, it } from 'vitest';
import { isDomainError } from '@inrp2p/kernel';
import {
  type P2pAd, type P2pAnswer, type P2pRelay, type P2pTradeType, P2P_CARRY_MS, lambdaP2pRelay, p2pAdPrices, p2pPremiumMemory, p2pSideMicro,
  readBinanceP2p, readMarketReference, rupeesMicro,
} from '../src/index.ts';

const r = (v: string) => rupeesMicro(v, 'test');
/** An ad as the relay passes it on: the advertiser's side is the opposite of the search's. */
const ad = (searched: P2pTradeType, price: string, over: Partial<Record<keyof P2pAd, unknown>> = {}): P2pAd => ({
  tradeType: searched === 'BUY' ? 'SELL' : 'BUY', asset: 'USDT', fiatUnit: 'INR', price, isTradable: true, methods: ['UPI', 'IMPS'], ...over,
});
const answer = (searched: P2pTradeType, prices: readonly string[], over: Partial<P2pAnswer> = {}): P2pAnswer => ({
  tradeType: searched, status: 200, code: '000000', ads: prices.map((p) => ad(searched, p)), ...over,
});
// 14 December 2026, ₹10,000 by UPI: what Binance P2P answered from Ukraine, in its own order.
const SELLERS = ['101.53', '102.00', '102.99', '103.12', '103.35', '103.40', '103.45', '103.50', '103.60', '103.75', '104.20', '104.44'];
const BUYERS = ['103.23', '103.23', '103.23', '103.21', '103.20', '103.20', '103.18', '103.15', '103.12', '103.10', '103.00', '102.80'];
const relayOf = (answers: readonly P2pAnswer[], seen: (readonly P2pTradeType[])[] = []): P2pRelay => async (tradeTypes) => {
  seen.push(tradeTypes);
  return { region: 'ap-south-1', answers };
};

describe('reading India’s P2P market from Binance P2P ads', () => {
  it('reads the prices of tradable UPI ads from the other side of the search, leaving out the rest', () => {
    const a: P2pAnswer = {
      tradeType: 'SELL', status: 200, code: '000000',
      ads: [ad('SELL', '103.23'), ad('SELL', '103.30', { isTradable: false }), ad('SELL', '103.25', { methods: ['IMPS'] }), ad('SELL', '103.10', { methods: ['UPI'] })],
    };
    expect(p2pAdPrices(a, 'SELL')).toEqual([r('103.23'), r('103.10')]);
  });

  it('uses nothing of a search that answered ads of another market: a swapped side, another asset or currency', () => {
    for (const odd of [{ tradeType: 'SELL' }, { asset: 'USDC' }, { fiatUnit: 'NGN' }]) {
      const a: P2pAnswer = { tradeType: 'SELL', status: 200, code: '000000', ads: [ad('SELL', '103.23'), ad('SELL', '103.2', odd)] };
      expect(() => p2pAdPrices(a, 'SELL'), JSON.stringify(odd)).toThrow(/another market/);
    }
  });

  it('fails on Binance’s refusals and on a price that is not a decimal', () => {
    expect(() => p2pAdPrices(answer('BUY', SELLERS, { status: 403 }), 'BUY')).toThrow(/answered 403/);
    expect(() => p2pAdPrices(answer('BUY', SELLERS, { code: '000002' }), 'BUY')).toThrow(/code 000002/);
    expect(() => p2pAdPrices({ tradeType: 'BUY', status: 0, error: 'timeout' }, 'BUY')).toThrow(/timeout/);
    expect(() => p2pAdPrices(answer('BUY', ['103.4', '1e2']), 'BUY')).toThrow(/decimal/);
  });

  it('takes the middle of a side’s ten best ads, rounded towards the client: an ask up, a bid down', () => {
    // A client buying meets the cheapest sellers; the far cheap one (101.53) moves the middle by one place only.
    expect(p2pSideMicro(SELLERS.map(r), 'BUYS')).toBe(r('103.375'));
    // A client selling meets the highest buyers.
    expect(p2pSideMicro(BUYERS.map(r), 'SELLS')).toBe(r('103.2'));
    expect(p2pSideMicro([r('100.01'), r('100.02'), r('100.03'), r('100.04'), r('100.05'), r('100.06')], 'BUYS')).toBe(r('100.035'));
    expect(p2pSideMicro([r('100.000001'), r('100.000002'), r('100'), r('100'), r('100'), r('100.000001')], 'SELLS')).toBe(r('100'));
    expect(p2pSideMicro([r('100.000001'), r('100.000002'), r('100'), r('100'), r('100'), r('100.000001')], 'BUYS')).toBe(r('100.000001'));
  });

  it('needs five ads to call a side a market', () => {
    expect(() => p2pSideMicro(SELLERS.slice(0, 4).map(r), 'BUYS')).toThrow(/fewer than 5/);
  });

  it('asks the relay once for both sides and reads the ask from sellers, the bid from buyers', async () => {
    const seen: (readonly P2pTradeType[])[] = [];
    const reading = await readBinanceP2p(relayOf([answer('SELL', BUYERS), answer('BUY', SELLERS)], seen));
    expect(seen).toEqual([['BUY', 'SELL']]);
    expect(reading.askMicro).toBe(r('103.375'));
    expect(reading.bidMicro).toBe(r('103.2'));
    expect(reading.detail).toBe('binance p2p upi ₹10000 103.2/103.375 from ap-south-1');
  });

  it('never publishes a market that pays a seller more than it asks a buyer: an at-market buyer and seller could not meet', async () => {
    const reading = readBinanceP2p(relayOf([answer('BUY', SELLERS), answer('SELL', SELLERS.map((p) => (Number(p) + 1).toFixed(2)))]));
    await expect(reading).rejects.toSatisfy((e) => isDomainError(e, 'INVALID_RATE') && /crossed/.test((e as Error).message));
  });

  it('fails when the relay leaves a side out', async () => {
    await expect(readBinanceP2p(relayOf([answer('BUY', SELLERS)]))).rejects.toSatisfy((e) => isDomainError(e, 'CHAIN_PROVIDER_ERROR') && /did not answer SELL/.test((e as Error).message));
  });
});

describe('the relay in Mumbai, through Lambda’s Invoke API', () => {
  const credentials = async () => ({ accessKeyId: 'AKIDEXAMPLE', secretAccessKey: 'secret', sessionToken: 'session' });
  const now = () => new Date('2026-12-14T19:05:00Z');
  const capture = (respond: () => Response) => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: URL | string, init: RequestInit) => {
      calls.push({ url: String(url), init });
      return respond();
    }) as unknown as typeof fetch;
    return { calls, fetchImpl };
  };

  it('invokes the function by name in ap-south-1 as the process’s own role, signed for Lambda, asking a ₹10,000 deal on both sides', async () => {
    const { calls, fetchImpl } = capture(() => Response.json({ region: 'ap-south-1', transAmount: '10000', answers: [answer('BUY', SELLERS), answer('SELL', BUYERS)] }));
    const out = await lambdaP2pRelay({ credentials, fetchImpl, now })(['BUY', 'SELL']);
    expect(out.region).toBe('ap-south-1');
    expect(out.answers).toHaveLength(2);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://lambda.ap-south-1.amazonaws.com/2015-03-31/functions/inrp2p-p2p-price/invocations');
    expect(calls[0]!.init.method).toBe('POST');
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ transAmount: '10000', tradeTypes: ['BUY', 'SELL'] });
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers.authorization).toMatch(/^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/20261214\/ap-south-1\/lambda\/aws4_request, SignedHeaders=content-type;host;x-amz-date;x-amz-security-token, Signature=[0-9a-f]{64}$/);
    expect(headers['x-amz-security-token']).toBe('session');
    expect(headers['x-amz-date']).toBe('20261214T190500Z');
  });

  it('answers a relay that is not there yet, refuses or fails as a failed read', async () => {
    const missing = capture(() => new Response('{"Message":"Function not found"}', { status: 404, headers: { 'x-amzn-errortype': 'ResourceNotFoundException:http://internal' } }));
    await expect(lambdaP2pRelay({ credentials, fetchImpl: missing.fetchImpl, now })(['BUY', 'SELL'])).rejects.toSatisfy(
      (e) => isDomainError(e, 'CHAIN_PROVIDER_ERROR') && /answered 404 ResourceNotFoundException$/.test((e as Error).message),
    );
    const failed = capture(() => new Response('{"errorType":"Error","errorMessage":"boom"}', { status: 200, headers: { 'x-amz-function-error': 'Unhandled' } }));
    await expect(lambdaP2pRelay({ credentials, fetchImpl: failed.fetchImpl, now })(['BUY', 'SELL'])).rejects.toThrow(/failed: .*boom/);
    const odd = capture(() => new Response('<html>', { status: 200 }));
    await expect(lambdaP2pRelay({ credentials, fetchImpl: odd.fetchImpl, now })(['BUY', 'SELL'])).rejects.toThrow(/other than JSON/);
    const empty = capture(() => Response.json({ region: 'ap-south-1' }));
    await expect(lambdaP2pRelay({ credentials, fetchImpl: empty.fetchImpl, now })(['BUY', 'SELL'])).rejects.toThrow(/without answers/);
  });
});

describe('the market reference: India’s P2P market, confirmed by the books (ADR 0053)', () => {
  const books = async () => ({ bidMicro: r('100.50'), askMicro: r('100.95'), source: 'market: wazirx 100.24/100.6, coindcx 100.76/101.3' });
  const p2p = async () => ({ bidMicro: r('103.2'), askMicro: r('103.375'), detail: 'binance p2p upi ₹10000 103.2/103.375 from ap-south-1' });
  const down = async (): Promise<never> => {
    throw new Error('the P2P relay (inrp2p-p2p-price in ap-south-1) answered 404 ResourceNotFoundException');
  };

  it('is the books alone where there is no relay — a developer’s machine — exactly as before', async () => {
    const out = await readMarketReference({ books, p2p: null, memory: p2pPremiumMemory() });
    expect(out).toMatchObject({ bidMicro: r('100.50'), askMicro: r('100.95'), feed: 'BOOKS', notes: [] });
  });

  it('is India’s P2P market when it is read and sits near the books, and keeps its premium over them', async () => {
    const memory = p2pPremiumMemory();
    const out = await readMarketReference({ books, p2p, memory, now: () => 1_000 });
    expect(out).toMatchObject({ bidMicro: r('103.2'), askMicro: r('103.375'), feed: 'P2P', notes: [] });
    expect(out.source).toBe('binance p2p upi ₹10000 103.2/103.375 from ap-south-1; books 100.5/100.95');
    // 103.2 / 100.5 and 103.375 / 100.95, in millionths.
    expect(memory.last).toEqual({ bidPpm: 26_865n, askPpm: 24_021n, at: 1_000 });
  });

  it('carries a gap in the P2P read on the books at the last premium, so a seller’s rupees do not drop', async () => {
    const memory = p2pPremiumMemory();
    await readMarketReference({ books, p2p, memory, now: () => 0 });
    const moved = async () => ({ bidMicro: r('101.00'), askMicro: r('101.40'), source: 'market: moved' });
    const out = await readMarketReference({ books: moved, p2p: down, memory, now: () => 35 * 60_000 });
    expect(out.feed).toBe('P2P');
    // 101.00 × 1.026865 rounded down; 101.40 × 1.024021 rounded up.
    expect(out.bidMicro).toBe(103_713_365n);
    expect(out.askMicro).toBe(103_835_730n);
    expect(out.notes).toEqual(['the P2P relay (inrp2p-p2p-price in ap-south-1) answered 404 ResourceNotFoundException: carried on the books at the last P2P premium (+269 bps/+240 bps, 35 min old)']);
  });

  it('goes back to the books once the last P2P reading is more than six hours old', async () => {
    const memory = p2pPremiumMemory();
    await readMarketReference({ books, p2p, memory, now: () => 0 });
    const out = await readMarketReference({ books, p2p: down, memory, now: () => P2P_CARRY_MS + 1 });
    expect(out).toMatchObject({ bidMicro: r('100.50'), askMicro: r('100.95'), feed: 'BOOKS' });
    expect(out.notes[0]).toMatch(/404 ResourceNotFoundException: the books alone$/);
  });

  it('takes a P2P price far from the books for a broken read: more than 6% above or 2% below them', async () => {
    for (const [bid, ask] of [['107.20', '107.40'], ['98.40', '103.375']] as const) {
      const odd = async () => ({ bidMicro: r(bid), askMicro: r(ask), detail: `binance p2p upi ₹10000 ${bid}/${ask}` });
      const memory = p2pPremiumMemory();
      const out = await readMarketReference({ books, p2p: odd, memory });
      expect(out.feed, bid).toBe('BOOKS');
      expect(out.notes[0], bid).toMatch(/outside the books' band/);
      expect(memory.last, bid).toBeNull();
    }
  });

  it('publishes nothing without the books: a P2P price nobody confirmed is not a reference', async () => {
    let asked = false;
    const broken = async (): Promise<never> => {
      throw new Error('only 1 of 2 USDT/INR sources answered');
    };
    await expect(readMarketReference({ books: broken, p2p: async () => { asked = true; return p2p(); }, memory: p2pPremiumMemory() })).rejects.toThrow(/only 1 of 2/);
    expect(asked).toBe(false);
  });

  it('never carries a crossed market: the ask stays at or above the bid', async () => {
    const memory = p2pPremiumMemory();
    memory.last = { bidPpm: 40_000n, askPpm: 0n, at: 0 };
    const out = await readMarketReference({ books, p2p: down, memory, now: () => 60_000 });
    expect(out.bidMicro).toBe(r('104.52'));
    expect(out.askMicro).toBe(out.bidMicro);
  });
});
