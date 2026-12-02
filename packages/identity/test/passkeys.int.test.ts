import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { createTestDatabase, type TestDatabase } from '@inrp2p/db/testing';
import { pgErrorCode } from '@inrp2p/db';
import {
  authorizeOperator, hasFreshStepUp, provisionClientUser, provisionOperator, requireOperatorSession, type ClientAuth, type OperatorAuth,
} from '../src/index.ts';
import { APP, CookieJar, DESK, buildAuths, call, currentTotp, totpFromUri } from './support.ts';
import { type Device, FLAG, assert, b64u, device, register } from './authenticator.ts';

/**
 * Face ID on the desk (ADR 0044), end to end through the operator auth: adding a device after the code, signing in with
 * it alone, confirming a step-up with it, and what the desk refuses — a password-only session, a stale confirmation,
 * another operator's key, a replayed answer, a disabled account, a client.
 */

let t: TestDatabase;
let operator: OperatorAuth;
let client: ClientAuth;

beforeAll(async () => {
  t = await createTestDatabase('passkeys');
  ({ operator, client } = buildAuths(t, []));
});
afterAll(async () => t.close());

const PASSWORD = 'correct horse battery staple';
const IPHONE = { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15' };

async function enrolledOperator(roles: Parameters<typeof provisionOperator>[2]['roles'] = ['SETTLEMENT_OPERATOR']) {
  const email = `op-${randomUUID()}@inrp2p.test`;
  const userId = await provisionOperator(operator, t.app, { email, name: 'Operator', password: PASSWORD, roles });
  const jar = new CookieJar();
  expect((await call(operator, DESK, jar, '/sign-in/email', { email, password: PASSWORD })).status).toBe(200);
  const enable = await call(operator, DESK, jar, '/two-factor/enable', { password: PASSWORD });
  const secret = totpFromUri(String(enable.json!.totpURI));
  expect((await call(operator, DESK, jar, '/two-factor/verify-totp', { code: await currentTotp(secret) })).status).toBe(200);
  return { email, userId, jar, secret };
}

/** Adds this device as a passkey in the jar's session; the answer of `/passkey/register`. */
async function addPasskey(jar: CookieJar, d: Device, body: Record<string, unknown> = {}) {
  const options = await call(operator, DESK, jar, '/passkey/register-options', {});
  if (options.status !== 200) return options;
  return call(operator, DESK, jar, '/passkey/register', { response: register(d, { challenge: String(options.json!.challenge) }), ...body }, 'POST', IPHONE);
}

async function signInWith(d: Device, userId: string, jar = new CookieJar()) {
  const options = await call(operator, DESK, jar, '/passkey/sign-in-options', {});
  expect(options.status).toBe(200);
  expect(options.json!.allowCredentials).toEqual([]);
  const response = assert(d, { challenge: String(options.json!.challenge) }, userHandle(userId));
  const res = await call(operator, DESK, jar, '/passkey/sign-in', { response }, 'POST', IPHONE);
  return { res, jar, response };
}

const userHandle = (userId: string) => b64u(Buffer.from(userId.replace(/-/g, ''), 'hex'));

async function lastFailure(path: string): Promise<unknown> {
  const row = await t.app.selectFrom('audit_event').select('after').where('action', '=', 'session.failed').where('entity_id', '=', path).orderBy('seq', 'desc').limit(1).executeTakeFirst();
  return (row?.after as { error?: string } | undefined)?.error;
}

describe('adding a device', () => {
  it('right after the code, an operator adds Face ID; the desk keeps only its public key', async () => {
    const { jar, userId } = await enrolledOperator();
    const d = device(-7);
    const added = await addPasskey(jar, d);
    expect(added.status).toBe(200);
    expect(added.json).toMatchObject({ added: true, name: 'iPhone' });

    const stored = await t.app.selectFrom('auth_passkey').selectAll().where('user_id', '=', userId).execute();
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ credential_id: b64u(d.credentialId), algorithm: -7, name: 'iPhone', backed_up: false });
    expect(stored[0]!.public_key).not.toHaveProperty('d');

    const list = await call(operator, DESK, jar, '/passkey/list', undefined, 'GET');
    expect(list.json).toMatchObject({ passkeys: [{ credentialId: b64u(d.credentialId), name: 'iPhone', synced: false, lastUsedAt: null }], max: 10 });
    const audit = await t.app.selectFrom('audit_event').select(['action', 'surface']).where('entity_id', '=', String(added.json!.id)).execute();
    expect(audit).toEqual([{ action: 'user.passkey_added', surface: 'OPERATOR' }]);

    // The same device twice is one passkey.
    const again = await call(operator, DESK, jar, '/passkey/register-options', {});
    expect(again.json!.excludeCredentials).toEqual([{ type: 'public-key', id: b64u(d.credentialId), transports: ['hybrid', 'internal'] }]);
  });

  it('a name the operator gives is kept, cleaned', async () => {
    const { jar } = await enrolledOperator();
    const added = await addPasskey(jar, device(-257), { name: '  Work\u0000 laptop ' });
    expect(added.json).toMatchObject({ added: true, name: 'Work laptop' });
  });

  it('needs the code in the last ten minutes', async () => {
    const { jar } = await enrolledOperator();
    const actor = await requireOperatorSession(operator, t.app, jar.headers(DESK));
    await sql`update step_up_verification set verified_at = statement_timestamp() - interval '11 minutes' where session_id = ${actor.sessionId}`.execute(t.owner);
    const refused = await addPasskey(jar, device(-7));
    expect(refused.status).toBe(403);
    expect(refused.json).toMatchObject({ code: 'STEP_UP_REQUIRED' });
  });

  it('is refused to a session the password opened before its code', async () => {
    const { email } = await enrolledOperator();
    const jar = new CookieJar();
    expect((await call(operator, DESK, jar, '/sign-in/email', { email, password: PASSWORD })).json).toMatchObject({ twoFactorRedirect: true });
    expect((await call(operator, DESK, jar, '/passkey/register-options', {})).status).toBe(401);
  });

  it('is refused to an operator who has not set up the authenticator yet', async () => {
    const email = `op-${randomUUID()}@inrp2p.test`;
    await provisionOperator(operator, t.app, { email, name: 'New', password: PASSWORD, roles: ['READ_ONLY'] });
    const jar = new CookieJar();
    await call(operator, DESK, jar, '/sign-in/email', { email, password: PASSWORD });
    expect((await call(operator, DESK, jar, '/passkey/register-options', {})).status).toBe(401);
  });

  it('refuses an answer to a challenge it did not issue, and audits why', async () => {
    const { jar } = await enrolledOperator();
    await call(operator, DESK, jar, '/passkey/register-options', {});
    const res = await call(operator, DESK, jar, '/passkey/register', { response: register(device(-7), { challenge: 'not-the-challenge' }) });
    expect(res.status).toBe(400);
    expect(res.json).toMatchObject({ code: 'PASSKEY_NOT_ACCEPTED' });
    expect(await lastFailure('/passkey/register')).toBe('PASSKEY_CHALLENGE');
  });

  it('the database holds a passkey only for an active operator, and never changes its key', async () => {
    const clientId = await provisionClientUser(client, { email: `c-${randomUUID()}@inrp2p.test`, name: 'Client' });
    const row = { credential_id: 'AAAA', public_key: JSON.stringify({ kty: 'EC', crv: 'P-256', x: 'x', y: 'y' }), algorithm: -7, name: 'x' };
    await expect(t.app.insertInto('auth_passkey').values({ ...row, user_id: clientId }).execute()).rejects.toSatisfy((e) => pgErrorCode(e) === 'IX151');

    const { jar, userId } = await enrolledOperator();
    await addPasskey(jar, device(-7));
    await expect(sql`update auth_passkey set public_key = ${JSON.stringify({ kty: 'EC', crv: 'P-256', x: 'a', y: 'b' })}::jsonb where user_id = ${userId}`.execute(t.app)).rejects.toSatisfy((e) => pgErrorCode(e) === 'IX151');
    await expect(t.app.insertInto('auth_passkey').values({ ...row, credential_id: 'BBBB', user_id: userId, public_key: JSON.stringify({ kty: 'EC', crv: 'P-256', x: 'x', y: 'y', d: 'secret' }) }).execute()).rejects.toThrow();
  });
});

