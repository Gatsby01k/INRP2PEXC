import { Money } from '@inrp2p/kernel';
import { describe, expect, it } from 'vitest';
import { rupeesInWords } from '../src/format/index.ts';

const inr = (v: string) => Money.parse(v, 'INR');

describe('an amount of rupees in words', () => {
  it('counts in crores, lakhs, thousands and hundreds', () => {
    expect(rupeesInWords(inr('51275'))).toBe('Rupees fifty-one thousand two hundred seventy-five only');
    expect(rupeesInWords(inr('102550'))).toBe('Rupees one lakh two thousand five hundred fifty only');
    expect(rupeesInWords(inr('10200000'))).toBe('Rupees one crore two lakh only');
    expect(rupeesInWords(inr('1230000019'))).toBe('Rupees one hundred twenty-three crore nineteen only');
    expect(rupeesInWords(inr('0'))).toBe('Rupees zero only');
  });

  it('names the paise and never rounds them away', () => {
    expect(rupeesInWords(inr('51275.5'))).toBe('Rupees fifty-one thousand two hundred seventy-five and fifty paise only');
    expect(rupeesInWords(inr('0.07'))).toBe('Rupees zero and seven paise only');
    expect(rupeesInWords(inr('51275.50'), 'hi')).toBe('इक्यावन हज़ार दो सौ पचहत्तर रुपये पचास पैसे मात्र');
  });

  it('writes Hindi with Hindi’s own numbers', () => {
    expect(rupeesInWords(inr('51275'), 'hi')).toBe('इक्यावन हज़ार दो सौ पचहत्तर रुपये मात्र');
    expect(rupeesInWords(inr('102550'), 'hi')).toBe('एक लाख दो हज़ार पाँच सौ पचास रुपये मात्र');
    expect(rupeesInWords(inr('99'), 'hi', { bare: true })).toBe('निन्यानवे');
  });

  it('gives the number alone where the line already says rupees', () => {
    expect(rupeesInWords(inr('51275'), 'en', { bare: true })).toBe('fifty-one thousand two hundred seventy-five');
  });

  it('has a word for every number to ninety-nine, in both languages', () => {
    for (const lang of ['en', 'hi'] as const) {
      const seen = new Set(Array.from({ length: 100 }, (_, n) => rupeesInWords(inr(String(n)), lang, { bare: true })));
      expect(seen.size).toBe(100);
      expect([...seen].every((w) => w.length > 1 && !w.includes('undefined'))).toBe(true);
    }
  });
});
