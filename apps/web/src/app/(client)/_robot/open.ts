/**
 * The one way a page asks the masthead's robot to open its conversation (`RobotPresence`): an event on the window, so a
 * stage's question box — or a deal's "Help" — needs no context or store, and a page without the masthead simply has
 * nobody listening.
 */
export const ROBOT_OPEN_EVENT = 'inrp2p:robot-open';
/** The person is about to speak to him (the pointer or the caret reached his box): his conversation's code is fetched. */
export const ROBOT_WARM_EVENT = 'inrp2p:robot-warm';

export interface RobotOpenDetail {
  readonly ask: true;
  /** What the person already typed to him where he stands on the page: the conversation opens answering it. */
  readonly text: string | null;
}

/** What a question typed on a page is, as the conversation takes it: trimmed, of a sane length — or nothing. */
export function askedText(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  const t = text.replace(/\s+/g, ' ').trim().slice(0, 1000);
  return t.length > 0 ? t : null;
}

/** `text` is read only when it is a string, so this is safe as a click handler too (the event is not a question). */
export function openRobot(text?: unknown): void {
  window.dispatchEvent(new CustomEvent<RobotOpenDetail>(ROBOT_OPEN_EVENT, { detail: { ask: true, text: askedText(text) } }));
}

export function warmRobot(): void {
  window.dispatchEvent(new Event(ROBOT_WARM_EVENT));
}

/** The deal a person is looking at, as the conversation names it to the server (which checks it is theirs). */
export interface RobotFocus {
  readonly kind: 'trade' | 'order';
  readonly ref: string;
}

/**
 * What the page a person is on is about, read from its address: a client's trade, or a trader's order — which is also
 * what a client's own side of a meeting is (`/deals/…`, ADR 0033). Bhai then speaks of that deal — never of another one —
 * and anywhere else, of whatever matters most for the person.
 */
export function focusOfPath(pathname: string | null): RobotFocus | null {
  if (!pathname) return null;
  const order = /^\/(?:traders\/orders|deals)\/([^/]+)/.exec(pathname);
  if (order) return { kind: 'order', ref: decodeURIComponent(order[1]!) };
  const trade = /^\/trades\/([^/]+)/.exec(pathname);
  return trade ? { kind: 'trade', ref: decodeURIComponent(trade[1]!) } : null;
}

// A release while the page is open ------------------------------------------------------------------------------------

const RELOADED_KEY = 'inrp2p.bhai.reloaded';
const REOPEN_KEY = 'inrp2p.bhai.reopen';

/** After the page reloaded itself for an update it does not do so again for this long: a page that still does not match says so instead of looping. */
export const RELOAD_GUARD_MS = 60_000;

/** Whether the page may reload itself for an update now, given when it last did. */
export function mayReloadForUpdate(last: string | null, now: number): boolean {
  if (last === null) return true;
  const at = Number.parseInt(last, 10);
  return !(Number.isFinite(at) && now >= at && now - at < RELOAD_GUARD_MS);
}

/**
 * INRP2P was released while this page was open, so the page's calls no longer exist on the server (Next's "server
 * action not found"): nothing Bhai is asked can be answered until the page is the new one. He reloads it — by himself
 * once (`auto`), or on the person's tap — and, when he was open in the masthead's sheet, comes back open.
 * False when he may not do it by himself: he reloaded a moment ago, or this browser keeps no session storage to count by.
 */
export function reloadForUpdate(opts: { readonly auto: boolean; readonly reopen: boolean }): boolean {
  try {
    if (opts.auto && !mayReloadForUpdate(window.sessionStorage.getItem(RELOADED_KEY), Date.now())) return false;
    window.sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
    if (opts.reopen) window.sessionStorage.setItem(REOPEN_KEY, '1');
  } catch {
    if (opts.auto) return false;
  }
  window.location.reload();
  return true;
}

/** Whether the page was just reloaded with Bhai's conversation open — asked once; the answer is then forgotten. */
export function takeReopen(): boolean {
  try {
    const open = window.sessionStorage.getItem(REOPEN_KEY) === '1';
    if (open) window.sessionStorage.removeItem(REOPEN_KEY);
    return open;
  } catch {
    return false;
  }
}
