import { describe, expect, it } from 'vitest';
import { DomainError } from '@inrp2p/kernel';
import { PLAY_PATH, batterName, capTakenWords, dayBefore, isPlayCode, newPlayCode, suggestedName } from '../src/play.ts';

/**
 * SuperCricket's table (ADR 0048), the parts that need no database: the name a person bats under, the code a friend's
 * link carries, the day before, and the note that tells somebody their cap was taken.
 */

describe('SuperCricket: a name on the table', () => {
  it('takes a person’s name as they typed it, tidied', () => {
    expect(batterName('Ravi')).toBe('Ravi');
    expect(batterName('  Ravi   Kumar ')).toBe('Ravi Kumar');
    expect(batterName('R.K-7')).toBe('R.K-7');
    expect(batterName('R_K')).toBe('R_K');
    expect(batterName('ab')).toBe('ab');
    expect(batterName('Sixteen chars ok')).toBe('Sixteen chars ok');
    // Full-width letters are the same letters.
    expect(batterName('Ｒａｖｉ')).toBe('Ravi');
  });

  it('refuses what is not a name, and says why', () => {
    const why = (raw: unknown): string => {
      try {
        batterName(raw);
        return 'taken';
      } catch (e) {
        expect(e).toBeInstanceOf(DomainError);
        return (e as DomainError).message;
      }
    };
    expect(why('R')).toBe('A name is at least two characters.');
    expect(why(42)).toBe('A name is at least two characters.');
    expect(why('Seventeen chars!!')).toBe('A name is at most sixteen characters.');
    for (const bad of ['-Ravi', 'Ravi_', 'Ra..vi', 'Ra vi!', 'रवि', 'Ravi🏏', '<b>x</b>']) expect(why(bad), bad).toBe('Letters and digits, with a space, a dot, a hyphen or an underscore inside.');
  });

  it('keeps the house’s own names off the table', () => {
    for (const house of ['Bhai', 'BHAI', 'b.h.a.i', 'INRP2P', 'Admin', 'Support', 'Exchange']) {
      expect(() => batterName(house), house).toThrow('That name is taken by the house. Pick your own.');
    }
    expect(batterName('Bhai2')).toBe('Bhai2');
  });

  it('offers the first word of the account’s name when it can be one, and nothing when it cannot', () => {
    expect(suggestedName('Ravi Kumar')).toBe('Ravi');
    expect(suggestedName('José Pérez')).toBe('Jose');
    expect(suggestedName('A')).toBe('');
    expect(suggestedName('Bhai Traders')).toBe('');
    expect(suggestedName('')).toBe('');
    expect(suggestedName(null)).toBe('');
    expect(suggestedName('Venkatasubramanian Iyer')).toBe('Venkatasubramani');
  });
});

describe('SuperCricket: a friend’s link', () => {
  it('is eight letters nobody can misread', () => {
    let k = 0;
    const code = newPlayCode((n) => k++ % n);
    expect(code).toBe('abcdefgh');
    expect(isPlayCode(code)).toBe(true);
    for (let i = 0; i < 200; i++) expect(isPlayCode(newPlayCode())).toBe(true);
    for (const bad of ['abcdefg', 'abcdefghj', 'abcdefgi', 'abcdefgl', 'abcdefgo', 'abcdefg0', 'abcdefg1', 'ABCDEFGH', 42, null]) expect(isPlayCode(bad), String(bad)).toBe(false);
  });
});

describe('SuperCricket: days and the cap', () => {
  it('knows the day before, across a month and a year', () => {
    expect(dayBefore('2026-12-06')).toBe('2026-12-05');
    expect(dayBefore('2026-03-01')).toBe('2026-02-28');
    expect(dayBefore('2027-01-01')).toBe('2026-12-31');
  });

  it('tells somebody who took their cap, with how many, and what they had', () => {
    expect(capTakenWords({ by: 'Ravi', runs: 120, had: 96 })).toEqual({
      title: 'Ravi took your Orange Cap',
      body: 'Ravi made 120 on today’s SuperCricket balls. You had 96. Take it back.',
    });
    expect(PLAY_PATH).toBe('/supercricket');
  });
});
