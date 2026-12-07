import { describe, expect, it } from 'vitest';
import { deskNameOf, isDeskName } from '../src/components/desk-name.ts';
import { monthlyUsdtOf, partnerRef, partnerScore, partnerTier } from '../src/components/partner-request.ts';
import { isDeskHandle } from '@inrp2p/kernel';

/**
 * The partner page's ticket (ADR 0052) tags the request it writes out, so the founder answers the largest first. The rule
 * is about what a request says — its size, whose account pays, the rails, whether it is two-sided — never about who sent it.
 */
describe('a partner request’s tier', () => {
  const base = { kind: 'otc', side: 'usdt', monthlyUsdt: 0, rails: [], account: null } as const;

  it('is A for an institution-sized, company-account counterparty on bank rails', () => {
    const f = { ...base, monthlyUsdt: 1_200_000, rails: ['rtgs', 'neft'], account: 'company' } as const;
    expect([partnerScore(f), partnerTier(f), partnerRef(f)]).toEqual([5, 'A', 'P-OTC-A']);
    expect(partnerTier({ ...base, kind: 'lp', side: 'both', monthlyUsdt: 300_000, rails: ['neft'], account: 'company' })).toBe('A');
  });

  it('is B for a working desk, and C for a small one', () => {
    expect(partnerTier({ ...base, monthlyUsdt: 60_000, rails: ['imps'], account: 'company' })).toBe('B');
    expect(partnerTier({ ...base, monthlyUsdt: 260_000, rails: ['upi'], account: 'person' })).toBe('B');
    expect(partnerTier({ ...base, monthlyUsdt: 20_000, rails: ['upi'], account: 'person' })).toBe('C');
    expect(partnerTier({ ...base, monthlyUsdt: 49_999, rails: [], account: null })).toBe('C');
  });

  it('is C for a payment business that would pay from a person’s account, whatever its size', () => {
    expect(partnerTier({ ...base, kind: 'psp', side: 'both', monthlyUsdt: 5_000_000, rails: ['rtgs'], account: 'person' })).toBe('C');
    expect(partnerTier({ ...base, kind: 'psp', side: 'both', monthlyUsdt: 5_000_000, rails: ['rtgs'], account: null })).toBe('C');
    expect(partnerRef({ ...base, kind: 'psp', side: 'both', monthlyUsdt: 5_000_000, rails: ['rtgs'], account: 'company' })).toBe('P-PSP-A');
  });

  it('reads a typed amount as whole USDT and nothing else', () => {
    expect(['2,50,000', ' 75000 usdt', '', 'about 1.5m', '9'.repeat(30)].map(monthlyUsdtOf)).toEqual([250_000, 75_000, 0, 15, 9_999_999_999]);
  });
});

describe('a desk name as a visitor types it', () => {
  it('reads as the address a desk would have', () => {
    expect(['Sharma OTC', '  Rahul’s  Desk!! ', 'DIGI_VAULT', 'ñandú exchange', '--a--'].map(deskNameOf)).toEqual(['sharma-otc', 'rahul-s-desk', 'digi-vault', 'n-andu-exchange', 'a']);
    expect(deskNameOf('x'.repeat(29) + ' y')).toBe('x'.repeat(29));
  });

  it('is an address only in the shape the desk commands accept', () => {
    for (const ok of ['sharma-otc', 'abc', 'desk24', 'a'.repeat(30)]) expect(isDeskName(ok)).toBe(true);
    for (const bad of ['ab', 'a'.repeat(31), '-abc', 'abc-', 'a--b', 'Sharma', 'a b']) expect(isDeskName(bad)).toBe(false);
    // The partner page's own path is never a desk's.
    expect(isDeskHandle('partners')).toBe(false);
  });
});
