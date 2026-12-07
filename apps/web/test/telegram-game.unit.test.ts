import { describe, expect, it } from 'vitest';
import { FakeTelegram } from '@inrp2p/adapters/testing';
import { PASS_SHAPE } from '../src/app/(client)/_play/telegram.ts';
import { GAME_SHORT_NAME, gameUrl, readGamePass, reportGameScore, signGamePass } from '../src/server/telegram-game.ts';

/**
 * The pass the bot's Play button opens the game with (ADR 0051): which Telegram person, under which game message,
 * until when — signed, so nobody can write one, and good for nothing but putting an innings' runs on that table.
 */
const SECRET = 'local-webhook-secret-0123456789abcdef'; // secret-scan:allow — a fixture, not a secret
const NOW = 1_797_000_000;

describe('the game’s pass', () => {
  it('says who pressed Play under which message, and reads back only whole, ours and in time', () => {
    const chat = signGamePass(SECRET, { userId: 4242, chatId: -1_001_234_567_890, messageId: 77, expires: NOW + 60 });
    expect(readGamePass(SECRET, chat, NOW)).toEqual({ userId: 4242, chatId: -1_001_234_567_890, messageId: 77, expires: NOW + 60 });
    const inline = signGamePass(SECRET, { userId: 4242, inlineMessageId: 'AgAAAOk-AAB_x', expires: NOW + 60 });
    expect(readGamePass(SECRET, inline, NOW)).toEqual({ userId: 4242, inlineMessageId: 'AgAAAOk-AAB_x', expires: NOW + 60 });
    // As the browser keeps it: a pass has the shape the page looks for in the address.
    expect(PASS_SHAPE.test(chat)).toBe(true);
    expect(PASS_SHAPE.test(inline)).toBe(true);

    // Over, signed with another secret, changed by a letter, cut, or not a pass at all.
    expect(readGamePass(SECRET, chat, NOW + 61)).toBeNull();
    expect(readGamePass(`${SECRET}x`, chat, NOW)).toBeNull();
    const [body, sig] = chat.split('.') as [string, string];
    const other = signGamePass(SECRET, { userId: 1, chatId: 1, messageId: 1, expires: NOW + 60 }).split('.')[0]!;
    expect(readGamePass(SECRET, `${other}.${sig}`, NOW)).toBeNull();
    expect(readGamePass(SECRET, `${body}.${sig.slice(0, -2)}`, NOW)).toBeNull();
    expect(readGamePass(SECRET, `${body}.${sig}.${sig}`, NOW)).toBeNull();
    for (const junk of ['', 'x', '.', 'a.b', null, undefined, 42, { u: 1 }, 'x'.repeat(701)]) expect(readGamePass(SECRET, junk, NOW)).toBeNull();
  });

  it('is not the webhook’s secret and cannot be used as one: it is keyed under a name of its own', () => {
    const pass = signGamePass(SECRET, { userId: 4242, chatId: 1, messageId: 2, expires: NOW + 60 });
    expect(pass).not.toContain(SECRET);
    expect(pass.split('.')[1]).toHaveLength(43);
  });

  it('rides in the address’s fragment of the game’s public page, which no server is sent', () => {
    const url = new URL(gameUrl('https://inrp2p.test', 'abc.def'));
    expect(`${url.origin}${url.pathname}`).toBe('https://inrp2p.test/supercricket');
    expect(url.search).toBe('');
    expect(url.hash).toBe('#tg=abc.def');
    expect(GAME_SHORT_NAME).toBe('supercricket');
  });
});

describe('an innings’ runs on a Telegram table', () => {
  it('go under the message the pass names, for the person it names — and nowhere without a pass that reads', async () => {
    const bot = new FakeTelegram();
    const at = new Date(NOW * 1000);
    const chat = signGamePass(SECRET, { userId: 4242, chatId: -1001, messageId: 77, expires: NOW + 60 });
    const inline = signGamePass(SECRET, { userId: 4343, inlineMessageId: 'AgAAAOk', expires: NOW + 60 });
    expect(await reportGameScore({ bot, secret: SECRET }, chat, 96, at)).toBe(true);
    expect(await reportGameScore({ bot, secret: SECRET }, inline, 12, at)).toBe(true);
    expect(bot.scores).toEqual([
      { userId: '4242', score: 96, chatId: '-1001', messageId: '77' },
      { userId: '4343', score: 12, inlineMessageId: 'AgAAAOk' },
    ]);
    // A pass that is over, somebody's invention, or an innings of no runs: nothing is told to Telegram.
    expect(await reportGameScore({ bot, secret: SECRET }, chat, 96, new Date((NOW + 3600) * 1000))).toBe(false);
    expect(await reportGameScore({ bot, secret: SECRET }, 'made.up', 96, at)).toBe(false);
    expect(await reportGameScore({ bot, secret: SECRET }, chat, 0, at)).toBe(false);
    expect(await reportGameScore({ bot, secret: SECRET }, chat, 9.5, at)).toBe(false);
    expect(bot.scores).toHaveLength(2);
  });
});
