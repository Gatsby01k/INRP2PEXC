import 'server-only';
import { type TelegramWebhookInfo, telegramWebhookAdminFromEnv } from '@inrp2p/adapters';
import { getRuntime } from './runtime.ts';

/**
 * Whether Telegram can reach the bot (ADR 0041). The bot's webhook lives on the public host; Telegram posts to the
 * address it was once given and follows no redirect, so when the site's canonical host changes the bot goes deaf while
 * everything in the product looks well. The desk reads this, and can point Telegram back at this deployment.
 */
export type TelegramWebhookState =
  | { readonly kind: 'NONE' }
  | { readonly kind: 'UNKNOWN'; readonly expected: string; readonly detail: string }
  | ({ readonly kind: 'OK' | 'ELSEWHERE'; readonly expected: string } & TelegramWebhookInfo);

/** The one address the bot's updates belong at: this deployment's public host. */
export function telegramWebhookUrl(): string {
  return `https://${getRuntime().hosts.publicHost}/api/telegram/webhook`;
}

export async function telegramWebhookState(): Promise<TelegramWebhookState> {
  const admin = telegramWebhookAdminFromEnv();
  if (!admin) return { kind: 'NONE' };
  const expected = telegramWebhookUrl();
  try {
    const info = await admin.info();
    return { kind: info.url === expected ? 'OK' : 'ELSEWHERE', expected, ...info };
  } catch (e) {
    return { kind: 'UNKNOWN', expected, detail: (e instanceof Error ? e.message : String(e)).slice(0, 200) };
  }
}
