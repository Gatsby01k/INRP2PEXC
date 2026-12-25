import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { type P2pRelay, rupeesMicro } from '@inrp2p/adapters';
import { FakeTelegram } from '@inrp2p/adapters/testing';
import { executeCommand } from '@inrp2p/commands';
import { type ActorRef, type Db, pgErrorCode } from '@inrp2p/db';
import { type TestDatabase, createTestDatabase } from '@inrp2p/db/testing';
import type { RateAlertAsk } from '@inrp2p/kernel';
import { type OutboxHandler, dispatchOutbox } from '@inrp2p/outbox';
import { runMarketReferenceRefresh } from '@inrp2p/quotes';
import { type RateAlertChannel, askRateAlert, raiseRateAlerts, rateAlertHandler, stopRateAlerts, tellRateAlert } from '@inrp2p/robot';
import { buildTaskList } from '../../apps/worker/src/tasks.ts';
import { SYSTEM_ACTOR } from './support.ts';

/**
 * "Tell me when 1 USDT is ₹104" (ADR 0056), on a real database: what the table takes, what a chat may ask for, which
 * reading of the market reaches an alert, and one message for it however often anything is repeated.
 */
const r = (decimal: string) => rupeesMicro(decimal, 'test');
const ist = (day: string, time: string) => new Date(`${day}T${time}:00+05:30`);
const dbCode = (p: Promise<unknown>) => p.then(() => null, (e) => pgErrorCode(e) ?? e);
const NOON = ist('2027-01-12', '12:00');

let t: TestDatabase;
/** Two connections on one pinned clock. */
let one: Awaited<ReturnType<TestDatabase['pinnedClock']>>;
let two: typeof one;
let db: Db;
let bot: FakeTelegram;
let channel: RateAlertChannel;
let handler: OutboxHandler;
let chat = 7_000_000_000;

/** A market reading is timed by the wall clock on purpose: it is moved to the pinned moment, as if read right then. */
const readAt = (at: ReturnType<typeof sql>) => asOwner(sql`update rate_snapshot set effective_at = ${at} where kind = 'REFERENCE'`);
const setTime = async (at: Date) => {
  await one.set(at);
  await two.set(at);
  await readAt(sql`${at}`);
};
const asOwner = (statement: ReturnType<typeof sql>) => t.owner.transaction().execute(async (tx) => {
  await sql`set local session_replication_role = replica`.execute(tx);
  await statement.execute(tx);
});
let time = NOON;
/** The market is read: `bid` is what its buyers pay a seller, `ask` what its sellers ask a buyer. */
const market = async (bid: string, ask: string, feed: 'P2P' | 'CARRIED' | 'BOOKS' = 'P2P') => {
  const sides = { bidMicro: r(bid), askMicro: r(ask) };
  await readAt(sql`now() - interval '1 second'`);
  const out = await runMarketReferenceRefresh(t.worker, async () => ({ ...sides, source: 'market: test', feed, books: sides }));
  expect(out.skipped).toEqual([]);
  await setTime(time);
};
const at = async (when: Date) => {
  time = when;
  await setTime(when);
};

const ask = (chatId: number, price: string, over: Partial<RateAlertAsk> = {}, key: string = randomUUID(), actor: ActorRef = SYSTEM_ACTOR) =>
  executeCommand(db, askRateAlert(), {
    name: 'rate_alert.ask', actor, idempotencyKey: key, financial: false,
    payload: { chatId: String(chatId), direction: 'SELL_USDT', priceMicro: r(price), lang: 'en', amount: null, ...over },
  }).then((o) => o.result);
const stop = (chatId: number) => executeCommand(db, stopRateAlerts(), { name: 'rate_alert.stop', actor: SYSTEM_ACTOR, payload: { chatId: String(chatId) }, idempotencyKey: randomUUID(), financial: false }).then((o) => o.result);
const alerts = (chatId: number) => db.selectFrom('rate_alert').select(['id', 'direction', 'price_micro', 'status']).where('chat_id', '=', BigInt(chatId)).orderBy('created_at').orderBy('id').execute();
const waiting = async (chatId: number) => (await alerts(chatId)).map((a) => `${a.direction === 'SELL_USDT' ? 'sell' : 'buy'} ${a.price_micro / 10_000n}`);
const all = (ids: readonly string[]) => db.selectFrom('rate_alert').selectAll().where('id', 'in', [...ids]).orderBy('created_at').orderBy('id').execute();
const row = async (id: string) => (await all([id]))[0]!;
const rest: OutboxHandler = { name: 'the_rest', handles: (type) => type !== 'rate_alert.reached', run: async () => {} };
const dispatch = () => dispatchOutbox(t.worker, [handler, rest]);
/** What the worker does with every reading of the market. */
const round = async () => {
  const out = await raiseRateAlerts(db);
  await dispatch();
  return out;
};
const raisedEvents = () => t.worker.selectFrom('outbox_event').select(['aggregate_id', 'payload']).where('type', '=', 'rate_alert.reached').where('dispatched_at', 'is', null).execute();
const texts = (chatId: number) => bot.to(String(chatId)).map((m) => m.text);

