import { describe, expect, it } from 'vitest';
import { DomainError } from '@inrp2p/kernel';
import { authErrorResponse } from '../src/server/http.ts';

/**
 * A route answers a caller's own mistake as theirs, never as the server failing: a scan that meets a 500 has learned
 * where something broke. Only what is unexpected is a 500, and it says nothing more than that.
 */
describe('route errors', () => {
  it('say who is at fault in the status alone', async () => {
    const answer = async (e: unknown) => {
      const res = authErrorResponse(e);
      return [res.status, await res.json()];
    };
    expect(await answer(new DomainError('UNAUTHENTICATED'))).toEqual([401, { error: 'UNAUTHENTICATED' }]);
    expect(await answer(new DomainError('FORBIDDEN', 'this client is not active'))).toEqual([403, { error: 'FORBIDDEN' }]);
    expect(await answer(new DomainError('EXCHANGE_NOT_ENABLED', 'this account is not linked to a client'))).toEqual([403, { error: 'EXCHANGE_NOT_ENABLED' }]);
    expect(await answer(new DomainError('INVALID_ARGUMENT', 'fileId must be a uuid', { field: 'fileId' }))).toEqual([400, { error: 'INVALID_ARGUMENT' }]);
    expect(await answer(new DomainError('NOT_FOUND'))).toEqual([404, { error: 'NOT_FOUND' }]);
    expect(await answer(new DomainError('RATE_LIMITED', 'too many requests, try again later'))).toEqual([429, { error: 'RATE_LIMITED' }]);
    expect(await answer(new Error('connection terminated: db.internal:5432'))).toEqual([500, { error: 'INTERNAL' }]);
  });
});
