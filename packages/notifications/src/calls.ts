import { sql } from 'kysely';
import { awakeMsBetween, isAwakeIst, nextAwakeIst } from '@inrp2p/kernel';
import type { TelegramAdapter, WebPushAdapter } from '@inrp2p/adapters';
import type { Db, NotificationKind } from '@inrp2p/db';
import type { OutboxEvent } from '@inrp2p/outbox';
import { peerCallWords } from './messages.ts';
import { meetingFacts } from './peer.ts';
import { queuePush, sendPushDeliveries } from './push.ts';
import { queueTelegram, sendTelegramDeliveries } from './telegram.ts';
import { linkButton, productLink } from './telegram-card.ts';

/**
 * Bhai calls (ADR 0047). A few moments end a deal when their person does not answer in time: another client took your
 * price and waits for your start; the price you waited for is held ten minutes; it is your turn to pay; a trader has a
 * new order to accept. A note among other notes is not enough for those — the phone rings: in the Android app as an
 * incoming call over the lock screen, in a browser as a notification that stays until it is answered.
 *
 * A call is the same note, sent to the person's devices under a key that says "call" (`bhai-call:…`): the service worker
 * and the app read it from the notification's tag, so nothing else has to be stored. Unlike every other alert (ADR 0042
 * §2.7: one alert, one channel) a call rings the devices of someone whose Telegram has the note too — a message in a
 * chat does not wake anybody. Nobody is called in India's night, 23:00 to 08:00 IST: the note goes out silent, the
 * answer's clock waits (`addAwakeMinutes`), and Bhai calls in the morning.
 */
export const CALL_PREFIX = 'bhai-call:';

/**
 * The inbox notes that are a call when they are told. ADR 0054: a Bazaar deal that started for its seller — its USDT to
 * escrow is the deal's first step, and its seat was its yes hours ago.
 */
export const CALL_KINDS: ReadonlySet<NotificationKind> = new Set<NotificationKind>(['PEER_MATCH_OFFERED', 'WAITING_PRICE_READY', 'P2P_PAY_NOW', 'PEER_DEAL_STARTED']);

/** A meeting's second call: this long before the maker's time ends… */
export const LAST_CALL_MINUTES = 15;
/** …when the meeting gave it at least this long, so nobody is rung twice within minutes. */
export const LAST_CALL_MIN_MEETING_MINUTES = 30;

export const isCallKey = (dedupeKey: string): boolean => dedupeKey.startsWith(CALL_PREFIX);
export const callKey = (dedupeKey: string): string => (isCallKey(dedupeKey) ? dedupeKey : `${CALL_PREFIX}${dedupeKey}`);

/** The database's own clock: what every deadline is counted on, and what a test moves. */
export async function clockNow(db: Db): Promise<Date> {
  return (await sql<{ now: Date }>`select inrp2p_now() as now`.execute(db)).rows[0]!.now;
}

/**
 * Whether the note an event wrote is a call now. A meeting in the middle is an offer of another price, not a yes to the
 * client's own — it stays a note. In the night nothing is: the morning call is the sweep's (`ringMeetings`).
 */
export async function ringsNow(db: Db, event: Pick<OutboxEvent, 'type' | 'payload'>, kind: NotificationKind, now: Date): Promise<boolean> {
  if (!CALL_KINDS.has(kind) || !isAwakeIst(now)) return false;
  if (kind !== 'PEER_MATCH_OFFERED' && kind !== 'PEER_DEAL_STARTED') return true;
  const payload = (event.payload as Record<string, unknown> | null) ?? {};
  const matchId = payload.matchId;
  if (typeof matchId !== 'string') return false;
  const m = await db.selectFrom('peer_match').select(['halfway', 'bazaar_at']).where('id', '=', matchId).executeTakeFirst();
  if (!m) return false;
  // A deal that started is a call only for a Bazaar's seller: anyone else just said yes, and is looking at it.
  if (kind === 'PEER_DEAL_STARTED') return m.bazaar_at !== null && payload.role === 'MAKER';
  return !m.halfway;
}

export interface MeetingCallChannels {
  readonly push?: WebPushAdapter | undefined;
  readonly telegram?: { readonly adapter: TelegramAdapter; readonly linkBase?: string | undefined } | undefined;
}

export interface MeetingCallReport {
  readonly morning: number;
  readonly last: number;
  readonly failures: { id: string; message: string }[];
}

/**
 * The calls a waiting meeting is owed after its first (`peer_sweep`, every minute): the morning call for a meeting made
 * in the night, the moment India wakes; and a last call fifteen minutes before the maker's time ends. Each is told once
 * per person — its key is the meeting's and the call's, so a minute later it is already there — on Telegram as a card
 * and on the devices as a call.
 */
export async function ringMeetings(db: Db, channels: MeetingCallChannels, limit = 100): Promise<MeetingCallReport> {
  const failures: { id: string; message: string }[] = [];
  let morning = 0;
  let last = 0;
  if (!channels.push && !channels.telegram) return { morning, last, failures };
  const now = await clockNow(db);
  if (!isAwakeIst(now)) return { morning, last, failures };
  const open = await db.selectFrom('peer_match').select(['id', 'maker_client_id', 'taker_yes_at', 'taker_yes_until'])
    .where('status', '=', 'WAITING_MAKER').where('quote_id', 'is', null).where('halfway', '=', false).where('taker_yes_until', '>', now)
    .orderBy('taker_yes_until').limit(limit).execute();
  for (const m of open) {
    const left = m.taker_yes_until.getTime() - now.getTime();
    const moment = left <= LAST_CALL_MINUTES * 60_000 && awakeMsBetween(m.taker_yes_at, m.taker_yes_until) >= LAST_CALL_MIN_MEETING_MINUTES * 60_000
      ? 'LAST' as const
      : !isAwakeIst(m.taker_yes_at) && now >= nextAwakeIst(m.taker_yes_at) ? 'MORNING' as const : null;
    if (!moment) continue;
    try {
      const facts = await meetingFacts(db, m.id, 'MAKER', undefined);
      if (!facts?.peer) continue;
      // Whole minutes left, a started one counted: "15 minutes left" is never said of fourteen and a half.
      const minutes = (left - (left % 60_000)) / 60_000 + (left % 60_000 === 0 ? 0 : 1);
      const words = peerCallWords(facts.peer, moment, minutes);
      const key = `pm:${m.id}:${moment.toLowerCase()}`;
      let told = 0;
      if (channels.telegram) {
        const card = { tone: 'MOVE' as const, headline: words.title, text: words.body, ref: null, buttons: [linkButton('Start the deal', productLink(channels.telegram.linkBase, '/exchange'))] };
        const ids = await queueTelegram(db, { clientId: m.maker_client_id, userId: null, dedupeKey: key, card });
        if (ids.length > 0) await sendTelegramDeliveries(db, channels.telegram.adapter, ids);
        told += ids.length;
      }
      if (channels.push) {
        const ids = await queuePush(db, { clientId: m.maker_client_id, userId: null, dedupeKey: key, call: true, title: words.title, body: words.body, url: '/exchange' });
        if (ids.length > 0) await sendPushDeliveries(db, channels.push, ids);
        told += ids.length;
      }
      if (told > 0) {
        if (moment === 'MORNING') morning += 1;
        else last += 1;
      }
    } catch (e) {
      failures.push({ id: m.id, message: (e instanceof Error ? e.message : String(e)).slice(0, 300) });
    }
  }
  return { morning, last, failures };
}
