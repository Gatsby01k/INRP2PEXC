import { type JsonWebKey, createHash, createPublicKey, randomBytes, timingSafeEqual, verify as verifySignature } from 'node:crypto';

/**
 * WebAuthn for the desk's passkeys (ADR 0044): the relying party's half of the W3C Web Authentication ceremonies, kept to
 * what the desk asks for, with nothing but Node's own crypto.
 *
 * - **No attestation.** The desk asks for `attestation: "none"` and trusts no device maker's statement: a passkey is
 *   whatever key the operator's own device made while they were signed in and had just confirmed with their authenticator.
 *   `fmt` and `attStmt` are read past, never believed.
 * - **User verification required.** Every ceremony must carry UP and UV: the device checked the face, the finger or the
 *   device PIN. A key that only proves presence (a tap) is refused — it would be one factor, not two.
 * - **Two algorithms.** ES256 (P-256: Apple, Google, Microsoft, 1Password, security keys) and RS256 (older Windows Hello).
 * - **Checked here:** the client data's type, challenge (single-use, issued by the server) and origin (exactly the desk's);
 *   the authenticator data's RP id hash (the desk's host), flags and signature counter; the signature over
 *   `authenticatorData ‖ SHA-256(clientDataJSON)` with the stored public key.
 *
 * Every failure is a `WebAuthnError` with one reason word, safe to audit; a malformed input never throws anything else.
 */

export const PASSKEY_ALGORITHMS = [-7, -257] as const;
export type PasskeyAlgorithm = (typeof PASSKEY_ALGORITHMS)[number];

export type PasskeyJwk = { readonly kty: 'EC'; readonly crv: 'P-256'; readonly x: string; readonly y: string } | { readonly kty: 'RSA'; readonly n: string; readonly e: string };

export type WebAuthnFailure =
  | 'MALFORMED'
  | 'TYPE'
  | 'CHALLENGE'
  | 'ORIGIN'
  | 'CROSS_ORIGIN'
  | 'RP_ID'
  | 'USER_PRESENCE'
  | 'USER_VERIFICATION'
  | 'NO_CREDENTIAL_DATA'
  | 'ALGORITHM'
  | 'SIGNATURE'
  | 'COUNTER';

export class WebAuthnError extends Error {
  readonly reason: WebAuthnFailure;
  constructor(reason: WebAuthnFailure) {
    super(`passkey not accepted: ${reason}`);
    this.name = 'WebAuthnError';
    this.reason = reason;
  }
}

const fail = (reason: WebAuthnFailure): never => {
  throw new WebAuthnError(reason);
};

/** Any failure inside a ceremony is a `WebAuthnError`: a reason of ours, or MALFORMED for anything the input broke. */
function guarded<T>(run: () => T): T {
  try {
    return run();
  } catch (e) {
    if (e instanceof WebAuthnError) throw e;
    throw new WebAuthnError('MALFORMED');
  }
}

export const toBase64Url = (bytes: Uint8Array): string => Buffer.from(bytes).toString('base64url');

/** A base64url string from a browser (padding tolerated), as bytes. Anything else is MALFORMED. */
export function fromBase64Url(value: unknown, maxLength = 65_536): Buffer {
  if (typeof value !== 'string' || value.length === 0 || value.length > maxLength || !/^[A-Za-z0-9_-]+={0,2}$/.test(value)) return fail('MALFORMED');
  return Buffer.from(value.replace(/=+$/, ''), 'base64url');
}

/** A fresh challenge: 32 random bytes, base64url. Single-use; the server keeps it until the answer comes back. */
export function newChallenge(): string {
  return toBase64Url(randomBytes(32));
}

/** The opaque user handle a passkey carries: the operator's UUID as its 16 bytes. Never the email or the name. */
export function userHandleOf(userId: string): string {
  const hex = userId.replace(/-/g, '');
  if (!/^[0-9a-f]{32}$/i.test(hex)) throw new Error('a user id is a UUID');
  return toBase64Url(Buffer.from(hex, 'hex'));
}

const sha256 = (data: Uint8Array | string): Buffer => createHash('sha256').update(data).digest();

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && timingSafeEqual(a, b);

// --- CBOR: the subset WebAuthn uses (RFC 8949 definite lengths; no tags, no floats) ------------------------------------

type Cbor = number | string | Uint8Array | boolean | null | undefined | Cbor[] | Map<Cbor, Cbor>;

const MAX_DEPTH = 8;
const MAX_ITEMS = 256;

