import { createHash } from 'node:crypto';
import { sql } from 'kysely';
import { Money, Rate } from '@inrp2p/kernel';
import type { Db, DirectionValue, Executor, NotificationKind, TraderSide } from '@inrp2p/db';
import { type TelegramAdapter, deliveryFailureOf } from '@inrp2p/adapters';
import type { OutboxEvent, OutboxHandler } from '@inrp2p/outbox';
import { type CardButton, type CardTone, type TelegramCard, decodeCard, encodeCard, linkButton, plainOfCard, productLink, renderCard } from './telegram-card.ts';

/**
 * Telegram alerts for a desk's people (docs/adr/0020-desks.md §2.14): its new deals, the moves that are its own, the
 * deadlines it is about to miss, and completions — to every person of the trader's client who linked a chat.
 *
 * As with email, nothing here decides anything: an alert exists because a command wrote a state change and enqueued an
 * event, and the words are composed from the rows, never from the event's own wording. A desk deal names its client —
 * the client is the desk's own; an order of the INRP2P desk's trader programme names nobody on the other side.
 *
 * ADR 0042: an alert is a card (`telegram-card.ts`), and a chat hears it once. One person may link the same chat to
 * several accounts; the chat still gets one message about one thing, and — when it serves more than one account — the
 * message says whose it is. Each alert to each chat is a `telegram_delivery` row whose id is derived from what it is about
 * and the chat, so a redelivered event, a second sweep or a second account finds the same row and sends nothing twice;
 * it is SENT only with Telegram's message id. A chat that blocked the bot is a permanent refusal: the delivery fails and
 * the chat's links are revoked.
 */

/** Attempts per chat before a delivery is given up as FAILED; the outbox's own retries run alongside. */
export const MAX_TELEGRAM_ATTEMPTS = 8;