beforeAll(async () => {
  t = await createTestDatabase('rate_alert');
  one = await t.pinnedClock();
  two = await t.pinnedClock();
  db = one.db;
});
afterAll(async () => t.close());
beforeEach(async () => {
  bot = new FakeTelegram();
  channel = { adapter: bot, linkBase: 'https://app.inrp2p.test' };
  handler = rateAlertHandler(two.db, channel);
  chat += 100;
  await asOwner(sql`update rate_alert set status = 'STOPPED', chat_id = null where chat_id is not null`);
  await at(NOON);
  await market('103.02', '103.72');
  await dispatch();
});

describe('the table (migration 0071)', () => {
  const values = (over: Record<string, unknown> = {}) => ({ chat_id: BigInt(chat), direction: 'SELL_USDT' as const, price_micro: r('104'), lang: 'en' as const, expires_at: new Date(NOON.getTime() + 86_400_000), ...over });
  const insert = (over: Record<string, unknown> = {}) => db.insertInto('rate_alert').values(values(over)).returning('id').executeTakeFirstOrThrow();

  it('takes a price in whole paise, an amount with its currency, and an end after its beginning', async () => {
    for (const bad of [
      { price_micro: 0n }, { price_micro: r('104') + 1n }, { direction: 'SELL' }, { lang: 'ta' }, { amount_minor: 5_000_000n }, { currency: 'USDT' },
      { amount_minor: 0n, currency: 'USDT' }, { expires_at: NOON }, { chat_id: null }, { status: 'SENT' }, { status: 'STOPPED' },
      // Never a third message, nor a try that nobody knows the time of.
      { tries: 3, tried_at: NOON }, { tries: 1 }, { tried_at: NOON }, { status: 'SENT', chat_id: null, sent_at: NOON, provider_message_id: '1' },
    ]) expect(await dbCode(insert(bad)), JSON.stringify(bad, (_, v) => (typeof v === 'bigint' ? String(v) : v))).toBe('23514');
    expect(await dbCode(insert({ amount_minor: 5n, currency: 'TRX2' }))).toBe('23503');
    await insert({ amount_minor: 500_000_000n, currency: 'USDT' });
  });

  it('keeps one open alert per price of a chat, and whose chat it is only while it is open', async () => {
    const { id } = await insert();
    expect(await dbCode(insert())).toBe('23505');
    await insert({ direction: 'BUY_USDT' });
    const change = (set: Record<string, unknown>) => dbCode(db.updateTable('rate_alert').set(set).where('id', '=', id).execute());
    expect(await change({ status: 'STOPPED' })).toBe('23514');
    expect(await change({ status: 'SENT', chat_id: null })).toBe('23514');
    expect(await change({ status: 'STOPPED', chat_id: null })).toBeNull();
    // Its price is free again, and what has ended stays ended.
    await insert();
    expect(await change({ status: 'WAITING', chat_id: BigInt(chat + 1) })).toMatch(/^IX/);
  });

  it('is never rewritten or emptied, and a report never learns whose chat it was', async () => {
    const { id } = await insert();
    for (const set of [sql`price_micro = 1`, sql`lang = 'hi'`, sql`expires_at = now()`, sql`created_at = now()`]) {
      expect(await dbCode(sql`update rate_alert set ${set} where id = ${id}::uuid`.execute(db))).toBe('42501');
      // Nor by the owner of the tables: the trigger holds what the grant does not reach.
      expect(await dbCode(sql`update rate_alert set ${set} where id = ${id}::uuid`.execute(t.owner))).toMatch(/^IX/);
    }
    expect(await dbCode(sql`delete from rate_alert`.execute(db))).toBe('42501');
    expect(await dbCode(sql`delete from rate_alert`.execute(t.owner))).toMatch(/^IX/);
    const report = (columns: string) => dbCode(t.owner.transaction().execute(async (tx) => {
      await sql`set local role inrp2p_readonly`.execute(tx);
      await sql`select ${sql.raw(columns)} from rate_alert`.execute(tx);
    }));
    expect(await report('id, direction, price_micro, lang, amount_minor, currency, status, created_at, expires_at, sent_at, last_error')).toBeNull();
    expect(await report('chat_id')).toBe('42501');
    expect(await report('provider_message_id')).toBe('42501');
  });
});

