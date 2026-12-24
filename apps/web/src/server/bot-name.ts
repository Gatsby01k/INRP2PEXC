import 'server-only';
import { telegramFromEnv } from '@inrp2p/adapters';

/** The bot's name in Telegram, or null: a deployment without the bot, or one whose settings the adapter refuses, has none to give. */
export function botName(): string | null {
  try {
    return telegramFromEnv()?.botUsername ?? null;
  } catch {
    return null;
  }
}
