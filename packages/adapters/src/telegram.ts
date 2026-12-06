import { NotificationDeliveryError } from './notifications.ts';

/**
 * Telegram, for alerts (docs/adr/0020-desks.md §2.14): one bot, which the people of a desk link their own chat to and
 * which tells them about their deals. The bot only speaks when spoken of by the system: it sends messages, answers its
 * commands and the buttons under its own messages. It is never an authentication channel, and nothing pressed in it moves
 * money (ADR 0041, D-33).
 */
/**
 * A button under a message: a link into the product, or a press the bot answers itself (`data`, Telegram's
 * `callback_data`: at most 64 bytes, never anything a person typed).
 */
export type TelegramButton = { readonly text: string; readonly url: string } | { readonly text: string; readonly data: string };

export interface TelegramMessage {
  /** Telegram's id of the chat, as a decimal string (int64). */
  readonly chatId: string;
  /**
   * The words. Plain text, unless `html`: then Telegram's HTML subset, composed by the product with every outside value
   * escaped (`@inrp2p/notifications` `renderCard`) — nothing a desk or a client typed can format or link anything.
   */
  readonly text: string;
  readonly html?: boolean | undefined;
  /** Rows of buttons under the message. */
  readonly buttons?: readonly (readonly TelegramButton[])[] | undefined;
  /** One link under the message: the shape older callers send; `buttons` wins when both are given. */
  readonly button?: { readonly text: string; readonly url: string } | undefined;
}

/** A message the bot already sent, changed in place: its words and buttons (a refreshed rate), or its buttons alone. */
export interface TelegramEdit {
  readonly chatId: string;
  readonly messageId: string;
  /** Absent: only the buttons change. */
  readonly text?: string | undefined;
  readonly html?: boolean | undefined;
  readonly buttons?: readonly (readonly TelegramButton[])[] | undefined;
}

/**
 * The bot's game (ADR 0051), as Telegram has it: registered with BotFather under a short name, sent as a message with its
 * own Play button and — under it, once somebody has played — the table of the chat it was sent in.
 */
export interface TelegramGame {
  readonly chatId: string;
  /** The game's short name, as BotFather has it. */
  readonly shortName: string;
  /** The Play button's words. Telegram requires it to be the first button under a game. */
  readonly play: string;
  /** A second button that offers the game to another chat (`switch_inline_query`); left off where the bot has no inline mode. */
  readonly share?: string | undefined;
}

/** Whose score, and under which game message: one the bot sent to a chat, or one sent through the bot into any chat. */
export interface TelegramGameScore {
  /** Telegram's id of the person, as a decimal string. */
  readonly userId: string;
  readonly score: number;
  readonly chatId?: string | undefined;
  readonly messageId?: string | undefined;
  readonly inlineMessageId?: string | undefined;
}

export interface TelegramAdapter {
  /** The bot's username, for the `t.me/<bot>?start=<code>` link a person opens to connect. */
  readonly botUsername: string;
  send(message: TelegramMessage): Promise<{ readonly messageId: string }>;
  /** Changes one of the bot's own messages. Telegram's "nothing changed" is not a failure. */
  edit?(edit: TelegramEdit): Promise<void>;
  /**
   * Answers a press of one of the bot's buttons: the spinner stops, and `text`, when given, shows briefly. `url` is for a
   * game's Play button alone: the address Telegram opens as the game — it opens no other address from a press.
   */
  answerPress?(pressId: string, text?: string, url?: string): Promise<void>;
  /** "typing…" in the chat while an answer is being thought of; nothing is lost if it fails. */
  typing?(chatId: string): Promise<void>;
  /** Sends the bot's game into a chat. Refused (400) while BotFather has no game of that name. */
  sendGame?(game: TelegramGame): Promise<{ readonly messageId: string }>;
  /** Answers `@bot` typed in any chat with the bot's game, ready to be sent into that chat. */
  answerInlineGame?(queryId: string, shortName: string): Promise<void>;
  /** Puts a score on a game message's table. Telegram keeps a person's best: a lower one changes nothing, and is not a failure. */
  setGameScore?(score: TelegramGameScore): Promise<void>;
}

/** Telegram's `reply_markup` for rows of buttons; none for none. */
export function inlineKeyboard(rows: readonly (readonly TelegramButton[])[] | undefined): { inline_keyboard: Record<string, string>[][] } | undefined {
  const kept = (rows ?? []).map((row) => row.map((b) => ('url' in b ? { text: b.text, url: b.url } : { text: b.text, callback_data: b.data }))).filter((row) => row.length > 0);
  return kept.length > 0 ? { inline_keyboard: kept } : undefined;
}

/**
 * The plain words of a message composed in Telegram's HTML: its tags dropped, its entities read back. What the bot sends
 * instead when Telegram refuses the markup — the person still gets the alert, only without bold.
 */
export function plainOfHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

