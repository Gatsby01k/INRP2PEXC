import { sql } from 'kysely';
import type { Db } from '@inrp2p/db';
import type { TelegramAdapter } from '@inrp2p/adapters';
import { executeCommand, hitRateLimit } from '@inrp2p/commands';
import { completeTelegramLink, stopTelegramChat } from '@inrp2p/clients';
import { type RateAlertAsk, groupRupees, readRateAlertPayload } from '@inrp2p/kernel';
import { BHAI_QUIET, DEMAND_QUIET_KEY, DEMAND_REST, DEMAND_WAKE, type CardButton, type TelegramCard, linkButton, productLink, renderCard } from '@inrp2p/notifications';
import { currentPricingPolicy, freshReference } from '@inrp2p/pricing';
import { askRateAlert, quietViaTelegram, rateAlertFailedCard, rateAlertKeptCard, rateStoppedCard, rateThereCard, restViaTelegram, stopRateAlerts } from '@inrp2p/robot';
import { GAME_SHORT_NAME, PASS_SECONDS, gameUrl, signGamePass } from './telegram-game.ts';

/**
 * The bot in its chat (ADR 0042) — what it says when someone writes to it or presses one of its buttons. The webhook
 * (`/api/telegram/webhook`) checks Telegram's secret and hands every update here; nothing in this file trusts anything but
 * the chat the update came from.
 *
 * - `/start` greets as Bhai: connected chats see whose alerts come here; others get one button to connect.
 * - `/start <code>` links the chat to the person who asked for the code in the workspace.
 * - `/start r…`, the link under the site's own key, asks to be told once when the market reaches a price (ADR 0056). It
 *   needs no account: whoever came to look at the rate is answered in one card, in the language they read the site in.
 * - `/rate` shows the market's rate with a button that refreshes it in place; `/help` what the bot does.
 * - `/stop` ends every alert here, a price's too (and Bhai's messages); `/quiet` only Bhai's suggestions.
 * - `/play` (or the word) sends SuperCricket as Telegram's own game (ADR 0051) — in a group too, the one thing the bot
 *   answers there; `@bot` typed in any chat offers it there, and a press of its Play button, in any chat, opens the game.
 * - Anything else — `/status`, `/human`, or words of the person's own — is Bhai's to answer (ADR 0034, ADR 0041).
 * - Presses: the rate's refresh; "Not today" under a ping about waiting clients, and its undo; Bhai's "Quiet".
 *
 * Nothing pressed or written here moves money, accepts, pays, confirms or disputes (D-33): those stay on the page.
 */
export interface TelegramBotDeps {
  readonly db: Db;
  readonly bot: TelegramAdapter;
  /** The client product's https origin; without it the bot sends no links. */
  readonly appBase: string | null;
  /** The person a chat is, through a linked chat or a Telegram sign-in; null for a stranger. */
  readonly personOf: (chatId: number) => Promise<string | null>;
  /** Bhai's answer to a person's words, from what is true for them. */
  readonly ask: (input: { readonly chatId: number; readonly person: string | null; readonly text: string }) => Promise<{ readonly answer: string; readonly action: { readonly label: string; readonly href: string } | null }>;
  /** The public site's https origin, where the game's page is (ADR 0051); without it the bot offers no game. */
  readonly siteBase?: string | null | undefined;
  /** What the game's passes are signed with (`telegram-game.ts`): the webhook's own secret. */
  readonly gameSecret?: string | null | undefined;
}

export interface TelegramUpdate {
  readonly update_id?: number;
  readonly message?: {
    readonly text?: string;
    readonly chat?: { readonly id?: number; readonly type?: string };
    readonly from?: { readonly username?: string };
  };
  /** `@bot` typed in some chat: the bot offers its game there (ADR 0051). */
  readonly inline_query?: { readonly id?: string; readonly from?: { readonly id?: number } };
  readonly callback_query?: {
    readonly id?: string;
    readonly data?: string;
    readonly from?: { readonly id?: number };
    /** A press of a game's Play button carries the game's name instead of `data`… */
    readonly game_short_name?: string;
    /** …and, for a game sent through the bot into a chat it is not in, the message's id as only Telegram can place it. */
    readonly inline_message_id?: string;
    readonly message?: {
      readonly message_id?: number;
      readonly chat?: { readonly id?: number; readonly type?: string };
      readonly reply_markup?: { readonly inline_keyboard?: readonly (readonly { readonly text?: string; readonly url?: string; readonly callback_data?: string }[])[] };
    };
  };
}

