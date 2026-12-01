import { describe, expect, it } from 'vitest';
import { DEFAULT_RISK_POLICY, type RiskPolicy, backingFor, baseOf, limitsOf, requireRiskPolicy, riskFit, startsWithoutReserve, tierOf } from '../src/trader-risk.ts';

const U = 1_000_000n;
const track = (completedDeals: number, daysApproved: number | null, strikes = 0) => ({ completedDeals, daysApproved, strikes });

describe('a trader’s level (ADR 0024)', () => {
  it('starts new, rises with completed deals and days together, and tops out', () => {
    expect(tierOf(DEFAULT_RISK_POLICY, track(0, null))).toEqual({ index: 0, name: 'NEW', heldBack: false, next: { name: 'PROVEN', deals: 10, days: 7 } });
    // Deals without the days, or days without the deals, are not enough.
    expect(tierOf(DEFAULT_RISK_POLICY, track(40, 3)).name).toBe('NEW');
    expect(tierOf(DEFAULT_RISK_POLICY, track(4, 90)).next).toEqual({ name: 'PROVEN', deals: 6, days: 0 });
    expect(tierOf(DEFAULT_RISK_POLICY, track(10, 7))).toMatchObject({ name: 'PROVEN', next: { name: 'TRUSTED', deals: 40, days: 23 } });
    expect(tierOf(DEFAULT_RISK_POLICY, track(500, 400))).toEqual({ index: 2, name: 'TRUSTED', heldBack: false, next: null });
  });

  it('falls back to the first level while a failed deal is recent, whatever its record', () => {
    expect(tierOf(DEFAULT_RISK_POLICY, track(500, 400, 1))).toEqual({ index: 0, name: 'NEW', heldBack: true, next: null });
  });
});

describe('the limits a free reserve allows', () => {
  const none = { totalMinor: 0n, largestMinor: 0n };

  it('are multiples of the free reserve at the level — never of a negative one', () => {
    const l = limitsOf(DEFAULT_RISK_POLICY, track(0, 0), 500n * U, none);
    expect([l.maxDealMinor, l.maxOpenMinor]).toEqual([1000n * U, 2000n * U]);
    const trusted = limitsOf(DEFAULT_RISK_POLICY, track(60, 40), 500n * U, none);
    expect([trusted.maxDealMinor, trusted.maxOpenMinor]).toEqual([5000n * U, 15000n * U]);
    expect(limitsOf(DEFAULT_RISK_POLICY, track(0, 0), -5n * U, none)).toMatchObject({ coverMinor: 0n, maxDealMinor: 0n, maxOpenMinor: 0n });
  });

  it('refuse a deal above one deal’s limit, and one that takes everything open past the open limit', () => {
    const l = limitsOf(DEFAULT_RISK_POLICY, track(0, 0), 500n * U, { totalMinor: 1850n * U, largestMinor: 950n * U });
    expect(riskFit(l, 1001n * U)).toBe('DEAL_ABOVE_LIMIT');
    expect(riskFit(l, 1000n * U)).toBe('OPEN_ABOVE_LIMIT');
    expect(riskFit(l, 150n * U)).toBeNull();
    expect(riskFit(l, 151n * U)).toBe('OPEN_ABOVE_LIMIT');
    // An offer being accepted is already counted.
    expect(riskFit(l, 950n * U, 950n * U)).toBeNull();
  });

  it('lock what backs the open deals: enough for the largest of them, and for all of them together, rounded up to the cent', () => {
    const tier = DEFAULT_RISK_POLICY.tiers[0];
    expect(backingFor(tier, { totalMinor: 3550n * U, largestMinor: 1500n * U })).toBe(887_500_000n);
    expect(backingFor(tier, { totalMinor: 1600n * U, largestMinor: 1500n * U })).toBe(750n * U);
    expect(backingFor(tier, { totalMinor: 3n, largestMinor: 3n })).toBe(10_000n);
    expect(backingFor(tier, { totalMinor: 16_050_789_256n, largestMinor: 9_732_824_427n })).toBe(4_866_420_000n);
    expect(backingFor(tier, { totalMinor: 0n, largestMinor: 0n })).toBe(0n);
  });
});