export function telegramDeliveryId(dedupeKey: string, chatKey: string): string {
  const b = createHash('sha256').update(`inrp2p.telegram:${dedupeKey}:${chatKey}`).digest().subarray(0, 16);
  b[6] = (b[6]! & 0x0f) | 0x80;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = b.toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export interface TelegramAlert {
  /** The client whose people are told: the trader's client. */
  readonly clientId: string;
  /** Narrowed to one person of the client (ADR 0034: the robot writes to the person it is about). */
  readonly userId?: string | null;
  /**
   * What the alert is about, once per chat: a redelivered event or a second sweep finds the same key. Two accounts linked
   * to one chat that are told of the same thing use the same key, and the chat hears it once.
   */
  readonly dedupeKey: string;
  readonly card: TelegramCard;
  /** ADR 0042: a kind a person may rest from with a press ("Not today"): its key in `robot_preference.snoozed`. */
  readonly quietKey?: string | undefined;
  /** ADR 0042: a chat hears this family of alerts (keys starting `family`) at most once in `minutes`, whoever it is for. */
  readonly oncePer?: { readonly family: string; readonly minutes: number } | undefined;
}

/** The client's display name as a quiet line, for a chat that serves more than one account. */
function forAccount(card: TelegramCard, name: string): TelegramCard {
  const whose = `For ${name}`;
  return { ...card, note: card.note ? `${card.note} · ${whose}` : whose };
}

/**
 * Records one alert for each chat the client's active people linked; returns the deliveries still to send. Each chat is
 * decided under a lock of its own, so two accounts told at the same moment still make one message.
 */
export async function queueTelegram(db: Db, alert: TelegramAlert): Promise<string[]> {
  const links = await db
    .selectFrom('telegram_link as l')
    .innerJoin('client_user as cu', 'cu.id', 'l.client_user_id')
    .innerJoin('auth_user as u', 'u.id', 'cu.user_id')
    .innerJoin('client as c', 'c.id', 'cu.client_id')
    .select(['l.id', 'l.chat_id', 'cu.user_id', 'c.display_name'])
    .where('cu.client_id', '=', alert.clientId)
    .where('l.status', '=', 'ACTIVE')
    .where('l.chat_id', 'is not', null)
    .where('cu.status', '=', 'ACTIVE')
    .where('u.status', '=', 'ACTIVE')
    .$if(Boolean(alert.userId), (q) => q.where('cu.user_id', '=', alert.userId!))
    .orderBy('l.linked_at', 'desc')
    .execute();
  if (links.length === 0) return [];
  // The people who asked for a rest from this kind of alert, until when.
  const resting = new Set<string>();
  if (alert.quietKey) {
    const prefs = await db.selectFrom('robot_preference').select(['user_id', 'snoozed']).where('user_id', 'in', [...new Set(links.map((l) => l.user_id))]).execute();
    const now = (await sql<{ now: Date }>`select inrp2p_now() as now`.execute(db)).rows[0]!.now.getTime();
    for (const p of prefs) {
      const until = (p.snoozed as Record<string, unknown> | null)?.[alert.quietKey];
      if (typeof until === 'string' && Date.parse(until) > now) resting.add(p.user_id);
    }
  }
  const chats = new Map<string, (typeof links)[number]>();
  for (const l of links) {
    if (resting.has(l.user_id)) continue;
    const chat = l.chat_id!.toString();
    if (!chats.has(chat)) chats.set(chat, l);
  }
  const ids: string[] = [];
  for (const [chat, link] of chats) {
    const id = await db.transaction().execute(async (tx) => {
      await sql`select pg_advisory_xact_lock(hashtextextended(${`inrp2p.telegram-chat:${chat}`}, 0))`.execute(tx);
      const chatLinks = await tx.selectFrom('telegram_link as l').innerJoin('client_user as cu', 'cu.id', 'l.client_user_id')
        .select(['l.id', 'l.status', 'cu.client_id']).where('l.chat_id', '=', BigInt(chat)).execute();
      const linkIds = chatLinks.map((l) => l.id);
      // Already told — under this chat's id, or by a link of the same chat before alerts were kept per chat.
      const told = await tx.selectFrom('telegram_delivery').select(['id', 'status'])
        .where('dedupe_key', '=', alert.dedupeKey).where('telegram_link_id', 'in', linkIds).executeTakeFirst();
      if (told) return told.status === 'PENDING' ? told.id : null;
      if (alert.oncePer) {
        const recent = await tx.selectFrom('telegram_delivery').select('id')
          .where('telegram_link_id', 'in', linkIds).where('dedupe_key', 'like', `${alert.oncePer.family}%`).where('status', '<>', 'FAILED')
          .where('created_at', '>', sql<Date>`inrp2p_now() - make_interval(mins => ${alert.oncePer.minutes})`).executeTakeFirst();
        if (recent) return null;
      }
      const accounts = new Set(chatLinks.filter((l) => l.status === 'ACTIVE').map((l) => l.client_id));
      const card = accounts.size > 1 ? forAccount(alert.card, link.display_name) : alert.card;
      const primary = card.buttons?.flat().find((b): b is Extract<CardButton, { url: string }> => 'url' in b)?.url ?? null;
      const row = { id: telegramDeliveryId(alert.dedupeKey, `chat:${chat}`), telegram_link_id: link.id, dedupe_key: alert.dedupeKey.slice(0, 200), body: encodeCard(card), button_url: primary };
      await tx.insertInto('telegram_delivery').values(row).onConflict((oc) => oc.doNothing()).execute();
      const kept = await tx.selectFrom('telegram_delivery').select('status').where('id', '=', row.id).executeTakeFirst();
      return kept?.status === 'PENDING' ? row.id : null;
    });
    if (id) ids.push(id);
  }
  return ids;
}

/** Sends deliveries, each under its row's lock; throws while any is still pending so the caller's retry tries again. */
export async function sendTelegramDeliveries(db: Db, adapter: TelegramAdapter, ids: readonly string[]): Promise<{ sent: number; failed: number }> {
  let sent = 0;
  let failed = 0;
  let pending = 0;
  for (const id of ids) {
    const outcome = await db.transaction().execute(async (tx) => {
      const d = await tx
        .selectFrom('telegram_delivery as d')
        .innerJoin('telegram_link as l', 'l.id', 'd.telegram_link_id')
        .select(['d.id', 'd.status', 'd.attempts', 'd.body', 'd.button_url', 'l.id as link_id', 'l.chat_id', 'l.status as link_status'])
        .where('d.id', '=', id)
        .forUpdate('d')
        .executeTakeFirst();
      if (!d || d.status !== 'PENDING') return d?.status === 'SENT' ? 'SENT' : 'FAILED';
      if (d.link_status !== 'ACTIVE' || d.chat_id === null) {
        await tx.updateTable('telegram_delivery').set({ status: 'FAILED', failed_at: sql<Date>`inrp2p_now()`, last_error: 'LINK_REVOKED' }).where('id', '=', d.id).execute();
        return 'FAILED';
      }
      try {
        const { html, buttons } = renderCard(decodeCard(d.body, d.button_url));
        const { messageId } = await adapter.send({ chatId: d.chat_id.toString(), text: html, html: true, buttons });
        await tx.updateTable('telegram_delivery').set({ status: 'SENT', attempts: d.attempts + 1, provider_message_id: messageId.slice(0, 64), sent_at: sql<Date>`inrp2p_now()`, last_error: null }).where('id', '=', d.id).execute();
        return 'SENT';
      } catch (e) {
        const failure = deliveryFailureOf(e);
        const attempts = d.attempts + 1;
        const final = !failure.retryable || attempts >= MAX_TELEGRAM_ATTEMPTS;
        await tx
          .updateTable('telegram_delivery')
          .set({ attempts, last_error: failure.code.slice(0, 80), ...(final ? { status: 'FAILED' as const, failed_at: sql<Date>`inrp2p_now()` } : {}) })
          .where('id', '=', d.id)
          .execute();
        // The person blocked the bot or deleted the chat: no alert reaches it again until they link it anew — through
        // any of the accounts they linked it for.
        if (failure.code === 'TELEGRAM_BLOCKED') {
          await tx.updateTable('telegram_link').set({ status: 'REVOKED', revoked_at: sql<Date>`inrp2p_now()`, revoke_reason: 'the chat blocked the bot' }).where('chat_id', '=', d.chat_id).where('status', '=', 'ACTIVE').execute();
        }
        return final ? 'FAILED' : 'PENDING';
      }
    });
    if (outcome === 'SENT') sent += 1;
    else if (outcome === 'FAILED') failed += 1;
    else pending += 1;
  }
  if (pending > 0) throw new Error(`TELEGRAM_DELIVERY_PENDING: ${pending} of ${ids.length} chats not reached yet`);
  return { sent, failed };
}

/**
 * ADR 0042 §2.7 — one event, one channel. Of a client's people an alert is for, those who hear it on Telegram: whose
 * Telegram alerts are on for that account and whose chat Telegram has this very alert for (`key`, as it was queued) —
 * sent, or still being sent. A delivery that failed (the chat blocked the bot, Telegram refused it) is not hearing it:
 * the person's devices get it instead. `mayHoldBack`: Telegram may keep this kind from a chat on purpose — "Not today",
 * a ping already sent within the half hour — so a chat with no delivery was not meant to hear it, on any channel.
 * Otherwise no delivery means Telegram never had it for that chat, and the devices get it.
 *
 * Read after Telegram's own handler ran for the same event: the devices' channel is registered after Telegram's.
 */
export async function heardOnTelegram(db: Db, alert: { readonly clientId: string; readonly userId: string | null; readonly key: string; readonly mayHoldBack: boolean }): Promise<Set<string>> {
  const links = await db
    .selectFrom('telegram_link as l')
    .innerJoin('client_user as cu', 'cu.id', 'l.client_user_id')
    .innerJoin('auth_user as u', 'u.id', 'cu.user_id')
    .select(['cu.user_id', 'l.chat_id'])
    .where('cu.client_id', '=', alert.clientId)
    .where('l.status', '=', 'ACTIVE')
    .where('l.chat_id', 'is not', null)
    .where('cu.status', '=', 'ACTIVE')
    .where('u.status', '=', 'ACTIVE')
    .$if(Boolean(alert.userId), (q) => q.where('cu.user_id', '=', alert.userId!))
    .execute();
  if (links.length === 0) return new Set();
  // What each chat was told under this key — by any link of the chat, as `queueTelegram` decides "already told".
  const chats = [...new Set(links.map((l) => l.chat_id!.toString()))];
  const told = await db.selectFrom('telegram_delivery as d').innerJoin('telegram_link as l', 'l.id', 'd.telegram_link_id')
    .select(['l.chat_id', 'd.status'])
    .where('d.dedupe_key', '=', alert.key.slice(0, 200)).where('l.chat_id', 'in', chats.map((c) => BigInt(c))).execute();
  // A chat that has it, or is still being sent it, heard it; only a chat whose every delivery failed did not.
  const rank = { FAILED: 0, PENDING: 1, SENT: 2 } as const;
  const status = new Map<string, keyof typeof rank>();
  for (const r of told) {
    const chat = r.chat_id!.toString();
    const was = status.get(chat);
    if (was === undefined || rank[r.status] > rank[was]) status.set(chat, r.status);
  }
  const heard = new Set<string>();
  for (const l of links) {
    const s = status.get(l.chat_id!.toString());
    if (s === 'SENT' || s === 'PENDING' || (s === undefined && alert.mayHoldBack)) heard.add(l.user_id);
  }
  return heard;
}

// ---- what the alerts say -----------------------------------------------------------------------------------------

export const usdtWords = (minor: bigint): string => {
  const [whole = '0', fraction = ''] = Money.ofMinor(minor, 'USDT').toDecimalString().split('.');
  const kept = fraction.replace(/0+$/, '');
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${kept ? `.${kept.length < 2 ? kept.padEnd(2, '0') : kept}` : ''} USDT`;
};
export const inrWords = (minor: bigint): string => {
  const [whole = '0', paise = ''] = Money.ofMinor(minor, 'INR').toDecimalString().split('.');
  return `₹${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${/[1-9]/.test(paise) ? `.${paise}` : ''}`;
};
const usdt = usdtWords;
const inr = inrWords;
const rate = (micro: bigint, kind: 'CLIENT' | 'ROUTE'): string => {
  const [whole = '0', fraction = ''] = Rate.ofMicro(micro, kind).toDecimalString().split('.');
  return `₹${whole}.${fraction.replace(/0+$/, '').padEnd(2, '0')}`;
};

/** The facts an order's alert is written from: the order, and — for a desk's deal — its client and the client's side. */
export interface OrderFacts {
  readonly orderId: string;
  readonly ref: string;
  readonly traderClientId: string;
  /** The trader's side: SELL_USDT, the trader delivers USDT. */
  readonly side: TraderSide;
  /** The trader's USDT (what it delivers or receives) and the rupees between the two sides. */
  readonly traderBaseMinor: bigint;
  readonly inrMinor: bigint;
  readonly rateMicro: bigint;
  /** ADR 0019: the rupees move straight between the two sides, the USDT through the deal's escrow. */
  readonly p2p: boolean;
  readonly desk: { readonly clientName: string; readonly direction: DirectionValue; readonly clientBaseMinor: bigint; readonly clientRateMicro: bigint } | null;
  /** ADR 0033: a client's personal side of a meeting — its deal opens on its own deal page. */
  readonly personal?: boolean;
}

export async function orderFacts(ex: Executor, orderId: string): Promise<OrderFacts | null> {
  const o = await ex
    .selectFrom('trader_order as o')
    .innerJoin('trader_profile as t', 't.id', 'o.trader_id')
    .innerJoin('trade_request as r', 'r.id', 'o.trade_request_id')
    .innerJoin('client as c', 'c.id', 'r.client_id')
    .innerJoin('liquidity_route as lr', 'lr.id', 'o.route_id')
    .leftJoin(
      (eb) => eb.selectFrom('quote_network_fee').select(['trader_order_id', sql<string>`max(quote_id::text)`.as('quote_id')]).groupBy('trader_order_id').as('nf'),
      (join) => join.onRef('nf.trader_order_id', '=', 'o.id'),
    )
    .leftJoin('quote as q', (join) => join.on(sql<boolean>`q.id = coalesce(o.quote_id, nf.quote_id::uuid)`))
    .select(['o.id', 'o.ref', 'o.side', 'o.base_minor', 'o.inr_minor', 'o.rate_micro', 't.client_id as trader_client_id', 't.status as trader_status', 'r.desk_id', 'r.direction', 'c.display_name', 'q.base_minor as client_base', 'q.client_rate_micro', 'lr.execution_mode'])
    .where('o.id', '=', orderId)
    .executeTakeFirst();
  if (!o) return null;
  return {
    orderId: o.id, ref: o.ref, traderClientId: o.trader_client_id, side: o.side, traderBaseMinor: o.base_minor, inrMinor: o.inr_minor, rateMicro: o.rate_micro, p2p: o.execution_mode === 'P2P',
    desk: o.desk_id ? { clientName: o.display_name, direction: o.direction, clientBaseMinor: o.client_base ?? o.base_minor, clientRateMicro: o.client_rate_micro ?? o.rate_micro } : null,
    personal: o.trader_status === 'PERSONAL',
  };
}

export type OrderMoment =
  | 'NEW_OFFER' | 'STARTED' | 'YOUR_MOVE' | 'CLIENT_PAID' | 'COMPLETED' | 'CANCELLED' | 'DEADLINE' | 'DISPUTE' | 'DECIDED_PAID' | 'DECIDED_NOT_PAID' | 'TIME_RAN_OUT'
  // ADR 0023: the deal's chat and its clock.
  | 'MESSAGE' | 'SUPPORT_WROTE' | 'FINAL_CALL' | 'RECEIPT_LATE';

/** What a deadline is for: the deal's step that is the trader's now (`p2pDeal`'s step). */
export interface MomentDetail {
  readonly minutesLeft?: number | undefined;
  readonly step?: string | undefined;
}

interface Said {
  readonly tone: CardTone;
  readonly headline: string;
  readonly text?: string;
  /** What the button says; it opens the deal or the order. */
  readonly cta: string;
}

/**
 * One alert as a card, from the order's facts: the news first, with its number; the deal's ticket; what to do; a button
 * that says what it does. `link` is where the button goes (the deal or the order), when there is one.
 */
export function orderAlertCard(f: OrderFacts, moment: OrderMoment, detail: MomentDetail = {}, link: string | null = null): TelegramCard | null {
  const said = orderSaid(f, moment, detail);
  if (!said) return null;
  const sells = f.side === 'SELL_USDT';
  const facts = f.desk
    ? [`${f.desk.clientName} ${f.desk.direction === 'SELL_USDT' ? 'sells you' : 'buys'} ${usdt(f.desk.clientBaseMinor)}`, `${inr(f.inrMinor)} at ${rate(f.desk.clientRateMicro, 'CLIENT')}`]
    : [`You ${sells ? 'sell' : 'buy'} ${usdt(f.traderBaseMinor)}`, `${inr(f.inrMinor)} at ${rate(f.rateMicro, 'ROUTE')}`];
  return { tone: said.tone, headline: said.headline, facts, ref: f.ref, text: said.text ?? null, buttons: [linkButton(said.cta, link)] };
}

/** The same alert's words without markup (logs, tests, anything that is not Telegram). */
export function orderAlertText(f: OrderFacts, moment: OrderMoment, minutesLeft?: number): string | null {
  const card = orderAlertCard(f, moment, { minutesLeft });
  return card ? plainOfCard(card) : null;
}

function orderSaid(f: OrderFacts, moment: OrderMoment, detail: MomentDetail): Said | null {
  const sells = f.side === 'SELL_USDT';
  const left = `${Math.max(1, detail.minutesLeft ?? 10)} min left`;
  if (f.desk) {
    const d = f.desk;
    const who = d.clientName;
    const clientSells = d.direction === 'SELL_USDT';
    switch (moment) {
      case 'STARTED':
        return clientSells
          ? { tone: 'NEW', headline: `New deal · ${who} sells ${usdt(d.clientBaseMinor)}`, text: 'You pay the rupees once their USDT is locked in escrow — I’ll tell you when.', cta: 'Open the deal' }
          : { tone: 'MOVE', headline: `New deal · lock ${usdt(f.traderBaseMinor)} now`, text: `${who} buys ${usdt(d.clientBaseMinor)}. Put your USDT in the deal’s escrow — they pay once it is locked.`, cta: 'Lock the USDT' };
      case 'YOUR_MOVE':
        return { tone: 'MOVE', headline: `Your move · pay ${inr(f.inrMinor)} to ${who}`, text: `Their ${usdt(d.clientBaseMinor)} is locked in escrow.`, cta: 'Pay now' };
      case 'CLIENT_PAID':
        return { tone: 'MOVE', headline: `Check your bank · ${inr(f.inrMinor)} from ${who}`, text: `${who} says they paid. Confirm once it is in your account.`, cta: 'Check and confirm' };
      case 'DEADLINE': {
        const step = detail.step ?? (clientSells ? 'PAY' : 'CONFIRM');
        if (step === 'PAY') return { tone: 'TIME', headline: `${left} · pay ${inr(f.inrMinor)} to ${who}`, cta: 'Pay now' };
        if (step === 'ESCROW') return { tone: 'TIME', headline: `${left} · lock ${usdt(f.traderBaseMinor)}`, text: 'Put the USDT in the deal’s escrow before the time runs out.', cta: 'Lock the USDT' };
        return { tone: 'TIME', headline: `${left} · confirm ${who}’s ${inr(f.inrMinor)}`, text: 'Check your bank and confirm, or say it has not arrived.', cta: 'Check and confirm' };
      }
      case 'COMPLETED':
        return clientSells
          ? { tone: 'DONE', headline: `Deal done · ${usdt(f.traderBaseMinor)} to your wallet`, text: `The deal with ${who} is complete.`, cta: 'See the deal' }
          : { tone: 'DONE', headline: `Deal done · ${who}`, text: `The deal with ${who} is complete.`, cta: 'See the deal' };
      case 'CANCELLED':
        return { tone: 'INFO', headline: `Deal cancelled · ${who}`, text: 'Nothing more to do on it.', cta: 'See the deal' };
      case 'DISPUTE':
        return { tone: 'ALERT', headline: `${who} says your ${inr(f.inrMinor)} has not arrived`, text: 'INRP2P is checking both sides. Add your bank’s reference on the deal.', cta: 'Add the reference' };
      case 'DECIDED_PAID':
        return sells
          ? { tone: 'DONE', headline: `Released · ${who}’s ${inr(f.inrMinor)} arrived`, text: 'INRP2P checked and released the escrow to them.', cta: 'See the deal' }
          : { tone: 'DONE', headline: `Confirmed · your ${inr(f.inrMinor)} reached ${who}`, text: 'INRP2P checked. Your USDT is on its way.', cta: 'See the deal' };
      case 'DECIDED_NOT_PAID':
        return sells
          ? { tone: 'ALERT', headline: `Cancelled · ${who}’s ${inr(f.inrMinor)} did not arrive`, text: `INRP2P checked. Your ${usdt(f.traderBaseMinor)} goes back to your wallet.`, cta: 'See the deal' }
          : { tone: 'ALERT', headline: `Cancelled · your ${inr(f.inrMinor)} did not reach ${who}`, text: 'INRP2P checked. Their USDT goes back to them — do not pay again.', cta: 'See the deal' };
      case 'TIME_RAN_OUT':
        return { tone: 'ALERT', headline: 'Cancelled · the time to pay ran out', text: 'Their USDT goes back to them — do not pay now.', cta: 'See the deal' };
      case 'MESSAGE':
        return { tone: 'CHAT', headline: `${who} wrote to you`, text: 'In the deal’s chat.', cta: 'Reply' };
      case 'SUPPORT_WROTE':
        return { tone: 'CHAT', headline: 'INRP2P support wrote to you', text: 'In the deal’s chat.', cta: 'Reply' };
      case 'FINAL_CALL':
        return clientSells
          ? { tone: 'TIME', headline: 'Time’s up · file your payment now', text: `Paid ${who} ${inr(f.inrMinor)}? Add the reference now — in a few minutes the deal is cancelled. Not paid? Don’t pay now.`, cta: 'Add the reference' }
          : { tone: 'TIME', headline: `Time’s up · ${who} has not paid`, text: 'In a few minutes the deal is cancelled and your USDT comes back.', cta: 'Open the deal' };
      case 'RECEIPT_LATE':
        return clientSells
          ? { tone: 'INFO', headline: `Not confirmed yet · ${who}`, text: `${who} has not confirmed your ${inr(f.inrMinor)}. INRP2P is checking — nothing is cancelled.`, cta: 'Open the deal' }
          : { tone: 'MOVE', headline: `Check your bank · ${inr(f.inrMinor)} from ${who}`, text: 'They say they sent it. Confirm it, or say it has not arrived.', cta: 'Check and confirm' };
      default:
        return null;
    }
  }
  const other = sells ? 'buyer' : 'seller';
  switch (moment) {
    case 'NEW_OFFER':
      return { tone: 'NEW', headline: `New order · ${sells ? 'sell' : 'buy'} ${usdt(f.traderBaseMinor)}`, text: 'Accept it in Traders before it expires.', cta: 'Accept or decline' };
    case 'STARTED':
      // ADR 0019: on a P2P deal the seller of the USDT moves first — its escrow clock runs from the trade's opening.
      if (f.p2p && sells) return { tone: 'MOVE', headline: `Your move · lock ${usdt(f.traderBaseMinor)}`, text: 'Send it to the order’s escrow address. The buyer pays once it is locked.', cta: 'Lock the USDT' };
      if (f.p2p) return { tone: 'NEW', headline: `Order confirmed · buy ${usdt(f.traderBaseMinor)}`, text: 'The seller locks the USDT in escrow first — I’ll tell you when to pay.', cta: 'Open the order' };
      return { tone: 'NEW', headline: `Order confirmed · ${sells ? 'sell' : 'buy'} ${usdt(f.traderBaseMinor)}`, text: 'I’ll tell you when it is your turn.', cta: 'Open the order' };
    case 'YOUR_MOVE':
      return sells
        ? { tone: 'MOVE', headline: `Your turn · send ${usdt(f.traderBaseMinor)}`, text: 'As shown on the order.', cta: 'Send the USDT' }
        : { tone: 'MOVE', headline: `Your turn · pay ${inr(f.inrMinor)}`, text: 'As shown on the order.', cta: 'Pay now' };
    case 'CLIENT_PAID':
      return { tone: 'MOVE', headline: `Check your bank · the buyer paid ${inr(f.inrMinor)}`, text: 'Confirm once it is in your account.', cta: 'Check and confirm' };
    case 'DEADLINE': {
      const step = detail.step ?? (sells ? 'ESCROW' : 'PAY');
      if (step === 'PAY') return { tone: 'TIME', headline: `${left} · pay ${inr(f.inrMinor)}`, cta: 'Pay now' };
      if (step === 'ESCROW') return { tone: 'TIME', headline: `${left} · lock ${usdt(f.traderBaseMinor)}`, text: 'Send the USDT to the order’s escrow before the time runs out.', cta: 'Lock the USDT' };
      if (step === 'CONFIRM') return { tone: 'TIME', headline: `${left} · confirm the buyer’s ${inr(f.inrMinor)}`, text: 'Check your bank and confirm, or say it has not arrived.', cta: 'Check and confirm' };
      return { tone: 'TIME', headline: `${left} · your step is due`, cta: 'Open the order' };
    }
    case 'COMPLETED':
      return { tone: 'DONE', headline: `Order done · ${sells ? 'sold' : 'bought'} ${usdt(f.traderBaseMinor)}`, text: 'Settled in full.', cta: 'See the order' };
    case 'CANCELLED':
      return { tone: 'INFO', headline: 'Order cancelled', text: 'Nothing more to do on it.', cta: 'See the order' };
    case 'DISPUTE':
      return { tone: 'ALERT', headline: `The seller says your ${inr(f.inrMinor)} has not arrived`, text: 'INRP2P is checking both sides. Add your bank’s reference on the order.', cta: 'Add the reference' };
    case 'DECIDED_PAID':
      return sells
        ? { tone: 'DONE', headline: `Released · the buyer’s ${inr(f.inrMinor)} arrived`, text: 'INRP2P checked and released the escrow.', cta: 'See the order' }
        : { tone: 'DONE', headline: `Confirmed · your ${inr(f.inrMinor)} reached the seller`, text: 'INRP2P checked. Your USDT is on its way.', cta: 'See the order' };
    case 'DECIDED_NOT_PAID':
      return sells
        ? { tone: 'ALERT', headline: `Cancelled · the buyer’s ${inr(f.inrMinor)} did not arrive`, text: `INRP2P checked. Your ${usdt(f.traderBaseMinor)} goes back to your wallet.`, cta: 'See the order' }
        : { tone: 'ALERT', headline: `Cancelled · your ${inr(f.inrMinor)} did not reach the seller`, text: 'INRP2P checked. Their USDT goes back — do not pay again.', cta: 'See the order' };
    case 'TIME_RAN_OUT':
      return { tone: 'ALERT', headline: 'Cancelled · the time to pay ran out', text: 'The seller’s USDT goes back to them — do not pay now.', cta: 'See the order' };
    case 'MESSAGE':
      return { tone: 'CHAT', headline: `The ${other} wrote to you`, text: 'In the order’s chat.', cta: 'Reply' };
    case 'SUPPORT_WROTE':
      return { tone: 'CHAT', headline: 'INRP2P support wrote to you', text: 'In the order’s chat.', cta: 'Reply' };
    case 'FINAL_CALL':
      return sells
        ? { tone: 'TIME', headline: 'Time’s up · the buyer has not paid', text: 'In a few minutes the order is cancelled and your USDT comes back.', cta: 'Open the order' }
        : { tone: 'TIME', headline: 'Time’s up · file your payment now', text: `Paid ${inr(f.inrMinor)}? Add the reference now — in a few minutes the order is cancelled. Not paid? Don’t pay now.`, cta: 'Add the reference' };
    case 'RECEIPT_LATE':
      return sells
        ? { tone: 'MOVE', headline: `Check your bank · the buyer sent ${inr(f.inrMinor)}`, text: 'Confirm it, or say it has not arrived.', cta: 'Check and confirm' }
        : { tone: 'INFO', headline: 'Not confirmed yet', text: `The seller has not confirmed your ${inr(f.inrMinor)}. INRP2P is checking — nothing is cancelled.`, cta: 'Open the order' };
    default:
      return null;
  }
}

/** Where the alert's button opens: the deal in the desk's workspace, or the order in Traders. Only over https. */
export function orderAlertUrl(f: OrderFacts, linkBase: string | undefined): string | null {
  return productLink(linkBase, orderAlertPath(f));
}

/** The page an order's alert opens, as a path of the product: the desk's deal, a meeting's own deal, or the order. */
export function orderAlertPath(f: OrderFacts): string {
  return f.desk ? `/desk/deals/${encodeURIComponent(f.ref)}` : f.personal ? `/deals/${encodeURIComponent(f.ref)}` : `/traders/orders/${encodeURIComponent(f.ref)}`;
}

/** A dispute or an unwind (block 9): what it means for the trader, from the event's own enumerated values — or nothing. */
function p2pMoment(event: OutboxEvent): OrderMoment | null {
  const p = (event.payload ?? {}) as Record<string, unknown>;
  switch (event.type) {
    case 'trader.p2p_dispute_opened':
      // The client says the trader's rupees did not arrive; a trader's own dispute it opened itself.
      return p.payee === 'CLIENT' ? 'DISPUTE' : null;
    case 'trader.p2p_dispute_decided':
      if (p.via !== 'INRP2P') return null;
      return p.decision === 'PAID' ? 'DECIDED_PAID' : p.decision === 'NOT_PAID' ? 'DECIDED_NOT_PAID' : null;
    case 'trader.p2p_unwind_started':
      return p.reason === 'PAY_WINDOW_MISSED' ? 'TIME_RAN_OUT' : null;
    case 'trader.p2p_message_posted':
      return p.from === 'TRADER' ? null : p.from === 'INRP2P' ? 'SUPPORT_WROTE' : 'MESSAGE';
    case 'trader.p2p_pay_final_call':
      return 'FINAL_CALL';
    case 'trader.p2p_receipt_late':
      return 'RECEIPT_LATE';
    default:
      return null;
  }
}
const P2P_MOMENT_EVENTS: ReadonlySet<string> = new Set([
  'trader.p2p_dispute_opened', 'trader.p2p_dispute_decided', 'trader.p2p_unwind_started', 'trader.p2p_message_posted', 'trader.p2p_pay_final_call', 'trader.p2p_receipt_late',
]);

const MOMENTS: Readonly<Record<string, OrderMoment>> = {
  'trader.order_offered': 'NEW_OFFER',
  'trader.order_started': 'STARTED',
  'desk.payout_actionable': 'YOUR_MOVE',
  'desk.client_payment_claimed': 'CLIENT_PAID',
  'trader.order_completed': 'COMPLETED',
  'trader.order_cancelled': 'CANCELLED',
};

async function orderOf(db: Db, event: OutboxEvent): Promise<string | null> {
  const p = (event.payload ?? {}) as Record<string, unknown>;
  if (typeof p.orderId === 'string') return p.orderId;
  if (typeof p.tradeId === 'string') {
    const o = await db.selectFrom('trader_order').select('id').where('trade_id', '=', p.tradeId).where('status', '=', 'IN_PROGRESS').executeTakeFirst();
    if (o || !P2P_MOMENT_EVENTS.has(event.type)) return o?.id ?? null;
    // A decision may have cancelled the trade already: its order is still the one it was.
    const any = await db.selectFrom('trader_order').select('id').where('trade_id', '=', p.tradeId).orderBy('offered_at', 'desc').executeTakeFirst();
    return any?.id ?? null;
  }
  return null;
}

/** The events that are a trader's moments in its own deals (`orderAlertOf`). */
export const ORDER_ALERT_EVENTS = (type: string): boolean => type in MOMENTS || P2P_MOMENT_EVENTS.has(type);

/**
 * What an event says to the trader whose order it is about — the same alert on every channel (ADR 0042 §2.7): the card,
 * the page it opens, and the key it is told under once. Nothing, when the event is not the trader's move to hear of: a
 * trade's payout signal and a client's "I paid" are alerts only when a trader's order stands behind the trade and the
 * move is the trader's.
 */
export async function orderAlertOf(db: Db, event: OutboxEvent, linkBase: string | undefined): Promise<{ readonly clientId: string; readonly dedupeKey: string; readonly card: TelegramCard; readonly path: string; readonly call: boolean } | null> {
  const moment = MOMENTS[event.type] ?? p2pMoment(event);
  if (!moment) return null;
  const orderId = await orderOf(db, event);
  if (!orderId) return null;
  const facts = await orderFacts(db, orderId);
  if (!facts) return null;
  // A desk's own deal is accepted the moment it is priced: it has no offer to announce.
  if (moment === 'NEW_OFFER' && facts.desk) return null;
  // ADR 0033: a meeting's maker hears of its offer and its start from the meeting's own notes.
  if (facts.personal && (moment === 'NEW_OFFER' || moment === 'STARTED')) return null;
  // On a P2P deal the client's funds arriving is the trader's move only when the client sold (the trader pays the
  // rupees); a client's "I paid" is the trader's to confirm only when the trader sold, and only on a P2P deal — through
  // INRP2P's account the rupees are INRP2P's to check.
  if (moment === 'YOUR_MOVE' && facts.p2p && facts.side === 'SELL_USDT') return null;
  if (moment === 'CLIENT_PAID' && !(facts.p2p && facts.side === 'SELL_USDT')) return null;
  const card = orderAlertCard(facts, moment, {}, orderAlertUrl(facts, linkBase));
  if (!card) return null;
  // A chat is told once per few minutes of conversation (the event's bucket), not once per message.
  const bucket = (event.payload as Record<string, unknown>)?.bucket;
  const dedupeKey = moment === 'MESSAGE' || moment === 'SUPPORT_WROTE' ? `${event.type}:${orderId}:${typeof bucket === 'string' ? bucket : event.id}` : `${event.type}:${orderId}`;
  // ADR 0047: an order waiting to be accepted is the one moment a trader is called for — the rest are its own deal's moves.
  return { clientId: facts.traderClientId, dedupeKey, card, path: orderAlertPath(facts), call: moment === 'NEW_OFFER' };
}

/**
 * Outbox handler for the Telegram channel. Registered only when a bot is configured: with none, nobody has a chat linked
 * and nothing is lost. Register it before the devices' channel (`pushOrderHandler`), which sends to the people Telegram
 * did not reach (ADR 0042 §2.7).
 */
export function telegramOrderHandler(db: Db, adapter: TelegramAdapter, opts: { linkBase?: string | undefined } = {}): OutboxHandler {
  return {
    name: 'telegram_order_alerts',
    handles: ORDER_ALERT_EVENTS,
    run: async (event) => {
      const alert = await orderAlertOf(db, event, opts.linkBase);
      if (!alert) return;
      const ids = await queueTelegram(db, { clientId: alert.clientId, dedupeKey: alert.dedupeKey, card: alert.card });
      if (ids.length > 0) await sendTelegramDeliveries(db, adapter, ids);
    },
  };
}

/** ADR 0032: the inbox notes someone is waiting on — told on Telegram as well, in the inbox's own words. */
export const TELEGRAMMED: readonly NotificationKind[] = [
  'WAITING_PRICE_READY', 'WAITING_ENDED', 'TRADER_CLIENTS_WAITING',
  // ADR 0033: a client's own deal moments (TD-46) and the book's — a meeting to start, ended, started; a price near yours;
  // the search going on after a held price lapsed.
  'P2P_PAY_NOW', 'P2P_PAYMENT_SENT', 'PEER_MATCH_OFFERED', 'PEER_MATCH_ENDED', 'PEER_DEAL_STARTED', 'PEER_NEARBY', 'WAITING_RESUMED',
  'REQUEST_CONTINUES',
  // ADR 0054: Bazaar — an invitation, a session about to open for a seat, a seat kept.
  'BAZAAR_INVITE', 'BAZAAR_SOON', 'BAZAAR_CARRIED',
];
/** The events whose inbox notes Telegram copies; a trader's own deal moments come from its order alerts instead. */
export const TELEGRAM_INBOX_EVENTS: ReadonlySet<string> = new Set([
  'quote.sent', 'client.request_wait_ended', 'trader.clients_waiting', 'p2p.pay_window_opened', 'client.p2p_payment_sent',
  'peer.offered', 'peer.ended', 'peer.deal_started', 'client.peer_nearby', 'client.waiting_resumed', 'client.request_continued',
  'bazaar.invite', 'bazaar.soon', 'bazaar.carried',
]);

/**
 * How an inbox note looks on Telegram (ADR 0042): its mark, and what its button says. A note about clients waiting for a
 * trader is not copied: Telegram composes its own (`telegramDemandHandler`), once per chat.
 */
const INBOX_CARD: Partial<Record<NotificationKind, { readonly tone: CardTone; readonly cta: string }>> = {
  WAITING_PRICE_READY: { tone: 'NEW', cta: 'See my price' },
  WAITING_ENDED: { tone: 'INFO', cta: 'Keep looking' },
  P2P_PAY_NOW: { tone: 'MOVE', cta: 'Pay now' },
  P2P_PAYMENT_SENT: { tone: 'MOVE', cta: 'Check and confirm' },
  PEER_MATCH_OFFERED: { tone: 'NEW', cta: 'Start the deal' },
  PEER_MATCH_ENDED: { tone: 'INFO', cta: 'Open Exchange' },
  PEER_DEAL_STARTED: { tone: 'MOVE', cta: 'Open the deal' },
  PEER_NEARBY: { tone: 'NEW', cta: 'See the price' },
  WAITING_RESUMED: { tone: 'INFO', cta: 'Open Exchange' },
  REQUEST_CONTINUES: { tone: 'INFO', cta: 'Open Exchange' },
  BAZAAR_INVITE: { tone: 'NEW', cta: 'Take a seat' },
  BAZAAR_SOON: { tone: 'MOVE', cta: 'Open my seat' },
  BAZAAR_CARRIED: { tone: 'INFO', cta: 'Open Exchange' },
};

/** A note of the inbox as a Telegram card: its title as the headline, its words, a button that says where it goes. */
export function inboxCard(note: { readonly kind: NotificationKind; readonly title: string; readonly body: string; readonly subjectRef?: string | null }, link: string | null): TelegramCard {
  const look = INBOX_CARD[note.kind] ?? { tone: 'INFO' as const, cta: 'Open INRP2P' };
  return { tone: look.tone, headline: note.title, text: note.body, ref: note.subjectRef ?? null, buttons: [linkButton(look.cta, link)] };
}

/**
 * Outbox handler for the Telegram copy of a few inbox notes (ADR 0032): the price a waiting client waited for is held for
 * it, its wait ended without one, a deal's move is the client's. Like email it composes nothing of its own — it sends the
 * note the inbox handlers wrote for the same event — so register it after them. Every person of the client with a linked
 * chat is told; someone who opened their account with Telegram has no other channel.
 */
export function telegramInboxHandler(db: Db, adapter: TelegramAdapter, opts: { linkBase?: string | undefined } = {}): OutboxHandler {
  return {
    name: 'telegram_inbox_alerts',
    handles: (type) => TELEGRAM_INBOX_EVENTS.has(type) && type !== 'trader.clients_waiting',
    run: async (event) => {
      const notes = await db.selectFrom('client_notification').select(['id', 'client_id', 'user_id', 'kind', 'title', 'body', 'href', 'subject_ref'])
        .where('outbox_event_id', '=', event.id).where('kind', 'in', TELEGRAMMED).where('kind', '<>', 'TRADER_CLIENTS_WAITING').execute();
      for (const n of notes) {
        const card = inboxCard({ kind: n.kind, title: n.title, body: n.body, subjectRef: n.subject_ref }, productLink(opts.linkBase, n.href));
        const ids = await queueTelegram(db, { clientId: n.client_id, userId: n.user_id, dedupeKey: `inbox:${n.id}`, card });
        if (ids.length > 0) await sendTelegramDeliveries(db, adapter, ids);
      }
    },
  };
}

// ---- clients waiting for a trader's price (ADR 0032, ADR 0042) --------------------------------------------------------

/** The key "Not today" rests in `robot_preference.snoozed`: no "client waiting" pings until it lapses. */
export const DEMAND_QUIET_KEY = 'clients_waiting';
/** A chat hears of waiting clients at most this often, however many of its accounts could take them. */
export const DEMAND_ONCE_PER_MINUTES = 30;
/** The press under the ping that rests it, and the one that brings it back. */
export const DEMAND_REST = 'demand:rest';
export const DEMAND_WAKE = 'demand:wake';
/** The press under Bhai's own notes that quiets him, as `/quiet` does (ADR 0034). */
export const BHAI_QUIET = 'bhai:quiet';

type DemandRequest = { direction: DirectionValue; fixed_side: 'BASE' | 'QUOTE'; requested_base_minor: bigint | null; requested_quote_minor: bigint | null };

/** The amount asked, in the trader side's own currency (a side buying USDT counts rupees), at the last market reading. */
async function inSideCurrency(ex: Executor, r: DemandRequest, sideCurrency: 'INR' | 'USDT'): Promise<bigint | null> {
  const asked = r.fixed_side === 'BASE' ? { minor: r.requested_base_minor, currency: 'USDT' as const } : { minor: r.requested_quote_minor, currency: 'INR' as const };
  if (asked.minor === null) return null;
  if (asked.currency === sideCurrency) return asked.minor;
  const ref = await ex.selectFrom('rate_snapshot').select('rate_micro').where('kind', '=', 'REFERENCE').where('direction', '=', r.direction)
    .orderBy('effective_at', 'desc').orderBy('id', 'desc').limit(1).executeTakeFirst();
  if (!ref || ref.rate_micro <= 0n) return null;
  return sideCurrency === 'INR' ? (asked.minor * ref.rate_micro) / 10_000_000_000n : (asked.minor * 10_000_000_000n) / ref.rate_micro;
}

/**
 * The ping a trader gets when a client waits for a price on its side (ADR 0032), as Telegram says it (ADR 0042): the side
 * and the amount in the headline, what would bring the deal to this trader, how many more wait, one button to act and
 * one to rest the pings for the day. Never who asks.
 *
 * What brings it is read from the trader's own limits on that side: more than its largest order — raise it; otherwise
 * set its price. Less than its smallest order on every block is a limit the trader chose, and it is not told at all;
 * neither is it when the request no longer waits or the trader is not approved.
 */
export async function demandCard(ex: Executor, input: { requestId: string; traderId: string; linkBase?: string | undefined }): Promise<{ clientId: string; card: TelegramCard } | null> {
  const [request, trader] = await Promise.all([
    ex.selectFrom('trade_request').select(['status', 'direction', 'fixed_side', 'requested_base_minor', 'requested_quote_minor', 'waiting_until']).where('id', '=', input.requestId).executeTakeFirst(),
    ex.selectFrom('trader_profile').select(['client_id', 'status']).where('id', '=', input.traderId).executeTakeFirst(),
  ]);
  if (!request || request.status !== 'OPEN' || request.waiting_until === null || !trader || trader.status !== 'APPROVED') return null;
  const side: TraderSide = request.direction === 'SELL_USDT' ? 'BUY_USDT' : 'SELL_USDT';
  const sideCurrency = side === 'BUY_USDT' ? 'INR' : 'USDT';
  const blocks = await ex.selectFrom('trader_block as b').innerJoin('liquidity_route as r', 'r.id', 'b.route_id')
    .select(['b.min_order_minor', 'b.max_order_minor']).where('b.trader_id', '=', input.traderId).where('b.side', '=', side).where('r.execution_mode', '=', 'P2P').execute();
  if (blocks.length === 0) return null;
  // Without a market reading the amount cannot be weighed against limits in the other currency: the trader is told.
  const need = blocks.some((b) => b.min_order_minor !== null || b.max_order_minor !== null) ? await inSideCurrency(ex, request, sideCurrency) : null;
  let raiseTo: bigint | null = null;
  if (need !== null) {
    const aboveMin = blocks.filter((b) => b.min_order_minor === null || need >= b.min_order_minor);
    if (aboveMin.length === 0) return null;
    if (!aboveMin.some((b) => b.max_order_minor === null || need <= b.max_order_minor)) {
      raiseTo = aboveMin.reduce<bigint>((m, b) => (b.max_order_minor !== null && b.max_order_minor > m ? b.max_order_minor : m), 0n);
    }
  }
  const waiting = await ex.selectFrom('trade_request').select((eb) => eb.fn.countAll<string>().as('n'))
    .where('status', '=', 'OPEN').where('waiting_until', 'is not', null).where('direction', '=', request.direction).executeTakeFirst();
  const more = Math.max(0, Number.parseInt(waiting?.n ?? '1', 10) - 1);
  const buyer = request.direction === 'BUY_USDT';
  const amount = request.fixed_side === 'BASE' ? usdt(request.requested_base_minor ?? 0n) : `${inr(request.requested_quote_minor ?? 0n)} of USDT`;
  const who = buyer ? 'buyer' : 'seller';
  const largest = raiseTo !== null ? (sideCurrency === 'USDT' ? usdt(raiseTo) : inr(raiseTo)) : null;
  return {
    clientId: trader.client_id,
    card: {
      tone: 'NEW',
      headline: `A ${who} is waiting · ${amount}`,
      text: largest
        ? `It is more than your largest order (${largest}). Raise it and the deal comes straight to you.`
        : `Nobody is quoting it right now. Set your ${buyer ? 'Sell' : 'Buy'} USDT price and the deal comes straight to you.`,
      note: more > 0 ? `+${more} more ${more === 1 ? who : `${who}s`} waiting` : null,
      buttons: [[...linkButton(largest ? 'Raise my limit' : 'Set my price', productLink(input.linkBase, '/traders')), { text: '🔕 Not today', data: DEMAND_REST }]],
    },
  };
}

/**
 * Outbox handler for `trader.clients_waiting` on Telegram (ADR 0042). Each trader is told by its own event; a chat that
 * several of those traders' accounts were linked to hears the request once — its key is the request's, not the
 * trader's — and hears of waiting clients at most once in `DEMAND_ONCE_PER_MINUTES`. Someone who pressed "Not today" is
 * not told until it lapses.
 */
export function telegramDemandHandler(db: Db, adapter: TelegramAdapter, opts: { linkBase?: string | undefined } = {}): OutboxHandler {
  return {
    name: 'telegram_demand_alerts',
    handles: (type) => type === 'trader.clients_waiting',
    run: async (event) => {
      const p = (event.payload ?? {}) as Record<string, unknown>;
      if (typeof p.requestId !== 'string' || typeof p.traderId !== 'string') return;
      const ping = await demandCard(db, { requestId: p.requestId, traderId: p.traderId, linkBase: opts.linkBase });
      if (!ping) return;
      const ids = await queueTelegram(db, {
        clientId: ping.clientId, dedupeKey: `demand:${p.requestId}`, card: ping.card,
        quietKey: DEMAND_QUIET_KEY, oncePer: { family: 'demand:', minutes: DEMAND_ONCE_PER_MINUTES },
      });
      if (ids.length > 0) await sendTelegramDeliveries(db, adapter, ids);
    },
  };
}