/** The buttons a pressed message carries, with the pressed one swapped for `next` (or dropped, when `next` is null). */
function swapPressed(update: TelegramUpdate, pressed: string, next: CardButton | null): CardButton[][] {
  const rows = update.callback_query?.message?.reply_markup?.inline_keyboard ?? [];
  return rows
    .map((row) => row.flatMap((b): CardButton[] => {
      if (typeof b.text !== 'string') return [];
      if (b.callback_data === pressed) return next ? [next] : [];
      if (typeof b.url === 'string') return [{ text: b.text, url: b.url }];
      if (typeof b.callback_data === 'string') return [{ text: b.text, data: b.callback_data }];
      return [];
    }))
    .filter((row) => row.length > 0);
}

const SYSTEM = { type: 'SYSTEM' as const, id: null, surface: 'SYSTEM' as const };

/** The presses the bot answers itself, besides those under alerts (`@inrp2p/notifications`). */
export const RATE_SHOW = 'rate';
export const RATE_REFRESH = 'rate:refresh';
export const HELP_SHOW = 'help';

/** What the menu shows, and the words for each (ADR 0042). */
export const BOT_COMMANDS: readonly { readonly command: string; readonly description: string }[] = [
  { command: 'rate', description: 'Today’s USDT rate' },
  { command: 'play', description: 'SuperCricket: bat today’s balls' },
  { command: 'status', description: 'Where my deals stand' },
  { command: 'help', description: 'What Bhai can do' },
  { command: 'human', description: 'Talk to a person' },
  { command: 'quiet', description: 'No more tips from Bhai' },
  { command: 'stop', description: 'Turn off every alert here' },
];

/** How the bot presents itself: its name, the words before Start, its profile line, and the menu. */
export const BOT_PROFILE = {
  name: 'INRP2P · Bhai',
  shortDescription: 'Bhai from INRP2P: your deal alerts, today’s USDT rate and answers — the USDT waits in escrow.',
  description: [
    'Namaste! I’m Bhai from INRP2P.',
    '',
    '🟠 I tell you the moment a deal needs you — your move, the last minutes, money in.',
    '🟢 Traders: I ping you when a client is waiting for your price.',
    '📈 Ask me the rate, your deal, or anything about INRP2P.',
    '🏏 /play is SuperCricket: today’s balls, and your chat’s own table.',
    '',
    'Press Start, then connect your INRP2P account.',
  ].join('\n'),
  commands: BOT_COMMANDS,
} as const;

// ---- what the bot says --------------------------------------------------------------------------------------------

const connectUrl = (base: string | null) => productLink(base ?? undefined, '/account#telegram');

const rateWords = (micro: bigint): string => {
  // Hundredths of a rupee, rounded half up: the market's rate is shown, not a price, so two places say it.
  const hundredths = (micro + 5_000n) / 10_000n;
  const whole = hundredths / 100n;
  const cents = (hundredths % 100n).toString().padStart(2, '0');
  return `₹${groupRupees(whole.toString())}.${cents}`;
};

const istTime = (d: Date): string => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }).format(d);
const istDate = (d: Date): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);

/** The market's rate as a card: what a buyer pays and a seller gets per USDT, when it was read, a refresh in place. */
export async function rateCard(db: Db, appBase: string | null): Promise<TelegramCard> {
  const policy = await currentPricingPolicy(db);
  const [sell, buy] = await Promise.all([freshReference(db, 'SELL_USDT', policy), freshReference(db, 'BUY_USDT', policy)]);
  const refresh: CardButton = { text: '↻ Refresh', data: RATE_REFRESH };
  if (!sell && !buy) {
    return { tone: 'INFO', headline: 'Prices are paused', text: 'No fresh market reading right now. Prices come back the moment it does — press refresh in a few minutes.', buttons: [[refresh]] };
  }
  const read = [sell?.effectiveAt, buy?.effectiveAt].filter((d): d is Date => d instanceof Date).sort((a, b) => b.getTime() - a.getTime())[0];
  return {
    tone: 'RATE',
    headline: 'Today’s USDT rate',
    facts: [...(buy ? [`You buy at ${rateWords(buy.rate.micro)}`] : []), ...(sell ? [`You sell at ${rateWords(sell.rate.micro)}`] : [])],
    text: 'The market’s rate per USDT. Your firm price comes in the app — nothing is committed until you accept.',
    note: read ? `Updated ${istTime(read)} IST` : null,
    buttons: [[...linkButton('Buy USDT', productLink(appBase ?? undefined, '/exchange?direction=buy')), ...linkButton('Sell USDT', productLink(appBase ?? undefined, '/exchange?direction=sell'))], [refresh]],
  };
}

