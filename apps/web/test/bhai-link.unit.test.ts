import { describe, expect, it } from 'vitest';
import { firstName, isBhaiCode, newCode } from '@inrp2p/robot';
import { gateFor, inviteCodeOf, readBhaiCookie } from '../src/server/surface.ts';

/** Bring a bhai (ADR 0039): the link's address, what its cookie keeps, and the code a person is given. */
describe('the invite link', () => {
  it('is /b/<code> on any host, read in lower case', () => {
    expect(inviteCodeOf('/b/ravi7kq')).toBe('ravi7kq');
    expect(inviteCodeOf('/b/RAVI7KQ/')).toBe('ravi7kq');
    expect(inviteCodeOf('/b/ra')).toBeNull();
    expect(inviteCodeOf('/b/ravi7kq/more')).toBeNull();
    expect(inviteCodeOf('/bravi7kq')).toBeNull();
  });

  it('is a public page on the public host, nothing to sign in for', () => {
    expect(gateFor('PUBLIC', '/b/ravi7kq')).toBe('PUBLIC');
    expect(gateFor('PUBLIC', '/b/x')).toBe('CLIENT_SESSION');
  });

  it('keeps the code and when the person arrived, and nothing else', () => {
    expect(readBhaiCookie('ravi7kq.1764500000000')).toEqual({ code: 'ravi7kq', arrivedAt: 1764500000000 });
    expect(readBhaiCookie('ravi7kq')).toBeNull();
    expect(readBhaiCookie('Ravi7kq.1764500000000')).toBeNull();
    expect(readBhaiCookie(undefined)).toBeNull();
  });
});

describe('a person’s code', () => {
  it('is their name’s first letters and three that read aloud cleanly', () => {
    let i = 0;
    const code = newCode('Ravi Capital Pvt Ltd', () => i++);
    expect(code).toBe('ravica' + 'abc');
    expect(isBhaiCode(code)).toBe(true);
    expect(newCode('Āditya', () => 0)).toBe('adityaaaa');
    expect(newCode('१२३', () => 0)).toBe('bhaiaaa');
    for (let n = 0; n < 200; n++) expect(newCode('Kavya')).toMatch(/^kavya[a-hjkmnp-z2-9]{3}$/);
  });

  it('addresses a person by the first word of their account’s name', () => {
    expect(firstName('Ravi Capital')).toBe('Ravi');
    expect(firstName('  ')).toBe('A friend');
  });
});
