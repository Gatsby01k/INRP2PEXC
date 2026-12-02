import type { TelegramButton } from '@inrp2p/adapters';

/**
 * How everything the bot says looks (ADR 0042): one card per message. The first line is the news with its number — the
 * line a phone's notification shows — in bold, after a mark that says at a glance whether it needs the person; then the
 * deal's ticket set apart, its reference copyable with a tap; then a sentence on what to do; then buttons that say what
 * they do.
 *
 * A card is composed from the product's own figures and words. Every value in it is escaped as it is rendered, so a
 * client's name or anything else a person typed can never format, link or break a message.
 */
export type CardTone = 'MOVE' | 'TIME' | 'NEW' | 'DONE' | 'ALERT' | 'INFO' | 'CHAT' | 'RATE' | 'HELLO' | 'QUIET' | 'PLAIN';

/**
 * The mark before the headline: the person's move, a clock running, something new for them, done, a problem, a message;
 * the rate, a hello, a quieter bot. Bhai talking in his own words has none.
 */
export const CARD_MARK: Readonly<Record<CardTone, string>> = {
  MOVE: '🟠', TIME: '⏳', NEW: '🟢', DONE: '✅', ALERT: '🔴', INFO: '⚪️', CHAT: '💬', RATE: '📈', HELLO: '👋', QUIET: '🔕', PLAIN: '',
};

/** A link into the product (absolute https), or a press the bot answers (`data`, at most 64 bytes). */
export type CardButton = { readonly text: string; readonly url: string } | { readonly text: string; readonly data: string };

export interface TelegramCard {
  readonly tone: CardTone;
  /** The news in one line: what happened or what to do, with its number. */
  readonly headline: string;
  /** The ticket: a few short lines of fact, set apart. */
  readonly facts?: readonly string[] | undefined;
  /** The reference, in monospace — a tap copies it. */
  readonly ref?: string | null | undefined;
  /** What to do, or what it means: a sentence or two. */
  readonly text?: string | null | undefined;
  /** A quiet line under it: how many more wait, whose account it is. */
  readonly note?: string | null | undefined;
  readonly buttons?: readonly (readonly CardButton[])[] | undefined;
}

const LIMITS = { headline: 90, fact: 100, facts: 6, ref: 40, text: 1500, note: 140, label: 40, rows: 3, perRow: 3 } as const;

const cut = (s: string, max: number): string => {
  const t = s.replace(/\s+\n/g, '\n').trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
};

/** Telegram's HTML needs exactly three characters escaped outside tags. */
export const escapeHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const byteLength = (s: string): number => Buffer.byteLength(s, 'utf8');

/** A card held within what one message may carry: long words cut, empty parts dropped, presses within 64 bytes. */
export function boundCard(card: TelegramCard): TelegramCard {
  const facts = (card.facts ?? []).map((f) => cut(f, LIMITS.fact)).filter((f) => f.length > 0).slice(0, LIMITS.facts);
  const buttons = (card.buttons ?? [])
    .map((row) => row
      .filter((b) => ('url' in b ? /^https:\/\/[^\s]+$/.test(b.url) && b.url.length <= 500 : /^[A-Za-z0-9:_-]{1,64}$/.test(b.data) && byteLength(b.data) <= 64))
      .map((b) => ({ ...b, text: cut(b.text, LIMITS.label) }))
      .slice(0, LIMITS.perRow))
    .filter((row) => row.length > 0)
    .slice(0, LIMITS.rows);
  const text = card.text ? cut(card.text, LIMITS.text) : null;
  const note = card.note ? cut(card.note, LIMITS.note) : null;
  const ref = card.ref ? cut(card.ref, LIMITS.ref) : null;
  return {
    tone: card.tone,
    headline: cut(card.headline, LIMITS.headline),
    ...(facts.length > 0 ? { facts } : {}),
    ...(ref ? { ref } : {}),
    ...(text ? { text } : {}),
    ...(note ? { note } : {}),
    ...(buttons.length > 0 ? { buttons } : {}),
  };
}

/** The card as Telegram's HTML (sent with `parse_mode: HTML`) and the buttons under it. */
export function renderCard(input: TelegramCard): { readonly html: string; readonly buttons: readonly (readonly TelegramButton[])[] } {
  const card = boundCard(input);
  const mark = CARD_MARK[card.tone];
  const lines: string[] = [];
  if (card.headline) lines.push(`${mark ? `${mark} ` : ''}<b>${escapeHtml(card.headline)}</b>`);
  const ticket = [...(card.facts ?? []).map(escapeHtml), ...(card.ref ? [`<code>${escapeHtml(card.ref)}</code>`] : [])];
  if (ticket.length > 0) lines.push(`<blockquote>${ticket.join('\n')}</blockquote>`);
  if (card.text) lines.push(escapeHtml(card.text));
  if (card.note) lines.push(`<i>${escapeHtml(card.note)}</i>`);
  return { html: lines.join('\n'), buttons: card.buttons ?? [] };
}

