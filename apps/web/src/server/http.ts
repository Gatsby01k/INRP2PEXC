import { NextResponse } from 'next/server';
import { isDomainError } from '@inrp2p/kernel';

const STATUS: Record<string, number> = {
  UNAUTHENTICATED: 401,
  SESSION_IDLE_TIMEOUT: 401,
  SESSION_SURFACE_MISMATCH: 401,
  MFA_ENROLLMENT_REQUIRED: 403,
  MFA_VERIFICATION_REQUIRED: 403,
  STEP_UP_REQUIRED: 403,
  FORBIDDEN: 403,
  // Signed in, with no account on the Exchange yet (or one that only provides capacity): not a fault of the server.
  EXCHANGE_NOT_ENABLED: 403,
  // What the request named cannot be read as what it should be: the caller's mistake, said without detail.
  INVALID_ARGUMENT: 400,
  NOT_FOUND: 404,
  RATE_LIMITED: 429,
};

/** Maps auth/authorization domain errors to uniform JSON responses without leaking internals. */
export function authErrorResponse(err: unknown): NextResponse {
  const status = isDomainError(err) ? STATUS[err.code] : undefined;
  if (isDomainError(err) && status !== undefined) {
    return NextResponse.json({ error: err.code }, { status, headers: { 'cache-control': 'no-store' } });
  }
  return NextResponse.json({ error: 'INTERNAL' }, { status: 500, headers: { 'cache-control': 'no-store' } });
}