describe('a risk policy', () => {
  const ok: RiskPolicy = DEFAULT_RISK_POLICY;

  it('is three levels, the first open to all, each asking and allowing at least as much as the one before', () => {
    expect(requireRiskPolicy(ok)).toEqual(ok);
    expect(requireRiskPolicy(JSON.stringify(ok))).toEqual(ok);
    const bad: unknown[] = [
      null,
      { cleanDays: 30, tiers: ok.tiers.slice(0, 2) },
      { ...ok, cleanDays: 400 },
      { ...ok, tiers: [{ ...ok.tiers[0], minDeals: 1 }, ok.tiers[1], ok.tiers[2]] },
      { ...ok, tiers: [ok.tiers[0], { ...ok.tiers[1], dealX: 1 }, ok.tiers[2]] },
      { ...ok, tiers: [ok.tiers[0], ok.tiers[1], { ...ok.tiers[2], minDays: 1 }] },
      { ...ok, tiers: [{ ...ok.tiers[0], openX: 1 }, ok.tiers[1], ok.tiers[2]] },
      { ...ok, tiers: [ok.tiers[0], ok.tiers[1], { ...ok.tiers[2], dealX: 1.5 }] },
      { ...ok, tiers: [ok.tiers[0], ok.tiers[1], { ...ok.tiers[2], dealX: '10' }] },
    ];
    for (const b of bad) expect(() => requireRiskPolicy(b)).toThrow(expect.objectContaining({ code: 'INVALID_ARGUMENT' }));
  });
});

