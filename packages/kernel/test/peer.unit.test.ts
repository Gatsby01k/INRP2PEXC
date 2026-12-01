import { describe, expect, it } from 'vitest';
import { Money, computePeerEconomics, fitPeerDeal, peerLimitInrMinor, peerMeeting, peerMiddle } from '../src/index.ts';

const r = (rupees: string): bigint => {
  const [w, f = ''] = rupees.split('.');
  return BigInt(w!) * 1_000_000n + BigInt((f + '000000').slice(0, 6));
};
const market = { bidMicro: r('103.925'), askMicro: r('104.09') };
const USDT = (s: string) => Money.parse(s, 'USDT');
const INR = (s: string) => Money.parse(s, 'INR');

describe('where two clients meet (ADR 0033)', () => {
  it('the production case: a seller from ₹102 and a buyer up to ₹100 do not cross — each is told the other’s price, the fee on it', () => {
    const m = peerMeeting({ direction: 'BUY_USDT', limitMicro: r('100') }, { direction: 'SELL_USDT', limitMicro: r('102') }, market, 25);
    expect(m.kind).toBe('GAP');
    if (m.kind !== 'GAP') return;
    // The buyer would pay ₹102 and INRP2P's quarter percent: ₹102.26, up to the paisa. The seller would get ₹100 less it: ₹99.75.
    expect(m.takerMeetsAtMicro).toBe(r('102.26'));
    expect(m.makerMeetsAtMicro).toBe(r('99.75'));
  });

  it('meeting the price it was shown crosses, and the buyer never pays more than it was told', () => {
    const m = peerMeeting({ direction: 'BUY_USDT', limitMicro: r('102.26') }, { direction: 'SELL_USDT', limitMicro: r('102') }, market, 25);
    expect(m.kind).toBe('CROSS');
    if (m.kind !== 'CROSS') return;
    expect(m.takerRateMicro).toBeLessThanOrEqual(r('102.26'));
    expect(m.makerRateMicro).toBeGreaterThanOrEqual(r('102'));
    expect(m.takerRateMicro - m.makerRateMicro).toBeLessThanOrEqual(r('0.26'));
  });

  it('meeting a price costs what the gap said: the other client’s price and the whole fee on it — the seller gets its own', () => {
    // The buyer was shown ₹102.26 and said yes: its bound is there now. The market's middle is below the seller's ₹102, so
    // the meeting sits at the seller's price, which keeps the seller's half of the fee; the buyer carries it, as shown.
    const m = peerMeeting({ direction: 'BUY_USDT', limitMicro: r('102.26') }, { direction: 'SELL_USDT', limitMicro: r('102') }, { bidMicro: r('98.50'), askMicro: r('99.50') }, 25);
    expect(m).toMatchObject({ kind: 'CROSS', takerRateMicro: r('102.26'), makerRateMicro: r('102.00') });
  });

  it('and the same from the other side: a seller that meets a buyer’s ₹100 is paid ₹99.75, the buyer pays its own ₹100', () => {
    const market98 = { bidMicro: r('98.50'), askMicro: r('99.50') };
    const gap = peerMeeting({ direction: 'SELL_USDT', limitMicro: r('102') }, { direction: 'BUY_USDT', limitMicro: r('100') }, market98, 25);
    expect(gap).toMatchObject({ kind: 'GAP', takerMeetsAtMicro: r('99.75') });
    const m = peerMeeting({ direction: 'SELL_USDT', limitMicro: r('99.75') }, { direction: 'BUY_USDT', limitMicro: r('100') }, market98, 25);
    expect(m).toMatchObject({ kind: 'CROSS', takerRateMicro: r('99.75'), makerRateMicro: r('100.00') });
  });

  it('what a bound keeps of the fee is carried by the other side only as far as its own bound: never past either', () => {
    // The seller's bound is above the market's middle and the buyer's leaves 10 paise: the buyer pays its bound, no more.
    const tight = peerMeeting({ direction: 'BUY_USDT', limitMicro: r('104.20') }, { direction: 'SELL_USDT', limitMicro: r('104.10') }, market, 25);
    expect(tight).toMatchObject({ kind: 'CROSS', takerRateMicro: r('104.20'), makerRateMicro: r('104.10') });
    // With room on the buyer's side the whole fee is kept, and no more than it and a paisa of rounding.
    const roomy = peerMeeting({ direction: 'BUY_USDT', limitMicro: r('110') }, { direction: 'SELL_USDT', limitMicro: r('105') }, market, 25);
    expect(roomy.kind).toBe('CROSS');
    if (roomy.kind !== 'CROSS') return;
    expect(roomy.makerRateMicro).toBe(r('105.00'));
    expect(roomy.takerRateMicro - roomy.makerRateMicro).toBeGreaterThanOrEqual(r('0.26'));
    expect(roomy.takerRateMicro - roomy.makerRateMicro).toBeLessThanOrEqual(r('0.28'));
  });

  it('two clients at the market both get the market, and INRP2P keeps at most its spread', () => {
    const m = peerMeeting({ direction: 'BUY_USDT', limitMicro: null }, { direction: 'SELL_USDT', limitMicro: null }, market, 25);
    expect(m).toMatchObject({ kind: 'CROSS', takerRateMicro: r('104.09'), makerRateMicro: r('103.93') });
  });

  it('a wide crossing meets near the market’s middle, inside both bounds, with the quarter percent between', () => {
    const m = peerMeeting({ direction: 'SELL_USDT', limitMicro: r('100') }, { direction: 'BUY_USDT', limitMicro: r('110') }, market, 25);
    expect(m.kind).toBe('CROSS');
    if (m.kind !== 'CROSS') return;
    expect(m.centreMicro).toBe((market.bidMicro + market.askMicro) / 2n);
    // The taker sells: it gets less than the buyer pays, by the fee and a paisa of rounding at most.
    expect(m.makerRateMicro - m.takerRateMicro).toBeGreaterThan(0n);
    expect(m.makerRateMicro - m.takerRateMicro).toBeLessThanOrEqual(r('0.28'));
    expect(m.takerRateMicro).toBeGreaterThan(r('103.5'));
  });

  it('a bound with no market to read is nothing to price on', () => {
    expect(peerMeeting({ direction: 'BUY_USDT', limitMicro: null }, { direction: 'SELL_USDT', limitMicro: r('102') }, { bidMicro: null, askMicro: null }, 25)).toEqual({ kind: 'NO_MARKET' });
    // Two named prices need no market at all.
    expect(peerMeeting({ direction: 'BUY_USDT', limitMicro: r('103') }, { direction: 'SELL_USDT', limitMicro: r('102') }, { bidMicro: null, askMicro: null }, 25).kind).toBe('CROSS');
  });

  it('refuses two requests of the same side', () => {
    expect(() => peerMeeting({ direction: 'BUY_USDT', limitMicro: null }, { direction: 'BUY_USDT', limitMicro: null }, market, 25)).toThrow();
  });
});

