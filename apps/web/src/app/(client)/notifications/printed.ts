import type { ClientNotification } from '@inrp2p/notifications';
import { MESSAGE_NOTES, MESSAGE_TITLES } from '../../../content/window/message-titles.ts';
import { clock, hourOf } from '../../../i18n/clock.ts';
import { type Lang, say } from '../../../i18n/lang.ts';
import { readable } from './readable.ts';

type Kind = ClientNotification['kind'];

/** One message as the roll prints it: what happened, the sum it was about, and what the title leaves open. */
export interface PrintedMessage {
  readonly id: string;
  readonly at: string;
  readonly read: boolean;
  readonly href: string | null;
  readonly ref: string | null;
  readonly title: string;
  /** The rupees, or the USDT where no rupees are named. Null for a message that is not about a sum. */
  readonly figure: string | null;
  readonly note: string | null;
  /** The whole message as it was stored, in English. */
  readonly whole: string;
}

/** Titles written before the bank and the wallet had a page of their own, said the way the workspace says them now. */
const RENAMED: Readonly<Record<string, string>> = {
  'A destination was added': 'A bank account or wallet was added',
  'A destination was archived': 'A bank account or wallet was archived',
  'A trade now pays to another destination': 'A trade now pays somewhere else',
};

/** Whose title, number and sum say all of it: nothing is printed under them. */
const SAID: ReadonlySet<Kind> = new Set<Kind>([
  'QUOTE_SENT', 'QUOTE_EXPIRED', 'TRADE_OPENED', 'PAYOUT_CONFIRMED', 'TRADE_COMPLETED', 'P2P_PAY_NOW', 'P2P_PAYMENT_SENT', 'DEAL_MESSAGE', 'PEER_DEAL_STARTED',
  'TRADER_ORDER_NEW', 'TRADER_ORDER_ACCEPTED', 'TRADER_ACTION_REQUIRED', 'TRADER_PAYMENT_CONFIRMED', 'TRADER_ORDER_COMPLETED',
]);

/** Whose words name a limit, a rate or what is left of a capacity, never a sum that moved. */
const NO_SUM: ReadonlySet<Kind> = new Set<Kind>([
  'DESTINATION_ADDED', 'DESTINATION_ARCHIVED', 'DESTINATION_PAUSED', 'DESTINATION_REJECTED', 'TRADE_DESTINATION_CHANGED', 'TEAM_CHANGED', 'REQUEST_DECLINED',
  'PEER_NEARBY', 'BAZAAR_INVITE', 'BAZAAR_CARRIED', 'DESK_NOTICE', 'TRADER_SIDE_EMPTY', 'TRADER_SETTLEMENT_CHANGE', 'TRADER_RESERVE_ISSUE', 'TRADER_ORDER_CLOSED',
  'TRADER_APPROVED', 'TRADER_REJECTED', 'TRADER_PAUSED', 'TRADER_RESUMED',
]);

/** What a title leaves out that is a name, a number or somebody's own words, and so reads the same in every language. */
const DETAIL: Partial<Record<Kind, RegExp>> = {
  DESTINATION_ADDED: /^(.+?) (?:was added to|is ready:)/,
  DESTINATION_ARCHIVED: /^(.+?) can no longer be paid to/,
  DESTINATION_REJECTED: /^(.+?) was not verified/,
  TRADE_DESTINATION_CHANGED: /will be paid to (.+?)\. /,
  P2P_PAYMENT_SENT: / by (UPI|IMPS|NEFT|RTGS)\b/,
  REQUEST_DECLINED: /declined: (.+?)\.*$/s,
  TRADE_CANCELLED: /was cancelled: (.+?)\.*$/s,
  TRADER_REJECTED: /^The desk's note: (.+)$/s,
  TRADER_PAUSED: / Reason: (.+)$/s,
  TRADER_ORDER_CLOSED: /^(?!Nothing is held)(.+)$/s,
  TRADER_RESERVE_ISSUE: /^(?!Open Traders)(.+)$/s,
  DESK_NOTICE: /INRP2P’s note: (.+)$/s,
};

