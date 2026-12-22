import { describe, expect, it } from 'vitest';
import { toPerson } from '../src/server/refusals.ts';

/** A refusal is worded for whoever reads it: a client or a trader is never sent to resolve INRP2P's own work. */
describe('what a refusal says to a client or a trader', () => {
  const refused = (code: string, message = 'as the desk reads it') => ({ ok: false as const, code, message, details: { ref: 'IX-1' } });

  it('says that INRP2P is checking the deal, where the desk reads that its exception is open', () => {
    expect(toPerson(refused('TRADE_ON_HOLD'))).toEqual({ ok: false, code: 'TRADE_ON_HOLD', message: 'INRP2P is checking this deal. Nothing is lost, and nothing is asked of you until the check is done.', details: { ref: 'IX-1' } });
    expect(JSON.stringify(toPerson(refused('DESTINATION_CHANGED')))).not.toMatch(/client’s|Confirm the new one/);
  });

  it('leaves every other refusal, and everything that worked, as it is', () => {
    const other = refused('DUPLICATE_UTR');
    expect(toPerson(other)).toBe(other);
    const done = { ok: true as const, result: { ref: 'IX-1' } };
    expect(toPerson(done)).toBe(done);
  });
});
