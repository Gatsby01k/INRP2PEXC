import { describe, expect, it } from 'vitest';
import { marketEstimate, usdtEstimate } from '../src/app/(public)/_landing/estimate.ts';

describe('the slip’s market estimate (ADR 0025 reference)', () => {
  it('is the amount at the market’s rate, to the nearest rupee, grouped, with the rate to the paisa', () => {
    expect(marketEstimate('100000', '88.400000')).toEqual({ rupees: '88,40,000', rate: '88.40' });
    expect(marketEstimate('2500.5', '88.437500')).toEqual({ rupees: '2,21,138', rate: '88.43' });
    expect(marketEstimate('0.000001', '88.400000')).toEqual({ rupees: '0', rate: '88.40' });
  });

  it('is nothing without an amount or a rate — the words stand in for it', () => {
    expect(marketEstimate('', '88.400000')).toBeNull();
    expect(marketEstimate('0', '88.400000')).toBeNull();
    expect(marketEstimate('100000', null)).toBeNull();
    expect(marketEstimate('100000', 'not a rate')).toBeNull();
  });
});

describe('the USDT an amount of rupees comes to', () => {
  it('is worked out to the cent, grouped in thousands', () => {
    // 10,000 over 102.24 is 97.8090… USDT.
    expect(usdtEstimate('10000', '102.240000')).toBe('97.81');
    expect(usdtEstimate('1000000', '102.240000')).toBe('9,780.91');
    expect(usdtEstimate('999.50', '102.240000')).toBe('9.78');
  });

  it('is nothing without an amount or a rate', () => {
    expect(usdtEstimate('', '102.24')).toBeNull();
    expect(usdtEstimate('0.00', '102.24')).toBeNull();
    expect(usdtEstimate('10000', null)).toBeNull();
    expect(usdtEstimate('10000', 'not a rate')).toBeNull();
    // Three decimals is not an amount of rupees.
    expect(usdtEstimate('10000.123', '102.24')).toBeNull();
  });
});
