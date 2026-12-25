import { describe, expect, it } from 'vitest';
import { Money } from '@inrp2p/kernel';
import { rupeesInWords } from '@inrp2p/ui/format';
import { marketEstimate, usdtEstimate } from '../src/app/(public)/_landing/estimate.ts';
import { wordsEms } from '../src/components/figure.ts';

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

describe('the amount in words under it', () => {
  // The slip on a phone 360 px wide has 316 px for it, and the page sets nothing there under 12.5 px (`.inWords`).
  const size = (rupees: number, lang: 'en' | 'hi') => 316 / wordsEms(rupeesInWords(Money.parse(String(rupees), 'INR'), lang));

  it('is one line for the slip’s own 500 USDT at every paisa of the rate, so the key under it never moves', () => {
    for (let rupees = 45_000; rupees <= 65_000; rupees += 5) {
      expect(size(rupees, 'en'), `₹${rupees}`).toBeGreaterThan(12.5);
      expect(size(rupees, 'hi'), `₹${rupees}`).toBeGreaterThan(15);
    }
  });

  it('is counted no narrower than it is set', () => {
    // As Chrome sets it in Anek at the slip's width of letter: 357.4 and 280.3 px at 15 px.
    expect(wordsEms('Rupees fifty-three thousand seven hundred seventy-five only') * 15).toBeGreaterThanOrEqual(357);
    expect(wordsEms('Rupees fifty-one thousand five hundred ten only') * 15).toBeGreaterThanOrEqual(280);
  });
});
