import { sql } from 'kysely';
import type { Db } from '@inrp2p/db';
import type { TelegramAdapter } from '@inrp2p/adapters';
import { executeCommand, hitRateLimit } from '@inrp2p/commands';
import { completeTelegramLink, stopTelegramChat } from '@inrp2p/clients';
import { BHAI_QUIET, DEMAND_QUIET_KEY, DEMAND_REST, DEMAND_WAKE, type CardButton, type TelegramCard, linkButton, productLink, renderCard } from '@inrp2p/notifications';
import { currentPricingPolicy, freshReference } from '@inrp2p/pricing';
import { quietViaTelegram, restViaTelegram } from '@inrp2p/robot';

/**
 * The bot in its chat (ADR 0042) — what it says when someone writes to it or presses one of its buttons. The webhook
 * (`/api/telegram/webhook`) checks Telegram's secret and hands every update here; nothing in this file trusts anything but
 * the chat the update came from.
 *
 * - `/start` greets as Bhai: connected chats see whose alerts come here; others get one button to connect.
 * - `/start <code>` links the chat to the person who asked for the code in the workspace.
 * - `/rate` shows the market's rate with a button that refreshes it in place; `/help` what the bot does.
 * - `/stop` ends every alert here (and Bhai's messages); `/quiet` only Bhai's suggestions.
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
}

export interface TelegramUpdate {
  readonly update_id?: number;
  readonly message?: {
    readonly text?: string;
    readonly chat?: { readonly id?: number; readonly type?: string };
    readonly from?: { readonly username?: string };
  };
  readonly callback_query?: {
    readonly id?: string;
    readonly data?: string;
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
  return `₹${whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${cents}`;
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
    text: 'The market’s rate per USDT. Your firm price comes on the Exchange — nothing is committed until you accept.',
    note: read ? `Updated ${istTime(read)} IST` : null,
    buttons: [[...linkButton('Buy USDT', productLink(appBase ?? undefined, '/exchange?direction=buy')), ...linkButton('Sell USDT', productLink(appBase ?? undefined, '/exchange?direction=sell'))], [refresh]],
  };
}

export function helpCard(appBase: string | null): TelegramCard {
  return {
    tone: 'PLAIN',
    headline: 'Here’s what I do',
    facts: ['🟠 Tell you when a deal needs you — pay, lock, confirm', '⏳ Warn you before a step runs out', '🟢 Ping traders when a client waits for a price', '✅ Tell you when the money is in'],
    text: 'Write to me in your own words — English or Hinglish. Or tap: /rate today’s rate · /status your deals · /human a person · /stop no alerts.',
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
  if (update.callback_query) return press(deps, update);
  const message = update.message;
  const chatId = message?.chat?.id;
  const text = typeof message?.text === 'string' ? message.text.trim() : '';
  if (typeof chatId !== 'number' || message?.chat?.type !== 'private' || text.length === 0) return;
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
