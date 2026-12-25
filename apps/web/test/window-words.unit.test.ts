import { describe, expect, it } from 'vitest';
import { ACCOUNT_WORDS } from '../src/content/window/account.ts';
import { ADD_WORDS } from '../src/content/window/add-destination.ts';
import { ALERT_WORDS } from '../src/content/window/alert.ts';
import { APP_WORDS } from '../src/content/window/app.ts';
import { ASKED_WORDS } from '../src/content/window/asked.ts';
import { BANK_WORDS } from '../src/content/window/bank.ts';
import { CONFIRM_WORDS } from '../src/content/window/confirm.ts';
import { DEAL_WORDS } from '../src/content/window/deal.ts';
import { DESK_WORDS } from '../src/content/window/desks.ts';
import { ENTRANCE_WORDS } from '../src/content/window/entrance.ts';
import { EXCHANGE_WORDS } from '../src/content/window/exchange.ts';
import { FRAME_WORDS } from '../src/content/window/frame.ts';
import { HOME_WORDS } from '../src/content/window/home.ts';
import { INVITE_WORDS } from '../src/content/window/invite.ts';
import { LINK_WORDS } from '../src/content/window/links.ts';
import { LOST_WORDS } from '../src/content/window/lost.ts';
import { MENU_WORDS } from '../src/content/window/menu.ts';
import { MESSAGE_NOTES } from '../src/content/window/message-titles.ts';
import { MESSAGE_WORDS } from '../src/content/window/messages.ts';
import { OPEN_WORDS } from '../src/content/window/open-account.ts';
import { ORDER_WORDS } from '../src/content/window/orders.ts';
import { PASSBOOK_WORDS } from '../src/content/window/passbook.ts';
import { SECURE_WORDS } from '../src/content/window/secure.ts';
import { SERVER_ERROR_WORDS } from '../src/content/errors.ts';
import { SHUT_WORDS } from '../src/content/window/shut.ts';
import { TALK_WORDS } from '../src/content/window/talk.ts';
import { TEAM_WORDS } from '../src/content/window/team.ts';
import { ARCHIVE_WORDS, UPI_WORDS } from '../src/content/window/upi.ts';
import { LANGS, type Lang, say } from '../src/i18n/lang.ts';
import { strip } from '../src/app/(public)/_landing/led/font.ts';

/**
 * The window's words in its three languages (DECISIONS D-47).
 *
 * The types hold every language to the same names; what they cannot hold is what is inside a line. A placeholder left out
 * of the Hindi line is a price a person never sees, a Hindi word left in the English one is a screen nobody can read, and
 * a letter Bhai's lights do not have is a dark gap on them.
 */
const DICTIONARIES = {
  HOME_WORDS, FRAME_WORDS, MENU_WORDS, EXCHANGE_WORDS, DEAL_WORDS, ORDER_WORDS, DESK_WORDS,
  PASSBOOK_WORDS, BANK_WORDS, ADD_WORDS, UPI_WORDS, ARCHIVE_WORDS, CONFIRM_WORDS,
  ENTRANCE_WORDS, ASKED_WORDS, ALERT_WORDS, LINK_WORDS, LOST_WORDS, SHUT_WORDS, SERVER_ERROR_WORDS, OPEN_WORDS, MESSAGE_WORDS, MESSAGE_NOTES, ACCOUNT_WORDS, SECURE_WORDS, APP_WORDS, TEAM_WORDS, INVITE_WORDS, TALK_WORDS,
} as unknown as Record<string, Record<Lang, unknown>>;

/** Every line of a dictionary by its path. */
function lines(value: unknown, at = ''): Map<string, string> {
  if (typeof value === 'string') return new Map([[at, value]]);
  const all = new Map<string, string>();
  if (value && typeof value === 'object') {
    for (const [key, inner] of Object.entries(value)) for (const [path, text] of lines(inner, at ? `${at}.${key}` : key)) all.set(path, text);
  }
  return all;
}

const placeholders = (text: string): string[] => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();
const DEVANAGARI = /[\u0900-\u097F]/;
const LATIN = /[A-Za-z]/;

describe.each(Object.keys(DICTIONARIES))('%s', (name) => {
  const words = DICTIONARIES[name]!;
  const byLang = Object.fromEntries(LANGS.map((lang) => [lang, lines(words[lang])])) as Record<Lang, Map<string, string>>;

  it('has the same lines in every language, and none of them empty', () => {
    for (const lang of LANGS) {
      expect([...byLang[lang].keys()], lang).toEqual([...byLang.en.keys()]);
      for (const [path, text] of byLang[lang]) expect(text.trim(), `${lang} ${path}`).not.toBe('');
    }
  });

  it('fills in the same values in every language', () => {
    for (const [path, text] of byLang.en) {
      for (const lang of LANGS) expect(placeholders(byLang[lang].get(path)!), `${lang} ${path}: ${byLang[lang].get(path)}`).toEqual(placeholders(text));
    }
  });

  it('writes each language in its own letters', () => {
    for (const lang of ['en', 'hg'] as const) for (const [path, text] of byLang[lang]) expect(text, `${lang} ${path}`).not.toMatch(DEVANAGARI);
    for (const [path, text] of byLang.hi) {
      // A line of Hindi may be all Latin only where it is a name (UPI, Android), Bhai's lights, or a value alone.
      if (DEVANAGARI.test(text) || !LATIN.test(text.replace(/\{\w+\}/g, ''))) continue;
      expect([byLang.en.get(path), byLang.hg.get(path)], `hi ${path}: ${text}`).toContain(text);
    }
  });

  it('never says the same thing twice as a leftover: Hinglish is not the English line, except for names and short labels', () => {
    for (const [path, text] of byLang.hg) {
      if (text !== byLang.en.get(path)) continue;
      expect(text.replace(/\{\w+\}/g, '').trim().split(/\s+/).length, `hg ${path}: ${text}`).toBeLessThanOrEqual(4);
    }
  });

  it('puts on Bhai’s lights only the letters they have', () => {
    // Hindi is lit in its own letters, seen through the glass's dots (`_window/Lights.tsx`); the other two in the LED face.
    for (const lang of ['en', 'hg'] as const) {
      for (const [path, text] of byLang[lang]) {
        if (!/(^|\.)led$/.test(path)) continue;
        const shown = text.replace(/\{\w+\}/g, '0');
        for (const letter of new Set(shown.replace(/\s/g, ''))) {
          expect(strip(letter).join('').includes('#'), `${lang} ${path}: "${letter}" of "${text}"`).toBe(true);
        }
      }
    }
  });
});

describe('a line’s values', () => {
  it('are filled in by name, and one nobody gave stays in sight', () => {
    expect(say('Sell {amount} USDT', { amount: '1,000' })).toBe('Sell 1,000 USDT');
    expect(say('{usdt} USDT at {rate}', { usdt: 5 })).toBe('5 USDT at {rate}');
  });
});
