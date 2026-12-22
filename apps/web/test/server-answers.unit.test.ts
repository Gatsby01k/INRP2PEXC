import { afterEach, describe, expect, it, vi } from 'vitest';
import { type PersonDoor, type Scene, doorOf } from '@inrp2p/robot';
import { doorWords } from '../src/app/(client)/robot/door.ts';
import { disconnectTelegram, startTelegramLink, telegramLinkProblem } from '../src/app/(client)/_workspace/telegram-link.ts';
import { strip } from '../src/app/(public)/_landing/led/font.ts';
import { LINK_WORDS } from '../src/content/window/links.ts';
import { SECURE_WORDS } from '../src/content/window/secure.ts';
import { TALK_WORDS } from '../src/content/window/talk.ts';
import { LANGS } from '../src/i18n/lang.ts';

/**
 * The sentences the server writes in English and a page says in the person's language (DECISIONS D-47). They are found by
 * the English line itself, so a line reworded on one side alone would come out in English on a Hindi page.
 */
const DEVANAGARI = /[\u0900-\u097F]/;

describe('what went wrong with Telegram', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('has its line in every language, whatever Telegram or INRP2P answers', async () => {
    const said = [null, 'access_denied', 'account_already_linked_to_different_user'].map(telegramLinkProblem);
    for (const status of [429, 500]) {
      vi.stubGlobal('fetch', async () => new Response('{}', { status }));
      for (const step of [await startTelegramLink('/account'), await disconnectTelegram('a')]) {
        expect(step.kind).toBe('FAILED');
        if (step.kind === 'FAILED') said.push(step.message);
      }
    }
    expect(new Set(said).size).toBe(6);
    for (const lang of LANGS) for (const line of said) expect(SECURE_WORDS[lang].telegram.problems, `${lang}: ${line}`).toHaveProperty([line]);
    for (const line of said) expect(SECURE_WORDS.hi.telegram.problems[line]).toMatch(DEVANAGARI);
  });
});

describe('the door to a person at INRP2P', () => {
  const deal = { ref: 'IX-260919-0002', as: 'CLIENT', chatOpen: true };
  const reaches = [null, { telegramLinked: true }, { push: true }, { email: 'a@b.c' }, {}];
  const doors: PersonDoor[] = [
    ...(['NONE', 'CALLED', 'JOINED'] as const).map((support) => ({ deal: { ...deal, support } })),
    ...reaches.map((facts) => ({ deal: null, question: null, facts })),
    ...reaches.map((facts) => ({ deal: null, question: { status: 'OPEN', ref: 'Q-260919-0001' }, facts })),
  ].map((scene) => doorOf({ channel: 'APP', ...scene } as unknown as Scene));

  it('is said in English exactly as the server says it', () => {
    for (const door of doors) expect(doorWords(door, TALK_WORDS.en)).toEqual([door.title, door.detail]);
  });

  it('is said in Hindi and Hinglish with the same reference and nothing left unfilled', () => {
    for (const door of doors) {
      for (const lang of ['hi', 'hg'] as const) {
        const [title, detail] = doorWords(door, TALK_WORDS[lang]);
        expect([title, detail]).not.toContain(door.detail);
        expect(`${title} ${detail}`).not.toMatch(/\{\w+\}/);
        if (door.kind === 'DESK' && door.ref) expect(title).toContain(door.ref);
        if (lang === 'hi') expect(title).toMatch(DEVANAGARI);
      }
    }
  });

  it('keeps the server’s words for a state it does not know', () => {
    const door = { ...doors[0]!, state: 'LATER', title: 'A person comes later', detail: 'In an hour.' } as unknown as PersonDoor;
    expect(doorWords(door, TALK_WORDS.hi)).toEqual(['A person comes later', 'In an hour.']);
  });
});

describe('Bhai’s lights on a page opened by a link', () => {
  it('have only the letters the lights have', () => {
    for (const lang of ['en', 'hg'] as const) {
      const { quote, quiet, invite } = LINK_WORDS[lang];
      for (const [led] of [...Object.values(quote.says), quiet.says, invite.says]) {
        for (const letter of new Set(led.replace(/\s/g, ''))) expect(strip(letter).join('').includes('#'), `${lang}: "${letter}" of "${led}"`).toBe(true);
      }
    }
  });
});
