import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  WebAuthnError,
  assertionCredentialId,
  assertionUserHandle,
  creationOptions,
  decodeCbor,
  newChallenge,
  requestOptions,
  userHandleOf,
  verifyAuthentication,
  verifyRegistration,
} from '../src/auth/webauthn.ts';
import { deviceName, passkeyName } from '../src/auth/passkeys.ts';
import { type Ceremony, type Device, type Enc, FLAG, ORIGIN, RP_ID, assert as answer, b64u, cbor, device, head, register } from './authenticator.ts';

/** The desk's WebAuthn checks (ADR 0044) against the software authenticator of `authenticator.ts`. */

const USER_ID = '0196f3a2-7c41-7b2e-9d10-4a5b6c7d8e9f';
const assert = (d: Device, c: Ceremony) => answer(d, c, userHandleOf(USER_ID));

const expected = (challenge: string) => ({ challenge, origin: ORIGIN, rpId: RP_ID });

function reason(run: () => unknown): string {
  try {
    run();
  } catch (e) {
    if (e instanceof WebAuthnError) return e.reason;
    throw e;
  }
  throw new Error('expected a WebAuthnError');
}

// --- Ceremonies ------------------------------------------------------------------------------------------------------

describe.each([
  ['ES256', -7 as const],
  ['RS256', -257 as const],
])('a passkey on %s', (_, alg) => {
  it('is registered, then signs in, and its counter moves on', () => {
    const d = device(alg, 7);
    const challenge = newChallenge();
    const created = verifyRegistration(register(d, { challenge }), expected(challenge));
    expect(created.credentialId).toBe(b64u(d.credentialId));
    expect(created.algorithm).toBe(alg);
    expect(created.signCount).toBe(7);
    expect(created.backedUp).toBe(false);
    expect(created.transports).toEqual(['hybrid', 'internal']);
    expect(created.publicKey).not.toHaveProperty('d');

    const login = newChallenge();
    const response = assert(d, { challenge: login });
    expect(assertionCredentialId(response)).toBe(created.credentialId);
    expect(assertionUserHandle(response)).toBe(userHandleOf(USER_ID));
    const used = verifyAuthentication(response, expected(login), { publicKey: created.publicKey, algorithm: created.algorithm, signCount: created.signCount });
    expect(used.signCount).toBe(8);

    // The same answer again — a replayed or cloned signature — never moves the counter forward.
    expect(reason(() => verifyAuthentication(response, expected(login), { publicKey: created.publicKey, algorithm: created.algorithm, signCount: used.signCount }))).toBe('COUNTER');
  });

  it('refuses a signature the key did not make', () => {
    const d = device(alg);
    const other = device(alg);
    const challenge = newChallenge();
    const created = verifyRegistration(register(d, { challenge }), expected(challenge));
    const login = newChallenge();
    const response = assert(other, { challenge: login });
    expect(reason(() => verifyAuthentication(response, expected(login), { ...created, signCount: 0 }))).toBe('SIGNATURE');
  });
});

