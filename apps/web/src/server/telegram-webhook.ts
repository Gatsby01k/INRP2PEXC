import 'server-only';
import { type TelegramWebhookInfo, telegramWebhookAdminFromEnv } from '@inrp2p/adapters';
import { getRuntime } from './runtime.ts';
import { BOT_COMMANDS, BOT_PROFILE } from './telegram-bot.ts';

/**
 * Whether Telegram can reach the bot (ADR 0041), and whether it is set up as this release expects (ADR 0042). The bot's
 * webhook lives on the public host; Telegram posts to the address it was once given and follows no redirect, so when the
 * site's canonical host changes the bot goes deaf while everything in the product looks well. Its buttons need presses
 * delivered too, its game `@bot` typed in a chat (ADR 0051), and its menu is the one `BOT_PROFILE` names. The desk reads this, and sets the bot up with one press.
 */
export type TelegramWebhookState =
  | { readonly kind: 'NONE' }
  | { readonly kind: 'UNKNOWN'; readonly expected: string; readonly detail: string }
  | ({ readonly kind: 'OK' | 'ELSEWHERE' | 'OUTDATED'; readonly expected: string; readonly menuSet: boolean } & TelegramWebhookInfo);

/** The one address the bot's updates belong at: this deployment's public host. */
export function telegramWebhookUrl(): string {
  return `https://${getRuntime().hosts.publicHost}/api/telegram/webhook`;
}

const sameMenu = (a: readonly { command: string; description: string }[], b: readonly { command: string; description: string }[]): boolean =>
  a.length === b.length && a.every((c, i) => c.command === b[i]!.command && c.description === b[i]!.description);

export async function telegramWebhookState(): Promise<TelegramWebhookState> {
  const admin = telegramWebhookAdminFromEnv();
  if (!admin) return { kind: 'NONE' };
  const expected = telegramWebhookUrl();
  try {
    const [info, menu] = await Promise.all([admin.info(), admin.commands().catch(() => null)]);
    const menuSet = menu !== null && sameMenu(menu, BOT_COMMANDS);
    const kind = info.url !== expected ? 'ELSEWHERE' : !info.pressesReach || !info.inlineReaches || !menuSet ? 'OUTDATED' : 'OK';
    return { kind, expected, menuSet, ...info };
  } catch (e) {
    return { kind: 'UNKNOWN', expected, detail: (e instanceof Error ? e.message : String(e)).slice(0, 200) };
  }
}

export { BOT_PROFILE };