/** What stands in a stored message where the name was not known: worth nothing under a title that says as much. */
const NAMELESS: ReadonlySet<string> = new Set(['A new bank account or wallet', 'A new destination', 'It', 'The UPI ID you added', 'a different destination', 'another destination']);

const REF = /\b[A-Z]{2,3}-\d{6}-\d{4,}\b/;
/** Rupees that are a sum: a rate is always written "₹102.00 per USDT". */
const RUPEES = /₹\d[\d,]*(?:\.\d{1,2})?(?![\d.,]*\s+per USDT)/;
const TETHER = /(?<![\d.,₹])\d[\d,]*(?:\.\d+)? USDT/;

/**
 * What a message says in one line: its first sentence — the figure and the fact — without the reassurance after it, which
 * the page it opens says in full, and without the number it starts with, which is printed beside it in red.
 */
function gist(body: string): string {
  const first = (body.split(/(?<=[.!?])\s+(?=[A-Z])/)[0] ?? body).replace(new RegExp(`^${REF.source}(?::\\s*|\\s+)`), '');
  return first.charAt(0).toUpperCase() + first.slice(1);
}

/** A time in India as a message was written with it ("14:35"), said as the page says times. */
function hourSaid(time: string, lang: Lang): string {
  const [h = 0, m = 0] = time.split(':').map(Number);
  const at = Date.UTC(2026, 0, 1, h, m) - 5.5 * 60 * 60 * 1000;
  if (m === 0) return hourOf(at, lang);
  return lang === 'hi' ? `${hourOf(at, 'hi').split(' ')[0]} ${clock(at, 'hi')}` : clock(at, lang);
}

/**
 * A stored title in the language of the page; in English where nobody has said it in that language yet. In English it is
 * the stored one, with its hour said as the page says hours and without the number that is printed under it.
 */
function titleIn(stored: string, lang: Lang): string {
  if (lang === 'en') return stored.replace(/(\d{2}:\d{2}) IST/, (_, time: string) => hourSaid(time, 'en')).replace(new RegExp(`(?: for)? ${REF.source}`), '');
  const values: Record<string, string> = {};
  const slot = (name: string, value: string, whole = `{${name}}`) => {
    values[name] = value;
    return whole;
  };
  const key = stored
    .replace(REF, (ref) => slot('ref', ref))
    .replace(/(\d{2}:\d{2}) IST/, (_, time: string) => slot('time', hourSaid(time, lang), '{time} IST'))
    .replace(/(\d[\d,.]*) USDT/, (_, amount: string) => slot('usdt', amount, '{usdt} USDT'))
    .replace(/₹[\d,.]*\d/, (rate) => slot('rate', rate))
    .replace(/^\d+(?= (?:buyer|seller))/, (n) => slot('n', n));
  const line = MESSAGE_TITLES[lang][key];
  return line ? say(line, values) : stored;
}

export function printed(n: ClientNotification, lang: Lang): PrintedMessage {
  const whole = readable(n.body);
  const stored = RENAMED[n.title] ?? n.title;
  const sum = NO_SUM.has(n.kind) ? null : (RUPEES.exec(whole)?.[0] ?? TETHER.exec(whole)?.[0] ?? null);
  const detail = DETAIL[n.kind]?.exec(whole)?.[1]?.trim() ?? null;
  const note = (detail && !NAMELESS.has(detail) ? detail : null) ?? MESSAGE_NOTES[lang][stored] ?? (lang === 'en' && !SAID.has(n.kind) && !detail ? gist(whole) : null);
  return {
    id: n.id,
    at: n.createdAt,
    read: n.read,
    href: n.href,
    ref: n.subjectRef,
    title: titleIn(stored, lang),
    figure: sum && !stored.includes(sum) ? sum : null,
    note,
    whole,
  };
}