describe('signing in with Face ID', () => {
  it('opens a desk session on its own — no password, no code — recorded as a passkey sign-in', async () => {
    const { jar, userId } = await enrolledOperator();
    const d = device(-7, 1);
    await addPasskey(jar, d);

    const { res, jar: phone } = await signInWith(d, userId);
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ signedIn: true });
    const actor = await requireOperatorSession(operator, t.app, phone.headers(DESK));
    expect(actor).toMatchObject({ kind: 'OPERATOR', userId });

    const session = await t.app.selectFrom('auth_session').select(['surface', 'sign_in_method']).where('id', '=', actor.sessionId).executeTakeFirstOrThrow();
    expect(session).toEqual({ surface: 'OPERATOR', sign_in_method: 'PASSKEY' });
    const signIns = await t.app.selectFrom('sign_in').select(['method', 'ip']).where('session_id', '=', actor.sessionId).execute();
    expect(signIns).toEqual([{ method: 'PASSKEY', ip: '203.0.113.10' }]);
    const audit = await t.app.selectFrom('audit_event').select('action').where('session_id', '=', actor.sessionId).execute();
    expect(audit.map((a) => a.action)).toContain('session.login_passkey');

    // A fresh signature is a fresh confirmation: ⧗ actions are open for ten minutes, as after the code.
    expect(await hasFreshStepUp(t.app, actor.sessionId)).toBe(true);
    await expect(authorizeOperator(t.app, actor, 'settlement:confirm_payout')).resolves.toMatchObject({ requirement: 'STEP_UP' });
    const stored = await t.app.selectFrom('auth_passkey').select(['sign_count', 'last_used_at']).where('user_id', '=', userId).executeTakeFirstOrThrow();
    expect(Number(stored.sign_count)).toBe(2);
    expect(stored.last_used_at).not.toBeNull();
  });

  it('a replayed answer opens nothing: the challenge is spent, the cookie gone', async () => {
    const { jar, userId } = await enrolledOperator();
    const d = device(-7);
    await addPasskey(jar, d);
    const { res, jar: phone, response } = await signInWith(d, userId);
    expect(res.status).toBe(200);
    const replay = await call(operator, DESK, new CookieJar(), '/passkey/sign-in', { response });
    expect(replay.status).toBe(400);
    const sameBrowser = await call(operator, DESK, phone, '/passkey/sign-in', { response });
    expect(sameBrowser.status).toBe(400);
  });

  it('a challenge belongs to the browser that asked for it', async () => {
    const { jar, userId } = await enrolledOperator();
    const d = device(-7);
    await addPasskey(jar, d);
    const asked = new CookieJar();
    const options = await call(operator, DESK, asked, '/passkey/sign-in-options', {});
    const response = assert(d, { challenge: String(options.json!.challenge) }, userHandle(userId));
    const elsewhere = await call(operator, DESK, new CookieJar(), '/passkey/sign-in', { response });
    expect(elsewhere.status).toBe(400);
    expect(await lastFailure('/passkey/sign-in')).toBe('PASSKEY_CHALLENGE_EXPIRED');
  });

  it('an unknown key, or a disabled operator, is refused with the same answer', async () => {
    const { jar, userId } = await enrolledOperator();
    const d = device(-7);
    await addPasskey(jar, d);
    const stranger = await signInWith(device(-7), userId);
    expect(stranger.res.status).toBe(400);
    expect(stranger.res.json).toMatchObject({ code: 'PASSKEY_NOT_ACCEPTED' });

    await t.app.updateTable('auth_user').set({ status: 'DISABLED' }).where('id', '=', userId).execute();
    const disabled = await signInWith(d, userId);
    expect(disabled.res.status).toBe(400);
    expect(disabled.res.json).toMatchObject({ code: 'PASSKEY_NOT_ACCEPTED' });
    expect(disabled.jar.get('__Secure-inrp2p-desk.session_token')).toBeUndefined();
  });

  it('a key that only proves a tap — no face, finger or PIN — is refused', async () => {
    const { jar, userId } = await enrolledOperator();
    const d = device(-7);
    await addPasskey(jar, d);
    const phone = new CookieJar();
    const options = await call(operator, DESK, phone, '/passkey/sign-in-options', {});
    const response = assert(d, { challenge: String(options.json!.challenge), flags: FLAG.UP }, userHandle(userId));
    expect((await call(operator, DESK, phone, '/passkey/sign-in', { response })).status).toBe(400);
    expect(await lastFailure('/passkey/sign-in')).toBe('PASSKEY_USER_VERIFICATION');
  });

  it('the client app has no passkey sign-in', async () => {
    expect((await call(client, APP, new CookieJar(), '/passkey/sign-in-options', {})).status).toBe(404);
  });
});

