import { sql } from 'kysely';
import {
  type Direction, DomainError, RATE_ALERTS_PER_CHAT, RATE_ALERT_DAYS, type RateAlertAsk, type RateAlertLang, mayTellRate, nightSinceIst, rateReached, requireUuid,
} from '@inrp2p/kernel';
import { type Db, type Executor, type RateAlertStatus, type Tx, type TxContext, withTransaction } from '@inrp2p/db';
import { appendAudit } from '@inrp2p/audit';
import { type TelegramAdapter, deliveryFailureOf } from '@inrp2p/adapters';
import { executeCommand } from '@inrp2p/commands';
import type { DomainCommand } from '@inrp2p/identity';
import { renderCard } from '@inrp2p/notifications';
import { type OutboxEvent, type OutboxHandler, enqueueOutbox } from '@inrp2p/outbox';
import { MARKET_FEED_SOURCES, currentPricingPolicy, freshReference } from '@inrp2p/pricing';
import { rateReachedCard } from './rate-alert-words.ts';

/**
 * "Tell me when 1 USDT is ₹104" (ADR 0056): somebody who came to look at the price asks the bot to write once, when
 * India's market reaches the one they name. They need no account; the alert is their chat, a price and a language.
 *
 * - Only a price read on the P2P market itself counts (ADR 0053). A level carried over a gap in the read is an estimate,
 *   and the exchanges' books stand some percent under the market: on those, a buyer would be told of a price nobody asks.
 *   While the market cannot be read an alert is late, never wrong.
 * - One message tells a chat everything the market has reached on that side, whatever is delivered again. Only when nobody
 *   can know whether it arrived does it go once more, an hour later.
 * - Nobody is written to in the night unless they asked in it, nor while new deals are paused.
 *
 * It moves nothing and promises no price: the rate is the market's, and the message says so.
 */
const SYSTEM = { type: 'SYSTEM' as const, id: null, surface: 'SYSTEM' as const };
const OPEN: readonly RateAlertStatus[] = ['WAITING', 'REACHED'];

/** What the market pays or asks now, and whether it was read on the P2P market itself; null while there is no fresh rate. */
async function marketNow(ex: Executor, direction: Direction): Promise<{ readonly micro: bigint; readonly read: boolean } | null> {
  const ref = await freshReference(ex, direction, await currentPricingPolicy(ex));
  return ref && { micro: ref.rate.micro, read: ref.source === MARKET_FEED_SOURCES.P2P };
}

/** The business clock, and whether new deals can be opened at all (migration 0033): nobody is called to a closed window. */
async function hour(ex: Executor): Promise<{ readonly now: Date; readonly open: boolean }> {
  const r = await sql<{ now: Date; open: boolean }>`
    select inrp2p_now() as now,
           coalesce((select new_business from trading_control order by set_at desc, id desc limit 1), 'OPEN') = 'OPEN' as open`.execute(ex);
  return r.rows[0]!;
}

/** Everything about one chat's alerts happens one step at a time, so a stop, a new ask and a message never cross. */
const lockChat = (ex: Executor, chat: bigint) => sql`select pg_advisory_xact_lock(hashtext(${`inrp2p.rate-alert:${chat}`}))`.execute(ex);

function chatOf(chatId: string): bigint {
  if (!/^-?\d{1,20}$/.test(chatId)) throw new DomainError('INVALID_ARGUMENT', 'chatId must be an integer', { field: 'chatId' });
  return BigInt(chatId);
}

/** The bot's own commands come from Telegram, through the webhook, as the system — never as a person. */
function botCommand<P, R>(handle: (ctx: TxContext, payload: P) => Promise<R>): DomainCommand<P, R> {
  return {
    authorize: async (ctx) => {
      if (ctx.actor.type !== 'SYSTEM') throw new DomainError('FORBIDDEN', 'only the Telegram webhook keeps a chat’s alerts');
    },
    handle,
  };
}

interface OpenAlert {
  readonly id: string;
  readonly status: RateAlertStatus;
  readonly direction: Direction;
  readonly price_micro: bigint;
  readonly lang: RateAlertLang;
  readonly amount_minor: bigint | null;
  readonly currency: 'USDT' | 'INR' | null;
  readonly created_at: Date;
  readonly tries: number;
  readonly tried_at: Date | null;
}

const openAlerts = (ex: Executor, chat: bigint): Promise<OpenAlert[]> =>
  ex.selectFrom('rate_alert').select(['id', 'status', 'direction', 'price_micro', 'lang', 'amount_minor', 'currency', 'created_at', 'tries', 'tried_at'])
    .where('chat_id', '=', chat).where('status', 'in', OPEN).orderBy('created_at').orderBy('id').forUpdate().execute();

