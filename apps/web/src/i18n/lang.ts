/**
 * The three ways the window speaks (DECISIONS D-47): English, Hindi, and Hinglish — Hindi in the Latin letters India
 * types it in. Pure, because the proxy, the server and the browser all read the choice the same way.
 *
 * What is translated is what the window itself says: its slips, its keys, its questions. The server's own messages, the
 * assistant and the pages beyond the window are English for now, and a page never marks English words as Hindi.
 */
export const LANGS = ['en', 'hi', 'hg'] as const;
export type Lang = (typeof LANGS)[number];

/** The choice, kept a year on each host. It names a language, not a person. */
export const LANG_COOKIE = 'inrp2p_lang';
export const LANG_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;
/** A link carries the choice from the site to the app: `/exchange?direction=sell&lang=hi`. */
export const LANG_PARAM = 'lang';
/** The proxy's word to the page for the request that carried the link, before its cookie comes back. */
export const LANG_HEADER = 'x-inrp2p-lang';

export const isLang = (value: unknown): value is Lang => typeof value === 'string' && (LANGS as readonly string[]).includes(value);

/** What each is called in markup (`lang`), so a screen reader reads it in its own voice. */
export const HTML_LANG: Record<Lang, string> = { en: 'en', hi: 'hi', hg: 'hi-Latn' };

/** What each key says: its own name, in its own letters. */
export const LANG_LABEL: Record<Lang, { readonly short: string; readonly name: string }> = {
  en: { short: 'EN', name: 'English' },
  hi: { short: 'हिंदी', name: 'हिंदी' },
  hg: { short: 'Hinglish', name: 'Hinglish' },
};

/** `{name}` in a line filled in. A value nobody gave stays visible as its name, so a missing one is seen in a test. */
export function say(line: string, values: Readonly<Record<string, string | number>> = {}): string {
  return line.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole));
}
