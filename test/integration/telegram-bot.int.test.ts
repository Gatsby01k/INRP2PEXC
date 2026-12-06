import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Rate } from '@inrp2p/kernel';
import { runAs } from '@inrp2p/identity/testing';
import { startTelegramLink, telegramLinkOf } from '@inrp2p/clients';
import { runMarketReferenceRefresh } from '@inrp2p/quotes';
import { BHAI_QUIET } from '@inrp2p/notifications';
import { FakeTelegram } from '@inrp2p/adapters/testing';
import { HELP_SHOW, RATE_REFRESH, RATE_SHOW, type TelegramBotDeps, handleTelegramUpdate } from '../../apps/web/src/server/telegram-bot.ts';
import { readGamePass } from '../../apps/web/src/server/telegram-game.ts';
import { traderClient } from './traders-world.ts';
import { type RailsWorld, createRailsWorld, railsTrader } from './rails-world.ts';

/**
 * The bot in its chat (ADR 0042): what it says to `/start`, a link code, `/rate`, `/help`, a person's own words, `/quiet`
 * and `/stop`, and to presses of its own buttons. Every reply is a card; nothing here moves money (D-33).
 */
let w: RailsWorld;
let desk: Awaited<ReturnType<typeof railsTrader>>;
let priya: Awaited<ReturnType<typeof traderClient>>;
let deskName: string;
const bot = new FakeTelegram();
const asked: { chatId: number; person: string | null; text: string }[] = [];
type Answer = Awaited<ReturnType<TelegramBotDeps['ask']>>;
let answer: (text: string) => Promise<Answer> = async () => ({ answer: 'Your deal waits for your payment, bhai.', action: { label: 'Open the deal', href: '/traders/orders/TO-1' } });

const personOf = async (chatId: number) =>
  (await w.app.selectFrom('telegram_link as l').innerJoin('client_user as cu', 'cu.id', 'l.client_user_id').select('cu.user_id')
    .where('l.chat_id', '=', BigInt(chatId)).where('l.status', '=', 'ACTIVE').orderBy('l.linked_at', 'desc').executeTakeFirst())?.user_id ?? null;
const GAME_SECRET = 'local-webhook-secret-0123456789abcdef'; // secret-scan:allow — a fixture, not a secret
const deps = (over: Partial<TelegramBotDeps> = {}): TelegramBotDeps => ({
  db: w.app, bot, appBase: 'https://app.inrp2p.test', personOf, siteBase: 'https://inrp2p.test', gameSecret: GAME_SECRET, ...over,
  ask: async (input) => {
    asked.push(input);
    return answer(input.text);
  },
});
let updateId = 5_000;
const write = (chatId: number, text: string, type = 'private') => handleTelegramUpdate(deps(), { update_id: ++updateId, message: { text, chat: { id: chatId, type }, from: { username: 'rahul_otc' } } });
type Row = readonly ({ text: string; url: string } | { text: string; data: string })[];
const press = (chatId: number, data: string, messageId: number, rows: readonly Row[] = []) =>
  handleTelegramUpdate(deps(), {
    update_id: ++updateId,
    callback_query: {
      id: `press-${updateId}`, data,
      message: { message_id: messageId, chat: { id: chatId, type: 'private' }, reply_markup: { inline_keyboard: rows.map((row) => row.map((b) => ('url' in b ? { text: b.text, url: b.url } : { text: b.text, callback_data: b.data }))) } },
    },
  });
const last = (chatId: number) => bot.to(String(chatId)).at(-1)!;
const startCode = async (who: { admin: typeof priya.admin }) => {
  let code = '';
  await runAs(w.app, startTelegramLink(who.admin.actor, (c) => { code = c; }), who.admin.ref, 'telegram_link.start', {});
  return code;
};

