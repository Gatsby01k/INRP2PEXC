import { type KeyObject, createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';

/**
 * A software authenticator for the desk's passkey tests (ADR 0044): a key pair made here with Node's crypto, answering
 * the same ceremonies a phone or a laptop does — `PublicKeyCredential.toJSON()` shapes, CBOR attestation, a signature
 * over `authenticatorData ‖ SHA-256(clientDataJSON)`.
 */

export const RP_ID = 'desk.inrp2p.test';
export const ORIGIN = `https://${RP_ID}`;

// --- A minimal CBOR encoder: what an authenticator writes ------------------------------------------------------------

export type Enc = number | string | Uint8Array | Map<Enc, Enc> | Enc[];

export function head(major: number, n: number): Buffer {
  if (n < 24) return Buffer.from([(major << 5) | n]);
  if (n < 0x100) return Buffer.from([(major << 5) | 24, n]);
  if (n < 0x10000) {
    const b = Buffer.alloc(3);
    b[0] = (major << 5) | 25;
    b.writeUInt16BE(n, 1);
    return b;
  }
  const b = Buffer.alloc(5);
  b[0] = (major << 5) | 26;
  b.writeUInt32BE(n, 1);
  return b;
}

export function cbor(value: Enc): Buffer {
  if (typeof value === 'number') return value >= 0 ? head(0, value) : head(1, -1 - value);
  if (typeof value === 'string') {
    const bytes = Buffer.from(value, 'utf8');
    return Buffer.concat([head(3, bytes.length), bytes]);
  }
  if (value instanceof Uint8Array) return Buffer.concat([head(2, value.length), value]);
  if (Array.isArray(value)) return Buffer.concat([head(4, value.length), ...value.map(cbor)]);
  const parts: Buffer[] = [head(5, value.size)];
  for (const [k, v] of value) parts.push(cbor(k), cbor(v));
  return Buffer.concat(parts);
}

// --- A software authenticator ----------------------------------------------------------------------------------------

export const b64u = (b: Uint8Array) => Buffer.from(b).toString('base64url');
const sha256 = (d: Uint8Array | string) => createHash('sha256').update(d).digest();

export const FLAG = { UP: 0x01, UV: 0x04, BE: 0x08, BS: 0x10, AT: 0x40 } as const;

export interface Device {
  readonly alg: -7 | -257;
  readonly privateKey: KeyObject;
  readonly cose: Map<Enc, Enc>;
  readonly credentialId: Buffer;
  counter: number;
}

export function device(alg: -7 | -257, counter = 0): Device {
  if (alg === -7) {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const jwk = publicKey.export({ format: 'jwk' });
    const cose = new Map<Enc, Enc>([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x!, 'base64url')], [-3, Buffer.from(jwk.y!, 'base64url')]]);
    return { alg, privateKey, cose, credentialId: randomBytes(16), counter };
  }
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = publicKey.export({ format: 'jwk' });
  const cose = new Map<Enc, Enc>([[1, 3], [3, -257], [-1, Buffer.from(jwk.n!, 'base64url')], [-2, Buffer.from(jwk.e!, 'base64url')]]);
  return { alg, privateKey, cose, credentialId: randomBytes(16), counter };
}

function authData(rpId: string, flags: number, counter: number, attested?: { id: Buffer; cose: Map<Enc, Enc> }): Buffer {
  const count = Buffer.alloc(4);
  count.writeUInt32BE(counter);
  const parts: Buffer[] = [sha256(rpId), Buffer.from([flags]), count];
  if (attested) {
    const len = Buffer.alloc(2);
    len.writeUInt16BE(attested.id.length);
    parts.push(Buffer.alloc(16), len, attested.id, cbor(attested.cose));
  }
  return Buffer.concat(parts);
}

export interface Ceremony {
  challenge: string;
  origin?: string;
  rpId?: string;
  type?: string;
  flags?: number;
  clientExtra?: Record<string, unknown>;
}

function clientData(type: string, c: Ceremony): Buffer {
  return Buffer.from(JSON.stringify({ type: c.type ?? type, challenge: c.challenge, origin: c.origin ?? ORIGIN, crossOrigin: false, ...c.clientExtra }));
}

export function register(d: Device, c: Ceremony) {
  const data = authData(c.rpId ?? RP_ID, c.flags ?? FLAG.UP | FLAG.UV | FLAG.AT, d.counter, { id: d.credentialId, cose: d.cose });
  const attestationObject = cbor(new Map<Enc, Enc>([['fmt', 'none'], ['attStmt', new Map()], ['authData', data]]));
  return {
    id: b64u(d.credentialId),
    rawId: b64u(d.credentialId),
    type: 'public-key',
    response: { clientDataJSON: b64u(clientData('webauthn.create', c)), attestationObject: b64u(attestationObject), transports: ['internal', 'hybrid', 'internal', 'carrier-pigeon'] },
  };
}

export function assert(d: Device, c: Ceremony, userHandle: string | null) {
  if (d.counter > 0) d.counter += 1;
  const data = authData(c.rpId ?? RP_ID, c.flags ?? FLAG.UP | FLAG.UV, d.counter);
  const cd = clientData('webauthn.get', c);
  const signed = Buffer.concat([data, sha256(cd)]);
  const signature = d.alg === -7 ? sign('sha256', signed, { key: d.privateKey, dsaEncoding: 'der' }) : sign('sha256', signed, d.privateKey);
  return {
    id: b64u(d.credentialId),
    rawId: b64u(d.credentialId),
    type: 'public-key',
    response: { clientDataJSON: b64u(cd), authenticatorData: b64u(data), signature: b64u(signature), ...(userHandle ? { userHandle } : {}) },
  };
}