/** Ends alerts the person has no more use for. Whose chat it was goes with them; the audit says why, never whose. */
async function stop(ctx: TxContext, alerts: readonly OpenAlert[], why: string): Promise<void> {
  if (alerts.length === 0) return;
  await ctx.tx.updateTable('rate_alert').set({ status: 'STOPPED', chat_id: null }).where('id', 'in', alerts.map((a) => a.id)).execute();
  for (const a of alerts) await appendAudit(ctx, { action: 'rate_alert.stopped', entityType: 'rate_alert', entityId: a.id, after: { status: 'STOPPED', why } });
}

/** What came of asking: the alert waits, or the market is there already and nothing had to be written down. */
export type RateAlertAnswer =
  | { readonly kept: true; readonly marketMicro: bigint | null; readonly droppedMicro: bigint | null }
  | { readonly kept: false; readonly marketMicro: bigint };

/**
 * `rate_alert.ask` — a chat sent `/start` with a price from the site. The same price asked again is the same alert, with
 * its days counted anew; past `RATE_ALERTS_PER_CHAT` the oldest gives way.
 */
export function askRateAlert() {
  return botCommand(async (ctx, p: RateAlertAsk & { readonly chatId: string }): Promise<RateAlertAnswer> => {
    const chat = chatOf(p.chatId);
    await lockChat(ctx.tx, chat);
    const market = await marketNow(ctx.tx, p.direction);
    const open = await openAlerts(ctx.tx, chat);
    const there = market !== null && rateReached(p.direction, p.priceMicro, market.micro);
    if (there && market.read && (await hour(ctx.tx)).open) {
      // What the answer says now, no message has to say again.
      await stop(ctx, open.filter((a) => a.direction === p.direction && rateReached(p.direction, a.price_micro, market.micro)), 'the market was there when the chat asked');
      return { kept: false, marketMicro: market.micro };
    }
    const same = open.filter((a) => a.direction === p.direction && a.price_micro === p.priceMicro);
    const others = open.filter((a) => !same.includes(a));
    const oldest = others.slice(0, Math.max(0, others.length - RATE_ALERTS_PER_CHAT + 1));
    await stop(ctx, same, 'asked again');
    await stop(ctx, oldest, 'a newer one took its place');
    const row = await ctx.tx
      .insertInto('rate_alert')
      .values({
        chat_id: chat, direction: p.direction, price_micro: p.priceMicro, lang: p.lang, amount_minor: p.amount?.minor ?? null, currency: p.amount?.currency ?? null,
        expires_at: sql<Date>`inrp2p_now() + make_interval(days => ${RATE_ALERT_DAYS})`,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await appendAudit(ctx, { action: 'rate_alert.asked', entityType: 'rate_alert', entityId: row.id, after: { status: 'WAITING', direction: p.direction, price_micro: p.priceMicro, lang: p.lang } });
    return { kept: true, marketMicro: there ? null : (market?.micro ?? null), droppedMicro: oldest[0]?.price_micro ?? null };
  });
}

/** `rate_alert.stop` — the chat sent `/stop`: none of its alerts is left. Says in which language the last was asked for. */
export function stopRateAlerts() {
  return botCommand(async (ctx, p: { readonly chatId: string }) => {
    const chat = chatOf(p.chatId);
    await lockChat(ctx.tx, chat);
    const open = await openAlerts(ctx.tx, chat);
    await stop(ctx, open, 'stopped from the chat');
    return { stopped: open.length, lang: open.at(-1)?.lang ?? ('en' as const) };
  });
}

// The market has come to a price -----------------------------------------------------------------------------------------

/**
 * The most alerts raised in one direction at one reading of the market. Their messages go through the outbox that carries
 * the deals' own alerts, which must not wait long behind them; the rest are raised five minutes later, if the price holds.
 */
const RAISED_AT_ONCE = 100;

/**
 * A message nobody answered for may have arrived. It goes once more, and only when this long has passed since it went: by
 * then a slow hour of Telegram's is over, and whoever did get it is not written to twice in a row. There is no third.
 */
const TRIES = 2;
const REST_AFTER_TRY_MS = 3_600_000;
/** The same rest, in the finder's own query: nothing went for this alert, or it went long enough ago. */
const rested = sql<boolean>`(tried_at is null or tried_at <= inrp2p_now() - make_interval(secs => ${REST_AFTER_TRY_MS / 1_000}))`;

/**
 * Right after the market was read (`reference_rate_refresh`): the alerts it has reached are marked and one event each is
 * left for the bot, all in one step. Of several a chat has in one direction the furthest price is raised, and its message
 * tells the rest. Whoever asked first is told first, and an alert that Telegram could not take the last time comes after
 * all the others, so that no one chat can keep them waiting. Alerts whose days are over, or that went twice with no answer,
 * end here too.
 */
export async function raiseRateAlerts(db: Db): Promise<{ readonly raised: number; readonly ended: number }> {
  const out = await executeCommand(db, {
    authorize: async () => {},
    handle: async (ctx: TxContext) => {
      // Rows somebody else holds — a chat asking, a message being written down — are left for the next reading: this never
      // waits. Nor is an alert touched while its message may still be on the way.
      const { rows: ended } = await sql`
        update rate_alert set status = case when tries >= ${TRIES} then 'FAILED' else 'EXPIRED' end, chat_id = null where id in (
          select id from rate_alert where status in ('WAITING', 'REACHED') and ${rested} and (tries >= ${TRIES} or expires_at <= inrp2p_now())
             for update skip locked)
        returning id`.execute(ctx.tx);
      // One whose event the outbox has given up on (a fault of ours, ten times over) waits again: nobody is forgotten.
      await sql`
        update rate_alert set status = 'WAITING', last_error = 'NOT_DELIVERED' where id in (
          select a.id from rate_alert a
           where a.status = 'REACHED' and not exists (
             select from outbox_event e where e.type = 'rate_alert.reached' and e.aggregate_id = a.id::text and e.dispatched_at is null and e.failed_at is null)
             for update skip locked)`.execute(ctx.tx);
      const { now, open } = await hour(ctx.tx);
      const night = nightSinceIst(now);
      const raised: { readonly id: string; readonly created_at: Date; readonly failed: boolean }[] = [];
      for (const direction of open ? (['SELL_USDT', 'BUY_USDT'] as const) : []) {
        const market = await marketNow(ctx.tx, direction);
        if (!market?.read) continue;
        const [reached, furthest] = direction === 'SELL_USDT' ? [sql`w.price_micro <= ${market.micro}`, sql`desc`] : [sql`w.price_micro >= ${market.micro}`, sql`asc`];
        const { rows } = await sql<(typeof raised)[number]>`
          update rate_alert set status = 'REACHED' where id in (
            select a.id from rate_alert a
             where a.status = 'WAITING' and a.id in (
               select distinct on (w.chat_id) w.id from rate_alert w
                where w.status = 'WAITING' and w.direction = ${direction} and ${reached} and ${rested} ${night ? sql`and w.created_at >= ${night}` : sql``}
                order by w.chat_id, w.price_micro ${furthest})
             order by a.last_error is not null, a.created_at, a.id
             limit ${RAISED_AT_ONCE}
               for update skip locked)
          returning id, created_at, last_error is not null as failed`.execute(ctx.tx);
        raised.push(...rows);
      }
      raised.sort((a, b) => (a.failed === b.failed ? a.created_at.getTime() - b.created_at.getTime() : a.failed ? 1 : -1));
      for (const { id } of raised) await enqueueOutbox(ctx, { type: 'rate_alert.reached', aggregateType: 'rate_alert', aggregateId: id, payload: { alertId: id } });
      return { raised: raised.length, ended: ended.length };
    },
  }, { name: 'rate_alert.raise', actor: SYSTEM, payload: {}, idempotencyKey: null, financial: false });
  return out.result;
}

export interface RateAlertChannel {
  readonly adapter: TelegramAdapter;
  /** The client product's https origin, for the key that opens the deal. */
  readonly linkBase: string | undefined;
}

/** Telegram's word that this chat will never hear the bot: blocked, deleted, or not there. Anything else may pass. */
const REFUSED: ReadonlySet<string> = new Set(['TELEGRAM_BLOCKED', 'TELEGRAM_REJECTED_400']);

/** Telegram's own word that it did not take a message: a limit, or a fault of its own. No answer at all says nothing. */
const notTaken = (code: string): boolean => /^TELEGRAM_[45]\d\d$/.test(code);

/** What came of a raised alert: told, refused for good, waiting for the next reading, or no longer there to be told. */
export type RateAlertOutcome = 'TOLD' | 'REFUSED' | 'WAITS' | 'UNREACHED' | 'NOTHING';

/**
 * Writes to the chat of one raised alert, once. The market, the pause and the hour are read again, so what the message
 * says is true when it goes; an alert that may not go now waits again, and the next reading decides. So does one that
 * Telegram did not take (`UNREACHED`): the reading in five minutes raises it again, if the price is still there.
 *
 * The try is written down first, in a step of its own, and the message goes after it. Delivered again, or twice at once,
 * an alert is found told, or on its way, and nothing is done. So whatever fails between the two — the answer lost, the
 * database gone, the worker dead — leaves a try behind, and the table takes no more than two: a message that may have
 * arrived goes once more, an hour later, and never again. Telegram has no key to know a message by, so that one may come
 * twice (ADR 0056 §2.5).
 */
export async function tellRateAlert(db: Db, channel: RateAlertChannel | null, alertId: string): Promise<RateAlertOutcome> {
  const id = requireUuid(alertId, 'alertId');
  const chat = (await db.selectFrom('rate_alert').select('chat_id').where('id', '=', id).executeTakeFirst())?.chat_id ?? null;
  if (chat === null) return 'NOTHING';
  const step = <T>(run: (tx: Tx) => Promise<T>): Promise<T> => withTransaction(db, async (tx) => {
    await lockChat(tx, chat);
    return run(tx);
  });

  const going = await step(async (tx) => {
    const open = await openAlerts(tx, chat);
    const a = open.find((x) => x.id === id && x.status === 'REACHED');
    const { now, open: dealing } = await hour(tx);
    // Its message is on the way, or went and nobody knows: the finder has it when its rest is over.
    if (!a || a.tries >= TRIES || (a.tried_at && now.getTime() - a.tried_at.getTime() < REST_AFTER_TRY_MS)) return 'NOTHING' as const;
    const market = await marketNow(tx, a.direction);
    if (!channel || !dealing || !market?.read || !rateReached(a.direction, a.price_micro, market.micro) || !mayTellRate(now, a.created_at)) {
      await tx.updateTable('rate_alert').set({ status: 'WAITING' }).where('id', '=', a.id).execute();
      return 'WAITS' as const;
    }
    // One message a side: it tells every alert of the chat that the market has reached there.
    const told = open.filter((x) => x.direction === a.direction && rateReached(x.direction, x.price_micro, market.micro));
    await tx.updateTable('rate_alert').set({ tries: sql<number>`least(tries + 1, ${TRIES})`, tried_at: now }).where('id', 'in', told.map((x) => x.id)).execute();
    const ask: RateAlertAsk = { direction: a.direction, priceMicro: a.price_micro, lang: a.lang, amount: a.amount_minor !== null && a.currency ? { currency: a.currency, minor: a.amount_minor } : null };
    return { told, at: now, adapter: channel.adapter, card: renderCard(rateReachedCard(ask, { marketMicro: market.micro, appBase: channel.linkBase ?? null })) };
  });
  if (typeof going === 'string') return going;

  const { told, at, adapter, card } = going;
  // Whatever was stopped while the message was on its way stays as the person left it.
  const open = (tx: Tx) => tx.updateTable('rate_alert').where('status', 'in', OPEN);
  let messageId: string;
  try {
    ({ messageId } = await adapter.send({ chatId: chat.toString(), text: card.html, html: true, buttons: card.buttons }));
  } catch (e) {
    const last_error = deliveryFailureOf(e).code.slice(0, 80);
    const refused = REFUSED.has(last_error);
    await step(async (tx) => {
      if (refused || notTaken(last_error)) {
        // It did not arrive, and that is known: as if it had never been tried — unless another message has gone since.
        for (const x of told) await open(tx).where('id', '=', x.id).where('tried_at', '=', at).set({ tries: x.tries, tried_at: x.tried_at }).execute();
      }
      if (!refused) {
        await open(tx).where('id', '=', id).set({ status: 'WAITING', last_error }).execute();
        return;
      }
      // Somebody who blocked the bot hears none of their alerts; a refused message is about this one alone.
      const failed = open(tx).set({ status: 'FAILED', chat_id: null, last_error });
      await (last_error === 'TELEGRAM_BLOCKED' ? failed.where('chat_id', '=', chat) : failed.where('id', '=', id)).execute();
    });
    return refused ? 'REFUSED' : 'UNREACHED';
  }
  await step((tx) => open(tx).where('id', 'in', told.map((x) => x.id))
    .set({ status: 'SENT', sent_at: sql<Date>`inrp2p_now()`, provider_message_id: messageId.slice(0, 64), chat_id: null, last_error: null }).execute());
  return 'TOLD';
}

/**
 * How long, after Telegram could not take one, the raised alerts are put back to wait without being tried. A try may take
 * ten seconds to fail, and the deals' own messages go through the same outbox: they must not stand behind a hundred.
 */
const REST_MS = 60_000;

/** `rate_alert.reached`: the person is told. Registered with no bot too, so that no event is ever left without a handler. */
export function rateAlertHandler(db: Db, channel: RateAlertChannel | null): OutboxHandler {
  let restUntil = 0;
  return {
    name: 'rate_alert_reached',
    handles: (type) => type === 'rate_alert.reached',
    run: async (event: OutboxEvent) => {
      const { alertId } = (event.payload ?? {}) as { alertId?: unknown };
      if (typeof alertId !== 'string') return;
      if ((await tellRateAlert(db, Date.now() < restUntil ? null : channel, alertId)) === 'UNREACHED') restUntil = Date.now() + REST_MS;
    },
  };
}