beforeAll(async () => {
  w = await createRailsWorld('telegram-bot');
  desk = await railsTrader(w, 'Rahul OTC', { buy: { capacity: '50000000', rate: '101.80', min: '100', max: '2000000' }, sell: { capacity: '500000', rate: '101.20', min: '10', max: '20000' } }, '0');
  priya = await traderClient(w, 'Priya Sharma');
  deskName = (await w.app.selectFrom('client').select('display_name').where('id', '=', desk.clientId).executeTakeFirstOrThrow()).display_name;
});
afterAll(async () => w.close());

describe('the bot in its chat (ADR 0042)', () => {
  it('greets a stranger as Bhai: one button to connect, the rate and what it does a tap away; groups hear nothing', async () => {
    await write(990_201, '/start');
    expect(last(990_201)).toEqual({
      chatId: '990201', html: true,
      text: '👋 <b>Namaste! I’m Bhai from INRP2P</b>\nI tell you here the moment a deal needs you — your move, the last minutes, money in — and I answer anything you ask. Connect your INRP2P account and I start.',
      buttons: [[{ text: 'Connect my account', url: 'https://app.inrp2p.test/account#telegram' }], [{ text: '📈 Today’s rate', data: RATE_SHOW }, { text: 'What can you do?', data: HELP_SHOW }]],
    });
    // Something that is no code: the same welcome, nothing linked.
    await write(990_201, '/start <script>');
    expect(bot.to('990201')).toHaveLength(2);
    expect(last(990_201).text).toMatch(/^👋 <b>Namaste/);
    // Alerts are a person's own: a group is never answered.
    await write(-100_123, '/start', 'group');
    await write(-100_123, 'hello bot', 'supergroup');
    expect(bot.to('-100123')).toEqual([]);
  });

  it('links a chat with the code from the account and says what will come here — a trader’s list, or a client’s', async () => {
    const code = await startCode(desk);
    await write(990_202, `/start ${code}`);
    expect(last(990_202)).toEqual({
      chatId: '990202', html: true,
      text: `✅ <b>Connected · ${deskName}</b>\n<blockquote>🟢 A client waiting for your price\n🟠 Your move in a deal, and the last minutes\n✅ Money in, deal done</blockquote>\nThat’s what I tell you here. Write to me any time — /help shows what I can do.`,
      buttons: [[{ text: 'Open Traders', url: 'https://app.inrp2p.test/traders' }]],
    });
    expect(await telegramLinkOf(w.app, desk.admin.userId)).toMatchObject({ status: 'ACTIVE', username: 'rahul_otc' });

    await write(990_203, `/start ${await startCode(priya)}`);
    expect(last(990_203).text).toContain('<blockquote>🟢 Your price is ready\n🟠 Your move in a deal — pay or confirm\n✅ Money in, deal done</blockquote>');
    expect(last(990_203).buttons).toEqual([[{ text: 'Open INRP2P', url: 'https://app.inrp2p.test/exchange' }]]);

    // The same code again links nothing, and says how to get a new one.
    await write(990_204, `/start ${code}`);
    expect(last(990_204)).toEqual({
      chatId: '990204', html: true,
      text: '⚪️ <b>This link has expired</b>\nOpen it again from your INRP2P account — a link works for 15 minutes, once.',
      buttons: [[{ text: 'Get a new link', url: 'https://app.inrp2p.test/account#telegram' }]],
    });
    // A connected chat's /start says whose alerts come here.
    await write(990_202, '/start');
    expect(last(990_202)).toEqual({
      chatId: '990202', html: true,
      text: `✅ <b>You’re connected</b>\n<blockquote>${deskName}</blockquote>\nTheir alerts come here. Write to me any time — /help shows what I can do.`,
      buttons: [[{ text: 'Open INRP2P', url: 'https://app.inrp2p.test/exchange' }, { text: '📈 Today’s rate', data: RATE_SHOW }]],
    });
  });

  it('says today’s rate and refreshes it in place; with no fresh reading it says prices are paused', async () => {
    await write(990_202, '/rate');
    expect(last(990_202)).toEqual({
      chatId: '990202', html: true,
      text: '⚪️ <b>Prices are paused</b>\nNo fresh market reading right now. Prices come back the moment it does — press refresh in a few minutes.',
      buttons: [[{ text: '↻ Refresh', data: RATE_REFRESH }]],
    });
    await runMarketReferenceRefresh(w.app, async () => ({ bidMicro: Rate.parse('101.00', 'ROUTE').micro, askMicro: Rate.parse('102.00', 'ROUTE').micro, source: 'market: test books' }));
    await press(990_202, RATE_REFRESH, 701, [[{ text: '↻ Refresh', data: RATE_REFRESH }]]);
    const refreshed = bot.edits.at(-1)!;
    expect(refreshed).toMatchObject({ chatId: '990202', messageId: '701', html: true });
    expect(refreshed.text).toMatch(/^📈 <b>Today’s USDT rate<\/b>\n<blockquote>You buy at ₹102\.00\nYou sell at ₹101\.00<\/blockquote>\nThe market’s rate per USDT\. Your firm price comes on the Exchange — nothing is committed until you accept\.\n<i>Updated \d\d:\d\d IST<\/i>$/);
    expect(refreshed.buttons).toEqual([
      [{ text: 'Buy USDT', url: 'https://app.inrp2p.test/exchange?direction=buy' }, { text: 'Sell USDT', url: 'https://app.inrp2p.test/exchange?direction=sell' }],
      [{ text: '↻ Refresh', data: RATE_REFRESH }],
    ]);
    expect(bot.answers.at(-1)).toMatchObject({ text: 'Updated' });
    // The welcome's buttons: the rate, and what the bot does, as new messages.
    await press(990_201, RATE_SHOW, 702);
    expect(last(990_201).text).toMatch(/^📈 <b>Today’s USDT rate<\/b>/);
    await press(990_201, HELP_SHOW, 702);
    expect(last(990_201).text).toMatch(/^<b>Here’s what I do<\/b>\n<blockquote>🟠 Tell you when a deal needs you/);
    expect(last(990_201).buttons).toEqual([[{ text: '📈 Today’s rate', data: RATE_SHOW }, { text: 'Open INRP2P', url: 'https://app.inrp2p.test/exchange' }]]);
    // A press the bot does not know only stops the spinner.
    const sent = bot.sent.length;
    await press(990_201, 'nope', 703);
    expect(bot.sent).toHaveLength(sent);
    expect(bot.answers.at(-1)).toEqual({ pressId: `press-${updateId}`, text: undefined });
  });

  it('answers words as Bhai — typing first — with the button his answer names, escaped; a failure is said, never silent', async () => {
    await write(990_202, 'where is my money?');
    expect(bot.typed.at(-1)).toBe('990202');
    expect(asked.at(-1)).toEqual({ chatId: 990_202, person: desk.admin.userId, text: 'where is my money?' });
    expect(last(990_202)).toEqual({ chatId: '990202', html: true, text: 'Your deal waits for your payment, bhai.', buttons: [[{ text: 'Open the deal', url: 'https://app.inrp2p.test/traders/orders/TO-1' }]] });
    // /status and /human are questions he answers; a command addressed to the bot by name is the same command.
    await write(990_202, '/status');
    expect(asked.at(-1)!.text).toBe('status of my deal');
    await write(990_202, '/human@inrp2p_alerts_bot');
    expect(asked.at(-1)!.text).toBe('talk to a person');
    // A stranger is answered too — as a stranger.
    await write(990_201, 'what is the rate today?');
    expect(asked.at(-1)).toMatchObject({ chatId: 990_201, person: null });
    // Nothing he says can format or link anything.
    answer = async () => ({ answer: 'Pay <b>Rahul</b> & <a href="https://evil.example">here</a>', action: null });
    await write(990_202, 'how?');
    expect(last(990_202)).toEqual({ chatId: '990202', html: true, text: 'Pay &lt;b&gt;Rahul&lt;/b&gt; &amp; &lt;a href="https://evil.example"&gt;here&lt;/a&gt;', buttons: [] });
    answer = async () => {
      throw new Error('the mind is down');
    };
    await write(990_202, 'hello?');
    expect(last(990_202).text).toBe('I could not answer just now — try me again in a minute.');
    // A command he does not know shows what he does.
    await write(990_202, '/nope');
    expect(last(990_202).text).toMatch(/^<b>Here’s what I do<\/b>/);
  });

  it('quiets Bhai’s tips at a word or a press, and /stop ends everything here', async () => {
    await write(990_202, '/quiet');
    expect(last(990_202)).toEqual({ chatId: '990202', html: true, text: '🔕 <b>Okay — no more tips from me</b>\nYour deal alerts still come here. /stop ends those too.', buttons: [] });
    expect(await w.app.selectFrom('robot_preference').select('outreach').where('user_id', '=', desk.admin.userId).executeTakeFirstOrThrow()).toEqual({ outreach: 'NONE' });
    // His press under one of his notes does the same, and leaves the note with its other buttons.
    await press(990_202, BHAI_QUIET, 704, [[{ text: 'Open my deal', url: 'https://app.inrp2p.test/x' }, { text: '🔕 Quiet, Bhai', data: BHAI_QUIET }]]);
    expect(bot.edits.at(-1)).toEqual({ chatId: '990202', messageId: '704', buttons: [[{ text: 'Open my deal', url: 'https://app.inrp2p.test/x' }]] });
    expect(bot.answers.at(-1)!.text).toBe('Okay — no more tips from me. Deal alerts still come.');

    await write(990_202, '/stop');
    expect(last(990_202)).toEqual({
      chatId: '990202', html: true,
      text: '🔕 <b>Alerts are off</b>\nYou’ll get nothing more here — no alerts, no messages from me. Connect again from your INRP2P account any time.',
      buttons: [[{ text: 'Turn alerts back on', url: 'https://app.inrp2p.test/account#telegram' }]],
    });
    expect((await telegramLinkOf(w.app, desk.admin.userId)).status).not.toBe('ACTIVE');
    // From then on the chat is a stranger's.
    await write(990_202, '/stop');
    expect(last(990_202).text).toBe('⚪️ <b>No alerts come here</b>\nThis chat is not connected to an INRP2P account.');
  });

  it('takes at most twenty updates a minute from one chat', async () => {
    for (let i = 0; i < 24; i++) await write(990_209, '/help');
    expect(bot.to('990209')).toHaveLength(20);
  });
});