function rowsOf(message: TelegramMessage): readonly (readonly TelegramButton[])[] | undefined {
  if (message.buttons && message.buttons.length > 0) return message.buttons;
  return message.button ? [[message.button]] : undefined;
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

  async #post(method: string, body: Record<string, unknown>): Promise<{ status: number; ok: boolean; result: unknown; description: string }> {
    let res: Response;
    try {
      res = await this.#fetch(`${this.#base}/bot${this.#token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
    } catch {
      throw new NotificationDeliveryError('TELEGRAM_UNREACHABLE', true);
    }
    const json = (await res.json().catch(() => null)) as { ok?: boolean; result?: unknown; description?: string } | null;
    return { status: res.status, ok: res.ok && json?.ok === true, result: json?.result, description: typeof json?.description === 'string' ? json.description : '' };
  }

  #refuse(status: number): never {
    if (status === 403) throw new NotificationDeliveryError('TELEGRAM_BLOCKED', false);
    if (status === 400) throw new NotificationDeliveryError('TELEGRAM_REJECTED_400', false);
    throw new NotificationDeliveryError(`TELEGRAM_${status}`, status === 429 || status >= 500);
  }

  async send(message: TelegramMessage): Promise<{ readonly messageId: string }> {
    const markup = inlineKeyboard(rowsOf(message));
    const body: Record<string, unknown> = { chat_id: message.chatId, text: message.text, link_preview_options: { is_disabled: true }, ...(markup ? { reply_markup: markup } : {}) };
    let out = await this.#post('sendMessage', message.html ? { ...body, parse_mode: 'HTML' } : body);
    // Markup Telegram cannot read is never a reason to lose an alert: the same words go again, plain.
    if (!out.ok && out.status === 400 && message.html && /parse entities|can't find end|unsupported start tag/i.test(out.description)) {
      out = await this.#post('sendMessage', { ...body, text: plainOfHtml(message.text) });
    }
    const id = (out.result as { message_id?: unknown } | undefined)?.message_id;
    if (out.ok && typeof id === 'number') return { messageId: String(id) };
    this.#refuse(out.status);
  }

  async edit(edit: TelegramEdit): Promise<void> {
    const markup = inlineKeyboard(edit.buttons) ?? { inline_keyboard: [] };
    const target = { chat_id: edit.chatId, message_id: Number(edit.messageId) };
    const out = edit.text === undefined
      ? await this.#post('editMessageReplyMarkup', { ...target, reply_markup: markup })
      : await this.#post('editMessageText', { ...target, text: edit.text, link_preview_options: { is_disabled: true }, reply_markup: markup, ...(edit.html ? { parse_mode: 'HTML' } : {}) });
    // Pressing "refresh" on a rate that has not moved changes nothing — that is Telegram's 400, and not a failure.
    if (out.ok || (out.status === 400 && /message is not modified/i.test(out.description))) return;
    this.#refuse(out.status);
  }

  async typing(chatId: string): Promise<void> {
    await this.#post('sendChatAction', { chat_id: chatId, action: 'typing' }).catch(() => undefined);
  }

  async answerPress(pressId: string, text?: string, url?: string): Promise<void> {
    const out = await this.#post('answerCallbackQuery', { callback_query_id: pressId, ...(text ? { text: text.slice(0, 200) } : {}), ...(url ? { url } : {}) });
    if (!out.ok) this.#refuse(out.status);
  }

  async sendGame(game: TelegramGame): Promise<{ readonly messageId: string }> {
    const play = [{ text: game.play, callback_game: {} }];
    const body = { chat_id: game.chatId, game_short_name: game.shortName };
    let out = await this.#post('sendGame', { ...body, reply_markup: { inline_keyboard: game.share ? [play, [{ text: game.share, switch_inline_query: '' }]] : [play] } });
    // A bot without inline mode cannot offer its game to another chat: the game goes with its Play button alone.
    if (!out.ok && out.status === 400 && game.share) out = await this.#post('sendGame', { ...body, reply_markup: { inline_keyboard: [play] } });
    const id = (out.result as { message_id?: unknown } | undefined)?.message_id;
    if (out.ok && typeof id === 'number') return { messageId: String(id) };
    this.#refuse(out.status);
  }

  async answerInlineGame(queryId: string, shortName: string): Promise<void> {
    const out = await this.#post('answerInlineQuery', { inline_query_id: queryId, results: [{ type: 'game', id: shortName, game_short_name: shortName }], cache_time: 300 });
    if (!out.ok) this.#refuse(out.status);
  }

  async setGameScore(score: TelegramGameScore): Promise<void> {
    const target = score.inlineMessageId ? { inline_message_id: score.inlineMessageId } : { chat_id: Number(score.chatId), message_id: Number(score.messageId) };
    const out = await this.#post('setGameScore', { user_id: Number(score.userId), score: score.score, ...target });
    // A score no higher than the person's best on that table changes nothing — Telegram's 400, and not a failure.
    if (out.ok || (out.status === 400 && /SCORE_NOT_MODIFIED|not modified/i.test(out.description))) return;
    this.#refuse(out.status);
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
  /** Whether presses of the bot's buttons reach the webhook (`allowed_updates` names them, or names nothing). */
  readonly pressesReach: boolean;
  /** Whether `@bot` typed in a chat reaches the webhook, so the bot can offer its game there (ADR 0051). */
  readonly inlineReaches: boolean;
}