export function helpCard(appBase: string | null): TelegramCard {
  return {
    tone: 'PLAIN',
    headline: 'Here’s what I do',
    facts: ['🟠 Tell you when a deal needs you — pay, lock, confirm', '⏳ Warn you before a step runs out', '🟢 Ping traders when a client waits for a price', '✅ Tell you when the money is in'],
    text: 'Write to me in your own words — English or Hinglish. Or tap: /rate today’s rate · /status your deals · /play SuperCricket · /human a person · /stop no alerts.',
    buttons: [[{ text: '📈 Today’s rate', data: RATE_SHOW }, ...linkButton('Open INRP2P', productLink(appBase ?? undefined, '/exchange'))]],
  };
}

function welcomeCard(appBase: string | null): TelegramCard {
  return {
    tone: 'HELLO',
    headline: 'Namaste! I’m Bhai from INRP2P',
    text: 'I tell you here the moment a deal needs you — your move, the last minutes, money in — and I answer anything you ask. Connect your INRP2P account and I start.',
    buttons: [linkButton('Connect my account', connectUrl(appBase)), [{ text: '📈 Today’s rate', data: RATE_SHOW }, { text: 'What can you do?', data: HELP_SHOW }]],
  };
}

function connectedCard(accounts: readonly string[], appBase: string | null): TelegramCard {
  return {
    tone: 'DONE',
    headline: accounts.length > 1 ? 'You’re connected · alerts for these accounts' : 'You’re connected',
    facts: accounts,
    text: 'Their alerts come here. Write to me any time — /help shows what I can do.',
    buttons: [[...linkButton('Open INRP2P', productLink(appBase ?? undefined, '/exchange')), { text: '📈 Today’s rate', data: RATE_SHOW }]],
  };
}

function linkedCard(account: string, trader: boolean, appBase: string | null): TelegramCard {
  return {
    tone: 'DONE',
    headline: `Connected · ${account}`,
    facts: trader
      ? ['🟢 A client waiting for your price', '🟠 Your move in a deal, and the last minutes', '✅ Money in, deal done']
      : ['🟢 Your price is ready', '🟠 Your move in a deal — pay or confirm', '✅ Money in, deal done'],
    text: 'That’s what I tell you here. Write to me any time — /help shows what I can do.',
    buttons: [linkButton(trader ? 'Open Traders' : 'Open INRP2P', productLink(appBase ?? undefined, trader ? '/traders' : '/exchange'))],
  };
}

// ---- a price to be told of --------------------------------------------------------------------------------------------

/** What one chat may ask for in an hour. Nobody comes near it; each one asked is a record kept. */
const RATE_ALERTS_AN_HOUR = 30;