export function decodeCbor(buf: Uint8Array, start = 0, depth = 0): { value: Cbor; end: number } {
  if (depth > MAX_DEPTH || start >= buf.length) return fail('MALFORMED');
  const initial = buf[start]!;
  const major = initial >> 5;
  const info = initial & 0x1f;
  let offset = start + 1;
  const length = (): number => {
    if (info < 24) return info;
    const bytes = info === 24 ? 1 : info === 25 ? 2 : info === 26 ? 4 : info === 27 ? 8 : 0;
    // 28–30 are reserved, 31 is an indefinite length: neither appears in a WebAuthn structure.
    if (bytes === 0 || offset + bytes > buf.length) return fail('MALFORMED');
    let n = 0n;
    for (let i = 0; i < bytes; i++) n = (n << 8n) | BigInt(buf[offset + i]!);
    offset += bytes;
    if (n > BigInt(Number.MAX_SAFE_INTEGER)) return fail('MALFORMED');
    return Number(n);
  };
  switch (major) {
    case 0:
      return { value: length(), end: offset };
    case 1:
      return { value: -1 - length(), end: offset };
    case 2:
    case 3: {
      const n = length();
      if (offset + n > buf.length) return fail('MALFORMED');
      const bytes = buf.subarray(offset, offset + n);
      return { value: major === 2 ? new Uint8Array(bytes) : new TextDecoder('utf-8', { fatal: true }).decode(bytes), end: offset + n };
    }
    case 4: {
      const n = length();
      if (n > MAX_ITEMS) return fail('MALFORMED');
      const items: Cbor[] = [];
      for (let i = 0; i < n; i++) {
        const item = decodeCbor(buf, offset, depth + 1);
        items.push(item.value);
        offset = item.end;
      }
      return { value: items, end: offset };
    }
    case 5: {
      const n = length();
      if (n > MAX_ITEMS) return fail('MALFORMED');
      const map = new Map<Cbor, Cbor>();
      for (let i = 0; i < n; i++) {
        const key = decodeCbor(buf, offset, depth + 1);
        const value = decodeCbor(buf, key.end, depth + 1);
        if (map.has(key.value)) return fail('MALFORMED');
        map.set(key.value, value.value);
        offset = value.end;
      }
      return { value: map, end: offset };
    }
    case 7:
      if (info === 20) return { value: false, end: offset };
      if (info === 21) return { value: true, end: offset };
      if (info === 22) return { value: null, end: offset };
      return fail('MALFORMED');
    default:
      return fail('MALFORMED');
  }
}

// --- Authenticator data ----------------------------------------------------------------------------------------------

export interface AuthenticatorFlags {
  /** User present: someone was there. */
  readonly up: boolean;
  /** User verified: the device checked the face, the finger or its PIN. */
  readonly uv: boolean;
  /** Backup eligible / backed up: a synced passkey (iCloud Keychain, Google Password Manager). */
  readonly be: boolean;
  readonly bs: boolean;
  /** Attested credential data follows (registration). */
  readonly at: boolean;
  readonly ed: boolean;
}

export interface AuthenticatorData {
  readonly rpIdHash: Buffer;
  readonly flags: AuthenticatorFlags;
  readonly signCount: number;
  readonly credential?: { readonly id: Buffer; readonly publicKey: Map<Cbor, Cbor> };
}

export function parseAuthenticatorData(data: Uint8Array): AuthenticatorData {
  const buf = Buffer.from(data);
  if (buf.length < 37) return fail('MALFORMED');
  const f = buf[32]!;
  const flags: AuthenticatorFlags = { up: (f & 0x01) !== 0, uv: (f & 0x04) !== 0, be: (f & 0x08) !== 0, bs: (f & 0x10) !== 0, at: (f & 0x40) !== 0, ed: (f & 0x80) !== 0 };
  // A passkey cannot be backed up without being eligible for it (WebAuthn §6.1).
  if (flags.bs && !flags.be) return fail('MALFORMED');
  const base = { rpIdHash: buf.subarray(0, 32), flags, signCount: buf.readUInt32BE(33) };
  if (!flags.at) return base;
  let o = 37 + 16; // the AAGUID names a device model: not used, because no attestation is trusted
  if (buf.length < o + 2) return fail('MALFORMED');
  const idLength = buf.readUInt16BE(o);
  o += 2;
  if (idLength < 1 || idLength > 1023 || buf.length < o + idLength) return fail('MALFORMED');
  const id = Buffer.from(buf.subarray(o, o + idLength));
  const key = decodeCbor(buf, o + idLength);
  if (!(key.value instanceof Map)) return fail('MALFORMED');
  return { ...base, credential: { id, publicKey: key.value } };
}

