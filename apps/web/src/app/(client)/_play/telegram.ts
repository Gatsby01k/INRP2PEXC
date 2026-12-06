/**
 * SuperCricket opened from Telegram (ADR 0051). The bot's Play button opens the game's public page with a pass in the
 * address's fragment (`#tg=…`) — which a browser never sends to a server — signed by our server for that Telegram person
 * and the message the game was sent in. The page keeps it for this tab and cleans the address; an innings posted from the
 * tab carries it, and the server, having counted the runs itself, puts them on that chat's own table in Telegram.
 *
 * Browser code with nothing else in it, as `kept.ts` is: the game, the page and the tests read it alike.
 */

const PASS = 'inrp2p.play.telegram';
const MARK = 'tg';
/** A pass is two base64url parts and a dot; anything else in the fragment is not one. */
export const PASS_SHAPE = /^[A-Za-z0-9_-]{16,600}\.[A-Za-z0-9_-]{20,64}$/;

/** The pass in an address's fragment, if it carries one. */
export function passOfHash(hash: string): string | null {
  const value = new URLSearchParams(hash.replace(/^#/, '')).get(MARK);
  return value && PASS_SHAPE.test(value) ? value : null;
}

/**
 * Called once as a public game page opens: a pass in the address is kept for this tab and taken off the address.
 * True when the page was opened from Telegram's Play button just now — the game opens at once, as the button promised.
 */
export function takeTelegramPass(): boolean {
  try {
    const pass = passOfHash(window.location.hash);
    if (!pass) return false;
    window.sessionStorage.setItem(PASS, pass);
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`);
    return true;
  } catch {
    return false;
  }
}

/** The pass this tab was opened with, for an innings posted from it; null in any other tab. */
export function telegramPass(): string | null {
  try {
    const pass = window.sessionStorage.getItem(PASS);
    return pass && PASS_SHAPE.test(pass) ? pass : null;
  } catch {
    return null;
  }
}