describe('SuperCricket in Telegram (ADR 0051)', () => {
  const passOf = (url: string | undefined) => readGamePass(GAME_SECRET, new URL(url ?? 'https://x.test').hash.replace(/^#tg=/, ''), Math.floor(Date.now() / 1000));
  const playPress = (q: { from: number; game?: string; message?: { id: number; chat: number; type: string }; inline?: string }) =>
    handleTelegramUpdate(deps(), {
      update_id: ++updateId,
      callback_query: {
        id: `play-${updateId}`, from: { id: q.from }, game_short_name: q.game ?? 'supercricket',
        ...(q.message ? { message: { message_id: q.message.id, chat: { id: q.message.chat, type: q.message.type } } } : {}),
        ...(q.inline ? { inline_message_id: q.inline } : {}),
      },
    });

  it('sends the game for /play, for the word, and for the link the game’s page gives', async () => {
    const before = bot.to('990301').length;
    await write(990_301, '/play');
    await write(990_301, 'Khelo!');
    await write(990_301, '/start play');
    expect(bot.games.filter((g) => g.chatId === '990301')).toEqual(Array.from({ length: 3 }, () => ({ chatId: '990301', shortName: 'supercricket', play: '🏏 Play SuperCricket', share: 'Play with friends' })));
    // The game is Telegram's own message: no card is sent beside it, and Bhai is not asked what "khelo" means.
    expect(bot.to('990301')).toHaveLength(before);
    expect(asked.some((a) => a.chatId === 990_301)).toBe(false);
  });

  it('sends a link that plays the same game while BotFather has no game yet, or the deployment has no secret to sign with', async () => {
    bot.gameRegistered = false;
    try {
      await write(990_302, '/play');
    } finally {
      bot.gameRegistered = true;
    }
    expect(last(990_302)).toEqual({
      chatId: '990302', html: true,
      text: '<b>🏏 SuperCricket with Bhai</b>\nEverybody bats the same balls today. Three wickets, every over asks for more, and the top score wears the Orange Cap. Free to play.',
      buttons: [[{ text: 'Play today’s balls', url: 'https://inrp2p.test/supercricket' }]],
    });
    const games = bot.games.length;
    await handleTelegramUpdate(deps({ gameSecret: null }), { update_id: ++updateId, message: { text: '/play', chat: { id: 990_302, type: 'private' } } });
    expect(bot.games).toHaveLength(games);
    expect(last(990_302).buttons).toEqual([[{ text: 'Play today’s balls', url: 'https://inrp2p.test/supercricket' }]]);
  });

  it('answers /play in a group it was added to, and nothing else said there', async () => {
    const games = bot.games.length;
    await write(-100_777, '/play', 'supergroup');
    await write(-100_777, '/play@inrp2p_test_bot', 'group');
    expect(bot.games.slice(games).map((g) => g.chatId)).toEqual(['-100777', '-100777']);
    // Another bot's command, the rate, a word, a question: not this bot's business in a group.
    for (const text of ['/play@some_other_bot', '/rate', 'play', '/start', 'what is the rate today?']) await write(-100_777, text, 'supergroup');
    expect(bot.games).toHaveLength(games + 2);
    expect(bot.to('-100777')).toEqual([]);
  });

  it('opens the game from its Play button in any chat, with a pass for that person and that message', async () => {
    await playPress({ from: 4242, message: { id: 9_001, chat: -100_777, type: 'supergroup' } });
    const group = bot.answers.at(-1)!;
    expect(group.text).toBeUndefined();
    expect(group.url).toMatch(/^https:\/\/inrp2p\.test\/supercricket#tg=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(passOf(group.url)).toMatchObject({ userId: 4242, chatId: -100_777, messageId: 9_001 });

    // Sent through `@bot` into a chat the bot is not in: only Telegram can place the message, and the pass says which.
    await playPress({ from: 4343, inline: 'AgAAAOk-AAB_x' });
    expect(passOf(bot.answers.at(-1)!.url)).toMatchObject({ userId: 4343, inlineMessageId: 'AgAAAOk-AAB_x' });
    expect(passOf(bot.answers.at(-1)!.url)?.chatId).toBeUndefined();

    // A press that names another game is answered with nothing to open.
    await playPress({ from: 4242, game: 'somebody-elses', message: { id: 9_001, chat: -100_777, type: 'supergroup' } });
    expect(bot.answers.at(-1)).toEqual({ pressId: `play-${updateId}`, text: undefined });
  });

  it('offers the game to any chat where somebody types @bot', async () => {
    const offered = bot.offered.length;
    await handleTelegramUpdate(deps(), { update_id: ++updateId, inline_query: { id: 'q-77', from: { id: 4242 } } });
    expect(bot.offered.slice(offered)).toEqual([{ queryId: 'q-77', shortName: 'supercricket' }]);
    // Not an inline query Telegram would send: nothing is answered.
    await handleTelegramUpdate(deps(), { update_id: ++updateId, inline_query: { from: { id: 4242 } } });
    expect(bot.offered).toHaveLength(offered + 1);
  });
});