/** A COSE public key (RFC 9053) as a JWK, for the two algorithms the desk takes. */
export function coseToJwk(key: Map<Cbor, Cbor>): { jwk: PasskeyJwk; algorithm: PasskeyAlgorithm } {
  const kty = key.get(1);
  const alg = key.get(3);
  if (alg === -7) {
    const x = key.get(-2);
    const y = key.get(-3);
    if (kty !== 2 || key.get(-1) !== 1) return fail('ALGORITHM');
    if (!(x instanceof Uint8Array) || !(y instanceof Uint8Array) || x.length !== 32 || y.length !== 32) return fail('MALFORMED');
    return { algorithm: -7, jwk: { kty: 'EC', crv: 'P-256', x: toBase64Url(x), y: toBase64Url(y) } };
  }
  if (alg === -257) {
    const n = key.get(-1);
    const e = key.get(-2);
    if (kty !== 3) return fail('ALGORITHM');
    // 2048 bits at least.
    if (!(n instanceof Uint8Array) || !(e instanceof Uint8Array) || n.length < 256 || n.length > 1024 || e.length < 1 || e.length > 8) return fail('MALFORMED');
    return { algorithm: -257, jwk: { kty: 'RSA', n: toBase64Url(n), e: toBase64Url(e) } };
  }
  return fail('ALGORITHM');
}

// --- Client data -----------------------------------------------------------------------------------------------------

function checkClientData(raw: Buffer, expected: { type: 'webauthn.create' | 'webauthn.get'; challenge: string; origin: string }): void {
  const parsed: unknown = JSON.parse(raw.toString('utf8'));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fail('MALFORMED');
  const c = parsed as Record<string, unknown>;
  if (c.type !== expected.type) return fail('TYPE');
  if (typeof c.challenge !== 'string') return fail('CHALLENGE');
  const given = Buffer.from(c.challenge.replace(/=+$/, ''));
  if (!sameBytes(given, Buffer.from(expected.challenge))) return fail('CHALLENGE');
  if (c.origin !== expected.origin) return fail('ORIGIN');
  // The desk is never framed (frame-ancestors 'none'); a ceremony run from inside another site's frame is not ours.
  if (c.crossOrigin === true || c.topOrigin !== undefined) return fail('CROSS_ORIGIN');
}

function objectOf(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fail('MALFORMED');
  return value as Record<string, unknown>;
}

const TRANSPORTS = new Set(['ble', 'cable', 'hybrid', 'internal', 'nfc', 'smart-card', 'usb']);

function transportsOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((t): t is string => typeof t === 'string' && TRANSPORTS.has(t)))].sort();
}

/** What the ceremony is checked against: the challenge the server issued, and the desk's own origin and host. */
export interface Expected {
  readonly challenge: string;
  readonly origin: string;
  readonly rpId: string;
}

function checkFlags(auth: AuthenticatorData, rpId: string): void {
  if (!sameBytes(auth.rpIdHash, sha256(rpId))) fail('RP_ID');
  if (!auth.flags.up) fail('USER_PRESENCE');
  if (!auth.flags.uv) fail('USER_VERIFICATION');
}

// --- Registration ----------------------------------------------------------------------------------------------------

export interface NewPasskey {
  readonly credentialId: string;
  readonly publicKey: PasskeyJwk;
  readonly algorithm: PasskeyAlgorithm;
  readonly signCount: number;
  readonly backedUp: boolean;
  readonly transports: string[];
}

/** `navigator.credentials.create()`'s answer (`PublicKeyCredential.toJSON()` shape), checked; the key to keep. */
export function verifyRegistration(response: unknown, expected: Expected): NewPasskey {
  return guarded(() => {
    const credential = objectOf(response);
    if (credential.type !== 'public-key') return fail('MALFORMED');
    const r = objectOf(credential.response);
    checkClientData(fromBase64Url(r.clientDataJSON), { type: 'webauthn.create', challenge: expected.challenge, origin: expected.origin });
    const attestation = decodeCbor(fromBase64Url(r.attestationObject, 262_144)).value;
    if (!(attestation instanceof Map)) return fail('MALFORMED');
    const authData = attestation.get('authData');
    if (!(authData instanceof Uint8Array) || typeof attestation.get('fmt') !== 'string') return fail('MALFORMED');
    const auth = parseAuthenticatorData(authData);
    checkFlags(auth, expected.rpId);
    if (!auth.credential) return fail('NO_CREDENTIAL_DATA');
    if (!sameBytes(fromBase64Url(credential.rawId ?? credential.id, 2048), auth.credential.id)) return fail('MALFORMED');
    const { jwk, algorithm } = coseToJwk(auth.credential.publicKey);
    // Import it once now: a point that is not on the curve, or a broken modulus, is refused here and never stored.
    createPublicKey({ key: jwk as JsonWebKey, format: 'jwk' });
    return { credentialId: toBase64Url(auth.credential.id), publicKey: jwk, algorithm, signCount: auth.signCount, backedUp: auth.flags.bs, transports: transportsOf(r.transports) };
  });
}

