/**
 * The browser's half of the desk's passkeys (ADR 0044): the options the server sends, turned into what
 * `navigator.credentials` takes, and its answer turned back into JSON — by hand, because `parse…FromJSON` and
 * `toJSON()` are missing from some browsers and some password managers' credentials.
 *
 * Nothing here decides anything: the server issued the challenge and checks the signature.
 */

type Json = Record<string, unknown>;

const fromB64u = (value: unknown): ArrayBuffer => {
  if (typeof value !== 'string') throw new TypeError('expected base64url');
  const b64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
};

const toB64u = (buf: ArrayBuffer | ArrayBufferView): string => {
  const bytes = buf instanceof ArrayBuffer ? new Uint8Array(buf) : new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const descriptors = (list: unknown): PublicKeyCredentialDescriptor[] =>
  Array.isArray(list)
    ? list.map((c: Json) => ({ type: 'public-key' as const, id: fromB64u(c.id), ...(Array.isArray(c.transports) ? { transports: c.transports as AuthenticatorTransport[] } : {}) }))
    : [];

export function creationOptions(o: Json): PublicKeyCredentialCreationOptions {
  const user = o.user as Json;
  return {
    ...(o as unknown as PublicKeyCredentialCreationOptions),
    challenge: fromB64u(o.challenge),
    user: { id: fromB64u(user.id), name: String(user.name), displayName: String(user.displayName) },
    excludeCredentials: descriptors(o.excludeCredentials),
  };
}

export function requestOptions(o: Json): PublicKeyCredentialRequestOptions {
  return { ...(o as unknown as PublicKeyCredentialRequestOptions), challenge: fromB64u(o.challenge), allowCredentials: descriptors(o.allowCredentials) };
}

/** A credential the browser returned, as the server reads it (`PublicKeyCredential.toJSON()`'s shape). */
export function credentialJson(credential: Credential | null): Json {
  const c = credential as PublicKeyCredential | null;
  if (!c || c.type !== 'public-key') throw new TypeError('no passkey came back');
  const r = c.response;
  const base = { id: c.id, rawId: toB64u(c.rawId), type: c.type, authenticatorAttachment: c.authenticatorAttachment ?? null, clientExtensionResults: {} };
  if ('attestationObject' in r) {
    const a = r as AuthenticatorAttestationResponse;
    return { ...base, response: { clientDataJSON: toB64u(a.clientDataJSON), attestationObject: toB64u(a.attestationObject), transports: a.getTransports?.() ?? [] } };
  }
  const g = r as AuthenticatorAssertionResponse;
  return {
    ...base,
    response: {
      clientDataJSON: toB64u(g.clientDataJSON),
      authenticatorData: toB64u(g.authenticatorData),
      signature: toB64u(g.signature),
      ...(g.userHandle && g.userHandle.byteLength > 0 ? { userHandle: toB64u(g.userHandle) } : {}),
    },
  };
}

export function passkeysSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.PublicKeyCredential === 'function' && typeof navigator.credentials?.get === 'function';
}

/** This device can make a passkey itself — Face ID, Touch ID, Windows Hello, a phone's screen lock. */
export async function deviceUnlocks(): Promise<boolean> {
  if (!passkeysSupported()) return false;
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

/** The browser offers saved passkeys in the email field's own suggestions. */
export async function autofillAvailable(): Promise<boolean> {
  if (!passkeysSupported()) return false;
  try {
    return (await PublicKeyCredential.isConditionalMediationAvailable?.()) === true;
  } catch {
    return false;
  }
}

/** The person closed the prompt, or another one replaced it: nothing to say. */
export const cancelled = (e: unknown): boolean => e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'AbortError');

/** What this device calls its own lock, for the words on a button. Read on the client only. */
export function unlockWord(): 'Face ID' | 'Touch ID' | 'Windows Hello' | null {
  if (typeof navigator === 'undefined') return null;
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'Face ID';
  if (/Macintosh|Mac OS X/.test(ua)) return 'Touch ID';
  if (/Windows/.test(ua)) return 'Windows Hello';
  return null;
}

/** "Face ID", or "a passkey" where the device's own word is not known. */
export const unlockName = (): string => unlockWord() ?? 'a passkey';

/**
 * This browser has signed in with a passkey, or added one: offer it first next time. The value is the id of the passkey
 * the device holds itself, when the device said so (`authenticatorAttachment: 'platform'`), or `1` when the passkey was
 * somewhere else — a phone shown a QR code, a security key. Not a secret, not a session.
 */
export const DEVICE_KEY = 'inrp2p.desk.passkey';
/** When "Not now" was said to the offer, in ms: it is not asked again for a month. */
export const OFFER_KEY = 'inrp2p.desk.passkey-offer';
const OFFER_QUIET_MS = 30 * 24 * 3600 * 1000;

const storage = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};
/** Passkeys work from here; and which one this device holds, when the answer came from the device itself. */
export function rememberDevice(credential?: Credential | null): void {
  const store = storage();
  if (!store) return;
  const answer = credential as (Credential & { readonly authenticatorAttachment?: string | null }) | null | undefined;
  if (answer?.type === 'public-key' && answer.authenticatorAttachment === 'platform') store.setItem(DEVICE_KEY, answer.id);
  else if (!store.getItem(DEVICE_KEY)) store.setItem(DEVICE_KEY, '1');
}
export const forgetDevice = (): void => storage()?.removeItem(DEVICE_KEY);
export const deviceRemembered = (): boolean => Boolean(storage()?.getItem(DEVICE_KEY));
/** The credential id of the passkey this device holds itself, when it is known. */
export function devicePasskey(): string | null {
  const value = storage()?.getItem(DEVICE_KEY) ?? null;
  return value && value !== '1' ? value : null;
}
export const offerDismissed = (): boolean => Date.now() - Number(storage()?.getItem(OFFER_KEY) ?? 0) < OFFER_QUIET_MS;
export const dismissOffer = (): void => storage()?.setItem(OFFER_KEY, String(Date.now()));

/** The desk's auth endpoints, as JSON. A dropped connection is an answer too. */
export async function authCall(path: string, body?: unknown, method: 'POST' | 'GET' = 'POST'): Promise<{ ok: boolean; status: number; json: Json | null }> {
  const res = await fetch(`/api/auth${path}`, {
    method,
    headers: method === 'POST' ? { 'content-type': 'application/json' } : {},
    ...(method === 'POST' ? { body: JSON.stringify(body ?? {}) } : {}),
  }).catch(() => null);
  if (!res) return { ok: false, status: 0, json: null };
  const json = (await res.json().catch(() => null)) as Json | null;
  return { ok: res.ok, status: res.status, json };
}

/** A challenge lives five minutes on the server; one older than four is asked for again before it is used. */
export const FRESH_MS = 4 * 60 * 1000;
