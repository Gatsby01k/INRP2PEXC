/**
 * Bhai says hello once to each browser, on its first Exchange. That he has is kept in a cookie of the client host rather
 * than in the browser's storage, so the server knows it as well and draws the Exchange with what he says already in
 * place: on a phone his words stand above the request sheet, and words arriving after the page had drawn pushed the
 * sheet down under the thumb.
 */
export const GREETED_COOKIE = 'inrp2p_greeted';

/** A year: the hello is a first visit's, never a returning client's. (A browser may keep it for less; it then says hello again, which is harmless.) */
const MAX_AGE_SECONDS = 365 * 86_400;

/** Remembers in this browser that the hello was said. The cookie carries that fact and nothing else. */
export function rememberGreeted(): void {
  const secure = window.location.protocol === 'https:' ? '; secure' : '';
  document.cookie = `${GREETED_COOKIE}=1; path=/; max-age=${MAX_AGE_SECONDS}; samesite=lax${secure}`;
}