describe('meeting in the middle (ADR 0033 addendum)', () => {
  // A buyer of ₹25,000 up to ₹101, a seller of 2,000 USDT at the market (bid ₹103.35), a fee of 0.5%.
  const prod = { bidMicro: r('103.35'), askMicro: r('103.89') };

  it('a buyer at ₹101 and a seller at the market: each gives up half the ₹2.35 gap — the buyer pays ₹102.43, the seller gets ₹101.91', () => {
    const m = peerMiddle({ direction: 'BUY_USDT', limitMicro: r('101') }, { direction: 'SELL_USDT', limitMicro: null }, prod, 50);
    expect(m).toEqual({ takerRateMicro: r('102.43'), makerRateMicro: r('101.91'), buyerBoundMicro: r('101'), sellerBoundMicro: r('103.35') });
    // The same deal from the seller's side: its rate and the buyer's, the other way round.
    expect(peerMiddle({ direction: 'SELL_USDT', limitMicro: null }, { direction: 'BUY_USDT', limitMicro: r('101') }, prod, 50))
      .toMatchObject({ takerRateMicro: r('101.91'), makerRateMicro: r('102.43') });
  });

  it('costs each side less than meeting the other’s whole price would cost one of them', () => {
    const gap = peerMeeting({ direction: 'BUY_USDT', limitMicro: r('101') }, { direction: 'SELL_USDT', limitMicro: null }, prod, 50);
    const mid = peerMiddle({ direction: 'BUY_USDT', limitMicro: r('101') }, { direction: 'SELL_USDT', limitMicro: null }, prod, 50)!;
    expect(gap.kind).toBe('GAP');
    if (gap.kind !== 'GAP') return;
    expect(mid.takerRateMicro).toBeLessThan(gap.takerMeetsAtMicro);
    expect(mid.makerRateMicro).toBeGreaterThan(gap.makerMeetsAtMicro);
  });

  it('keeps INRP2P’s fee between the two rates and less than a paisa more, on the paisa grid', () => {
    for (const [buyer, seller, fee] of [['100', '102', 25], ['101', '103.35', 50], ['99.99', '100.01', 50], ['80', '120', 100], ['103.3', '103.35', 0]] as const) {
      const m = peerMiddle({ direction: 'BUY_USDT', limitMicro: r(buyer) }, { direction: 'SELL_USDT', limitMicro: r(seller) }, prod, fee)!;
      const centre = (r(buyer) + r(seller)) / 2n;
      const feeMicro = (centre * BigInt(fee) + 9_999n) / 10_000n;
      expect(m.takerRateMicro - m.makerRateMicro).toBeGreaterThanOrEqual(feeMicro);
      expect(m.takerRateMicro - m.makerRateMicro).toBeLessThan(feeMicro + 10_000n);
      expect(m.takerRateMicro % 10_000n).toBe(0n);
      expect(m.makerRateMicro % 10_000n).toBe(0n);
      // The seller is paid at most the centre; the buyer pays the centre or, with no fee, the paisa just under it.
      expect(m.makerRateMicro).toBeLessThanOrEqual(centre);
      expect(m.takerRateMicro).toBeGreaterThan(centre - 10_000n);
    }
  });

  it('two that already cross need no middle, and a side with nothing to price on has none', () => {
    expect(peerMiddle({ direction: 'BUY_USDT', limitMicro: null }, { direction: 'SELL_USDT', limitMicro: null }, prod, 50)).toBeNull();
    expect(peerMiddle({ direction: 'BUY_USDT', limitMicro: r('104') }, { direction: 'SELL_USDT', limitMicro: r('103') }, prod, 50)).toBeNull();
    expect(peerMiddle({ direction: 'BUY_USDT', limitMicro: null }, { direction: 'SELL_USDT', limitMicro: r('103') }, { bidMicro: null, askMicro: null }, 50)).toBeNull();
  });
});