describe('confirming with Face ID', () => {
  it('a passkey confirms a step-up in the same session, without a new sign-in', async () => {
    const { jar, userId } = await enrolledOperator();
    const d = device(-7);
    await addPasskey(jar, d);
    const actor = await requireOperatorSession(operator, t.app, jar.headers(DESK));
    await sql`update step_up_verification set verified_at = statement_timestamp() - interval '11 minutes' where session_id = ${actor.sessionId}`.execute(t.owner);
    expect(await hasFreshStepUp(t.app, actor.sessionId)).toBe(false);

    const options = await call(operator, DESK, jar, '/passkey/confirm-options', {});
    expect(options.json!.allowCredentials).toEqual([{ type: 'public-key', id: b64u(d.credentialId), transports: ['hybrid', 'internal'] }]);
    const confirmed = await call(operator, DESK, jar, '/passkey/confirm', { response: assert(d, { challenge: String(options.json!.challenge) }, userHandle(userId)) });
    expect(confirmed.status).toBe(200);
    expect(confirmed.json).toEqual({ verified: true, method: 'PASSKEY' });
    expect(await hasFreshStepUp(t.app, actor.sessionId)).toBe(true);
    const sessions = await t.app.selectFrom('auth_session').select('id').where('user_id', '=', userId).execute();
    expect(sessions).toHaveLength(1);
  });

  it('another operator’s passkey never confirms this session', async () => {
    const a = await enrolledOperator();
    const b = await enrolledOperator();
    await addPasskey(a.jar, device(-7));
    const theirs = device(-7);
    await addPasskey(b.jar, theirs);
    const options = await call(operator, DESK, a.jar, '/passkey/confirm-options', {});
    const res = await call(operator, DESK, a.jar, '/passkey/confirm', { response: assert(theirs, { challenge: String(options.json!.challenge) }, userHandle(b.userId)) });
    expect(res.status).toBe(400);
    expect(await lastFailure('/passkey/confirm')).toBe('PASSKEY_UNKNOWN');
  });

  it('an operator without a passkey is told so', async () => {
    const { jar } = await enrolledOperator();
    const res = await call(operator, DESK, jar, '/passkey/confirm-options', {});
    expect(res.status).toBe(400);
    expect(res.json).toMatchObject({ code: 'NO_PASSKEY' });
  });
});

