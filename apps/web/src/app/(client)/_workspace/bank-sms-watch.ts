/**
 * ADR 0036: the SMS comes back to the deal's page in its address, and an address is something anyone can write and
 * send. A message typed by someone else reads exactly like the bank's, so what it says cannot tell them apart — only
 * where it came from can. The page gives the app's watcher a nonce of its own for this deal when the person taps
 * "Watch for the SMS"; the app hands it back with the message, and the page reads a message only with that nonce,
 * once, while the watch can still answer. A link someone else wrote carries none: Bhai says he cannot vouch for it.
 */

/** The address fragment the Android app opens the deal with: `#bank-sms=<base64url>&n=<nonce>`. */
export const BANK_SMS_HASH = 'bank-sms';

/** The app's watch lasts half an hour (`SmsWatch.LENGTH_MS`); the page keeps its nonce a little longer. */
export const WATCH_MS = 35 * 60 * 1000;

const NONCE = /^[0-9a-f]{32}$/;

/** localStorage: the watch this browser started for a deal. The app comes back in a new page, so not sessionStorage. */
export const watchKey = (dealRef: string): string => `inrp2p:bank-sms-watch:${dealRef}`;

/** A new nonce from sixteen random bytes. */
export function newNonce(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** What is kept for a watch started now. */
export function watchValue(nonce: string, now: number): string {
  return `${nonce}:${now + WATCH_MS}`;
}

/** The nonce of the watch kept for a deal, while it can still answer; null otherwise. */
export function keptNonce(raw: string | null, now: number): string | null {
  const [nonce, until] = (raw ?? '').split(':');
  const ends = Number(until);
  if (!nonce || !NONCE.test(nonce) || !Number.isFinite(ends) || ends <= now || ends - now > WATCH_MS) return null;
  return nonce;
}

function decode(b64url: string): string | null {
  try {
    const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes).slice(0, 2000);
  } catch {
    return null;
  }
}

/**
 * What a page's address fragment brings back: the message's text when it answers this browser's watch for the deal,
 * `UNASKED` for a message nobody here asked the app for, `null` when the address brings no message at all.
 */
export function returnedSms(hash: string, nonce: string | null): { readonly kind: 'SMS'; readonly text: string } | { readonly kind: 'UNASKED' } | null {
  if (!hash.startsWith(`${BANK_SMS_HASH}=`)) return null;
  const [message = '', given = null] = hash.slice(BANK_SMS_HASH.length + 1).split('&n=');
  if (!nonce || given !== nonce) return { kind: 'UNASKED' };
  const text = decode(message);
  return text ? { kind: 'SMS', text } : { kind: 'UNASKED' };
}