// --- Authentication --------------------------------------------------------------------------------------------------

export interface StoredPasskey {
  readonly publicKey: PasskeyJwk;
  readonly algorithm: PasskeyAlgorithm;
  readonly signCount: number;
}

/** The credential id an assertion names (`rawId`), to find the stored passkey before checking it. */
export function assertionCredentialId(response: unknown): string {
  return guarded(() => {
    const credential = objectOf(response);
    if (credential.type !== 'public-key') return fail('MALFORMED');
    return toBase64Url(fromBase64Url(credential.rawId ?? credential.id, 2048));
  });
}

/** The user handle an assertion carries (a discoverable passkey always sends it), or null. */
export function assertionUserHandle(response: unknown): string | null {
  return guarded(() => {
    const r = objectOf(objectOf(response).response);
    return r.userHandle === undefined || r.userHandle === null || r.userHandle === '' ? null : toBase64Url(fromBase64Url(r.userHandle, 1024));
  });
}

/** `navigator.credentials.get()`'s answer, checked against the stored passkey. The counter to keep. */
export function verifyAuthentication(response: unknown, expected: Expected, passkey: StoredPasskey): { signCount: number; backedUp: boolean } {
  return guarded(() => {
    const credential = objectOf(response);
    if (credential.type !== 'public-key') return fail('MALFORMED');
    const r = objectOf(credential.response);
    const clientDataJSON = fromBase64Url(r.clientDataJSON);
    checkClientData(clientDataJSON, { type: 'webauthn.get', challenge: expected.challenge, origin: expected.origin });
    const authenticatorData = fromBase64Url(r.authenticatorData);
    const auth = parseAuthenticatorData(authenticatorData);
    checkFlags(auth, expected.rpId);
    const signature = fromBase64Url(r.signature, 2048);
    const signed = Buffer.concat([authenticatorData, sha256(clientDataJSON)]);
    const key = createPublicKey({ key: passkey.publicKey as JsonWebKey, format: 'jwk' });
    const valid = passkey.algorithm === -7 ? verifySignature('sha256', signed, { key, dsaEncoding: 'der' }, signature) : verifySignature('sha256', signed, key, signature);
    if (!valid) return fail('SIGNATURE');
    // A counter that does not move forward means a copy of the key signed (WebAuthn §6.1.1). Synced passkeys keep it at 0.
    if ((auth.signCount > 0 || passkey.signCount > 0) && auth.signCount <= passkey.signCount) return fail('COUNTER');
    return { signCount: auth.signCount, backedUp: auth.flags.bs };
  });
}

// --- Options for the browser -----------------------------------------------------------------------------------------

export interface KnownCredential {
  readonly id: string;
  readonly transports: readonly string[];
}

const descriptor = (c: KnownCredential) => ({ type: 'public-key' as const, id: c.id, ...(c.transports.length > 0 ? { transports: [...c.transports] } : {}) });

/** `PublicKeyCredentialCreationOptionsJSON`: a discoverable passkey on this device, verified by the person, no attestation. */
export function creationOptions(input: {
  readonly challenge: string;
  readonly rpId: string;
  readonly rpName: string;
  readonly userHandle: string;
  readonly userName: string;
  readonly userDisplayName: string;
  readonly exclude: readonly KnownCredential[];
}) {
  return {
    challenge: input.challenge,
    rp: { id: input.rpId, name: input.rpName },
    user: { id: input.userHandle, name: input.userName, displayName: input.userDisplayName },
    pubKeyCredParams: PASSKEY_ALGORITHMS.map((alg) => ({ type: 'public-key' as const, alg })),
    timeout: 120_000,
    attestation: 'none' as const,
    authenticatorSelection: { residentKey: 'required' as const, requireResidentKey: true, userVerification: 'required' as const },
    excludeCredentials: input.exclude.map(descriptor),
    // Offer this device's own Face ID / Touch ID / Windows Hello first.
    hints: ['client-device'],
  };
}

/** `PublicKeyCredentialRequestOptionsJSON`. With no credentials named, the device offers whichever passkey it holds. */
export function requestOptions(input: { readonly challenge: string; readonly rpId: string; readonly allow?: readonly KnownCredential[] }) {
  return {
    challenge: input.challenge,
    rpId: input.rpId,
    timeout: 120_000,
    userVerification: 'required' as const,
    allowCredentials: (input.allow ?? []).map(descriptor),
  };
}