/** The card's words without markup: for logs, tests and anything that is not Telegram. */
export function plainOfCard(input: TelegramCard): string {
  const card = boundCard(input);
  const mark = CARD_MARK[card.tone];
  return [
    `${mark ? `${mark} ` : ''}${card.headline}`,
    ...(card.facts ?? []),
    ...(card.ref ? [card.ref] : []),
    ...(card.text ? [card.text] : []),
    ...(card.note ? [card.note] : []),
  ].join('\n');
}

// ---- kept between composing and sending ----------------------------------------------------------------------------

/** The most a `telegram_delivery.body` holds (migration 0040). */
export const CARD_BODY_MAX = 1000;

interface Envelope {
  v: 2;
  t: CardTone;
  h: string;
  f?: string[];
  r?: string;
  x?: string;
  n?: string;
  b?: ({ t: string; u: string } | { t: string; d: string })[][];
}

const TONES: ReadonlySet<string> = new Set(Object.keys(CARD_MARK));

/**
 * A card as a delivery keeps it until it is sent (`telegram_delivery.body`): its parts, not its HTML, so a message waiting
 * through an outage is sent in the look of the day it goes. Within the column's 1000 characters: the text is shortened
 * first, then the note.
 */
export function encodeCard(input: TelegramCard): string {
  let card = boundCard(input);
  const encode = (c: TelegramCard): string => {
    const e: Envelope = { v: 2, t: c.tone, h: c.headline };
    if (c.facts?.length) e.f = [...c.facts];
    if (c.ref) e.r = c.ref;
    if (c.text) e.x = c.text;
    if (c.note) e.n = c.note;
    if (c.buttons?.length) e.b = c.buttons.map((row) => row.map((b) => ('url' in b ? { t: b.text, u: b.url } : { t: b.text, d: b.data })));
    return JSON.stringify(e);
  };
  let body = encode(card);
  while (body.length > CARD_BODY_MAX && card.text && card.text.length > 40) {
    card = { ...card, text: cut(card.text, Math.max(40, card.text.length - (body.length - CARD_BODY_MAX) - 2)) };
    body = encode(card);
  }
  if (body.length > CARD_BODY_MAX && card.note) body = encode({ ...card, note: null });
  if (body.length > CARD_BODY_MAX) body = encode({ ...card, facts: card.facts?.slice(0, 2), note: null });
  return body;
}

/**
 * What a delivery's body says, as a card. A body kept before cards existed — plain words, its title on the first line —
 * reads as a plain card with its one link under it, so nothing queued before a release is lost or sent twice.
 */
export function decodeCard(body: string, legacyButtonUrl: string | null = null): TelegramCard {
  if (body.startsWith('{"v":2')) {
    try {
      const e = JSON.parse(body) as Envelope;
      if (e.v === 2 && TONES.has(e.t) && typeof e.h === 'string') {
        return boundCard({
          tone: e.t,
          headline: e.h,
          facts: Array.isArray(e.f) ? e.f.filter((x): x is string => typeof x === 'string') : undefined,
          ref: typeof e.r === 'string' ? e.r : null,
          text: typeof e.x === 'string' ? e.x : null,
          note: typeof e.n === 'string' ? e.n : null,
          buttons: Array.isArray(e.b)
            ? e.b.map((row) => (Array.isArray(row) ? row : []).flatMap((b): CardButton[] => {
              if (b && typeof b.t === 'string' && 'u' in b && typeof b.u === 'string') return [{ text: b.t, url: b.u }];
              if (b && typeof b.t === 'string' && 'd' in b && typeof b.d === 'string') return [{ text: b.t, data: b.d }];
              return [];
            }))
            : undefined,
        });
      }
    } catch {
      // Not an envelope after all: read as the plain words it is.
    }
  }
  const [first = '', ...rest] = body.split('\n');
  return boundCard({
    tone: 'PLAIN',
    headline: first,
    text: rest.join('\n').trim() || null,
    buttons: legacyButtonUrl ? [[{ text: 'Open INRP2P', url: legacyButtonUrl }]] : undefined,
  });
}

/** A path of the client product as an absolute https link, or nothing: no button is sent without one. */
export function productLink(base: string | undefined, href: string | null | undefined): string | null {
  if (!base || !href || !base.startsWith('https://')) return null;
  try {
    const url = new URL(href, base);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/** A link button when there is a link; none otherwise. */
export const linkButton = (text: string, url: string | null): CardButton[] => (url ? [{ text, url }] : []);
