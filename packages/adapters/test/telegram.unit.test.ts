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
    expect(await admin.info()).toEqual({ url: 'https://www.inrp2p.com/api/telegram/webhook', pending: 3, lastError: 'Wrong response from the webhook: 308 Permanent Redirect', lastErrorAt: new Date(1_796_120_000_000).toISOString() });
    // No webhook at all is an empty address, not an error.
    expect(await new BotApiWebhookAdmin({ token: TOKEN, secret: SECRET, fetchImpl: api({ url: '', pending_update_count: 0 }) }).info()).toEqual({ url: null, pending: 0, lastError: null, lastErrorAt: null });
  });

  it('registers only the deployment’s own webhook, with its secret, for messages alone', async () => {
    calls.length = 0;
    const admin = new BotApiWebhookAdmin({ token: TOKEN, secret: SECRET, fetchImpl: api(true) });
    await admin.point('https://inrp2p.com/api/telegram/webhook');
    expect(calls).toEqual([{ url: `https://api.telegram.org/bot${TOKEN}/setWebhook`, body: { url: 'https://inrp2p.com/api/telegram/webhook', secret_token: SECRET, allowed_updates: ['message'] } }]);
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

  it('exists only with both the bot’s token and the webhook’s secret', () => {
    expect(telegramWebhookAdminFromEnv({})).toBeNull();
    expect(telegramWebhookAdminFromEnv({ TELEGRAM_BOT_TOKEN: TOKEN })).toBeNull();
    expect(telegramWebhookAdminFromEnv({ TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_WEBHOOK_SECRET: 'short' })).toBeNull();
    expect(telegramWebhookAdminFromEnv({ TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_WEBHOOK_SECRET: SECRET })).not.toBeNull();
  });
});