describe('a chat asks', () => {
  it('and the alert waits thirty days; the same message from Telegram twice asks once', async () => {
    const key = randomUUID();
    const answer = await ask(chat, '104', { amount: { currency: 'USDT', minor: 500_000_000n }, lang: 'hg' }, key);
    expect(answer).toEqual({ kept: true, marketMicro: r('103.02'), droppedMicro: null });
    expect(await ask(chat, '104', { amount: { currency: 'USDT', minor: 500_000_000n }, lang: 'hg' }, key)).toEqual(answer);
    const [only, ...more] = await alerts(chat);
    expect(more).toEqual([]);
    expect(await row(only!.id)).toMatchObject({
      chat_id: BigInt(chat), direction: 'SELL_USDT', price_micro: r('104'), lang: 'hg', amount_minor: 500_000_000n, currency: 'USDT', status: 'WAITING',
      created_at: NOON, expires_at: new Date(NOON.getTime() + 30 * 86_400_000), sent_at: null, last_error: null,
    });
    const events = await db.selectFrom('audit_event').select(['action', 'after']).where('entity_id', '=', only!.id).execute();
    expect(events).toEqual([{ action: 'rate_alert.asked', after: { status: 'WAITING', direction: 'SELL_USDT', price_micro: '104000000', lang: 'hg' } }]);
  });

  it('for the same price again: one alert, its days counted from now', async () => {
    await ask(chat, '104');
    await at(ist('2027-01-20', '12:00'));
    expect(await ask(chat, '104', { lang: 'hi' })).toMatchObject({ kept: true, droppedMicro: null });
    const [only, ...more] = await alerts(chat);
    expect(more).toEqual([]);
    expect(await row(only!.id)).toMatchObject({ lang: 'hi', expires_at: ist('2027-02-19', '12:00') });
    // The same price on the other side is another alert.
    await ask(chat, '103', { direction: 'BUY_USDT' });
    expect(await waiting(chat)).toEqual(['sell 10400', 'buy 10300']);
  });

  it('for a fourth: the oldest gives way, and the answer says which', async () => {
    for (const [i, price] of ['104', '104.50', '105'].entries()) {
      await at(new Date(NOON.getTime() + i * 60_000));
      expect(await ask(chat, price)).toMatchObject({ droppedMicro: null });
    }
    await at(new Date(NOON.getTime() + 3 * 60_000));
    expect(await ask(chat, '105.50')).toEqual({ kept: true, marketMicro: r('103.02'), droppedMicro: r('104') });
    expect(await waiting(chat)).toEqual(['sell 10450', 'sell 10500', 'sell 10550']);
    // Another chat's three are its own.
    expect(await ask(chat + 1, '105')).toMatchObject({ droppedMicro: null });
    expect(await waiting(chat)).toHaveLength(3);
  });

  it('for a price the market has: told at once, and nothing is left that would say it again', async () => {
    await ask(chat, '103.50');
    await ask(chat, '105');
    await ask(chat, '103', { direction: 'BUY_USDT' });
    await market('104.20', '104.60');
    expect(await ask(chat, '104')).toEqual({ kept: false, marketMicro: r('104.20') });
    expect(await waiting(chat)).toEqual(['sell 10500', 'buy 10300']);
    expect(await ask(chat, '104.60', { direction: 'BUY_USDT' })).toEqual({ kept: false, marketMicro: r('104.60') });
    expect(await ask(chat, '104.59', { direction: 'BUY_USDT' })).toMatchObject({ kept: true });
  });

  it('while the P2P market itself cannot be read: the alert waits, and nobody is told what the books say', async () => {
    await market('103.90', '104.10', 'CARRIED');
    expect(await ask(chat, '103.50')).toEqual({ kept: true, marketMicro: null, droppedMicro: null });
    // Not there yet by any reading: today's rate is said as the site says it.
    expect(await ask(chat, '104.50')).toMatchObject({ kept: true, marketMicro: r('103.90') });
    await readAt(sql`${new Date(time.getTime() - 2 * 86_400_000)}`);
    expect(await ask(chat, '105')).toEqual({ kept: true, marketMicro: null, droppedMicro: null });
  });

  it('to stop: every alert of the chat ends, its number is erased, and the last one says in which language', async () => {
    await ask(chat, '104');
    await at(new Date(NOON.getTime() + 60_000));
    await ask(chat, '102', { direction: 'BUY_USDT', lang: 'hi' });
    await ask(chat + 1, '104');
    const ids = (await alerts(chat)).map((a) => a.id);
    expect(await stop(chat)).toEqual({ stopped: 2, lang: 'hi' });
    expect((await all(ids)).map((a) => [a.status, a.chat_id])).toEqual([['STOPPED', null], ['STOPPED', null]]);
    expect(await waiting(chat + 1)).toEqual(['sell 10400']);
    expect(await stop(chat)).toEqual({ stopped: 0, lang: 'en' });
  });

  it('through the bot alone: a person signed in to INRP2P cannot ask for somebody’s chat', async () => {
    await expect(ask(chat, '104', {}, randomUUID(), { type: 'CLIENT_USER', id: randomUUID(), surface: 'CLIENT' } as unknown as ActorRef)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect(await alerts(chat)).toEqual([]);
  });
});

describe('the market comes to a price', () => {
  it('at or over it for a seller, at or under it for a buyer; the rest go on waiting', async () => {
    await ask(chat, '103.50');
    await ask(chat + 1, '103.51');
    await ask(chat + 2, '103.60', { direction: 'BUY_USDT' });
    await ask(chat + 3, '103.59', { direction: 'BUY_USDT' });
    expect(await raiseRateAlerts(db)).toEqual({ raised: 0, ended: 0 });
    await market('103.50', '103.60');
    expect(await raiseRateAlerts(db)).toEqual({ raised: 2, ended: 0 });
    expect(await raiseRateAlerts(db)).toEqual({ raised: 0, ended: 0 });
    const status = async (c: number) => (await alerts(c)).map((a) => a.status);
    expect([await status(chat), await status(chat + 1), await status(chat + 2), await status(chat + 3)]).toEqual([['REACHED'], ['WAITING'], ['REACHED'], ['WAITING']]);
    // One event each, and nothing in it but which alert it is.
    const events = await raisedEvents();
    expect(events.map((e) => e.payload)).toEqual(events.map((e) => ({ alertId: e.aggregate_id })));
    expect(events.map((e) => e.aggregate_id).sort()).toEqual([(await alerts(chat))[0]!.id, (await alerts(chat + 2))[0]!.id].sort());
  });

  it('only when the P2P market itself was read: a carried level is an estimate, and the books stand under it', async () => {
    await ask(chat, '101', { direction: 'BUY_USDT' });
    await ask(chat + 1, '104');
    await market('99.10', '99.20', 'BOOKS');
    expect(await round()).toMatchObject({ raised: 0 });
    await market('103.40', '104.05', 'P2P');
    await market('104.10', '104.20', 'CARRIED');
    expect(await round()).toMatchObject({ raised: 0 });
    // Nor on a reading too old to price a deal on.
    await market('104.10', '104.20');
    await readAt(sql`${new Date(time.getTime() - 86_400_000)}`);
    expect(await round()).toMatchObject({ raised: 0 });
    expect(bot.sent).toEqual([]);
    await setTime(time);
    expect(await round()).toMatchObject({ raised: 1 });
    expect(bot.sent.map((m) => m.chatId)).toEqual([String(chat + 1)]);
  });

  it('for several alerts of one chat: one message, and it is the best price’s', async () => {
    for (const price of ['103.50', '104', '106']) await ask(chat, price);
    await market('104.35', '104.60');
    expect(await round()).toEqual({ raised: 1, ended: 0 });
    expect(texts(chat)).toEqual([expect.stringContaining('You asked me to write at ₹104.')]);
    expect(await waiting(chat)).toEqual(['sell 10600']);
    expect(await round()).toEqual({ raised: 0, ended: 0 });
    expect(bot.sent).toHaveLength(1);
  });

  it('and not while new deals are paused', async () => {
    await ask(chat, '103.50');
    await market('104', '104.10');
    const newBusiness = (to: 'OPEN' | 'PAUSED') => sql`insert into trading_control (new_business, reason, set_by, set_at) values (${to}, 'the test of a pause', 'SYSTEM:test', clock_timestamp())`.execute(t.owner);
    await newBusiness('PAUSED');
    expect(await round()).toEqual({ raised: 0, ended: 0 });
    // Asked for now, it waits as well: there is no deal to send anybody to.
    expect(await ask(chat + 1, '103.60')).toEqual({ kept: true, marketMicro: null, droppedMicro: null });
    // Paused between the reading and the message: the message does not go.
    await newBusiness('OPEN');
    expect(await raiseRateAlerts(db)).toEqual({ raised: 2, ended: 0 });
    await newBusiness('PAUSED');
    await dispatch();
    expect(bot.sent).toEqual([]);
    await newBusiness('OPEN');
    expect(await round()).toEqual({ raised: 2, ended: 0 });
    expect(bot.sent).toHaveLength(2);
  });

  it('nobody’s price in thirty days: the alert ends by itself, without a word', async () => {
    await ask(chat, '104');
    const id = (await alerts(chat))[0]!.id;
    await at(new Date(NOON.getTime() + 30 * 86_400_000 - 1_000));
    expect(await round()).toEqual({ raised: 0, ended: 0 });
    await at(new Date(NOON.getTime() + 30 * 86_400_000));
    await market('104.20', '104.60');
    expect(await round()).toEqual({ raised: 0, ended: 1 });
    expect(await row(id)).toMatchObject({ status: 'EXPIRED', chat_id: null, sent_at: null });
    expect(bot.sent).toEqual([]);
  });
});

describe('the night in India', () => {
  it('is quiet: a price that came at night is told at eight, if it is still there', async () => {
    await ask(chat, '103.50');
    await ask(chat + 1, '104');
    await at(ist('2027-01-12', '23:00'));
    await market('104.10', '104.20');
    expect(await round()).toEqual({ raised: 0, ended: 0 });
    await at(ist('2027-01-13', '07:55'));
    expect(await round()).toEqual({ raised: 0, ended: 0 });
    // By morning the market has come down past one of the two.
    await at(ist('2027-01-13', '08:00'));
    await market('103.60', '103.90');
    expect(await round()).toEqual({ raised: 1, ended: 0 });
    expect(bot.sent.map((m) => m.chatId)).toEqual([String(chat)]);
    expect(await waiting(chat + 1)).toEqual(['sell 10400']);
  });

  it('is not for whoever asked in it: they are up, and are told the same night — not the next one', async () => {
    await at(ist('2027-01-12', '23:40'));
    await ask(chat, '103.50');
    await ask(chat + 1, '105');
    await at(ist('2027-01-13', '01:30'));
    await market('103.70', '103.90');
    expect(await round()).toEqual({ raised: 1, ended: 0 });
    expect(bot.sent.map((m) => m.chatId)).toEqual([String(chat)]);
    await at(ist('2027-01-13', '23:30'));
    await market('105.10', '105.20');
    expect(await round()).toEqual({ raised: 0, ended: 0 });
  });

  it('may fall between the reading and the message: the message waits for the morning', async () => {
    await ask(chat, '103.50');
    await market('103.70', '103.90');
    await at(ist('2027-01-12', '22:59'));
    expect(await raiseRateAlerts(db)).toEqual({ raised: 1, ended: 0 });
    await at(ist('2027-01-12', '23:00'));
    await dispatch();
    expect(bot.sent).toEqual([]);
    expect(await waiting(chat)).toEqual(['sell 10350']);
    await at(ist('2027-01-13', '08:00'));
    expect(await round()).toEqual({ raised: 1, ended: 0 });
    expect(bot.sent).toHaveLength(1);
  });
});

describe('the message', () => {
  const raised = async (price = '104', over: Partial<RateAlertAsk> = {}) => {
    await market('103.02', '103.72');
    await ask(chat, price, over);
    const id = (await alerts(chat)).at(-1)!.id;
    await market('104.05', '104.30');
    expect(await raiseRateAlerts(db)).toMatchObject({ raised: 1 });
    return id;
  };

  it('says the market’s rate, what the deal comes to, and opens the Exchange with that deal on its slip', async () => {
    const id = await raised('104', { amount: { currency: 'USDT', minor: 500_000_000n } });
    await dispatch();
    expect(bot.sent).toEqual([{
      chatId: String(chat), html: true,
      text: '📈 <b>Your price is here: 1 USDT is about ₹104.05</b>\n<blockquote>500 USDT is about ₹52,025</blockquote>\nYou asked me to write at ₹104. The market’s rate moves, so I hold your exact price before you agree to anything.\n<i>That was the one message you asked for.</i>',
      buttons: [[{ text: 'Sell 500 USDT', url: 'https://app.inrp2p.test/exchange?direction=sell&amount=500' }]],
    }]);
    expect(await row(id)).toMatchObject({ status: 'SENT', chat_id: null, sent_at: NOON, provider_message_id: '1', last_error: null });
  });

  it('goes once, however often the event, the reading or the whole round is repeated — two at the same moment included', async () => {
    const id = await raised();
    const event = { id: randomUUID(), type: 'rate_alert.reached', aggregateType: 'rate_alert', aggregateId: id, payload: { alertId: id }, correlationId: randomUUID() };
    expect((await Promise.all([tellRateAlert(one.db, channel, id), tellRateAlert(two.db, channel, id)])).sort()).toEqual(['NOTHING', 'TOLD']);
    await handler.run(event);
    await rateAlertHandler(db, channel).run(event);
    await dispatch();
    await round();
    await market('104.90', '105');
    await round();
    expect(bot.sent).toHaveLength(1);
  });

  it('does not go when the price has gone first: the alert waits for the next time', async () => {
    const id = await raised();
    await market('103.99', '104.30');
    await dispatch();
    expect(bot.sent).toEqual([]);
    expect(await row(id)).toMatchObject({ status: 'WAITING', chat_id: BigInt(chat), last_error: null });
    await market('104', '104.30');
    expect(await round()).toMatchObject({ raised: 1 });
    expect(texts(chat)).toEqual([expect.stringContaining('about ₹104<')]);
  });

  it('does not go to somebody who stopped it a moment before', async () => {
    const id = await raised();
    await stop(chat);
    await dispatch();
    expect(bot.sent).toEqual([]);
    expect(await row(id)).toMatchObject({ status: 'STOPPED', chat_id: null });
  });

  it('comes with the next reading when Telegram was down, and the others are not tried after it', async () => {
    const id = await raised();
    await ask(chat + 1, '103.90', { direction: 'BUY_USDT' });
    await ask(chat + 2, '104.02');
    await market('104.05', '103.80');
    expect(await raiseRateAlerts(db)).toMatchObject({ raised: 1 });
    expect(await ask(chat + 3, '104.01')).toMatchObject({ kept: false });
    const now = vi.spyOn(Date, 'now');
    try {
      const start = 1_800_000_000_000;
      now.mockReturnValue(start);
      bot.failNext = 'OUTAGE';
      await dispatch();
      // The second would have gone through: it was left alone, as every alert is for a minute after a failure.
      expect(bot.sent).toEqual([]);
      // Telegram said that it did not take it: nothing went, and the next reading may try again.
      expect(await row(id)).toMatchObject({ status: 'WAITING', last_error: 'TELEGRAM_503', tries: 0, tried_at: null });
      expect((await alerts(chat + 1))[0]).toMatchObject({ status: 'WAITING' });
      now.mockReturnValue(start + 60_000);
      expect(await round()).toMatchObject({ raised: 2 });
      // The one that failed comes after the rest: a chat that never answers keeps nobody else waiting.
      expect(bot.sent.map((m) => m.chatId)).toEqual([String(chat + 1), String(chat)]);
      expect(await row(id)).toMatchObject({ status: 'SENT', last_error: null, tries: 1 });
    } finally {
      now.mockRestore();
    }
  });

  it('goes to a hundred a side at one reading, whoever asked first; the rest hear at the next', async () => {
    const some = (from: number, howMany: number, over: { side: string; price: string; error: string | null }) => asOwner(sql`
      insert into rate_alert (chat_id, direction, price_micro, lang, created_at, expires_at, last_error)
      select ${chat}::bigint + ${from}::int + i, ${over.side}, ${r(over.price)}, 'en', ${NOON}::timestamptz - make_interval(mins => 200 - i), ${NOON}::timestamptz + interval '1 day', ${over.error}
        from generate_series(0, ${howMany - 1}::int) i`);
    // The oldest is one Telegram could not take before.
    await some(0, 1, { side: 'SELL_USDT', price: '103.50', error: 'TELEGRAM_503' });
    await some(1, 101, { side: 'SELL_USDT', price: '103.50', error: null });
    await some(102, 1, { side: 'BUY_USDT', price: '104.50', error: null });
    await market('104.05', '104.30');
    const told = () => bot.sent.splice(0).map((m) => Number(m.chatId) - chat);
    const everyone = async () => { while ((await dispatch()).claimed > 0); };
    expect(await raiseRateAlerts(db)).toEqual({ raised: 101, ended: 0 });
    await everyone();
    // The buyer's own place in the line: nobody waits behind a side.
    expect(told()).toEqual([1, 102, ...Array.from({ length: 99 }, (_, i) => i + 2)]);
    expect(await raiseRateAlerts(db)).toEqual({ raised: 2, ended: 0 });
    await everyone();
    expect(told()).toEqual([101, 0]);
    chat += 100;
  });

  it('is not lost when its event is given up on: the next reading raises it anew', async () => {
    const id = await raised();
    const broken: OutboxHandler = { ...handler, run: async () => { throw new Error('a fault of ours'); } };
    for (let i = 0; i < 9; i++) await dispatchOutbox(t.worker, [broken, rest]);
    // While the outbox still tries, it is left to it.
    expect(await raiseRateAlerts(db)).toEqual({ raised: 0, ended: 0 });
    await dispatchOutbox(t.worker, [broken, rest]);
    expect(await raisedEvents()).toHaveLength(1);
    expect(await round()).toEqual({ raised: 1, ended: 0 });
    expect(bot.sent).toHaveLength(1);
    expect(await row(id)).toMatchObject({ status: 'SENT', last_error: null });
  });

  it('goes once more, an hour later, when nobody can know whether it arrived — and never a third time', async () => {
    const id = await raised();
    const minutes = async (n: number) => {
      await at(new Date(time.getTime() + n * 60_000));
      vi.setSystemTime(Date.now() + n * 60_000);
      return round();
    };
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      bot.failNext = 'LOST';
      await dispatch();
      expect(bot.sent).toHaveLength(1);
      expect(await row(id)).toMatchObject({ status: 'WAITING', chat_id: BigInt(chat), last_error: 'TELEGRAM_UNREACHABLE' });
      // Every reading in the hour finds the price still there, and leaves the person alone.
      for (let i = 0; i < 11; i++) expect(await minutes(5)).toEqual({ raised: 0, ended: 0 });
      expect(bot.sent).toHaveLength(1);
      bot.failNext = 'LOST';
      expect(await minutes(5)).toEqual({ raised: 1, ended: 0 });
      expect(bot.sent).toHaveLength(2);
      for (let i = 0; i < 11; i++) expect(await minutes(5)).toEqual({ raised: 0, ended: 0 });
      expect(await minutes(5)).toEqual({ raised: 0, ended: 1 });
      expect(await row(id)).toMatchObject({ status: 'FAILED', chat_id: null, last_error: 'TELEGRAM_UNREACHABLE' });
      await minutes(60);
      expect(bot.sent).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('is written down before it goes: a worker that dies on the way leaves no trail of messages behind it', async () => {
    const id = await raised();
    // It went, and whoever sent it was gone before the answer came.
    const dying: RateAlertChannel = { ...channel, adapter: { botUsername: bot.botUsername, send: async (m) => { await bot.send(m); return new Promise(() => {}); } } };
    void tellRateAlert(one.db, dying, id);
    await vi.waitFor(() => expect(bot.sent).toHaveLength(1));
    // The next worker is given the same event, and the readings go on.
    await dispatch();
    expect(await round()).toEqual({ raised: 0, ended: 0 });
    expect(await round()).toEqual({ raised: 0, ended: 0 });
    expect(bot.sent).toHaveLength(1);
    await at(new Date(time.getTime() + 3_600_000));
    expect(await round()).toEqual({ raised: 1, ended: 0 });
    expect(bot.sent).toHaveLength(2);
    expect(await row(id)).toMatchObject({ status: 'SENT', chat_id: null });
  });

  it('keeps nobody waiting while it is on its way: a stop is heard at once, and holds', async () => {
    const id = await raised();
    let answered: () => void = () => {};
    const slow: RateAlertChannel = { ...channel, adapter: { botUsername: bot.botUsername, send: async (m) => { const out = await bot.send(m); await new Promise<void>((go) => { answered = go; }); return out; } } };
    const telling = tellRateAlert(two.db, slow, id);
    await vi.waitFor(() => expect(bot.sent).toHaveLength(1));
    expect(await stop(chat)).toEqual({ stopped: 1, lang: 'en' });
    answered();
    expect(await telling).toBe('TOLD');
    expect(await row(id)).toMatchObject({ status: 'STOPPED', chat_id: null, sent_at: null });
  });

  it('that a blocked chat refuses ends all of its alerts; one refused for itself ends alone', async () => {
    const id = await raised();
    await ask(chat, '110');
    await ask(chat, '100', { direction: 'BUY_USDT' });
    bot.failNext = 'BLOCKED';
    await dispatch();
    expect(await alerts(chat)).toEqual([]);
    expect(await row(id)).toMatchObject({ status: 'FAILED', chat_id: null, last_error: 'TELEGRAM_BLOCKED' });

    chat += 1;
    const second = await raised('104.01');
    await ask(chat, '110');
    bot.failNext = 'REJECTED';
    await dispatch();
    expect(await row(second)).toMatchObject({ status: 'FAILED', last_error: 'TELEGRAM_REJECTED_400' });
    expect(await waiting(chat)).toEqual(['sell 11000']);
    expect(bot.sent).toEqual([]);
  });

  it('waits where there is no bot to send it, and an event is never left without a handler', async () => {
    const id = await raised();
    const none = rateAlertHandler(two.db, null);
    expect(none.handles('rate_alert.reached')).toBe(true);
    await none.run({ id: randomUUID(), type: 'rate_alert.reached', aggregateType: 'rate_alert', aggregateId: id, payload: { alertId: id }, correlationId: randomUUID() });
    expect(await row(id)).toMatchObject({ status: 'WAITING', chat_id: BigInt(chat) });
    await none.run({ id: randomUUID(), type: 'rate_alert.reached', aggregateType: null, aggregateId: null, payload: {}, correlationId: randomUUID() });
  });
});

describe('the worker', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the market and writes to the chat it has reached, with nothing pressed in between', async () => {
    // As the worker itself, on the real clock a reading is timed by. Asked now, it may be told now, whatever the hour is.
    await one.set(null);
    await readAt(sql`now() - interval '1 second'`);
    handler = rateAlertHandler(t.worker, channel);
    await ask(chat, '104', { lang: 'hi', amount: { currency: 'INR', minor: 10_000_000n } });
    const logged: string[] = [];
    const helpers = { logger: { info: (m: string) => logged.push(m), warn: (m: string) => logged.push(m) } } as unknown as Parameters<NonNullable<ReturnType<typeof buildTaskList>[string]>>[1];
    const relay: P2pRelay = async () => ({
      region: 'ap-south-1',
      answers: ([['BUY', 'SELL', '104.60'], ['SELL', 'BUY', '104.50']] as const).map(([tradeType, advertiser, price]) => ({
        tradeType, status: 200, code: '000000', ads: Array.from({ length: 10 }, () => ({ tradeType: advertiser, asset: 'USDT', fiatUnit: 'INR', price, isTradable: true, methods: ['UPI'] })),
      })),
    });
    vi.stubGlobal('fetch', async (url: string | URL) => Response.json(String(url).includes('wazirx') ? { bidPrice: '100.20', askPrice: '100.30' } : [{ market: 'USDTINR', bid: '100.20', ask: '100.30' }]));

    // A worker with no bot watches the market as before, and raises nothing that nobody could send.
    await buildTaskList(t.worker, [handler, rest], { p2pRelay: relay }).reference_rate_refresh!({}, helpers);
    expect(logged).toHaveLength(1);
    expect((await alerts(chat)).map((a) => a.status)).toEqual(['WAITING']);

    const tasks = buildTaskList(t.worker, [handler, rest], { p2pRelay: relay, telegram: { adapter: bot, linkBase: 'https://app.inrp2p.test' } });
    await tasks.reference_rate_refresh!({}, helpers);
    expect(logged.at(-1)).toBe('reference_rate_refresh: rate alerts {"raised":1,"ended":0}');
    await tasks.outbox_dispatch!({}, helpers);
    await tasks.reference_rate_refresh!({}, helpers);
    await tasks.outbox_dispatch!({}, helpers);
    expect(bot.sent).toEqual([{
      chatId: String(chat), html: true,
      text: '📈 <b>आपका भाव आ गया: 1 USDT लगभग ₹104.50</b>\n<blockquote>₹1,00,000 के लगभग 956.94 USDT</blockquote>\nआपने कहा था कि ₹104 पर बताऊँ। बाज़ार का भाव बदलता रहता है, इसलिए आपके हाँ कहने से पहले मैं पक्का भाव रोककर रखता हूँ।\n<i>आपने यही एक मैसेज माँगा था।</i>',
      buttons: [[{ text: '₹1,00,000 के USDT बेचें', url: 'https://app.inrp2p.test/exchange?direction=sell&amount=100000&in=inr&lang=hi' }]],
    }]);
  });
});

describe('whose chat it was', () => {
  it('is nowhere once an alert has ended: not in it, nor in the audit, the outbox or the record of the command', async () => {
    await ask(chat, '104');
    await ask(chat, '110');
    await market('104.05', '104.30');
    await round();
    expect(bot.sent).toHaveLength(1);
    await stop(chat);
    for (const table of ['rate_alert', 'audit_event', 'outbox_event', 'outbox_delivery', 'idempotency_key']) {
      const found = await sql<{ n: string }>`select count(*)::text as n from ${sql.table(table)} x where x::text like ${`%${chat}%`}`.execute(t.owner);
      expect([table, found.rows[0]!.n]).toEqual([table, '0']);
    }
  });
});