describe('the checks of a ceremony', () => {
  const d = device(-7);
  const challenge = newChallenge();
  const created = verifyRegistration(register(d, { challenge }), expected(challenge));
  const stored = { publicKey: created.publicKey, algorithm: created.algorithm, signCount: 0 };

  it('a synced passkey keeps its counter at 0 and still signs in', () => {
    const synced = device(-7);
    const c = newChallenge();
    const made = verifyRegistration(register(synced, { challenge: c, flags: FLAG.UP | FLAG.UV | FLAG.AT | FLAG.BE | FLAG.BS }), expected(c));
    expect(made.backedUp).toBe(true);
    const login = newChallenge();
    const used = verifyAuthentication(assert(synced, { challenge: login, flags: FLAG.UP | FLAG.UV | FLAG.BE | FLAG.BS }), expected(login), { ...made, signCount: 0 });
    expect(used).toEqual({ signCount: 0, backedUp: true });
  });

  it.each([
    ['a challenge the server did not issue', { challenge: newChallenge() }, 'CHALLENGE'],
    ['another origin', { origin: 'https://desk.inrp2p.test.evil.example' }, 'ORIGIN'],
    ['the client app', { origin: 'https://app.inrp2p.test' }, 'ORIGIN'],
    ['another relying party', { rpId: 'inrp2p.test' }, 'RP_ID'],
    ['a registration answered instead', { type: 'webauthn.create' }, 'TYPE'],
    ['a tap without the face, finger or PIN', { flags: FLAG.UP }, 'USER_VERIFICATION'],
    ['no one present', { flags: FLAG.UV }, 'USER_PRESENCE'],
    ['a frame inside another site', { clientExtra: { crossOrigin: true } }, 'CROSS_ORIGIN'],
    ['a top origin', { clientExtra: { topOrigin: 'https://evil.example' } }, 'CROSS_ORIGIN'],
    ['backed up but never eligible', { flags: FLAG.UP | FLAG.UV | FLAG.BS }, 'MALFORMED'],
  ] as const)('refuses %s', (_, change, why) => {
    const login = newChallenge();
    const response = assert(d, { challenge: login, ...change });
    expect(reason(() => verifyAuthentication(response, expected(login), stored))).toBe(why);
  });

  it.each([
    ['a challenge the server did not issue', { challenge: newChallenge() }, 'CHALLENGE'],
    ['another origin', { origin: 'https://evil.example' }, 'ORIGIN'],
    ['another relying party', { rpId: 'evil.example' }, 'RP_ID'],
    ['a sign-in answered instead', { type: 'webauthn.get' }, 'TYPE'],
    ['a key made without the face, finger or PIN', { flags: FLAG.UP | FLAG.AT }, 'USER_VERIFICATION'],
    ['no key in it', { flags: FLAG.UP | FLAG.UV }, 'NO_CREDENTIAL_DATA'],
  ] as const)('refuses to register %s', (_, change, why) => {
    const c = newChallenge();
    const fresh = device(-7);
    const response = register(fresh, { challenge: c, ...change });
    expect(reason(() => verifyRegistration(response, expected(c)))).toBe(why);
  });

  it('refuses a registration whose id is not the key it carries', () => {
    const c = newChallenge();
    const response = { ...register(device(-7), { challenge: c }), rawId: b64u(randomBytes(16)) };
    expect(reason(() => verifyRegistration(response, expected(c)))).toBe('MALFORMED');
  });

  it('refuses algorithms the desk does not take, and a point off the curve', () => {
    const c = newChallenge();
    const ed = device(-7);
    ed.cose.set(3, -8);
    expect(reason(() => verifyRegistration(register(ed, { challenge: c }), expected(c)))).toBe('ALGORITHM');
    const offCurve = device(-7);
    offCurve.cose.set(-3, Buffer.alloc(32, 1));
    expect(reason(() => verifyRegistration(register(offCurve, { challenge: c }), expected(c)))).toBe('MALFORMED');
    const weakRsa = device(-257);
    weakRsa.cose.set(-1, randomBytes(128));
    expect(reason(() => verifyRegistration(register(weakRsa, { challenge: c }), expected(c)))).toBe('MALFORMED');
  });

  it('answers anything malformed with MALFORMED, never another error', () => {
    const c = newChallenge();
    for (const junk of [null, undefined, 42, 'x', [], {}, { type: 'public-key' }, { type: 'public-key', response: {} }, { type: 'public-key', response: { clientDataJSON: '!!' } }, { type: 'public-key', response: { clientDataJSON: b64u(Buffer.from('not json')) } }]) {
      expect(reason(() => verifyRegistration(junk, expected(c)))).toBe('MALFORMED');
      expect(reason(() => verifyAuthentication(junk, expected(c), stored))).toBe('MALFORMED');
      expect(reason(() => assertionCredentialId(junk))).toBe('MALFORMED');
    }
    const response = assert(d, { challenge: c });
    expect(reason(() => verifyAuthentication({ ...response, response: { ...response.response, authenticatorData: b64u(Buffer.alloc(36)) } }, expected(c), stored))).toBe('MALFORMED');
  });
});

