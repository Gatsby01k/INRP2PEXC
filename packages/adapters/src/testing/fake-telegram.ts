import { NotificationDeliveryError } from '../notifications.ts';
import type { TelegramAdapter, TelegramEdit, TelegramGame, TelegramGameScore, TelegramMessage } from '../telegram.ts';

/**
 * Captures what the bot would send. `failNext` makes the next send fail: an outage, the person having blocked the bot, a
 * refusal — or an answer lost on its way back: the message arrives, and the sender never learns that it did.
 */
export class FakeTelegram implements TelegramAdapter {
  readonly botUsername = 'inrp2p_test_bot';
  readonly sent: TelegramMessage[] = [];
  readonly edits: TelegramEdit[] = [];
  readonly answers: { readonly pressId: string; readonly text: string | undefined; readonly url?: string | undefined }[] = [];
  failNext: false | 'OUTAGE' | 'BLOCKED' | 'REJECTED' | 'LOST' = false;

  async send(message: TelegramMessage): Promise<{ readonly messageId: string }> {
    const fail = this.failNext;
    this.failNext = false;
    if (fail === 'OUTAGE') throw new NotificationDeliveryError('TELEGRAM_503', true);
    if (fail === 'BLOCKED') throw new NotificationDeliveryError('TELEGRAM_BLOCKED', false);
    if (fail === 'REJECTED') throw new NotificationDeliveryError('TELEGRAM_REJECTED_400', false);
    this.sent.push(message);
    if (fail === 'LOST') throw new NotificationDeliveryError('TELEGRAM_UNREACHABLE', true);
    return { messageId: String(this.sent.length) };
  }

  async edit(edit: TelegramEdit): Promise<void> {
    this.edits.push(edit);
  }

  readonly typed: string[] = [];

  async typing(chatId: string): Promise<void> {
    this.typed.push(chatId);
  }

  async answerPress(pressId: string, text?: string, url?: string): Promise<void> {
    this.answers.push({ pressId, text, ...(url ? { url } : {}) });
  }

  /** The bot's game (ADR 0051). `gameRegistered = false` is a bot whose game BotFather does not have yet. */
  readonly games: TelegramGame[] = [];
  readonly offered: { readonly queryId: string; readonly shortName: string }[] = [];
  readonly scores: TelegramGameScore[] = [];
  gameRegistered = true;

  async sendGame(game: TelegramGame): Promise<{ readonly messageId: string }> {
    if (!this.gameRegistered) throw new NotificationDeliveryError('TELEGRAM_REJECTED_400', false);
    this.games.push(game);
    return { messageId: String(9_000 + this.games.length) };
  }

  async answerInlineGame(queryId: string, shortName: string): Promise<void> {
    this.offered.push({ queryId, shortName });
  }

  async setGameScore(score: TelegramGameScore): Promise<void> {
    this.scores.push(score);
  }

  to(chatId: string): TelegramMessage[] {
    return this.sent.filter((m) => m.chatId === chatId);
  }
}
