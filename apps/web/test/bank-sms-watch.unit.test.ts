import { describe, expect, it } from 'vitest';
import { checkBankSms, readBankSms } from '@inrp2p/kernel';
import { WATCH_MS, keptNonce, newNonce, returnedSms, watchValue } from '../src/app/(client)/_workspace/bank-sms-watch.ts';

const NOW = Date.UTC(2026, 11, 19, 12);
const SMS = 'Money Received - INR 10,000.00 in your A/c XX8219 on 19-12-26 from VPA rahul.kumar@okaxis (UPI Ref No 432112345678). Not you? Call 18002586161 - HDFC Bank';
const b64url = (text: string) => Buffer.from(text, 'utf8').toString('base64url');

describe('the bank SMS a deal page reads (ADR 0036)', () => {
  const nonce = newNonce(new Uint8Array(16).fill(171));

  it('a message typed by someone else reads exactly like the bank’s: what it says cannot tell them apart', () => {
    const check = checkBankSms(readBankSms(SMS), { amount: '10000.00', reference: '432112345678', accountTail: '8219' });
    expect(check).toMatchObject({ verdict: 'MATCH', referenceMatches: true, accountMatches: true });
  });

  it('reads only the message that answers the watch this browser started, with its nonce', () => {
    expect(returnedSms(`bank-sms=${b64url(SMS)}&n=${nonce}`, nonce)).toEqual({ kind: 'SMS', text: SMS });
    // A link someone wrote and sent: no nonce, a nonce of their own, or no watch started here at all.
    expect(returnedSms(`bank-sms=${b64url(SMS)}`, nonce)).toEqual({ kind: 'UNASKED' });
    expect(returnedSms(`bank-sms=${b64url(SMS)}&n=${'0'.repeat(32)}`, nonce)).toEqual({ kind: 'UNASKED' });
    expect(returnedSms(`bank-sms=${b64url(SMS)}&n=${nonce}`, null)).toEqual({ kind: 'UNASKED' });
    expect(returnedSms('section=details', nonce)).toBeNull();
  });

  it('keeps a watch’s nonce while the app’s watch can still answer, and not after', () => {
    expect(nonce).toMatch(/^[0-9a-f]{32}$/);
    const value = watchValue(nonce, NOW);
    expect(keptNonce(value, NOW + WATCH_MS - 1)).toBe(nonce);
    expect(keptNonce(value, NOW + WATCH_MS)).toBeNull();
    // A clock moved back does not stretch it, and anything else kept there is nothing.
    expect(keptNonce(value, NOW - 60_000)).toBeNull();
    for (const raw of [null, '', 'abc:123', `${nonce}:soon`, `${nonce.toUpperCase()}:${NOW + 1000}`]) expect(keptNonce(raw, NOW)).toBeNull();
  });
});