describe('the CBOR it reads', () => {
  it('reads what an authenticator writes', () => {
    const value = decodeCbor(cbor(new Map<Enc, Enc>([['fmt', 'none'], [-3, Buffer.from([1, 2])], [1, [1, -1, 300, 70_000]]]))).value as Map<unknown, unknown>;
    expect(value.get('fmt')).toBe('none');
    expect(value.get(1)).toEqual([1, -1, 300, 70_000]);
  });

  it.each([
    ['a repeated key', Buffer.concat([head(5, 2), cbor(1), cbor(1), cbor(1), cbor(2)])],
    ['an indefinite length', Buffer.from([0x5f, 0x41, 0x00, 0xff])],
    ['a tag', Buffer.from([0xc0, 0x00])],
    ['a float', Buffer.from([0xf9, 0x3c, 0x00])],
    ['a length past the end', Buffer.from([0x58, 0x10, 0x00])],
    ['nesting too deep', Buffer.concat([...Array.from({ length: 12 }, () => head(4, 1)), cbor(0)])],
    ['nothing', Buffer.alloc(0)],
  ])('refuses %s', (_, bytes) => {
    expect(reason(() => decodeCbor(bytes))).toBe('MALFORMED');
  });
});

describe('what the browser is asked for', () => {
  it('a discoverable passkey, verified by the person, no attestation, both algorithms', () => {
    const options = creationOptions({ challenge: 'c', rpId: RP_ID, rpName: 'INRP2P Desk', userHandle: userHandleOf(USER_ID), userName: 'a@b.c', userDisplayName: 'A', exclude: [{ id: 'abc', transports: ['internal'] }] });
    expect(options.attestation).toBe('none');
    expect(options.authenticatorSelection).toEqual({ residentKey: 'required', requireResidentKey: true, userVerification: 'required' });
    expect(options.pubKeyCredParams.map((p) => p.alg)).toEqual([-7, -257]);
    expect(options.excludeCredentials).toEqual([{ type: 'public-key', id: 'abc', transports: ['internal'] }]);
    expect(Buffer.from(options.user.id, 'base64url')).toHaveLength(16);
    expect(requestOptions({ challenge: 'c', rpId: RP_ID }).userVerification).toBe('required');
  });

  it('a user handle is the UUID, never the email', () => {
    expect(Buffer.from(userHandleOf(USER_ID), 'base64url').toString('hex')).toBe(USER_ID.replace(/-/g, ''));
    expect(() => userHandleOf('a@b.c')).toThrow();
  });

  it('a challenge is 32 fresh bytes', () => {
    expect(Buffer.from(newChallenge(), 'base64url')).toHaveLength(32);
    expect(newChallenge()).not.toBe(newChallenge());
  });
});

describe('a passkey’s name', () => {
  it('comes from the device when none is given', () => {
    expect(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)')).toBe('iPhone');
    expect(deviceName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe('Mac');
    expect(deviceName('Mozilla/5.0 (Linux; Android 15; Pixel 9)')).toBe('Android phone');
    expect(deviceName('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('Windows PC');
    expect(deviceName(null)).toBe('This device');
  });

  it('is printable, single-spaced and at most 60 characters', () => {
    expect(passkeyName('  Work\u0000 Mac‮  ')).toBe('Work Mac');
    expect(passkeyName('x'.repeat(80))).toHaveLength(60);
    expect(passkeyName('   ')).toBeNull();
    expect(passkeyName(7)).toBeNull();
  });
});
