import { describe, expect, it } from 'vitest';
import { BotApiTelegram, BotApiWebhookAdmin, type NotificationDeliveryError, telegramFromEnv, telegramWebhookAdminFromEnv, telegramWebhookSecret } from '../src/index.ts';

const TOKEN = '123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const reply = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;

describe('the Telegram bot', () => {
  it('sends plain text with one button, and reads back the message id', async () => {
    let sent: { url: string; body: Record<string, unknown> } | null = null;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      sent = { url, body: JSON.parse(String(init.body)) as Record<string, unknown> };
      return new Response(JSON.stringify({ ok: true, result: { message_id: 42 } }), { status: 200 });
    }) as unknown as typeof fetch;
    const bot = new BotApiTelegram({ token: TOKEN, botUsername: 'inrp2p_alerts_bot', fetchImpl });
    expect(await bot.send({ chatId: '424242', text: 'New deal', button: { text: 'Open', url: 'https://app.inrp2p.com/desk' } })).toEqual({ messageId: '42' });
    expect(sent!.url).toBe(`https://api.telegram.org/bot${TOKEN}/sendMessage`);
    expect(sent!.body).toMatchObject({ chat_id: '424242', text: 'New deal', reply_markup: { inline_keyboard: [[{ text: 'Open', url: 'https://app.inrp2p.com/desk' }]] } });
    expect(sent!.body).not.toHaveProperty('parse_mode');
  });

  it('treats a blocked chat and a bad request as final, a rate limit or an outage as worth retrying', async () => {
    const outcome = async (status: number) => new BotApiTelegram({ token: TOKEN, botUsername: 'inrp2p_alerts_bot', fetchImpl: reply(status, { ok: false }) }).send({ chatId: '1', text: 'x' }).catch((e: NotificationDeliveryError) => ({ code: e.code, retryable: e.retryable }));
    expect(await outcome(403)).toEqual({ code: 'TELEGRAM_BLOCKED', retryable: false });
    expect(await outcome(400)).toEqual({ code: 'TELEGRAM_REJECTED_400', retryable: false });
    expect(await outcome(429)).toEqual({ code: 'TELEGRAM_429', retryable: true });
    expect(await outcome(502)).toEqual({ code: 'TELEGRAM_502', retryable: true });
  });

  it('sends a card in Telegram’s HTML with rows of links and presses, and no link preview', async () => {
    const posts: { method: string; body: Record<string, unknown> }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      posts.push({ method: url.split('/').pop()!, body: JSON.parse(String(init.body)) as Record<string, unknown> });
      return new Response(JSON.stringify({ ok: true, result: { message_id: 7 } }), { status: 200 });
    }) as unknown as typeof fetch;
    const bot = new BotApiTelegram({ token: TOKEN, botUsername: 'inrp2p_alerts_bot', fetchImpl });
    await bot.send({ chatId: '1', text: '🟠 <b>Your move</b>', html: true, buttons: [[{ text: 'Pay now', url: 'https://app.inrp2p.com/x' }, { text: '🔕 Not today', data: 'demand:rest' }], []], button: { text: 'ignored', url: 'https://app.inrp2p.com/y' } });
    expect(posts).toEqual([{ method: 'sendMessage', body: {
      chat_id: '1', text: '🟠 <b>Your move</b>', parse_mode: 'HTML', link_preview_options: { is_disabled: true },
      reply_markup: { inline_keyboard: [[{ text: 'Pay now', url: 'https://app.inrp2p.com/x' }, { text: '🔕 Not today', callback_data: 'demand:rest' }]] },
    } }]);
  });

  it('never loses an alert to markup Telegram cannot read: the same words go again, plain', async () => {
    const posts: Record<string, unknown>[] = [];
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      posts.push(body);
      return body.parse_mode
        ? new Response(JSON.stringify({ ok: false, description: "Bad Request: can't parse entities: Unsupported start tag \"x\"" }), { status: 400 })
        : new Response(JSON.stringify({ ok: true, result: { message_id: 8 } }), { status: 200 });
    }) as unknown as typeof fetch;
    const bot = new BotApiTelegram({ token: TOKEN, botUsername: 'inrp2p_alerts_bot', fetchImpl });
    expect(await bot.send({ chatId: '1', text: '<b>Rahul &amp; Co</b> &lt;OTC&gt;', html: true })).toEqual({ messageId: '8' });
    expect(posts).toHaveLength(2);
    expect(posts[1]).toEqual({ chat_id: '1', text: 'Rahul & Co <OTC>', link_preview_options: { is_disabled: true } });
    // Any other refusal is the refusal it was — not sent twice.
    posts.length = 0;
    const refused = new BotApiTelegram({ token: TOKEN, botUsername: 'inrp2p_alerts_bot', fetchImpl: (async (_u: string, init: RequestInit) => { posts.push(JSON.parse(String(init.body)) as Record<string, unknown>); return new Response(JSON.stringify({ ok: false, description: 'Bad Request: chat not found' }), { status: 400 }); }) as unknown as typeof fetch });
    await expect(refused.send({ chatId: '1', text: '<b>x</b>', html: true })).rejects.toMatchObject({ code: 'TELEGRAM_REJECTED_400' });
    expect(posts).toHaveLength(1);
  });

  it('changes its own message in place — its words, or only its buttons — and a change to nothing is no failure', async () => {
    const posts: { method: string; body: Record<string, unknown> }[] = [];
    let answer: { status: number; body: unknown } = { status: 200, body: { ok: true, result: true } };
    const fetchImpl = (async (url: string, init: RequestInit) => {
      posts.push({ method: url.split('/').pop()!, body: JSON.parse(String(init.body)) as Record<string, unknown> });
      return new Response(JSON.stringify(answer.body), { status: answer.status });
    }) as unknown as typeof fetch;
    const bot = new BotApiTelegram({ token: TOKEN, botUsername: 'inrp2p_alerts_bot', fetchImpl });
    await bot.edit({ chatId: '1', messageId: '55', text: '📈 <b>₹99.10</b>', html: true, buttons: [[{ text: '↻ Refresh', data: 'rate:refresh' }]] });
    await bot.edit({ chatId: '1', messageId: '56', buttons: [[{ text: 'Wake me', data: 'demand:wake' }]] });
    await bot.edit({ chatId: '1', messageId: '57' });
    expect(posts).toEqual([
      { method: 'editMessageText', body: { chat_id: '1', message_id: 55, text: '📈 <b>₹99.10</b>', parse_mode: 'HTML', link_preview_options: { is_disabled: true }, reply_markup: { inline_keyboard: [[{ text: '↻ Refresh', callback_data: 'rate:refresh' }]] } } },
      { method: 'editMessageReplyMarkup', body: { chat_id: '1', message_id: 56, reply_markup: { inline_keyboard: [[{ text: 'Wake me', callback_data: 'demand:wake' }]] } } },
      // No buttons left: the row is cleared.
      { method: 'editMessageReplyMarkup', body: { chat_id: '1', message_id: 57, reply_markup: { inline_keyboard: [] } } },
    ]);
    answer = { status: 400, body: { ok: false, description: 'Bad Request: message is not modified: specified new message content and reply markup are exactly the same' } };
    await expect(bot.edit({ chatId: '1', messageId: '55', text: 'same' })).resolves.toBeUndefined();
    answer = { status: 400, body: { ok: false, description: "Bad Request: message can't be edited" } };
    await expect(bot.edit({ chatId: '1', messageId: '55', text: 'x' })).rejects.toMatchObject({ code: 'TELEGRAM_REJECTED_400' });
  });

  it('answers a press, briefly, and shows "typing…" without ever failing for it', async () => {
    const posts: { method: string; body: Record<string, unknown> }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      posts.push({ method: url.split('/').pop()!, body: JSON.parse(String(init.body)) as Record<string, unknown> });
      return new Response(JSON.stringify({ ok: true, result: true }), { status: 200 });
    }) as unknown as typeof fetch;
    const bot = new BotApiTelegram({ token: TOKEN, botUsername: 'inrp2p_alerts_bot', fetchImpl });
    await bot.answerPress('press-1', `Quiet until 09:00 ${'.'.repeat(300)}`);
    await bot.answerPress('press-2');
    await bot.typing('1');
    expect(posts[0]!.method).toBe('answerCallbackQuery');
    expect((posts[0]!.body.text as string).length).toBe(200);
    expect(posts[1]).toEqual({ method: 'answerCallbackQuery', body: { callback_query_id: 'press-2' } });
    expect(posts[2]).toEqual({ method: 'sendChatAction', body: { chat_id: '1', action: 'typing' } });
    const down = new BotApiTelegram({ token: TOKEN, botUsername: 'inrp2p_alerts_bot', fetchImpl: (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch });
    await expect(down.typing('1')).resolves.toBeUndefined();
  });

  it('sends its game with a Play button first, offers it to any chat, opens it from a press and keeps the chat’s table (ADR 0051)', async () => {
    const posts: { method: string; body: Record<string, unknown> }[] = [];
    let answer: (method: string, body: Record<string, unknown>) => { status: number; body: unknown } = () => ({ status: 200, body: { ok: true, result: { message_id: 77 } } });
    const fetchImpl = (async (url: string, init: RequestInit) => {
      const method = url.split('/').pop()!;
      const body = JSON.parse(String(init.body)) as Record<string, unknown>;
      posts.push({ method, body });
      const out = answer(method, body);
      return new Response(JSON.stringify(out.body), { status: out.status });
    }) as unknown as typeof fetch;
    const bot = new BotApiTelegram({ token: TOKEN, botUsername: 'inrp2p_alerts_bot', fetchImpl });

    expect(await bot.sendGame({ chatId: '1', shortName: 'supercricket', play: 'Play', share: 'Play with friends' })).toEqual({ messageId: '77' });
    expect(posts).toEqual([{ method: 'sendGame', body: { chat_id: '1', game_short_name: 'supercricket', reply_markup: { inline_keyboard: [[{ text: 'Play', callback_game: {} }], [{ text: 'Play with friends', switch_inline_query: '' }]] } } }]);

    // A bot without inline mode cannot offer its game to another chat: the game goes again with its Play button alone.
    posts.length = 0;
    answer = (_method, body) => (JSON.stringify(body).includes('switch_inline_query') ? { status: 400, body: { ok: false, description: 'Bad Request: BUTTON_TYPE_INVALID' } } : { status: 200, body: { ok: true, result: { message_id: 78 } } });
    expect(await bot.sendGame({ chatId: '1', shortName: 'supercricket', play: 'Play', share: 'Play with friends' })).toEqual({ messageId: '78' });
    expect(posts.map((p) => (p.body.reply_markup as { inline_keyboard: unknown[] }).inline_keyboard.length)).toEqual([2, 1]);
    // BotFather has no game of that name: refused, for the caller to send a link instead.
    answer = () => ({ status: 400, body: { ok: false, description: 'Bad Request: wrong game short name specified' } });
    await expect(bot.sendGame({ chatId: '1', shortName: 'supercricket', play: 'Play' })).rejects.toMatchObject({ code: 'TELEGRAM_REJECTED_400' });

    posts.length = 0;
    answer = () => ({ status: 200, body: { ok: true, result: true } });
    await bot.answerInlineGame('q-1', 'supercricket');
    await bot.answerPress('press-9', undefined, 'https://inrp2p.com/supercricket#tg=abc');
    await bot.setGameScore({ userId: '4242', score: 96, chatId: '-1001', messageId: '77' });
    await bot.setGameScore({ userId: '4242', score: 96, inlineMessageId: 'AgAAAOk' });
    expect(posts).toEqual([
      { method: 'answerInlineQuery', body: { inline_query_id: 'q-1', results: [{ type: 'game', id: 'supercricket', game_short_name: 'supercricket' }], cache_time: 300 } },
      { method: 'answerCallbackQuery', body: { callback_query_id: 'press-9', url: 'https://inrp2p.com/supercricket#tg=abc' } },
      { method: 'setGameScore', body: { user_id: 4242, score: 96, chat_id: -1001, message_id: 77 } },
      { method: 'setGameScore', body: { user_id: 4242, score: 96, inline_message_id: 'AgAAAOk' } },
    ]);
    // Telegram keeps a person's best: a score no higher changes nothing, and is no failure. Anything else is.
    answer = () => ({ status: 400, body: { ok: false, description: 'Bad Request: BOT_SCORE_NOT_MODIFIED' } });
    await expect(bot.setGameScore({ userId: '4242', score: 10, chatId: '-1001', messageId: '77' })).resolves.toBeUndefined();
    answer = () => ({ status: 400, body: { ok: false, description: 'Bad Request: MESSAGE_ID_INVALID' } });
    await expect(bot.setGameScore({ userId: '4242', score: 10, chatId: '-1001', messageId: '1' })).rejects.toMatchObject({ code: 'TELEGRAM_REJECTED_400' });
  });

  it('is configured only with a token and a username; the webhook only with a long secret', () => {
    expect(telegramFromEnv({})).toBeNull();
    expect(telegramFromEnv({ TELEGRAM_BOT_TOKEN: TOKEN })).toBeNull();
    expect(telegramFromEnv({ TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_BOT_USERNAME: '@inrp2p_alerts_bot' })?.botUsername).toBe('inrp2p_alerts_bot');
    expect(() => telegramFromEnv({ TELEGRAM_BOT_TOKEN: 'nope', TELEGRAM_BOT_USERNAME: 'inrp2p_alerts_bot' })).toThrow(/bot token/);
    expect(telegramWebhookSecret({ TELEGRAM_WEBHOOK_SECRET: 'short' })).toBeNull();
    expect(telegramWebhookSecret({ TELEGRAM_WEBHOOK_SECRET: 'local-webhook-secret-0123456789abcdef' })).toBe('local-webhook-secret-0123456789abcdef'); // secret-scan:allow — a fixture, not a secret
  });
});

