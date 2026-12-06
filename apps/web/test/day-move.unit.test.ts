import { describe, expect, it } from 'vitest';
import { dayMove, formatMove, scorerCall } from '../src/content/day-move.ts';

const rupees = (text: string): bigint => {
  const [whole, fraction = ''] = text.split('.');
  return BigInt(whole!) * 1_000_000n + BigInt(fraction.padEnd(6, '0'));
};

describe('the day’s move', () => {
  it('is today against yesterday, to the paisa, half away from zero', () => {
    expect(dayMove(rupees('103.835'), [rupees('103.3626')])).toEqual({ paise: 47n, run: 1 });
    expect(dayMove(rupees('103.005'), [rupees('103')])).toEqual({ paise: 1n, run: 1 });
    expect(dayMove(rupees('102.995'), [rupees('103')])).toEqual({ paise: -1n, run: 1 });
    expect(dayMove(rupees('102.88'), [rupees('103')])).toEqual({ paise: -12n, run: 1 });
  });

  it('counts the days in a row it has gone that way, today among them', () => {
    const days = ['101.9875', '102.5396', '103.3626'].map(rupees);
    expect(dayMove(rupees('103.80'), days)).toEqual({ paise: 44n, run: 3 });
    expect(dayMove(rupees('103.00'), days)).toEqual({ paise: -36n, run: 1 });
    expect(dayMove(rupees('103.00'), [rupees('104'), rupees('103.5'), rupees('103.2')])).toEqual({ paise: -20n, run: 3 });
    // A day that stood still breaks the run.
    expect(dayMove(rupees('103.80'), [rupees('102'), rupees('103'), rupees('103')])).toEqual({ paise: 80n, run: 1 });
  });

  it('is nothing without a yesterday, and no run when the rate did not move a paisa', () => {
    expect(dayMove(rupees('103.80'), [])).toBeNull();
    expect(dayMove(rupees('103.002'), [rupees('102'), rupees('103')])).toEqual({ paise: 0n, run: 0 });
  });

  it('prints without its direction', () => {
    expect(formatMove(47n)).toBe('₹0.47');
    expect(formatMove(-5n)).toBe('₹0.05');
    expect(formatMove(123n)).toBe('₹1.23');
  });

  it('on a match day a rise is called, a fall never is', () => {
    expect(scorerCall(50n)).toBe('SIX');
    expect(scorerCall(49n)).toBe('FOUR');
    expect(scorerCall(20n)).toBe('FOUR');
    expect(scorerCall(19n)).toBeNull();
    expect(scorerCall(0n)).toBeNull();
    expect(scorerCall(-80n)).toBeNull();
  });
});