describe('a meeting’s economics', () => {
  const allowance = USDT('4.5');

  it('a taker buying pays half the network as its own line; the seller’s side carries the other half', () => {
    const e = computePeerEconomics({ direction: 'BUY_USDT', fixedSide: 'QUOTE', amount: INR('9970.50'), takerRateMicro: r('102.26'), makerRateMicro: r('102'), allowance });
    expect(e.clientNetworkBase.minor).toBe(USDT('2.25').minor);
    expect(e.makerNetworkBase.minor).toBe(USDT('2.25').minor);
    expect(e.clientInr.minor).toBe(INR('9970.50').minor);
    // ₹9,970.50 at ₹102.26 is 97.501466 USDT; less the buyer's half: 95.251466.
    expect(e.base.minor).toBe(USDT('95.251466').minor);
    // The seller: ₹9,970.50 at ₹102 is 97.75 USDT, and its half of the network: 100.
    expect(e.routeBase.minor).toBe(USDT('100').minor);
    expect(e.grossMarginBase.minor).toBe(e.routeBase.minor - e.base.minor);
    expect(e.netMarginBase.minor).toBeGreaterThanOrEqual(0n);
    expect(e.netMarginBase.minor).toBe(USDT('0.248534').minor);
  });

  it('a taker selling is paid for its USDT less its half; the buying maker receives its USDT less the other half', () => {
    const e = computePeerEconomics({ direction: 'SELL_USDT', fixedSide: 'BASE', amount: USDT('100'), takerRateMicro: r('99.75'), makerRateMicro: r('100'), allowance });
    expect(e.clientInr.minor).toBe(INR('9750.56').minor);
    expect(e.routeBase.minor).toBe(USDT('97.5056').minor - USDT('2.25').minor);
    expect(e.grossMarginBase.minor).toBe(e.base.minor - e.routeBase.minor);
    expect(e.netMarginBase.minor).toBeGreaterThanOrEqual(0n);
  });

  it('never leaves a negative margin', () => {
    expect(() => computePeerEconomics({ direction: 'BUY_USDT', fixedSide: 'BASE', amount: USDT('100'), takerRateMicro: r('101'), makerRateMicro: r('102'), allowance })).toThrow();
  });
});

