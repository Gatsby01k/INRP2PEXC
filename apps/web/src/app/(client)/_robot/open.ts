/**
 * The one way a page asks the masthead's robot to open its conversation (`RobotPresence`): an event on the window, so a
 * stage's "Ask" — or a deal's "Help" — needs no context or store, and a page without the masthead simply has nobody
 * listening.
 */
export const ROBOT_OPEN_EVENT = 'inrp2p:robot-open';

export function openRobot(): void {
  window.dispatchEvent(new CustomEvent(ROBOT_OPEN_EVENT, { detail: { ask: true } }));
}

/** The deal a person is looking at, as the conversation names it to the server (which checks it is theirs). */
export interface RobotFocus {
  readonly kind: 'trade' | 'order';
  readonly ref: string;
}

/**
 * What the page a person is on is about, read from its address: a client's trade, or a trader's order. Bhai then speaks
 * of that deal — never of another one — and anywhere else, of whatever matters most for the person.
 */
export function focusOfPath(pathname: string | null): RobotFocus | null {
  if (!pathname) return null;
  const order = /^\/traders\/orders\/([^/]+)/.exec(pathname);
  if (order) return { kind: 'order', ref: decodeURIComponent(order[1]!) };
  const trade = /^\/trades\/([^/]+)/.exec(pathname);
  return trade ? { kind: 'trade', ref: decodeURIComponent(trade[1]!) } : null;
}
