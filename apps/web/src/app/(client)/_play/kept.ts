/**
 * Innings kept for whoever plays SuperCricket without an account (ADR 0048), and carried from the home page's host to the
 * app's when they sign in (ADR 0050). Browser code with nothing else in it: the game, the page and the tests read it alike.
 */

const CLAIMS = 'inrp2p.superover.claims';

export interface Kept {
  readonly ref: string;
  readonly claim: string;
  readonly day: string;
}

export function readClaims(): Kept[] {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(CLAIMS) ?? '[]');
    return Array.isArray(raw) ? raw.filter((k): k is Kept => !!k && typeof k.ref === 'string' && typeof k.claim === 'string' && typeof k.day === 'string') : [];
  } catch {
    return [];
  }
}

export function writeClaims(kept: readonly Kept[]): void {
  try {
    if (kept.length === 0) window.localStorage.removeItem(CLAIMS);
    else window.localStorage.setItem(CLAIMS, JSON.stringify(kept.slice(-20)));
  } catch {
    // A private window keeps nothing: the innings stays this visit's.
  }
}

/** A secret only this browser holds: whoever signs in here can put their name to the innings. */
export function newClaim(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

// ── Carrying them to the app's host ────────────────────────────────────────────────────────────────────────────────

/**
 * The home page is on the public host, which never has a session (ADR 0050): what is played there is kept in that host's
 * storage, which the app's host cannot read. Signing in from it carries the innings over in the address's fragment —
 * which a browser never sends to a server — and the app's page keeps them as its own and cleans the address.
 */
const CARRY = 'keep';
/** At most this many travel: the latest. */
export const CARRY_MAX = 10;
const CARRY_SHAPE = /^[A-Za-z0-9_-]{1,4000}$/;
const isRef = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const isKeptClaim = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{22,64}$/.test(v);
const isKeptDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Innings kept here, as the fragment carries them. */
export function packCarry(kept: readonly Kept[]): string {
  const list = kept.slice(-CARRY_MAX).map((k) => [k.ref, k.claim, k.day]);
  return btoa(JSON.stringify(list)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/** What a fragment carries, each checked; anything else is dropped. */
export function unpackCarry(packed: string): Kept[] {
  if (!CARRY_SHAPE.test(packed)) return [];
  let list: unknown;
  try {
    list = JSON.parse(atob(packed.replaceAll('-', '+').replaceAll('_', '/')));
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  return list.slice(0, CARRY_MAX).flatMap((k: unknown) => (Array.isArray(k) && isRef(k[0]) && isKeptClaim(k[1]) && isKeptDay(k[2]) ? [{ ref: k[0], claim: k[1], day: k[2] }] : []));
}

/** An address on another host, with this browser's innings in its fragment; one on this host, as it is. */
export function carryHref(href: string): string {
  try {
    const url = new URL(href, window.location.href);
    const kept = readClaims();
    if (url.origin === window.location.origin || kept.length === 0) return href;
    url.hash = `${CARRY}=${packCarry(kept)}`;
    return url.toString();
  } catch {
    return href;
  }
}

/** On the app's host: innings the address carried are kept as this browser's own, and the address is cleaned. How many. */
export function takeCarried(): number {
  const prefix = `#${CARRY}=`;
  if (!window.location.hash.startsWith(prefix)) return 0;
  const carried = unpackCarry(window.location.hash.slice(prefix.length));
  window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`);
  const have = readClaims();
  const known = new Set(have.map((k) => k.ref));
  writeClaims([...have, ...carried.filter((k) => !known.has(k.ref))]);
  return carried.length;
}