describe('where Telegram delivers the bot’s updates', () => {
  const SECRET = 'a'.repeat(32);
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const api = (result: unknown, status = 200, ok = true) =>
    (async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) as Record<string, unknown> });
      return new Response(JSON.stringify(ok ? { ok: true, result } : { ok: false, description: result }), { status });
    }) as unknown as typeof fetch;

  it('reads the address, what waits, and Telegram’s own words for the last failure', async () => {
    const admin = new BotApiWebhookAdmin({ token: TOKEN, secret: SECRET, fetchImpl: api({ url: 'https://www.inrp2p.com/api/telegram/webhook', pending_update_count: 3, last_error_date: 1_796_120_000, last_error_message: 'Wrong response from the webhook: 308 Permanent Redirect' }) });
    expect(await admin.info()).toEqual({ url: 'https://www.inrp2p.com/api/telegram/webhook', pending: 3, lastError: 'Wrong response from the webhook: 308 Permanent Redirect', lastErrorAt: new Date(1_796_120_000_000).toISOString(), pressesReach: true, inlineReaches: true });
    // No webhook at all is an empty address, not an error.
    expect(await new BotApiWebhookAdmin({ token: TOKEN, secret: SECRET, fetchImpl: api({ url: '', pending_update_count: 0 }) }).info()).toEqual({ url: null, pending: 0, lastError: null, lastErrorAt: null, pressesReach: true, inlineReaches: true });
    // Registered for messages alone (before ADR 0042), presses of the bot's buttons never arrive.
    expect((await new BotApiWebhookAdmin({ token: TOKEN, secret: SECRET, fetchImpl: api({ url: 'https://inrp2p.com/api/telegram/webhook', allowed_updates: ['message'] }) }).info()).pressesReach).toBe(false);
    // Registered before the game (ADR 0051): presses arrive, `@bot` typed in a chat does not.
    expect(await new BotApiWebhookAdmin({ token: TOKEN, secret: SECRET, fetchImpl: api({ url: 'https://inrp2p.com/api/telegram/webhook', allowed_updates: ['message', 'callback_query'] }) }).info()).toMatchObject({ pressesReach: true, inlineReaches: false });
  });

  it('registers only the deployment’s own webhook, with its secret, for messages, button presses and inline queries', async () => {
    calls.length = 0;
    const admin = new BotApiWebhookAdmin({ token: TOKEN, secret: SECRET, fetchImpl: api(true) });
    await admin.point('https://inrp2p.com/api/telegram/webhook');
    expect(calls).toEqual([{ url: `https://api.telegram.org/bot${TOKEN}/setWebhook`, body: { url: 'https://inrp2p.com/api/telegram/webhook', secret_token: SECRET, allowed_updates: ['message', 'callback_query', 'inline_query'] } }]);
    // Never another path, another scheme or someone else's address with a path of its own.
    for (const bad of ['http://inrp2p.com/api/telegram/webhook', 'https://inrp2p.com/api/telegram/webhook?x=1', 'https://inrp2p.com/elsewhere', 'https://evil.example/api/telegram/webhook/extra']) {
      await expect(admin.point(bad)).rejects.toThrow(/own \/api\/telegram\/webhook/);
    }
    expect(calls).toHaveLength(1);
  });

  it('says Telegram’s refusal in its own words, and never the token', async () => {
    const admin = new BotApiWebhookAdmin({ token: TOKEN, secret: SECRET, fetchImpl: api('Unauthorized', 401, false) });
    const error = await admin.info().catch((e: Error) => e);
    expect((error as Error).message).toBe('Telegram refused getWebhookInfo: 401 Unauthorized');
    expect((error as Error).message).not.toContain(TOKEN);
  });

  it('reads the menu the bot shows, and presents the bot part by part, its name only when it differs', async () => {
    const posts: { method: string; body: Record<string, unknown> }[] = [];
    const named = (name: string, refuse: string[] = []) =>
      (async (url: string, init: RequestInit) => {
        const method = url.split('/').pop()!;
        posts.push({ method, body: JSON.parse(String(init.body)) as Record<string, unknown> });
        if (refuse.includes(method)) return new Response(JSON.stringify({ ok: false, description: 'Too Many Requests: retry after 9' }), { status: 429 });
        if (method === 'getMyName') return new Response(JSON.stringify({ ok: true, result: { name } }), { status: 200 });
        if (method === 'getMyCommands') return new Response(JSON.stringify({ ok: true, result: [{ command: 'rate', description: 'Today’s USDT rate' }, { nope: 1 }] }), { status: 200 });
        return new Response(JSON.stringify({ ok: true, result: true }), { status: 200 });
      }) as unknown as typeof fetch;
    const profile = { name: 'INRP2P · Bhai', description: 'Hi, I am Bhai.', shortDescription: 'Your deals, as they move.', commands: [{ command: 'rate', description: 'Today’s USDT rate' }, { command: 'help', description: 'What I can do' }] };

    expect(await new BotApiWebhookAdmin({ token: TOKEN, secret: SECRET, fetchImpl: named('x') }).commands()).toEqual([{ command: 'rate', description: 'Today’s USDT rate' }]);

    posts.length = 0;
    await new BotApiWebhookAdmin({ token: TOKEN, secret: SECRET, fetchImpl: named('INRP2P Alerts') }).applyProfile(profile);
    expect(posts.map((p) => p.method)).toEqual(['setMyCommands', 'setChatMenuButton', 'setMyDescription', 'setMyShortDescription', 'getMyName', 'setMyName']);
    expect(posts[0]!.body).toEqual({ commands: profile.commands });
    expect(posts[1]!.body).toEqual({ menu_button: { type: 'commands' } });
    expect(posts[5]!.body).toEqual({ name: 'INRP2P · Bhai' });

    // Already named so: the name is left alone (Telegram allows only a few changes a day).
    posts.length = 0;
    await new BotApiWebhookAdmin({ token: TOKEN, secret: SECRET, fetchImpl: named('INRP2P · Bhai') }).applyProfile(profile);
    expect(posts.map((p) => p.method)).not.toContain('setMyName');

    // A refused part does not stop the rest; what was refused is named at the end.
    posts.length = 0;
    const error = await new BotApiWebhookAdmin({ token: TOKEN, secret: SECRET, fetchImpl: named('INRP2P Alerts', ['setMyName']) }).applyProfile(profile).catch((e: Error) => e);
    expect((error as Error).message).toBe('name: Telegram refused setMyName: 429 Too Many Requests: retry after 9');
    expect(posts.map((p) => p.method)).toEqual(['setMyCommands', 'setChatMenuButton', 'setMyDescription', 'setMyShortDescription', 'getMyName', 'setMyName']);

    // Nothing Telegram would refuse is sent at all.
    posts.length = 0;
    const admin = new BotApiWebhookAdmin({ token: TOKEN, secret: SECRET, fetchImpl: named('x') });
    await expect(admin.applyProfile({ ...profile, commands: [{ command: 'Rate', description: 'x' }] })).rejects.toThrow(/\/Rate is not a command/);
    await expect(admin.applyProfile({ ...profile, shortDescription: 'x'.repeat(121) })).rejects.toThrow(/longer than Telegram takes/);
    expect(posts).toHaveLength(0);
  });

  it('exists only with both the bot’s token and the webhook’s secret', () => {
    expect(telegramWebhookAdminFromEnv({})).toBeNull();
    expect(telegramWebhookAdminFromEnv({ TELEGRAM_BOT_TOKEN: TOKEN })).toBeNull();
    expect(telegramWebhookAdminFromEnv({ TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_WEBHOOK_SECRET: 'short' })).toBeNull();
    expect(telegramWebhookAdminFromEnv({ TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_WEBHOOK_SECRET: SECRET })).not.toBeNull();
  });
});

