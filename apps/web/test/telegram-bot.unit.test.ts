import { describe, expect, it } from 'vitest';
import { BOT_COMMANDS, BOT_PROFILE, asksToPlay, nextMorningIst } from '../src/server/telegram-bot.ts';

describe('how the bot presents itself (ADR 0042)', () => {
  it('fits what Telegram takes: name, words before Start, profile line, a menu of lowercase commands', () => {
    expect(BOT_PROFILE.name.length).toBeLessThanOrEqual(64);
    expect(BOT_PROFILE.description.length).toBeLessThanOrEqual(512);
    expect(BOT_PROFILE.shortDescription.length).toBeLessThanOrEqual(120);
    expect(BOT_PROFILE.commands).toBe(BOT_COMMANDS);
    expect(BOT_COMMANDS.map((c) => c.command)).toEqual(['rate', 'play', 'status', 'help', 'human', 'quiet', 'stop']);
    for (const c of BOT_COMMANDS) {
      expect(c.command).toMatch(/^[a-z0-9_]{1,32}$/);
      expect(c.description.length).toBeGreaterThan(0);
      expect(c.description.length).toBeLessThanOrEqual(256);
    }
  });
});

describe('asking for the game in words (ADR 0051)', () => {
  it('hears the word the site tells people to send, and leaves every other sentence to Bhai', () => {
    for (const text of ['play', 'Play', 'PLAY!', 'cricket', 'khelo', 'SuperCricket', 'super cricket', 'game']) expect(asksToPlay(text), text).toBe(true);
    for (const text of ['how do I play?', 'play store link', 'what is the rate', 'I want to sell', '']) expect(asksToPlay(text), text).toBe(false);
  });
});

describe('"Not today"', () => {
  it('lasts until 09:00 in India, at least three hours away', () => {
    // 20:00 IST: tomorrow morning.
    expect(nextMorningIst(new Date('2026-12-02T14:30:00Z')).toISOString()).toBe('2026-12-03T03:30:00.000Z');
    // 02:00 IST, after midnight: this morning, still seven hours away.
    expect(nextMorningIst(new Date('2026-12-02T20:30:00Z')).toISOString()).toBe('2026-12-03T03:30:00.000Z');
    // 05:59 IST: three hours and a minute — this morning.
    expect(nextMorningIst(new Date('2026-12-03T00:29:00Z')).toISOString()).toBe('2026-12-03T03:30:00.000Z');
    // 07:00 IST, the day begun: not today — tomorrow morning.
    expect(nextMorningIst(new Date('2026-12-03T01:30:00Z')).toISOString()).toBe('2026-12-04T03:30:00.000Z');
    // 09:00 IST on the dot: tomorrow.
    expect(nextMorningIst(new Date('2026-12-03T03:30:00Z')).toISOString()).toBe('2026-12-04T03:30:00.000Z');
  });
});