describe('a level’s own limit: deals before any reserve (ADR 0040)', () => {
  const none = { totalMinor: 0n, largestMinor: 0n };
  // What the exchange already allows a client meeting a client, said for traders: 300, then 1,000, then 5,000 a deal.
  const start: RiskPolicy = {
    cleanDays: 30,
    tiers: [
      { minDeals: 0, minDays: 0, dealX: 2, openX: 4, baseDeal: 300, baseOpen: 600 },
      { minDeals: 10, minDays: 7, dealX: 5, openX: 15, baseDeal: 1000, baseOpen: 3000 },
      { minDeals: 50, minDays: 30, dealX: 10, openX: 30, baseDeal: 5000, baseOpen: 15000 },
    ],
  };

  it('is nothing unless the policy says so: the policy of ADR 0024 allows what it always did', () => {
    expect(startsWithoutReserve(DEFAULT_RISK_POLICY)).toBe(false);
    expect(startsWithoutReserve(null)).toBe(false);
    expect(limitsOf(DEFAULT_RISK_POLICY, track(0, 0), 0n, none)).toMatchObject({ baseDealMinor: 0n, baseOpenMinor: 0n, maxDealMinor: 0n, maxOpenMinor: 0n });
    expect(baseOf(DEFAULT_RISK_POLICY.tiers[0])).toEqual({ dealMinor: 0n, openMinor: 0n });
  });

  it('lets a trader with no reserve deal within it, and grows with the level', () => {
    expect(startsWithoutReserve(start)).toBe(true);
    const fresh = limitsOf(start, track(0, 0), 0n, none);
    expect([fresh.maxDealMinor, fresh.maxOpenMinor]).toEqual([300n * U, 600n * U]);
    expect(riskFit(fresh, 300n * U)).toBeNull();
    expect(riskFit(fresh, 301n * U)).toBe('DEAL_ABOVE_LIMIT');
    const proven = limitsOf(start, track(10, 7), 0n, none);
    expect([proven.maxDealMinor, proven.maxOpenMinor]).toEqual([1000n * U, 3000n * U]);
    const trusted = limitsOf(start, track(50, 30), 0n, none);
    expect([trusted.maxDealMinor, trusted.maxOpenMinor]).toEqual([5000n * U, 15000n * U]);
  });

  it('holds the open limit across deals', () => {
    const l = limitsOf(start, track(0, 0), 0n, { totalMinor: 400n * U, largestMinor: 300n * U });
    expect(riskFit(l, 200n * U)).toBeNull();
    expect(riskFit(l, 201n * U)).toBe('OPEN_ABOVE_LIMIT');
  });

  it('adds to what a reserve allows: base + reserve × multiple', () => {
    const l = limitsOf(start, track(0, 0), 500n * U, none);
    expect([l.maxDealMinor, l.maxOpenMinor]).toEqual([1300n * U, 2600n * U]);
  });

  it('locks reserve only for what open deals are beyond it', () => {
    const tier = start.tiers[0];
    // Within the level's own limit: no reserve backs it, none is locked.
    expect(backingFor(tier, { totalMinor: 600n * U, largestMinor: 300n * U })).toBe(0n);
    // One deal of 1,300: 1,000 beyond the limit at 2× needs 500; everything open is 700 beyond at 4×, 175.
    expect(backingFor(tier, { totalMinor: 1300n * U, largestMinor: 1300n * U })).toBe(500n * U);
    expect(limitsOf(start, track(0, 0), 500n * U, { totalMinor: 1300n * U, largestMinor: 1300n * U }).backingMinor).toBe(500n * U);
  });

  it('is taken away by a deal the trader failed, until the record is clean again: only the reserve counts', () => {
    const struck = limitsOf(start, track(60, 40, 1), 0n, none);
    expect(struck.tier).toMatchObject({ name: 'NEW', heldBack: true });
    expect([struck.baseDealMinor, struck.maxDealMinor, struck.maxOpenMinor]).toEqual([0n, 0n, 0n]);
    expect(riskFit(struck, 20n * U)).toBe('DEAL_ABOVE_LIMIT');
    const backed = limitsOf(start, track(60, 40, 1), 500n * U, { totalMinor: 300n * U, largestMinor: 300n * U });
    expect([backed.maxDealMinor, backed.maxOpenMinor]).toEqual([1000n * U, 2000n * U]);
    // What was opened within the limit before the failure now needs the reserve behind it.
    expect(backed.backingMinor).toBe(150n * U);
  });

  it('is read as written, and written only when it says something', () => {
    expect(requireRiskPolicy(start)).toEqual(start);
    expect(requireRiskPolicy(JSON.stringify(start))).toEqual(start);
    const zeroed = { ...DEFAULT_RISK_POLICY, tiers: DEFAULT_RISK_POLICY.tiers.map((t) => ({ ...t, baseDeal: 0, baseOpen: 0 })) };
    expect(requireRiskPolicy(zeroed)).toEqual(DEFAULT_RISK_POLICY);
  });

  it('is whole USDT in range, never below one deal across open deals, never smaller at a higher level', () => {
    const [a, b, c] = start.tiers;
    const bad: unknown[] = [
      { ...start, tiers: [{ ...a, baseDeal: 300, baseOpen: 200 }, b, c] },
      { ...start, tiers: [{ ...a, baseDeal: 300.5 }, b, c] },
      { ...start, tiers: [{ ...a, baseDeal: -1 }, b, c] },
      { ...start, tiers: [{ ...a, baseDeal: '300' }, b, c] },
      { ...start, tiers: [a, { ...b, baseDeal: 100, baseOpen: 3000 }, c] },
      { ...start, tiers: [a, b, { ...c, baseDeal: 5000, baseOpen: 2000 }] },
      { ...start, tiers: [a, b, { ...c, baseDeal: 1_000_001, baseOpen: 1_000_001 }] },
    ];
    for (const x of bad) expect(() => requireRiskPolicy(x)).toThrow(expect.objectContaining({ code: 'INVALID_ARGUMENT' }));
  });
});