/** The kinds of update the webhook answers: what people write, their presses of the bot's buttons, and `@bot` typed in a chat. */
export const TELEGRAM_UPDATES: readonly string[] = ['message', 'callback_query', 'inline_query'];

/** How the bot presents itself in Telegram: its name, the words before Start, its profile line and its menu. */
export interface TelegramBotProfile {
  /** At most 64 characters. */
  readonly name: string;
  /** What an empty chat shows before Start, at most 512 characters. */
  readonly description: string;
  /** The profile's line, at most 120 characters. */
  readonly shortDescription: string;
  /** The menu: lowercase commands without the slash, each with at most 256 characters of description. */
  readonly commands: readonly { readonly command: string; readonly description: string }[];
}

export interface TelegramWebhookAdmin {
  info(): Promise<TelegramWebhookInfo>;
  /** Registers `url` with the deployment's own secret, for messages, button presses and inline queries — all the webhook handles. */
  point(url: string): Promise<void>;
  /** The menu the bot shows now. */
  commands(): Promise<readonly { readonly command: string; readonly description: string }[]>;
  /** Presents the bot as `profile` says; each part set on its own, and what Telegram refused named at the end. */
  applyProfile(profile: TelegramBotProfile): Promise<void>;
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
    // Telegram omits `allowed_updates` when every ordinary kind is delivered — presses included.
    const allowed = Array.isArray(r.allowed_updates) ? (r.allowed_updates as unknown[]) : null;
    return {
      url: typeof r.url === 'string' && r.url.length > 0 ? r.url : null,
      pending: typeof r.pending_update_count === 'number' ? r.pending_update_count : 0,
      lastError: typeof r.last_error_message === 'string' ? r.last_error_message.slice(0, 200) : null,
      lastErrorAt: at,
      pressesReach: allowed === null || allowed.includes('callback_query'),
      inlineReaches: allowed === null || allowed.includes('inline_query'),
    };
  }

  async point(url: string): Promise<void> {
    if (!/^https:\/\/[a-z0-9.-]+(:\d+)?\/api\/telegram\/webhook$/.test(url)) throw new Error('the webhook is this deployment’s own /api/telegram/webhook, over https');
    await this.#call('setWebhook', { url, secret_token: this.#secret, allowed_updates: TELEGRAM_UPDATES }, 8_000);
  }

  async commands(): Promise<readonly { readonly command: string; readonly description: string }[]> {
    const res = await this.#fetch(`${this.#base}/bot${this.#token}/getMyCommands`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(3_000) });
    const json = (await res.json().catch(() => null)) as { ok?: boolean; result?: unknown; description?: string } | null;
    if (!res.ok || !json?.ok) throw new Error(`Telegram refused getMyCommands: ${res.status}${json?.description ? ` ${String(json.description).slice(0, 160)}` : ''}`);
    return Array.isArray(json.result)
      ? (json.result as { command?: unknown; description?: unknown }[]).filter((c) => typeof c.command === 'string').map((c) => ({ command: String(c.command), description: String(c.description ?? '') }))
      : [];
  }

  async applyProfile(profile: TelegramBotProfile): Promise<void> {
    if (profile.name.length > 64 || profile.description.length > 512 || profile.shortDescription.length > 120) throw new Error('the bot’s name, description or profile line is longer than Telegram takes');
    for (const c of profile.commands) if (!/^[a-z0-9_]{1,32}$/.test(c.command) || c.description.length < 1 || c.description.length > 256) throw new Error(`/${c.command} is not a command Telegram takes`);
    const refused: string[] = [];
    const step = async (what: string, run: () => Promise<unknown>) => {
      try {
        await run();
      } catch (e) {
        refused.push(`${what}: ${e instanceof Error ? e.message : String(e)}`);
      }
    };
    await step('menu', () => this.#call('setMyCommands', { commands: profile.commands.map((c) => ({ command: c.command, description: c.description })) }, 8_000));
    await step('menu button', () => this.#call('setChatMenuButton', { menu_button: { type: 'commands' } }, 8_000));
    await step('description', () => this.#call('setMyDescription', { description: profile.description }, 8_000));
    await step('profile line', () => this.#call('setMyShortDescription', { short_description: profile.shortDescription }, 8_000));
    // A name may be changed only a few times a day: it is set only when it differs.
    await step('name', async () => {
      const now = await this.#call('getMyName', {}, 3_000);
      if (now.name !== profile.name) await this.#call('setMyName', { name: profile.name }, 8_000);
    });
    if (refused.length > 0) throw new Error(refused.join('; ').slice(0, 400));
  }
}

/** The webhook's administration, when the deployment has both the bot's token and the webhook's secret. */
export function telegramWebhookAdminFromEnv(env: NodeJS.ProcessEnv = process.env, fetchImpl?: typeof fetch): TelegramWebhookAdmin | null {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  const secret = telegramWebhookSecret(env);
  if (!token || !secret) return null;
  return new BotApiWebhookAdmin({ token, secret, ...(fetchImpl ? { fetchImpl } : {}) });
}