describe('removing a device', () => {
  it('ends every other session a passkey opened, and its confirmations stop counting', async () => {
    const { jar, userId, secret } = await enrolledOperator();
    const d = device(-7);
    const added = await addPasskey(jar, d);
    const { jar: phone } = await signInWith(d, userId);
    const phoneActor = await requireOperatorSession(operator, t.app, phone.headers(DESK));

    // Removing needs a fresh confirmation too.
    const actor = await requireOperatorSession(operator, t.app, jar.headers(DESK));
    await sql`update step_up_verification set verified_at = statement_timestamp() - interval '11 minutes' where session_id = ${actor.sessionId}`.execute(t.owner);
    expect((await call(operator, DESK, jar, '/passkey/remove', { id: added.json!.id })).status).toBe(403);
    expect((await call(operator, DESK, jar, '/two-factor/verify-totp', { code: await currentTotp(secret) })).status).toBe(200);

    const removed = await call(operator, DESK, jar, '/passkey/remove', { id: added.json!.id });
    expect(removed.status).toBe(200);
    expect(await t.app.selectFrom('auth_passkey').select('id').where('user_id', '=', userId).execute()).toHaveLength(0);
    expect(await t.app.selectFrom('auth_session').select('id').where('id', '=', phoneActor.sessionId).execute()).toHaveLength(0);
    await expect(requireOperatorSession(operator, t.app, phone.headers(DESK))).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    // The session the code opened stays.
    await expect(requireOperatorSession(operator, t.app, jar.headers(DESK))).resolves.toMatchObject({ userId });

    // A passkey confirmation recorded before the removal no longer opens ⧗ actions.
    await t.app.insertInto('step_up_verification').values({ user_id: userId, session_id: actor.sessionId, method: 'PASSKEY', ip_hash: null }).execute();
    await sql`update step_up_verification set verified_at = statement_timestamp() - interval '11 minutes' where session_id = ${actor.sessionId} and method = 'TOTP'`.execute(t.owner);
    expect(await hasFreshStepUp(t.app, actor.sessionId)).toBe(false);
  });

  it('one operator cannot remove another’s passkey', async () => {
    const a = await enrolledOperator();
    const b = await enrolledOperator();
    const theirs = await addPasskey(b.jar, device(-7));
    const res = await call(operator, DESK, a.jar, '/passkey/remove', { id: theirs.json!.id });
    expect(res.status).toBe(404);
    expect(await t.app.selectFrom('auth_passkey').select('id').where('id', '=', String(theirs.json!.id)).execute()).toHaveLength(1);
  });
});
