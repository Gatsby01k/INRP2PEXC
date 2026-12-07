import { createHmac, timingSafeEqual } from 'node:crypto';
import type { TelegramAdapter } from '@inrp2p/adapters';

/**
 * SuperCricket as the bot's game in Telegram (ADR 0051).
 *
 * Telegram's own game platform: the game is registered once with BotFather under a short name; the bot sends it as a
 * message with a Play button, in its own chat (`/play`) or — through `@bot` typed anywhere — in any chat or group; and
 * under that message Telegram keeps the chat's own table. A press of Play asks the bot where the game is, and the bot
 * answers with the game's public page and a pass in the address's fragment.
 *
 * The pass says which Telegram person pressed Play under which message, signed here so nobody can write one. It never
 * identifies an INRP2P account, opens no session and is good for nothing but one thing: an innings posted with it has
 * its runs — counted on the server from the swings, as every innings is — put on that message's table. No prize is paid
 * from a Telegram table; prize days are the game's own table and its own rules (ADR 0050).
 */

/** The game's short name, exactly as BotFather is given it (`/newgame`). */
export const GAME_SHORT_NAME = 'supercricket';

/** How long a pass is good for: a page left open plays the day's balls, and a new press of Play gets a new one. */
export const PASS_SECONDS = 12 * 3_600;

export interface GamePass {
  /** Telegram's id of the person who pressed Play. */
  readonly userId: number;
  /** The game message the bot sent to a chat… */
  readonly chatId?: number | undefined;
  readonly messageId?: number | undefined;
  /** …or the one sent through the bot into some chat (`@bot`), which only Telegram can place. */
  readonly inlineMessageId?: string | undefined;
  /** Unix seconds. */
  readonly expires: number;
}

const b64url = (bytes: Buffer): string => bytes.toString('base64url');
/** Keyed by the webhook's secret, under a name of its own: a pass is not a webhook secret and cannot be used as one. */
const mac = (secret: string, body: string): Buffer => createHmac('sha256', secret).update(`inrp2p.telegram-game-pass.v1:${body}`, 'utf8').digest();

const isId = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);

export function signGamePass(secret: string, pass: GamePass): string {
  const body = b64url(Buffer.from(JSON.stringify({
    u: pass.userId,
    ...(pass.inlineMessageId ? { i: pass.inlineMessageId } : { c: pass.chatId, m: pass.messageId }),
    e: pass.expires,
  }), 'utf8'));
  return `${body}.${b64url(mac(secret, body))}`;
}

/** What a pass says, if it is ours, whole and not yet over; null for anything else. */
export function readGamePass(secret: string, token: unknown, nowSeconds: number): GamePass | null {
  if (typeof token !== 'string' || token.length > 700) return null;
  const [body, sig, more] = token.split('.');
  if (!body || !sig || more !== undefined) return null;
  const given = Buffer.from(sig, 'base64url');
  const expected = mac(secret, body);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { u?: unknown; c?: unknown; m?: unknown; i?: unknown; e?: unknown };
  if (!isId(r.u) || !isId(r.e) || r.e < nowSeconds) return null;
  if (typeof r.i === 'string' && /^[A-Za-z0-9_-]{1,200}$/.test(r.i)) return { userId: r.u, inlineMessageId: r.i, expires: r.e };
  if (isId(r.c) && isId(r.m)) return { userId: r.u, chatId: r.c, messageId: r.m, expires: r.e };
  return null;
}

/** The address Telegram opens as the game: the game's public page, the pass in its fragment — which no server is sent. */
export const gameUrl = (siteBase: string, pass: string): string => `${siteBase}/supercricket#tg=${pass}`;

/**
 * Puts an innings' runs on the Telegram table its pass names. Quietly: the innings is already on the game's own table,
 * and a Telegram table that could not be written is never a reason to tell a batter anything went wrong.
 */
export async function reportGameScore(deps: { readonly bot: TelegramAdapter; readonly secret: string }, token: unknown, runs: number, now: Date = new Date()): Promise<boolean> {
  const pass = readGamePass(deps.secret, token, Math.floor(now.getTime() / 1000));
  if (!pass || !deps.bot.setGameScore || !Number.isSafeInteger(runs) || runs < 1) return false;
  await deps.bot.setGameScore({
    userId: String(pass.userId),
    score: runs,
    ...(pass.inlineMessageId ? { inlineMessageId: pass.inlineMessageId } : { chatId: String(pass.chatId), messageId: String(pass.messageId) }),
  });
  return true;
}