describe('the size of a meeting', () => {
  const allowance = USDT('4.5');
  const base = { direction: 'BUY_USDT' as const, fixedSide: 'QUOTE' as const, takerRateMicro: r('102.26'), makerRateMicro: r('102'), allowance };

  it('takes the taker’s whole amount when the seller has enough', () => {
    const e = fitPeerDeal({ ...base, limits: { takerAmountMinor: INR('5000').minor, maker: { fixedSide: 'BASE', amountMinor: USDT('100').minor }, maxInrMinor: INR('25000').minor, minBaseMinor: USDT('20').minor } });
    expect(e?.clientInr.minor).toBe(INR('5000').minor);
  });

  it('shrinks to what the seller has: ₹10,000 asked, 100 USDT for sale', () => {
    const e = fitPeerDeal({ ...base, limits: { takerAmountMinor: INR('10000').minor, maker: { fixedSide: 'BASE', amountMinor: USDT('100').minor }, maxInrMinor: INR('25000').minor, minBaseMinor: USDT('20').minor } })!;
    expect(e.routeBase.minor).toBeLessThanOrEqual(USDT('100').minor);
    expect(e.clientInr.minor).toBeLessThan(INR('10000').minor);
    expect(e.clientInr.minor).toBeGreaterThan(INR('9960').minor);
    // Whole rupees, for people.
    expect(e.clientInr.minor % 100n).toBe(0n);
  });

  it('keeps within the lower peer limit, and refuses a meeting below the smallest', () => {
    const capped = fitPeerDeal({ ...base, limits: { takerAmountMinor: INR('90000').minor, maker: { fixedSide: 'BASE', amountMinor: USDT('5000').minor }, maxInrMinor: INR('25000').minor, minBaseMinor: USDT('50').minor } })!;
    expect(capped.clientInr.minor).toBeLessThanOrEqual(INR('25000').minor);
    expect(fitPeerDeal({ ...base, limits: { takerAmountMinor: INR('3000').minor, maker: { fixedSide: 'BASE', amountMinor: USDT('100').minor }, maxInrMinor: INR('25000').minor, minBaseMinor: USDT('50').minor } })).toBeNull();
  });

  it('the peer limit grows with completed deals', () => {
    expect(peerLimitInrMinor(0)).toBe(INR('25000').minor);
    expect(peerLimitInrMinor(3)).toBe(INR('100000').minor);
    expect(peerLimitInrMinor(10)).toBe(INR('500000').minor);
  });
});
