import { NotificationDeliveryError } from './notifications.ts';

/**
 * Telegram, for alerts (docs/adr/0020-desks.md §2.14): one bot, which the people of a desk link their own chat to and
 * which tells them about their deals. The bot only speaks when spoken of by the system: it sends messages and answers the
 * one command that links a chat. It is never an authentication channel.
 */
export interface TelegramMessage {
  /** Telegram's id of the chat, as a decimal string (int64). */
  readonly chatId: string;
  /** Plain text: no markup is parsed, so nothing a desk or a client typed can format or link anything. */
  readonly text: string;
  /** One button under the message, opening the deal in the workspace. */
  readonly button?: { readonly text: string; readonly url: string } | undefined;
}

export interface TelegramAdapter {
  /** The bot's username, for the `t.me/<bot>?start=<code>` link a person opens to connect. */
  readonly botUsername: string;
  send(message: TelegramMessage): Promise<{ readonly messageId: string }>;
}

/**
 * Telegram's Bot API (`sendMessage`). A refusal by the person — they blocked the bot or deleted the chat (403) — or a
 * malformed request (400) is permanent; a rate limit (429), a server error or the network failing is not.
 */
export class BotApiTelegram implements TelegramAdapter {
  readonly botUsername: string;
  readonly #token: string;
  readonly #fetch: typeof fetch;
  readonly #base: string;

  constructor(opts: { token: string; botUsername: string; fetchImpl?: typeof fetch; baseUrl?: string }) {
    if (!/^\d+:[A-Za-z0-9_-]{30,}$/.test(opts.token)) throw new Error('TELEGRAM_BOT_TOKEN does not look like a bot token');
    if (!/^[A-Za-z0-9_]{5,32}$/.test(opts.botUsername)) throw new Error('TELEGRAM_BOT_USERNAME must be the bot’s username, without @');
    this.botUsername = opts.botUsername;
    this.#token = opts.token;
    this.#fetch = opts.fetchImpl ?? fetch;
    this.#base = (opts.baseUrl ?? 'https://api.telegram.org').replace(/\/+$/, '');
    if (!this.#base.startsWith('https://')) throw new Error('the Telegram API base must be https');
  }

  async send(message: TelegramMessage): Promise<{ readonly messageId: string }> {
    const body: Record<string, unknown> = { chat_id: message.chatId, text: message.text, link_preview_options: { is_disabled: true } };
    if (message.button) body.reply_markup = { inline_keyboard: [[{ text: message.button.text, url: message.button.url }]] };
    let res: Response;
    try {
      res = await this.#fetch(`${this.#base}/bot${this.#token}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
    } catch {
      throw new NotificationDeliveryError('TELEGRAM_UNREACHABLE', true);
    }
    const json = (await res.json().catch(() => null)) as { ok?: boolean; result?: { message_id?: number } } | null;
    if (res.ok && json?.ok && typeof json.result?.message_id === 'number') return { messageId: String(json.result.message_id) };
    if (res.status === 403) throw new NotificationDeliveryError('TELEGRAM_BLOCKED', false);
    if (res.status === 400) throw new NotificationDeliveryError('TELEGRAM_REJECTED_400', false);
    throw new NotificationDeliveryError(`TELEGRAM_${res.status}`, res.status === 429 || res.status >= 500);
  }
}

/**
 * The Telegram channel the environment configures: the Bot API when `TELEGRAM_BOT_TOKEN` and `TELEGRAM_BOT_USERNAME` are
 * set, otherwise none — and no channel is registered, so a deployment without a bot loses nothing else.
 */
export function telegramFromEnv(env: NodeJS.ProcessEnv = process.env, fetchImpl?: typeof fetch): TelegramAdapter | null {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  const username = env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, '');
  if (!token || !username) return null;
  return new BotApiTelegram({ token, botUsername: username, ...(fetchImpl ? { fetchImpl } : {}) });
}

