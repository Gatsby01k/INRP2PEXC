import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDatabase, type TestDatabase } from '@inrp2p/db/testing';
import { SERVED_AUTH_PATHS, createClientAuth, createOperatorAuth, provisionClientUser, provisionOperator, type ClientAuth, type OperatorAuth } from '../src/index.ts';
import { APP, CookieJar, DESK, call, currentTotp, totpFromUri } from './support.ts';

/**
 * Security gate: the sign-in endpoints each surface answers (docs/SECURITY.md §7a, §10).
 *
 * Every endpoint Better Auth and its plugins define is asked over HTTP, by nobody and by a signed-in person, and only
 * the ones listed here may answer anything but 404. An endpoint that a Better Auth upgrade or a new plugin brings
 * arrives closed, and this test names it.
 *
 * If this fails, do not add to these lists to make it pass. Find the screen that calls the endpoint: without one it
 * stays closed. Opening one is the owner's decision, made together with a test of what it refuses.
 */
const ANSWERS = {
  OPERATOR: [
    '/get-session', '/passkey/confirm', '/passkey/confirm-options', '/passkey/list', '/passkey/register', '/passkey/register-options',
    '/passkey/remove', '/passkey/sign-in', '/passkey/sign-in-options', '/sign-in/email', '/sign-out', '/two-factor/enable',
    '/two-factor/verify-backup-code', '/two-factor/verify-totp',
  ],
  CLIENT: [
    '/account-email/send', '/account-email/verify', '/callback/:id', '/email-otp/send-verification-otp', '/error', '/get-session',
    '/link-social', '/sign-in/email-otp', '/sign-in/social', '/sign-out', '/step-up/send', '/step-up/verify', '/two-factor/enable',
    '/two-factor/generate-backup-codes', '/two-factor/verify-backup-code', '/two-factor/verify-totp', '/unlink-account',
  ],
} as const;

const PASSWORD = 'correct horse battery staple';
const otps: { email: string; otp: string }[] = [];
let t: TestDatabase;
let operator: OperatorAuth;
let client: ClientAuth;

beforeAll(async () => {
  t = await createTestDatabase('security_gate_auth');
  const rateLimit = { enabled: false };
  operator = createOperatorAuth({ authDb: t.auth, appDb: t.app, secret: randomBytes(32).toString('hex'), baseURL: DESK, rateLimit });
  // Telegram configured: the widest client surface production can have.
  client = createClientAuth({
    authDb: t.auth, appDb: t.app, secret: randomBytes(32).toString('hex'), baseURL: APP, rateLimit,
    otpSender: { send: async (m) => { otps.push(m); } },
    telegram: { login: { clientId: '1', clientSecret: 'bot-secret', audiences: ['1'] }, send: async () => {} },
  });
});
afterAll(async () => t.close());

interface Endpoint { readonly method: string; readonly path: string }
type EndpointDef = { path?: string; options?: { method?: string | readonly string[]; metadata?: { SERVER_ONLY?: boolean } } };

/** What Better Auth would route over HTTP: every endpoint with a path that is not marked server-only. */
function endpoints(auth: { api: object }): Endpoint[] {
  return (Object.values(auth.api) as EndpointDef[]).flatMap((e) => {
    if (!e.path || e.options?.metadata?.SERVER_ONLY) return [];
    const m = e.options?.method ?? 'GET';
    return (Array.isArray(m) ? m : [m]).map((method) => ({ method: method === '*' ? 'POST' : method, path: e.path! }));
  });
}

async function ask(auth: OperatorAuth | ClientAuth, base: string, jar: CookieJar, e: Endpoint): Promise<number> {
  const path = e.path.replace(/:([A-Za-z]+)/g, (_, name: string) => (name === 'id' ? 'telegram' : 'x'));
  return (await call(auth, base, jar, path, e.method === 'GET' ? undefined : {}, e.method)).status;
}

async function signedInOperator(): Promise<CookieJar> {
  const email = `op-${randomUUID()}@inrp2p.test`;
  await provisionOperator(operator, t.app, { email, name: 'Operator', password: PASSWORD, roles: ['SETTLEMENT_OPERATOR'] });
  const jar = new CookieJar();
  expect((await call(operator, DESK, jar, '/sign-in/email', { email, password: PASSWORD })).status).toBe(200);
  const enable = await call(operator, DESK, jar, '/two-factor/enable', { password: PASSWORD });
  const secret = totpFromUri(String(enable.json!.totpURI));
  expect((await call(operator, DESK, jar, '/two-factor/verify-totp', { code: await currentTotp(secret) })).status).toBe(200);
  return jar;
}

async function signedInClient(): Promise<CookieJar> {
  const email = `client-${randomUUID()}@inrp2p.test`;
  const userId = await provisionClientUser(client, { email, name: 'Client' });
  await t.owner.updateTable('auth_user').set({ email_verified: true }).where('id', '=', userId).execute();
  const jar = new CookieJar();
  await call(client, APP, jar, '/email-otp/send-verification-otp', { email, type: 'sign-in' });
  const otp = otps.filter((m) => m.email === email).at(-1)!.otp;
  expect((await call(client, APP, jar, '/sign-in/email-otp', { email, otp })).status).toBe(200);
  return jar;
}

const surfaces = [
  { name: 'OPERATOR' as const, auth: () => operator, base: DESK, signIn: signedInOperator },
  { name: 'CLIENT' as const, auth: () => client, base: APP, signIn: signedInClient },
];

describe.each(surfaces)('the $name surface', ({ name, auth, base, signIn }) => {
  it('answers only the endpoints the product calls: every other one is 404 to somebody signed out', async () => {
    const answered = new Set<string>();
    for (const e of endpoints(auth())) if ((await ask(auth(), base, new CookieJar(), e)) !== 404) answered.add(e.path);
    expect([...answered].sort()).toEqual([...ANSWERS[name]].sort());
  });

  it('keeps every other endpoint 404 to somebody signed in, before Better Auth reads the request', async () => {
    const jar = await signIn();
    const closed = endpoints(auth()).filter((e) => !(ANSWERS[name] as readonly string[]).includes(e.path));
    expect(closed.length).toBeGreaterThan(20);
    const opened: string[] = [];
    for (const e of closed) if ((await ask(auth(), base, jar, e)) !== 404) opened.push(`${e.method} ${e.path}`);
    expect(opened).toEqual([]);
    // Still signed in: none of them did anything to the session either.
    expect((await call(auth(), base, jar, '/get-session', undefined, 'GET')).json).toMatchObject({ session: { id: expect.any(String) } });
  });

  it('names no endpoint that does not exist, so the list cannot hide a typo', () => {
    const paths = new Set(endpoints(auth()).map((e) => e.path));
    expect([...SERVED_AUTH_PATHS[name]].filter((p) => !paths.has(p))).toEqual([]);
    expect([...SERVED_AUTH_PATHS[name]].sort()).toEqual([...ANSWERS[name]].sort());
  });
});