/** "Tell me when 1 USDT is ₹104", from the site: written down, or — the market being there already — answered at once. */
async function keepRateAlert(deps: TelegramBotDeps, chatId: number, ask: RateAlertAsk, updateId: number | undefined, say: (card: TelegramCard) => Promise<void>): Promise<void> {
  try {
    await hitRateLimit(deps.db, { bucket: 'rate_alert', subject: String(chatId), limit: RATE_ALERTS_AN_HOUR, windowSeconds: 3_600 });
  } catch {
    return;
  }
  let card: TelegramCard;
  try {
    const { result } = await executeCommand(deps.db, askRateAlert(), {
      name: 'rate_alert.ask', actor: SYSTEM, payload: { ...ask, chatId: String(chatId) }, idempotencyKey: updateId === undefined ? null : `telegram-update:${updateId}`, financial: false,
    });
    card = result.kept ? rateAlertKeptCard(ask, { ...result, appBase: deps.appBase }) : rateThereCard(ask, { ...result, appBase: deps.appBase });
  } catch (e) {
    console.error(`telegram bot: a rate alert was not written down: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300));
    card = rateAlertFailedCard(ask.lang);
  }
  await say(card);
}

// ---- the game ---------------------------------------------------------------------------------------------------------

/** The words that ask for the game, besides `/play`: what the site tells people to send. */
const PLAY_WORDS: ReadonlySet<string> = new Set(['play', 'cricket', 'supercricket', 'super cricket', 'game', 'khelo', 'khelna hai']);
export const asksToPlay = (text: string): boolean => PLAY_WORDS.has(text.toLowerCase().replace(/[.!?]+$/, '').trim());

/** The game as a link, for a bot whose game BotFather does not have yet: it still plays, only without the chat's table. */
function playCard(siteBase: string): TelegramCard {
  return {
    tone: 'PLAIN',
    headline: '🏏 SuperCricket with Bhai',
    text: 'Everybody bats the same balls today. Three wickets, every over asks for more, and the top score wears the Orange Cap. Free to play.',
    buttons: [linkButton('Play today’s balls', `${siteBase}/supercricket`)],
  };
}

/** Sends the game into the bot's own chat: Telegram's game message, or — where it is not registered — the link. */
async function sendPlay(deps: TelegramBotDeps, chatId: number, say: (card: TelegramCard) => Promise<void>): Promise<void> {
  if (!deps.siteBase) return say({ tone: 'INFO', headline: 'The game is on the site', text: 'Open INRP2P and look for SuperCricket.' });
  if (deps.gameSecret && deps.bot.sendGame) {
    try {
      await deps.bot.sendGame({ chatId: String(chatId), shortName: GAME_SHORT_NAME, play: '🏏 Play SuperCricket', share: 'Play with friends' });
      return;
    } catch {
      // BotFather has no game of this name yet, or Telegram is away: the link plays the same game.
    }
  }
  await say(playCard(deps.siteBase));
}

/**
 * A press of the game's Play button, wherever the game message is: the bot's own chat, a group, or any chat it was sent
 * into through `@bot`. Telegram is told where the game is — its public page, with a pass for this person and this message.
 */
async function playPress(deps: TelegramBotDeps, update: TelegramUpdate): Promise<void> {
  const q = update.callback_query!;
  const pressId = typeof q.id === 'string' ? q.id : null;
  if (!pressId) return;
  const answer = (text?: string, url?: string) => deps.bot.answerPress?.(pressId, text, url).catch(() => undefined);
  const userId = q.from?.id;
  if (q.game_short_name !== GAME_SHORT_NAME || !deps.siteBase || !deps.gameSecret || typeof userId !== 'number') return void (await answer());
  try {
    await hitRateLimit(deps.db, { bucket: 'telegram_game', subject: String(userId), limit: 30, windowSeconds: 60 });
  } catch {
    return void (await answer('One moment — too many taps.'));
  }
  const chatId = q.message?.chat?.id;
  const messageId = q.message?.message_id;
  const inline = typeof q.inline_message_id === 'string' ? q.inline_message_id : null;
  const expires = Math.floor(Date.now() / 1000) + PASS_SECONDS;
  const pass = inline
    ? signGamePass(deps.gameSecret, { userId, inlineMessageId: inline, expires })
    : typeof chatId === 'number' && typeof messageId === 'number'
      ? signGamePass(deps.gameSecret, { userId, chatId, messageId, expires })
      : null;
  // Without a message to keep the score under, the game still opens: it plays the same, on the game's own table.
  await answer(undefined, pass ? gameUrl(deps.siteBase, pass) : `${deps.siteBase}/supercricket`);
}

/** `/play` in a group (or `/play@<this bot>`): the game, with the group's own table under it. */
async function groupPlay(deps: TelegramBotDeps, chatId: number, text: string): Promise<void> {
  const [word = ''] = text.split(/\s/);
  const [command, bot] = word.toLowerCase().split('@');
  if (command !== '/play' || (bot !== undefined && bot !== deps.bot.botUsername.toLowerCase())) return;
  try {
    await hitRateLimit(deps.db, { bucket: 'telegram_chat', subject: String(chatId), limit: 6, windowSeconds: 60 });
  } catch {
    return;
  }
  await sendPlay(deps, chatId, async (card) => {
    const { html, buttons } = renderCard(card);
    await deps.bot.send({ chatId: String(chatId), text: html, html: true, buttons }).catch(() => undefined);
  });
}

/** `@bot` typed in a chat: the game, ready to be sent there. */
async function offerGame(deps: TelegramBotDeps, update: TelegramUpdate): Promise<void> {
  const id = update.inline_query?.id;
  const from = update.inline_query?.from?.id;
  if (typeof id !== 'string' || typeof from !== 'number' || !deps.bot.answerInlineGame) return;
  try {
    await hitRateLimit(deps.db, { bucket: 'telegram_game', subject: String(from), limit: 30, windowSeconds: 60 });
  } catch {
    return;
  }
  await deps.bot.answerInlineGame(id, GAME_SHORT_NAME).catch(() => undefined);
}

// ---- the chat's people ------------------------------------------------------------------------------------------------

/** The accounts this chat gets alerts for, and the people through whom. */
async function chatPeople(db: Db, chatId: number): Promise<{ readonly userIds: string[]; readonly accounts: string[] }> {
  const rows = await db.selectFrom('telegram_link as l').innerJoin('client_user as cu', 'cu.id', 'l.client_user_id').innerJoin('client as c', 'c.id', 'cu.client_id')
    .select(['cu.user_id', 'c.display_name']).where('l.chat_id', '=', BigInt(chatId)).where('l.status', '=', 'ACTIVE').where('cu.status', '=', 'ACTIVE')
    .orderBy('l.linked_at', 'asc').execute();
  return { userIds: [...new Set(rows.map((r) => r.user_id))], accounts: [...new Set(rows.map((r) => r.display_name))] };
}

/** The next 09:00 in India at least three hours away: "Not today" lasts until the morning after. */
export function nextMorningIst(now: Date): Date {
  const IST = 330 * 60_000;
  const local = new Date(now.getTime() + IST);
  let at = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 9, 0, 0) - IST;
  while (at - now.getTime() < 3 * 3_600_000) at += 86_400_000;
  return new Date(at);
}

// ---- one update ---------------------------------------------------------------------------------------------------

/** Answers one update from Telegram. Never throws for anything a person sent; the webhook acknowledges every update. */
export async function handleTelegramUpdate(deps: TelegramBotDeps, update: TelegramUpdate): Promise<void> {
  if (update.inline_query) return offerGame(deps, update);
  // The game's Play button is answered in any chat; every other press only in the bot's own.
  if (update.callback_query && typeof update.callback_query.game_short_name === 'string') return playPress(deps, update);
  if (update.callback_query) return press(deps, update);
  const message = update.message;
  const chatId = message?.chat?.id;
  const text = typeof message?.text === 'string' ? message.text.trim() : '';
  if (typeof chatId !== 'number' || text.length === 0) return;
  // In a group the bot has been added to it answers one thing: `/play`, with the game (ADR 0051). Nothing else said
  // there is its business — alerts, the rate and Bhai's answers stay in its own chat.
  if (message?.chat?.type === 'group' || message?.chat?.type === 'supergroup') return groupPlay(deps, chatId, text);
  if (message?.chat?.type !== 'private') return;
  try {
    await hitRateLimit(deps.db, { bucket: 'telegram_chat', subject: String(chatId), limit: 20, windowSeconds: 60 });
  } catch {
    return;
  }
  const say = async (card: TelegramCard) => {
    const { html, buttons } = renderCard(card);
    await deps.bot.send({ chatId: String(chatId), text: html, html: true, buttons }).catch(() => undefined);
  };
  const command = text.startsWith('/') ? text.split(/\s/)[0]!.toLowerCase().replace(/@[a-z0-9_]+$/, '') : null;

  if (command === '/start') {
    const code = text.slice(text.indexOf(' ') > 0 ? text.indexOf(' ') : text.length).trim();
    if (!code) {
      const { accounts } = await chatPeople(deps.db, chatId);
      await say(accounts.length > 0 ? connectedCard(accounts, deps.appBase) : welcomeCard(deps.appBase));
      return;
    }
    // `t.me/<bot>?start=play`, the link the game's page gives: the game, at once.
    if (code === 'play') return sendPlay(deps, chatId, say);
    // The link under the site's key: a price to be told of. Always shorter than a code (`rateAlertPayload`).
    const ask = readRateAlertPayload(code);
    if (ask) return keepRateAlert(deps, chatId, ask, update.update_id, say);
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(code)) {
      await say(welcomeCard(deps.appBase));
      return;
    }
    const out = await executeCommand(deps.db, completeTelegramLink(), {
      name: 'telegram_link.complete', actor: SYSTEM, payload: { code, chatId: String(chatId), username: message.from?.username ?? null },
      idempotencyKey: `telegram-update:${update.update_id ?? code}`, financial: false,
    });
    if (out.result.linked) {
      const trader = await deps.db.selectFrom('trader_profile').select('id').where('client_id', '=', out.result.clientId).where('status', '=', 'APPROVED').executeTakeFirst();
      await say(linkedCard(out.result.clientName, Boolean(trader), deps.appBase));
    } else {
      await say({ tone: 'INFO', headline: 'This link has expired', text: 'Open it again from your INRP2P account — a link works for 15 minutes, once.', buttons: [linkButton('Get a new link', connectUrl(deps.appBase))] });
    }
    return;
  }
  if (command === '/stop') {
    const person = await deps.personOf(chatId);
    const out = await executeCommand(deps.db, stopTelegramChat(), { name: 'telegram_link.stop', actor: SYSTEM, payload: { chatId: String(chatId) }, idempotencyKey: `telegram-update:${update.update_id ?? chatId}`, financial: false });
    if (person) await executeCommand(deps.db, quietViaTelegram(), { name: 'robot.quiet_telegram', actor: SYSTEM, payload: { userId: person }, idempotencyKey: null, financial: false });
    const prices = await executeCommand(deps.db, stopRateAlerts(), { name: 'rate_alert.stop', actor: SYSTEM, payload: { chatId: String(chatId) }, idempotencyKey: `telegram-update:${update.update_id ?? chatId}`, financial: false });
    if (prices.result.stopped > 0 && out.result.stopped === 0 && !person) {
      await say(rateStoppedCard(prices.result.lang));
      return;
    }
    await say(out.result.stopped > 0 || person
      ? { tone: 'QUIET', headline: 'Alerts are off', text: 'You’ll get nothing more here — no alerts, no messages from me. Connect again from your INRP2P account any time.', buttons: [linkButton('Turn alerts back on', connectUrl(deps.appBase))] }
      : { tone: 'INFO', headline: 'No alerts come here', text: 'This chat is not connected to an INRP2P account.', buttons: [linkButton('Connect my account', connectUrl(deps.appBase))] });
    return;
  }
  if (command === '/quiet') {
    const person = await deps.personOf(chatId);
    if (person) await executeCommand(deps.db, quietViaTelegram(), { name: 'robot.quiet_telegram', actor: SYSTEM, payload: { userId: person }, idempotencyKey: null, financial: false });
    await say(person
      ? { tone: 'QUIET', headline: 'Okay — no more tips from me', text: 'Your deal alerts still come here. /stop ends those too.' }
      : { tone: 'INFO', headline: 'Nothing from me comes here', text: 'This chat is not connected to an INRP2P account.', buttons: [linkButton('Connect my account', connectUrl(deps.appBase))] });
    return;
  }
  if (command === '/rate') {
    await say(await rateCard(deps.db, deps.appBase));
    return;
  }
  if (command === '/help') {
    await say(helpCard(deps.appBase));
    return;
  }
  if (command === '/play' || (!command && asksToPlay(text))) return sendPlay(deps, chatId, say);
  // Bhai answers: a command he knows as the question it stands for, anything else in the person's own words.
  const ASKED: Record<string, string> = { '/status': 'status of my deal', '/human': 'talk to a person' };
  const question = command ? ASKED[command] : text;
  if (!question) {
    await say(helpCard(deps.appBase));
    return;
  }
  await deps.bot.typing?.(String(chatId)).catch(() => undefined);
  try {
    const person = await deps.personOf(chatId);
    const answer = await deps.ask({ chatId, person, text: question.slice(0, 1000) });
    const url = answer.action ? productLink(deps.appBase ?? undefined, answer.action.href) : null;
    await say({ tone: 'PLAIN', headline: '', text: answer.answer, buttons: [linkButton(answer.action?.label ?? '', url)] });
  } catch {
    await say({ tone: 'PLAIN', headline: '', text: 'I could not answer just now — try me again in a minute.' });
  }
}

/** A press of one of the bot's buttons, in the chat it was pressed in. */
async function press(deps: TelegramBotDeps, update: TelegramUpdate): Promise<void> {
  const q = update.callback_query!;
  const pressId = typeof q.id === 'string' ? q.id : null;
  const chatId = q.message?.chat?.id;
  const messageId = q.message?.message_id;
  const data = typeof q.data === 'string' ? q.data : '';
  const answer = async (words?: string) => {
    if (pressId) await deps.bot.answerPress?.(pressId, words).catch(() => undefined);
  };
  if (typeof chatId !== 'number' || q.message?.chat?.type !== 'private' || typeof messageId !== 'number') return answer();
  try {
    await hitRateLimit(deps.db, { bucket: 'telegram_chat', subject: String(chatId), limit: 20, windowSeconds: 60 });
  } catch {
    return answer('One moment — too many taps.');
  }
  const chat = String(chatId);
  const message = String(messageId);
  const say = async (card: TelegramCard) => {
    const { html, buttons } = renderCard(card);
    await deps.bot.send({ chatId: chat, text: html, html: true, buttons }).catch(() => undefined);
  };

  switch (data) {
    case RATE_SHOW:
      await answer();
      await say(await rateCard(deps.db, deps.appBase));
      return;
    case RATE_REFRESH: {
      const { html, buttons } = renderCard(await rateCard(deps.db, deps.appBase));
      await deps.bot.edit?.({ chatId: chat, messageId: message, text: html, html: true, buttons }).catch(() => undefined);
      await answer('Updated');
      return;
    }
    case HELP_SHOW:
      await answer();
      await say(helpCard(deps.appBase));
      return;
    case DEMAND_REST:
    case DEMAND_WAKE: {
      const { userIds } = await chatPeople(deps.db, chatId);
      const person = userIds.length === 0 ? await deps.personOf(chatId) : null;
      const people = person ? [person] : userIds;
      if (people.length === 0) return answer('This chat is not connected to INRP2P.');
      const now = (await sql<{ now: Date }>`select inrp2p_now() as now`.execute(deps.db)).rows[0]!.now;
      const until = data === DEMAND_REST ? nextMorningIst(now) : null;
      await executeCommand(deps.db, restViaTelegram(), {
        name: 'robot.rest_telegram', actor: SYSTEM, payload: { userIds: people, key: DEMAND_QUIET_KEY, until: until?.toISOString() ?? null }, idempotencyKey: null, financial: false,
      });
      const next: CardButton = until ? { text: '🔔 Turn back on', data: DEMAND_WAKE } : { text: '🔕 Not today', data: DEMAND_REST };
      await deps.bot.edit?.({ chatId: chat, messageId: message, buttons: swapPressed(update, data, next) }).catch(() => undefined);
      await answer(until ? `Okay — no more of these until ${istTime(until)}${istDate(until) === istDate(now) ? '' : ' tomorrow'}.` : 'Back on — I’ll tell you when a client waits.');
      return;
    }
    case BHAI_QUIET: {
      const person = await deps.personOf(chatId);
      if (person) await executeCommand(deps.db, quietViaTelegram(), { name: 'robot.quiet_telegram', actor: SYSTEM, payload: { userId: person }, idempotencyKey: null, financial: false });
      await deps.bot.edit?.({ chatId: chat, messageId: message, buttons: swapPressed(update, data, null) }).catch(() => undefined);
      await answer(person ? 'Okay — no more tips from me. Deal alerts still come.' : 'This chat is not connected to INRP2P.');
      return;
    }
    default:
      await answer();
  }
}