/** The secret Telegram sends back with every update (`X-Telegram-Bot-Api-Secret-Token`), when the webhook is set. */
export function telegramWebhookSecret(env: NodeJS.ProcessEnv = process.env): string | null {
  const s = env.TELEGRAM_WEBHOOK_SECRET?.trim();
  return s && /^[A-Za-z0-9_-]{24,256}$/.test(s) ? s : null;
}

/**
 * Where Telegram delivers this bot's updates (ADR 0041). The bot answers only if Telegram can POST to the public host's
 * webhook; when that address redirects — the site's canonical host changed after it was registered — Telegram stops
 * delivering and retries for ever, and from inside the product nothing looks wrong. This is how the deployment sees it,
 * and points Telegram back at itself.
 */
export interface TelegramWebhookInfo {
  /** The address Telegram posts to; null when none is registered. */
  readonly url: string | null;
  /** Updates Telegram holds because it could not deliver them. */
  readonly pending: number;
  /** Telegram's own words for the last failed delivery, and when. */
  readonly lastError: string | null;
  readonly lastErrorAt: string | null;
}

export interface TelegramWebhookAdmin {
  info(): Promise<TelegramWebhookInfo>;
  /** Registers `url` with the deployment's own secret; messages only, as the webhook handles nothing else. */
  point(url: string): Promise<void>;
}

export class BotApiWebhookAdmin implements TelegramWebhookAdmin {
  readonly #token: string;
  readonly #secret: string;
  readonly #fetch: typeof fetch;
  readonly #base: string;

  constructor(opts: { token: string; secret: string; fetchImpl?: typeof fetch; baseUrl?: string }) {
    this.#token = opts.token;
    this.#secret = opts.secret;
    this.#fetch = opts.fetchImpl ?? fetch;
    this.#base = (opts.baseUrl ?? 'https://api.telegram.org').replace(/\/+$/, '');
    if (!this.#base.startsWith('https://')) throw new Error('the Telegram API base must be https');
  }

  async #call(method: string, body: Record<string, unknown>, timeoutMs: number): Promise<Record<string, unknown>> {
    const res = await this.#fetch(`${this.#base}/bot${this.#token}/${method}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs),
    });
    const json = (await res.json().catch(() => null)) as { ok?: boolean; result?: unknown; description?: string } | null;
    // Telegram's description never contains the token; the request's own URL does, so nothing of it is repeated.
    if (!res.ok || !json?.ok) throw new Error(`Telegram refused ${method}: ${res.status}${json?.description ? ` ${String(json.description).slice(0, 160)}` : ''}`);
    return typeof json.result === 'object' && json.result !== null ? (json.result as Record<string, unknown>) : {};
  }

  async info(): Promise<TelegramWebhookInfo> {
    const r = await this.#call('getWebhookInfo', {}, 3_000);
    const at = typeof r.last_error_date === 'number' ? new Date(r.last_error_date * 1000).toISOString() : null;
    return {
      url: typeof r.url === 'string' && r.url.length > 0 ? r.url : null,
      pending: typeof r.pending_update_count === 'number' ? r.pending_update_count : 0,
      lastError: typeof r.last_error_message === 'string' ? r.last_error_message.slice(0, 200) : null,
      lastErrorAt: at,
    };
  }

  async point(url: string): Promise<void> {
    if (!/^https:\/\/[a-z0-9.-]+(:\d+)?\/api\/telegram\/webhook$/.test(url)) throw new Error('the webhook is this deployment’s own /api/telegram/webhook, over https');
    await this.#call('setWebhook', { url, secret_token: this.#secret, allowed_updates: ['message'] }, 8_000);
  }
}

/** The webhook's administration, when the deployment has both the bot's token and the webhook's secret. */
export function telegramWebhookAdminFromEnv(env: NodeJS.ProcessEnv = process.env, fetchImpl?: typeof fetch): TelegramWebhookAdmin | null {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  const secret = telegramWebhookSecret(env);
  if (!token || !secret) return null;
  return new BotApiWebhookAdmin({ token, secret, ...(fetchImpl ? { fetchImpl } : {}) });
}

