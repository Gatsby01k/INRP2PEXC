import { createHash, randomInt } from 'node:crypto';
import { sql } from 'kysely';
import { DomainError, Money, isAwakeIst, requireUuid } from '@inrp2p/kernel';
import { type Db, type Executor, type TxContext, isUniqueViolation, withTransaction } from '@inrp2p/db';
import { appendAudit } from '@inrp2p/audit';
import type { TelegramAdapter, WebPushAdapter } from '@inrp2p/adapters';
import { type ClientActor, type DomainCommand, type OperatorActor, operatorCommand } from '@inrp2p/identity';
import { heardOnTelegram, linkButton, productLink, queuePush, queueTelegram, sendPushDeliveries, sendTelegramDeliveries } from '@inrp2p/notifications';
import { type OutboxEvent, type OutboxHandler, enqueueOutbox } from '@inrp2p/outbox';
import { MAX_BALLS, type Scorecard, type Tap, dayLabel, isDay, isTap, replay, tooTrue } from './super-over.ts';
import { claimBy, prizeAt, prizeOn } from './prize.ts';

/**
 * SuperCricket: a day's balls, its table and the cap (ADR 0048).
 *
 * Everybody who bats on one of India's calendar days is bowled the same balls (`daySeed`). An innings is posted as its
 * swings and counted here again by the rules (`replay`), so a score on a table is never one a browser said. The best
 * innings of each signed-in person stands on the day's table under the name they chose; whoever is on top wears the cap,
 * and the head it leaves is told. Somebody not signed in plays all the same: their innings is kept under a secret their
 * browser holds, and becomes theirs when they sign in.
 *
 * A table of a game. Nothing here touches a deal, a price, an escrow or the ledger, and nothing is staked or drawn by lot.
 * On a prize day (ADR 0050, `prize.ts`) the owner pays the day's top places in USDT from a wallet of his own, after the
 * desk has closed the day: what is owed is fixed then (`play_award`), each winner asks for theirs to their account's
 * TRC20 wallet, and each payment is recorded with its TRON transaction. Every innings carries the side it was batted for,
 * and a day's runs by side are its fans' totals.
 */

// The switch -------------------------------------------------------------------------------------------------------------

export interface PlayPolicy {
  readonly id: string;
  /** OFF: the game is still a game — nothing is posted, and there is no table and no cap. */
  readonly board: 'OFF' | 'ON';
  readonly setAt: string;
}

export async function currentPlayPolicy(ex: Executor): Promise<PlayPolicy> {
  const r = await ex.selectFrom('play_policy').selectAll().orderBy('set_at', 'desc').orderBy('id', 'desc').limit(1).executeTakeFirst();
  if (!r) throw new DomainError('NOT_FOUND', 'no SuperCricket policy is recorded');
  return { id: r.id, board: r.board, setAt: r.set_at.toISOString() };
}

export interface SetPlayPolicyPayload {
  readonly expectedPolicyId: string;
  readonly board: 'OFF' | 'ON';
  readonly reason: string;
}

const reasonOf = (v: unknown): string => {
  const reason = typeof v === 'string' ? v.trim() : '';
  if (reason.length < 3) throw new DomainError('INVALID_ARGUMENT', 'say why', { field: 'reason' });
  return reason.slice(0, 500);
};

/** The owner switches the table and the cap on or off, with a reason. */
export function setPlayPolicy(actor: OperatorActor) {
  return operatorCommand(actor, 'robot:configure', async (ctx, p: SetPlayPolicyPayload) => {
    const before = await currentPlayPolicy(ctx.tx);
    if (p.expectedPolicyId !== before.id) throw new DomainError('STALE_VERSION', 'the switch changed since you opened it; reload and try again');
    if (p.board !== 'ON' && p.board !== 'OFF') throw new DomainError('INVALID_ARGUMENT', 'the table is ON or OFF', { field: 'board' });
    const reason = reasonOf(p.reason);
    const row = await ctx.tx.insertInto('play_policy').values({ board: p.board, reason, set_by: actor.userId }).returning(['id']).executeTakeFirstOrThrow();
    await appendAudit(ctx, { action: 'play_policy.set', entityType: 'play_policy', entityId: row.id, before: { board: before.board }, after: { board: p.board, reason } });
    return { id: row.id };
  });
}

// Days -------------------------------------------------------------------------------------------------------------------

/** India's calendar day now, `YYYY-MM-DD`, by the database's clock — the one every deadline is counted on. */
export async function playDay(ex: Executor): Promise<string> {
  return (await sql<{ day: string }>`select (inrp2p_now() at time zone 'Asia/Kolkata')::date as day`.execute(ex)).rows[0]!.day;
}

export const dayBefore = (day: string): string => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

// Names ------------------------------------------------------------------------------------------------------------------

const NAME_SHAPE = /^[A-Za-z0-9][A-Za-z0-9 ._-]{0,14}[A-Za-z0-9.]$/;
/** Names nobody bats under: they would read as the exchange itself speaking. */
const NOT_A_NAME: ReadonlySet<string> = new Set(['bhai', 'inrp2p', 'admin', 'official', 'support', 'desk', 'owner', 'moderator', 'exchange']);

/** A name for a table as the person typed it — trimmed, one space between words — or why it cannot be one. */
export function batterName(raw: unknown): string {
  const name = typeof raw === 'string' ? raw.normalize('NFKC').trim().replace(/\s+/g, ' ') : '';
  if (name.length < 2) throw new DomainError('INVALID_ARGUMENT', 'A name is at least two characters.', { field: 'name' });
  if (name.length > 16) throw new DomainError('INVALID_ARGUMENT', 'A name is at most sixteen characters.', { field: 'name' });
  if (!NAME_SHAPE.test(name) || /[ ._-]{2}/.test(name)) throw new DomainError('INVALID_ARGUMENT', 'Letters and digits, with a space, a dot, a hyphen or an underscore inside.', { field: 'name' });
  if (NOT_A_NAME.has(name.toLowerCase().replace(/[^a-z0-9]/g, ''))) throw new DomainError('INVALID_ARGUMENT', 'That name is taken by the house. Pick your own.', { field: 'name' });
  return name;
}

/** A name to offer somebody who has none yet: the first word of what their account is called, if it can be one. */
export function suggestedName(accountName: string | null | undefined): string {
  const word = (accountName ?? '').normalize('NFKD').replace(/[^A-Za-z0-9 ]/g, '').trim().split(/\s+/)[0] ?? '';
  try {
    return batterName(word.slice(0, 16));
  } catch {
    return '';
  }
}

/** The name this person bats under, and the one to offer if they have none. */
export async function batterOf(ex: Executor, userId: string): Promise<{ readonly name: string | null; readonly suggestion: string }> {
  const r = await ex.selectFrom('auth_user as u').leftJoin('play_batter as b', 'b.user_id', 'u.id')
    .select(['b.name as batter', 'u.name as account'])
    .select((eb) => eb.selectFrom('client_user as cu').innerJoin('client as c', 'c.id', 'cu.client_id').select('c.display_name')
      .whereRef('cu.user_id', '=', 'u.id').where('cu.status', '=', 'ACTIVE').orderBy('c.created_at').limit(1).as('client'))
    .where('u.id', '=', requireUuid(userId, 'userId')).executeTakeFirst();
  return { name: r?.batter ?? null, suggestion: r?.batter ? '' : suggestedName(r?.client ?? r?.account) };
}

// An innings -------------------------------------------------------------------------------------------------------------

const CODE_LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';

/** The address of an innings for a friend to beat: eight letters with no 0/o or 1/l/i. */
export function newPlayCode(pick: (n: number) => number = randomInt): string {
  let code = '';
  for (let i = 0; i < 8; i++) code += CODE_LETTERS[pick(CODE_LETTERS.length)];
  return code;
}

export const isPlayCode = (v: unknown): v is string => typeof v === 'string' && /^[a-hjkmnp-z2-9]{8}$/.test(v);

const isClaim = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9_-]{22,64}$/.test(v);
const claimHash = (secret: string): string => createHash('sha256').update(`inrp2p.play-claim:${secret}`, 'utf8').digest('hex');

export interface InningsPost {
  /** The browser's own name for the innings: posted twice, it is one innings. */
  readonly ref: string;
  /** Whose balls it was bowled. */
  readonly day: string;
  readonly taps: readonly Tap[];
  /** The innings it was played to beat, by its code. */
  readonly answers?: string | null | undefined;
  /** The side it was batted for: a kit's name in the game (ADR 0050). One that is not a name is left off, not refused. */
  readonly side?: string | null | undefined;
}

/** A kit's name in the game — `india`, `mumbai`, `sri-lanka` — as an innings is batted for it. */
export const isSide = (v: unknown): v is string => typeof v === 'string' && /^[a-z]{2,12}(?:-[a-z]{2,12}){0,2}$/.test(v);

export interface PostedInnings {
  readonly id: string;
  /** Its address for a friend: `/supercricket/c/{code}`. */
  readonly code: string;
  readonly day: string;
  /** What the server counted from the swings. */
  readonly runs: number;
  readonly overs: number;
  readonly allOut: boolean;
  /** Played on its own balls' day by a hand: it can stand on that day's table. */
  readonly counts: boolean;
  /** Swung closer to the ball than a hand gets: kept, never on a table. */
  readonly tooTrue: boolean;
}

interface Checked {
  readonly ref: string;
  readonly day: string;
  readonly taps: Tap[];
  readonly card: Scorecard;
  readonly tooTrue: boolean;
  readonly answers: string | null;
  readonly side: string | null;
}

/** An innings as it came from a browser, or a refusal. The runs are counted here; none are read from the request. */
function checked(p: InningsPost): Checked {
  const bad = (field: string): DomainError => new DomainError('INVALID_ARGUMENT', 'not an innings', { field });
  if (!p || typeof p !== 'object') throw bad('innings');
  const ref = requireUuid(p.ref, 'ref');
  if (!isDay(p.day)) throw bad('day');
  if (!Array.isArray(p.taps) || p.taps.length < 1 || p.taps.length > MAX_BALLS || !p.taps.every(isTap)) throw bad('taps');
  let card: Scorecard;
  try {
    // The day's balls decide which of them were scams (ADR 0049).
    card = replay(p.taps, p.day);
  } catch {
    throw bad('taps');
  }
  return { ref, day: p.day, taps: [...p.taps], card, tooTrue: tooTrue(p.taps), answers: isPlayCode(p.answers) ? p.answers : null, side: isSide(p.side) ? p.side : null };
}

interface InningsRow {
  readonly id: string;
  readonly code: string;
  readonly day: string;
  readonly played_on: string;
  readonly user_id: string | null;
  readonly claim_hash: string | null;
  readonly runs: number;
  readonly overs: number;
  readonly all_out: boolean;
  readonly too_true: boolean;
  readonly created_at: Date;
  readonly side: string | null;
}

const INNINGS_COLUMNS = ['id', 'code', 'day', 'played_on', 'user_id', 'claim_hash', 'runs', 'overs', 'all_out', 'too_true', 'created_at', 'side'] as const;

const posted = (r: InningsRow): PostedInnings => ({
  id: r.id, code: r.code, day: r.day, runs: r.runs, overs: r.overs, allOut: r.all_out, counts: r.day === r.played_on && !r.too_true, tooTrue: r.too_true,
});

/**
 * Writes the innings, once. Its balls have to be on: today's, yesterday's — a page left open over midnight — or those of
 * the innings it answers. Posted again under the same name by the same hand, it is the row already there.
 */
async function record(ex: Executor, c: Checked, who: { readonly userId: string | null; readonly claimHash: string | null }): Promise<InningsRow> {
  const today = await playDay(ex);
  const answered = c.answers ? await ex.selectFrom('play_innings').select(['id', 'day']).where('code', '=', c.answers).executeTakeFirst() : undefined;
  if (c.day !== today && c.day !== dayBefore(today) && c.day !== answered?.day) throw new DomainError('INVALID_ARGUMENT', 'those balls are not being bowled now', { field: 'day' });
  for (let attempt = 0; attempt < 6; attempt++) {
    const row = await ex.insertInto('play_innings')
      .values({
        ref: c.ref, code: newPlayCode(), day: c.day, played_on: sql<string>`(inrp2p_now() at time zone 'Asia/Kolkata')::date`,
        user_id: who.userId, claim_hash: who.claimHash, runs: c.card.runs, overs: c.card.over, balls: c.card.balls,
        sixes: c.card.sixes, fours: c.card.fours, perfects: c.card.perfects, top_mult: c.card.topMult, all_out: c.card.out,
        taps: c.taps, too_true: c.tooTrue, answers: answered?.id ?? null, side: c.side,
      })
      .onConflict((oc) => oc.doNothing())
      .returning(INNINGS_COLUMNS)
      .executeTakeFirst();
    if (row) return row;
    // Nothing written: this innings is already here, or its new code is somebody's — then another code is tried.
    const have = await ex.selectFrom('play_innings').select(INNINGS_COLUMNS).where('ref', '=', c.ref).executeTakeFirst();
    if (have) {
      if (have.user_id !== who.userId || have.claim_hash !== who.claimHash) throw new DomainError('INVALID_ARGUMENT', 'not an innings', { field: 'ref' });
      return have;
    }
  }
  throw new DomainError('INVALID_TRANSITION', 'the innings could not be kept; try again');
}

// The sides --------------------------------------------------------------------------------------------------------------

/** The runs a side's fans made on a day: every innings that stands on it, batted for that side, signed in or not. */
export interface SideRuns {
  readonly side: string;
  readonly runs: number;
  readonly innings: number;
}

/** A day's runs by side, the most first (ADR 0050). */
export async function playSides(ex: Executor, day: string, side?: string): Promise<SideRuns[]> {
  let q = ex.selectFrom('play_innings').select(['side', sql<string>`sum(runs)::text`.as('runs'), sql<number>`count(*)::int`.as('n')])
    // The same terms as the index that answers it: an innings that stands on its day.
    .where('day', '=', day).where('side', 'is not', null).where(sql<boolean>`day = played_on`).where(sql<boolean>`not too_true`);
  if (side) q = q.where('side', '=', side);
  const rows = await q.groupBy('side').execute();
  return rows
    .map((r) => ({ side: r.side!, runs: Number.parseInt(r.runs, 10), innings: r.n }))
    .sort((a, b) => b.runs - a.runs || a.side.localeCompare(b.side));
}

/** What an innings added to: its side's runs of the day, with it — for an innings that stands on its day. */
async function sideOf(ex: Executor, row: InningsRow): Promise<SideRuns | null> {
  if (!row.side || row.day !== row.played_on || row.too_true) return null;
  return (await playSides(ex, row.day, row.side))[0] ?? null;
}

// The table --------------------------------------------------------------------------------------------------------------

export interface Standing {
  /** The person's best of the day — for somebody not signed in, this innings. */
  readonly best: number;
  /** Where that stands on the day's table, or would with a name on it. */
  readonly place: number;
  /** How many stand on the table. */
  readonly players: number;
  /** Whether a name is on it: without one a score is the person's own and not on the table yet. */
  readonly named: boolean;
  readonly cap: { readonly name: string; readonly runs: number; readonly mine: boolean } | null;
  /** This innings put the cap on this head. */
  readonly tookCap: boolean;
}

/** Those on the day's table who stand above a score: more runs, or the same made earlier. */
async function above(ex: Executor, day: string, runs: number, at: Date | null): Promise<number> {
  const r = await ex.selectFrom('play_best as b').innerJoin('play_batter as n', 'n.user_id', 'b.user_id')
    .select(sql<number>`count(*)::int`.as('n'))
    .where('b.day', '=', day).where('n.struck_at', 'is', null)
    .where((eb) => (at ? eb.or([eb('b.runs', '>', runs), eb.and([eb('b.runs', '=', runs), eb('b.at', '<', at)])]) : eb('b.runs', '>=', runs)))
    .executeTakeFirstOrThrow();
  return r.n;
}

async function capOf(ex: Executor, day: string): Promise<{ readonly userId: string; readonly name: string; readonly runs: number; readonly since: Date } | null> {
  const r = await ex.selectFrom('play_day as d').innerJoin('play_batter as n', 'n.user_id', 'd.cap_user_id')
    .select(['d.cap_user_id', 'd.cap_runs', 'd.cap_since', 'n.name'])
    .where('d.day', '=', day).where('n.struck_at', 'is', null).executeTakeFirst();
  return r?.cap_user_id && r.cap_runs !== null && r.cap_since ? { userId: r.cap_user_id, name: r.name, runs: r.cap_runs, since: r.cap_since } : null;
}

/** Who wore the cap when each of some days ended, in the days' order: a match played over several days (ADR 0051). */
export async function playCaps(ex: Executor, days: readonly string[]): Promise<{ readonly day: string; readonly name: string; readonly runs: number }[]> {
  if (days.length === 0) return [];
  const rows = await ex.selectFrom('play_day as d').innerJoin('play_batter as n', 'n.user_id', 'd.cap_user_id')
    .select(['d.day', 'd.cap_runs', 'n.name'])
    .where('d.day', 'in', [...days]).where('n.struck_at', 'is', null).where('d.cap_runs', 'is not', null).orderBy('d.day').execute();
  return rows.map((r) => ({ day: r.day, name: r.name, runs: r.cap_runs! }));
}

async function playersOf(ex: Executor, day: string): Promise<number> {
  const r = await ex.selectFrom('play_best as b').innerJoin('play_batter as n', 'n.user_id', 'b.user_id')
    .select(sql<number>`count(*)::int`.as('n')).where('b.day', '=', day).where('n.struck_at', 'is', null).executeTakeFirstOrThrow();
  return r.n;
}

/** Where a signed-in person stands on a day, or null if they have not batted on it. */
async function standingOf(ex: Executor, day: string, userId: string, tookCap = false): Promise<Standing | null> {
  const mine = await ex.selectFrom('play_best as b').leftJoin('play_batter as n', 'n.user_id', 'b.user_id')
    .select(['b.runs', 'b.at', 'n.name', 'n.struck_at']).where('b.day', '=', day).where('b.user_id', '=', userId).executeTakeFirst();
  if (!mine) return null;
  const [over, players, cap] = await Promise.all([above(ex, day, mine.runs, mine.at), playersOf(ex, day), capOf(ex, day)]);
  return {
    best: mine.runs, place: over + 1, players, named: mine.name !== null && mine.struck_at === null,
    cap: cap ? { name: cap.name, runs: cap.runs, mine: cap.userId === userId } : null, tookCap,
  };
}

/** Where an innings nobody is signed in for would stand. */
async function wouldStand(ex: Executor, day: string, runs: number): Promise<Standing> {
  const [over, players, cap] = await Promise.all([above(ex, day, runs, null), playersOf(ex, day), capOf(ex, day)]);
  return { best: runs, place: over + 1, players, named: false, cap: cap ? { name: cap.name, runs: cap.runs, mine: false } : null, tookCap: false };
}

/** How many times in a day a person is told that their cap was taken. */
export const CAP_NOTES_A_DAY = 3;

/**
 * Puts the day's cap on whoever is on top of its table now. One at a time for a day. When it leaves one head for
 * another on the day itself, the head it left is told — while India is awake, and no more than a few times a day.
 * Returns the head it is on.
 */
async function settleCap(ctx: TxContext, day: string): Promise<string | null> {
  await sql`select pg_advisory_xact_lock(hashtextextended(${`inrp2p.play_day:${day}`}, 0))`.execute(ctx.tx);
  await ctx.tx.insertInto('play_day').values({ day, cap_user_id: null, cap_innings_id: null, cap_runs: null, cap_since: null }).onConflict((oc) => oc.column('day').doNothing()).execute();
  const was = await ctx.tx.selectFrom('play_day').selectAll().where('day', '=', day).executeTakeFirstOrThrow();
  const top = await ctx.tx.selectFrom('play_best as b').innerJoin('play_batter as n', 'n.user_id', 'b.user_id')
    .select(['b.user_id', 'b.innings_id', 'b.runs', 'n.name'])
    .where('b.day', '=', day).where('n.struck_at', 'is', null).orderBy('b.runs', 'desc').orderBy('b.at').limit(1).executeTakeFirst();
  if ((top?.user_id ?? null) === was.cap_user_id && (top?.innings_id ?? null) === was.cap_innings_id) return was.cap_user_id;
  const moved = (top?.user_id ?? null) !== was.cap_user_id;
  await ctx.tx.updateTable('play_day')
    .set(top
      ? { cap_user_id: top.user_id, cap_innings_id: top.innings_id, cap_runs: top.runs, ...(moved ? { cap_since: sql<Date>`inrp2p_now()` } : {}) }
      : { cap_user_id: null, cap_innings_id: null, cap_runs: null, cap_since: null })
    .where('day', '=', day).execute();
  if (!moved || !top || !was.cap_user_id || was.cap_runs === null) return top?.user_id ?? null;
  const now = (await sql<{ now: Date; day: string }>`select inrp2p_now() as now, (inrp2p_now() at time zone 'Asia/Kolkata')::date as day`.execute(ctx.tx)).rows[0]!;
  if (now.day !== day || !isAwakeIst(now.now)) return top.user_id;
  // Told a few times a day and no more: the count is kept on the person, so two caps lost in one minute are two of them.
  const told = await ctx.tx.updateTable('play_batter')
    .set({ told_on: day, told: sql<number>`case when told_on = ${day}::date then told + 1 else 1 end` })
    .where('user_id', '=', was.cap_user_id).where('struck_at', 'is', null)
    .where((eb) => eb.or([eb('told_on', 'is', null), eb('told_on', '<>', day), eb('told', '<', CAP_NOTES_A_DAY)]))
    .returning('user_id').executeTakeFirst();
  if (told) {
    await enqueueOutbox(ctx, {
      type: 'play.cap_taken', aggregateType: 'play_day', aggregateId: top.innings_id,
      payload: { day, userId: was.cap_user_id, by: top.name, runs: top.runs, had: was.cap_runs },
    });
  }
  return top.user_id;
}

/** An innings becomes its person's best of the day when it beats what they had; returns whether it did. */
async function keepBest(ctx: TxContext, row: InningsRow, userId: string): Promise<boolean> {
  if (row.day !== row.played_on || row.too_true) return false;
  const kept = await ctx.tx.insertInto('play_best')
    .values({ day: row.day, user_id: userId, innings_id: row.id, runs: row.runs, at: row.created_at })
    .onConflict((oc) => oc.columns(['day', 'user_id']).doUpdateSet((eb) => ({ innings_id: eb.ref('excluded.innings_id'), runs: eb.ref('excluded.runs'), at: eb.ref('excluded.at') }))
      .whereRef('excluded.runs', '>', 'play_best.runs'))
    .returning('innings_id').executeTakeFirst();
  return kept !== undefined;
}

const clientSurface = async (ctx: TxContext): Promise<void> => {
  if (ctx.actor.surface !== 'CLIENT') throw new DomainError('SESSION_SURFACE_MISMATCH');
};

export interface InningsResult {
  readonly innings: PostedInnings;
  readonly standing: Standing | null;
  /** The runs of the side it was batted for, today, with it; null when it has no side or does not stand on its day. */
  readonly side?: SideRuns | null | undefined;
}

/** A signed-in person's innings: kept, made their best of the day if it is, and the cap settled. Null while the table is off. */
export function postInnings(actor: ClientActor): DomainCommand<InningsPost, InningsResult | null> {
  return {
    authorize: clientSurface,
    handle: async (ctx, p) => {
      const c = checked(p);
      if ((await currentPlayPolicy(ctx.tx)).board !== 'ON') return null;
      const row = await record(ctx.tx, c, { userId: actor.userId, claimHash: null });
      const before = (await capOf(ctx.tx, row.day))?.userId ?? null;
      const better = await keepBest(ctx, row, actor.userId);
      const holder = better ? await settleCap(ctx, row.day) : before;
      return {
        innings: posted(row),
        standing: await standingOf(ctx.tx, row.day, actor.userId, better && holder === actor.userId && before !== actor.userId),
        side: await sideOf(ctx.tx, row),
      };
    },
  };
}

/**
 * An innings of somebody not signed in: kept under the hash of a secret their browser holds (`claim`), on no table. The
 * answer says where it would stand. Null while the table is off.
 */
export async function postOpenInnings(db: Db, p: InningsPost & { readonly claim: string }): Promise<InningsResult | null> {
  const c = checked(p);
  if (!isClaim(p.claim)) throw new DomainError('INVALID_ARGUMENT', 'not an innings', { field: 'claim' });
  return withTransaction(db, async (tx) => {
    if ((await currentPlayPolicy(tx)).board !== 'ON') return null;
    const row = await record(tx, c, { userId: null, claimHash: claimHash(p.claim) });
    return { innings: posted(row), standing: row.day === row.played_on && !row.too_true ? await wouldStand(tx, row.day, row.runs) : null, side: await sideOf(tx, row) };
  });
}

export interface ClaimInningsPayload {
  readonly ref: string;
  readonly claim: string;
}

/**
 * The person who played an innings before signing in puts their name to it: whoever holds its secret, once. It counts
 * for its own day as if it had been posted signed in. Anything else is answered with null, not refused.
 */
export function claimInnings(actor: ClientActor): DomainCommand<ClaimInningsPayload, InningsResult | null> {
  return {
    authorize: clientSurface,
    handle: async (ctx, p) => {
      if (!isClaim(p.claim)) return null;
      if ((await currentPlayPolicy(ctx.tx)).board !== 'ON') return null;
      const row = await ctx.tx.updateTable('play_innings').set({ user_id: actor.userId, claim_hash: null })
        .where('ref', '=', requireUuid(p.ref, 'ref')).where('user_id', 'is', null).where('claim_hash', '=', claimHash(p.claim))
        .returning(INNINGS_COLUMNS).executeTakeFirst();
      if (!row) return null;
      const before = (await capOf(ctx.tx, row.day))?.userId ?? null;
      const better = await keepBest(ctx, row, actor.userId);
      const holder = better ? await settleCap(ctx, row.day) : before;
      return { innings: posted(row), standing: await standingOf(ctx.tx, row.day, actor.userId, better && holder === actor.userId && before !== actor.userId) };
    },
  };
}

export interface NameBatterResult {
  readonly name: string;
  readonly standing: Standing | null;
}

/** A person chooses the name they stand on the tables under, or changes it. Their best of today goes on the table with it. */
export function nameBatter(actor: ClientActor): DomainCommand<{ readonly name: string }, NameBatterResult> {
  return {
    authorize: clientSurface,
    handle: async (ctx, p) => {
      const name = batterName(p?.name);
      await ctx.tx.insertInto('play_batter').values({ user_id: actor.userId, name })
        .onConflict((oc) => oc.column('user_id').doUpdateSet({ name, named_at: sql<Date>`inrp2p_now()` })).execute();
      const day = await playDay(ctx.tx);
      const before = (await capOf(ctx.tx, day))?.userId ?? null;
      const holder = await settleCap(ctx, day);
      return { name, standing: await standingOf(ctx.tx, day, actor.userId, holder === actor.userId && before !== actor.userId) };
    },
  };
}

export interface BoardRow {
  readonly place: number;
  readonly name: string;
  readonly runs: number;
  readonly overs: number;
  /** The innings' address, to be sent to beat it. */
  readonly code: string;
  readonly me: boolean;
}

export interface Board {
  readonly day: string;
  /** False while the table is switched off: the page offers the game alone. */
  readonly on: boolean;
  readonly rows: readonly BoardRow[];
  readonly players: number;
  readonly cap: { readonly name: string; readonly runs: number; readonly mine: boolean; readonly since: string } | null;
  /** The signed-in person's own standing, when they have batted today. */
  readonly me: Standing | null;
  /** Who wore the cap when yesterday ended. */
  readonly yesterday: { readonly name: string; readonly runs: number } | null;
  /** The day's runs by side, when asked for (a match day's page). */
  readonly sides?: readonly SideRuns[] | undefined;
}

/** A day's table as its page shows it: the top of it, the cap, yesterday's, and where the reader stands. */
export async function playBoard(
  ex: Executor,
  opts: { readonly day?: string | undefined; readonly userId?: string | null | undefined; readonly limit?: number | undefined; readonly sides?: boolean | undefined } = {},
): Promise<Board> {
  const day = opts.day ?? (await playDay(ex));
  const userId = opts.userId ?? null;
  if ((await currentPlayPolicy(ex)).board !== 'ON') return { day, on: false, rows: [], players: 0, cap: null, me: null, yesterday: null };
  const [top, players, cap, me, past, sides] = await Promise.all([
    ex.selectFrom('play_best as b').innerJoin('play_batter as n', 'n.user_id', 'b.user_id').innerJoin('play_innings as i', 'i.id', 'b.innings_id')
      .select(['b.user_id', 'n.name', 'b.runs', 'i.overs', 'i.code'])
      .where('b.day', '=', day).where('n.struck_at', 'is', null).orderBy('b.runs', 'desc').orderBy('b.at').limit(Math.min(Math.max(opts.limit ?? 10, 1), 50)).execute(),
    playersOf(ex, day),
    capOf(ex, day),
    userId ? standingOf(ex, day, userId) : Promise.resolve(null),
    capOf(ex, dayBefore(day)),
    opts.sides ? playSides(ex, day) : Promise.resolve(undefined),
  ]);
  return {
    day, on: true, players,
    ...(sides ? { sides } : {}),
    rows: top.map((r, i) => ({ place: i + 1, name: r.name, runs: r.runs, overs: r.overs, code: r.code, me: r.user_id === userId })),
    cap: cap ? { name: cap.name, runs: cap.runs, mine: cap.userId === userId, since: cap.since.toISOString() } : null,
    me,
    yesterday: past ? { name: past.name, runs: past.runs } : null,
  };
}

export interface Challenge {
  readonly code: string;
  /** Whose balls: the friend is bowled the same. */
  readonly day: string;
  readonly runs: number;
  readonly overs: number;
  /** The name it was made under, when its batter has one on the tables. */
  readonly name: string | null;
}

/** The innings a link asks its reader to beat — or null: no such innings, one too true to be a hand's, or a struck batter's. */
export async function challengeOf(ex: Executor, code: unknown): Promise<Challenge | null> {
  if (!isPlayCode(code)) return null;
  const r = await ex.selectFrom('play_innings as i').leftJoin('play_batter as n', 'n.user_id', 'i.user_id')
    .select(['i.code', 'i.day', 'i.runs', 'i.overs', 'i.too_true', 'n.name', 'n.struck_at']).where('i.code', '=', code).executeTakeFirst();
  if (!r || r.too_true || r.struck_at) return null;
  return { code: r.code, day: r.day, runs: r.runs, overs: r.overs, name: r.name ?? null };
}

// The desk ---------------------------------------------------------------------------------------------------------------

export interface PlayDeskRow {
  readonly userId: string;
  readonly name: string;
  readonly runs: number;
  readonly place: number | null;
  readonly struck: { readonly at: string; readonly reason: string } | null;
}

export interface PlayDesk {
  readonly policy: PlayPolicy;
  readonly day: string;
  /** The top of today's table, then everybody the desk has taken off the tables. */
  readonly rows: readonly PlayDeskRow[];
  readonly innings: number;
  readonly players: number;
  readonly tooTrue: number;
}

/** What the desk sees of the game: the switch, today's top with whom to take off, and the day's counts. */
export async function playDesk(ex: Executor): Promise<PlayDesk> {
  const [policy, day] = await Promise.all([currentPlayPolicy(ex), playDay(ex)]);
  const [top, struck, counts, players] = await Promise.all([
    ex.selectFrom('play_best as b').innerJoin('play_batter as n', 'n.user_id', 'b.user_id').select(['b.user_id', 'n.name', 'b.runs'])
      .where('b.day', '=', day).where('n.struck_at', 'is', null).orderBy('b.runs', 'desc').orderBy('b.at').limit(20).execute(),
    ex.selectFrom('play_batter as n').leftJoin('play_best as b', (j) => j.onRef('b.user_id', '=', 'n.user_id').on('b.day', '=', day))
      .select(['n.user_id', 'n.name', 'n.struck_at', 'n.strike_reason', 'b.runs']).where('n.struck_at', 'is not', null).orderBy('n.struck_at', 'desc').limit(50).execute(),
    ex.selectFrom('play_innings').select([sql<number>`count(*)::int`.as('all'), sql<number>`(count(*) filter (where too_true))::int`.as('true')])
      .where('day', '=', day).executeTakeFirstOrThrow(),
    playersOf(ex, day),
  ]);
  return {
    policy, day, players, innings: counts.all, tooTrue: counts.true,
    rows: [
      ...top.map((r, i) => ({ userId: r.user_id, name: r.name, runs: r.runs, place: i + 1, struck: null })),
      ...struck.map((r) => ({ userId: r.user_id, name: r.name, runs: r.runs ?? 0, place: null, struck: { at: r.struck_at!.toISOString(), reason: r.strike_reason ?? '' } })),
    ],
  };
}

export interface StrikeBatterPayload {
  readonly userId: string;
  readonly reason: string;
}

/** The desk takes a person off the tables — a name that should not stand there, a score no hand made — with a reason. */
export function strikeBatter(actor: OperatorActor) {
  return operatorCommand(actor, 'robot:answer', async (ctx, p: StrikeBatterPayload) => {
    const reason = reasonOf(p.reason);
    const row = await ctx.tx.updateTable('play_batter').set({ struck_at: sql<Date>`inrp2p_now()`, struck_by: actor.userId, strike_reason: reason })
      .where('user_id', '=', requireUuid(p.userId, 'userId')).where('struck_at', 'is', null).returning(['user_id', 'name']).executeTakeFirst();
    if (!row) throw new DomainError('NOT_FOUND', 'nobody by that id stands on the tables');
    await appendAudit(ctx, { action: 'play_batter.struck', entityType: 'play_batter', entityId: row.user_id, after: { name: row.name, reason } });
    await settleCap(ctx, await playDay(ctx.tx));
    return { userId: row.user_id };
  });
}

/** The desk puts a person back on the tables. */
export function restoreBatter(actor: OperatorActor) {
  return operatorCommand(actor, 'robot:answer', async (ctx, p: StrikeBatterPayload) => {
    const reason = reasonOf(p.reason);
    const row = await ctx.tx.updateTable('play_batter').set({ struck_at: null, struck_by: null, strike_reason: null })
      .where('user_id', '=', requireUuid(p.userId, 'userId')).where('struck_at', 'is not', null).returning(['user_id', 'name']).executeTakeFirst();
    if (!row) throw new DomainError('NOT_FOUND', 'nobody by that id was taken off the tables');
    await appendAudit(ctx, { action: 'play_batter.restored', entityType: 'play_batter', entityId: row.user_id, after: { name: row.name, reason } });
    await settleCap(ctx, await playDay(ctx.tx));
    return { userId: row.user_id };
  });
}

// Prize days (ADR 0050) --------------------------------------------------------------------------------------------------

/** Whole USDT, or what is left after the point: "150", "4", "12.5". */
const usdtText = (minor: bigint): string => {
  const d = Money.ofMinor(minor, 'USDT').toDecimalString();
  return d.includes('.') ? d.replace(/0+$/, '').replace(/\.$/, '') : d;
};

/** The person's open account — the one a prize is paid to — or null. */
async function accountOf(ex: Executor, userId: string): Promise<{ readonly clientId: string; readonly name: string } | null> {
  const r = await ex.selectFrom('client_user as cu').innerJoin('client as c', 'c.id', 'cu.client_id').innerJoin('auth_user as u', 'u.id', 'cu.user_id')
    .select(['cu.client_id', 'c.display_name'])
    .where('cu.user_id', '=', requireUuid(userId, 'userId')).where('cu.status', '=', 'ACTIVE').where('c.status', '=', 'ACTIVE')
    .where('u.kind', '=', 'CLIENT').where('u.status', '=', 'ACTIVE')
    .orderBy('c.created_at').executeTakeFirst();
  return r ? { clientId: r.client_id, name: r.display_name } : null;
}

/** The TRC20 wallet a prize goes to: the account's newest active one to receive at, as a referral withdrawal (ADR 0039). */
async function prizeWallet(ex: Executor, clientId: string): Promise<{ readonly id: string; readonly address: string } | null> {
  const r = await ex.selectFrom('crypto_wallet').select(['id', 'address'])
    .where('client_id', '=', clientId).where('status', '=', 'ACTIVE').where('purpose', '!=', 'SOURCE')
    .orderBy('created_at', 'desc').executeTakeFirst();
  return r ?? null;
}

export type AwardStatus = 'AWARDED' | 'CLAIMED' | 'PAID' | 'VOID';

export interface AwardPrizeDayPayload {
  readonly day: string;
}

/**
 * The owner closes a prize day once it is over in India: its top places as the table stands then — anybody taken off it
 * is not on it — become awards of what the day promised (`prize.ts`), and each winner is told once. Once: after it the
 * places never move, whoever is taken off the table later.
 */
export function awardPrizeDay(actor: OperatorActor) {
  return operatorCommand(actor, 'robot:configure', async (ctx, p: AwardPrizeDayPayload) => {
    const day = isDay(p?.day) ? p.day : null;
    const prize = day ? prizeOn(day) : null;
    if (!day || !prize) throw new DomainError('INVALID_ARGUMENT', 'that day has no prize', { field: 'day' });
    if (day >= (await playDay(ctx.tx))) throw new DomainError('INVALID_TRANSITION', 'the day is not over in India yet');
    await sql`select pg_advisory_xact_lock(hashtextextended(${`inrp2p.play_day:${day}`}, 0))`.execute(ctx.tx);
    await ctx.tx.insertInto('play_day').values({ day, cap_user_id: null, cap_innings_id: null, cap_runs: null, cap_since: null }).onConflict((oc) => oc.column('day').doNothing()).execute();
    const was = await ctx.tx.selectFrom('play_day').select(['awards_at']).where('day', '=', day).executeTakeFirstOrThrow();
    if (was.awards_at) throw new DomainError('INVALID_TRANSITION', 'this day was closed already');
    const top = await ctx.tx.selectFrom('play_best as b').innerJoin('play_batter as n', 'n.user_id', 'b.user_id')
      .select(['b.user_id', 'b.innings_id', 'b.runs', 'n.name'])
      .where('b.day', '=', day).where('n.struck_at', 'is', null).orderBy('b.runs', 'desc').orderBy('b.at').limit(prize.places).execute();
    let total = 0n;
    for (const [i, t] of top.entries()) {
      const place = i + 1;
      const usdt = prizeAt(prize, place)!;
      const amount = Money.parse(String(usdt), 'USDT').minor;
      total += amount;
      const row = await ctx.tx.insertInto('play_award')
        .values({ day, place, user_id: t.user_id, innings_id: t.innings_id, runs: t.runs, name: t.name, amount_minor: amount, awarded_by: actor.userId })
        .returning('id').executeTakeFirstOrThrow();
      await enqueueOutbox(ctx, {
        type: 'play.prize_won', aggregateType: 'play_award', aggregateId: row.id,
        payload: { awardId: row.id, userId: t.user_id, day, place, usdt: usdtText(amount) },
      });
    }
    await ctx.tx.updateTable('play_day').set({ awards_at: sql<Date>`inrp2p_now()`, awards_by: actor.userId }).where('day', '=', day).execute();
    await appendAudit(ctx, { action: 'play_day.awarded', entityType: 'play_day', entityId: day, after: { awards: top.length, usdt: usdtText(total) } });
    return { day, awards: top.length, usdt: usdtText(total) };
  });
}

/**
 * A winner asks for their prize, to their account's newest TRC20 wallet to receive at — added under Bank and wallet, with
 * the step-up that asks for (ADR 0020). Until it is paid they may ask again, to another wallet of their own.
 */
export function claimPrize(actor: ClientActor): DomainCommand<{ readonly awardId: string }, { readonly address: string }> {
  return {
    authorize: clientSurface,
    handle: async (ctx, p) => {
      const award = await ctx.tx.selectFrom('play_award').select(['id', 'day', 'status', 'address'])
        .where('id', '=', requireUuid(p?.awardId, 'awardId')).where('user_id', '=', actor.userId).forUpdate().executeTakeFirst();
      if (!award) throw new DomainError('NOT_FOUND', 'no prize of yours by that id');
      if (award.status === 'PAID') throw new DomainError('INVALID_TRANSITION', 'this prize was sent already');
      if (award.status === 'VOID') throw new DomainError('INVALID_TRANSITION', 'this prize is not paid');
      if ((await playDay(ctx.tx)) > claimBy(award.day)) throw new DomainError('INVALID_TRANSITION', `prizes of ${dayLabel(award.day)} were to be asked for by ${dayLabel(claimBy(award.day))}`);
      const account = await accountOf(ctx.tx, actor.userId);
      if (!account) throw new DomainError('FORBIDDEN', 'a prize is paid to an open account');
      const wallet = await prizeWallet(ctx.tx, account.clientId);
      if (!wallet) throw new DomainError('INVALID_ARGUMENT', 'add your USDT (TRC20) wallet under Bank and wallet first', { field: 'wallet' });
      await ctx.tx.updateTable('play_award')
        .set({ status: 'CLAIMED', client_id: account.clientId, wallet_id: wallet.id, address: wallet.address, claimed_at: sql<Date>`inrp2p_now()` })
        .where('id', '=', award.id).execute();
      await appendAudit(ctx, { action: 'play_award.claimed', entityType: 'play_award', entityId: award.id, before: { status: award.status, address: award.address }, after: { status: 'CLAIMED', wallet_id: wallet.id } });
      return { address: wallet.address };
    },
  };
}

export interface PayPrizePayload {
  readonly awardId: string;
  readonly txHash: string;
}

/**
 * The owner or finance record a prize sent — from a wallet of the owner's own, outside INRP2P — with the TRON transaction
 * that carried it. Only a prize asked for can be: the address it went to is the one the winner chose.
 */
export function payPrize(actor: OperatorActor) {
  return operatorCommand(actor, 'referral:pay', async (ctx, p: PayPrizePayload) => {
    const hash = typeof p?.txHash === 'string' ? p.txHash.trim().toLowerCase() : '';
    if (!/^[0-9a-f]{64}$/.test(hash)) throw new DomainError('INVALID_ARGUMENT', 'a TRON transaction hash: 64 hex characters', { field: 'txHash' });
    let r;
    try {
      r = await ctx.tx.updateTable('play_award').set({ status: 'PAID', tx_hash: hash, paid_by: actor.userId, paid_at: sql<Date>`inrp2p_now()` })
        .where('id', '=', requireUuid(p.awardId, 'awardId')).where('status', '=', 'CLAIMED')
        .returning(['id', 'user_id', 'amount_minor', 'address', 'day', 'place']).executeTakeFirst();
    } catch (e) {
      if (isUniqueViolation(e)) throw new DomainError('INVALID_ARGUMENT', 'that transaction is recorded for another prize', { field: 'txHash' });
      throw e;
    }
    if (!r) throw new DomainError('INVALID_TRANSITION', 'this prize is not waiting to be sent: not asked for yet, sent already, or not paid');
    await appendAudit(ctx, { action: 'play_award.paid', entityType: 'play_award', entityId: r.id, after: { tx_hash: hash, amount_minor: r.amount_minor.toString(), address: r.address, day: r.day, place: r.place } });
    await enqueueOutbox(ctx, {
      type: 'play.prize_paid', aggregateType: 'play_award', aggregateId: r.id,
      payload: { awardId: r.id, userId: r.user_id, day: r.day, usdt: usdtText(r.amount_minor), address: r.address },
    });
    return { id: r.id };
  });
}

export interface VoidPrizePayload {
  readonly awardId: string;
  readonly reason: string;
}

/** The owner does not pay a prize — a score no hand made, a second account — with why. Nothing moves up into its place. */
export function voidPrize(actor: OperatorActor) {
  return operatorCommand(actor, 'robot:configure', async (ctx, p: VoidPrizePayload) => {
    const reason = reasonOf(p?.reason);
    const r = await ctx.tx.updateTable('play_award').set({ status: 'VOID', voided_by: actor.userId, voided_at: sql<Date>`inrp2p_now()`, void_reason: reason })
      .where('id', '=', requireUuid(p.awardId, 'awardId')).where('status', 'in', ['AWARDED', 'CLAIMED'])
      .returning(['id', 'day', 'place', 'user_id']).executeTakeFirst();
    if (!r) throw new DomainError('INVALID_TRANSITION', 'this prize was sent already, or is not paid already');
    await appendAudit(ctx, { action: 'play_award.voided', entityType: 'play_award', entityId: r.id, after: { day: r.day, place: r.place, user_id: r.user_id, reason } });
    return { id: r.id };
  });
}

export interface MyAward {
  readonly id: string;
  readonly day: string;
  readonly place: number;
  readonly runs: number;
  /** USDT. */
  readonly usdt: string;
  readonly status: AwardStatus;
  /** Where it was asked for to. */
  readonly address: string | null;
  readonly txHash: string | null;
  /** The last India day to ask for it on. */
  readonly claimBy: string;
  /** Whether it can be asked for — or asked for again, to another wallet — today. */
  readonly open: boolean;
}

export interface MyPrizes {
  readonly awards: readonly MyAward[];
  /** The wallet a prize would go to today; null when the account has none to receive at. */
  readonly wallet: { readonly address: string } | null;
}

/** The prizes a person won in the last month, and the wallet one asked for now would go to. */
export async function prizesOf(ex: Executor, userId: string): Promise<MyPrizes> {
  const [today, rows, account] = await Promise.all([
    playDay(ex),
    ex.selectFrom('play_award').select(['id', 'day', 'place', 'runs', 'amount_minor', 'status', 'address', 'tx_hash'])
      .where('user_id', '=', requireUuid(userId, 'userId')).where('day', '>=', sql<string>`((inrp2p_now() at time zone 'Asia/Kolkata')::date - 31)`)
      .orderBy('day', 'desc').execute(),
    accountOf(ex, userId),
  ]);
  const wallet = account ? await prizeWallet(ex, account.clientId) : null;
  return {
    awards: rows.map((r) => ({
      id: r.id, day: r.day, place: r.place, runs: r.runs, usdt: usdtText(r.amount_minor), status: r.status, address: r.address, txHash: r.tx_hash,
      claimBy: claimBy(r.day), open: (r.status === 'AWARDED' || r.status === 'CLAIMED') && today <= claimBy(r.day),
    })),
    wallet: wallet ? { address: wallet.address } : null,
  };
}

export interface PrizeResult {
  readonly day: string;
  /** Closed by the desk: its places are fixed. Before that the day's table is all there is. */
  readonly closed: boolean;
  readonly rows: readonly { readonly place: number; readonly name: string; readonly runs: number; readonly usdt: string; readonly paid: boolean }[];
}

/** What a prize day paid, for everybody to see: each place, its name, its runs and whether it was sent. Not paid is not shown. */
export async function prizeResults(ex: Executor, day: string): Promise<PrizeResult> {
  const [closed, rows] = await Promise.all([
    ex.selectFrom('play_day').select('awards_at').where('day', '=', day).executeTakeFirst(),
    ex.selectFrom('play_award').select(['place', 'name', 'runs', 'amount_minor', 'status']).where('day', '=', day).where('status', '!=', 'VOID').orderBy('place').execute(),
  ]);
  return {
    day,
    closed: !!closed?.awards_at,
    rows: rows.map((r) => ({ place: r.place, name: r.name, runs: r.runs, usdt: usdtText(r.amount_minor), paid: r.status === 'PAID' })),
  };
}

export interface PrizeDeskRow {
  readonly userId: string;
  readonly place: number;
  readonly name: string;
  readonly runs: number;
  readonly usdt: string;
  /** The account behind the name, and when the person signed up — what the owner looks at before paying. */
  readonly client: string | null;
  readonly joinedAt: string;
  /** The person's innings on the day, and how many of them were too regular to be a hand's. */
  readonly innings: number;
  readonly tooTrue: number;
}

export interface PrizeDeskAward extends PrizeDeskRow {
  readonly id: string;
  readonly status: AwardStatus;
  readonly address: string | null;
  readonly claimedAt: string | null;
  readonly txHash: string | null;
  readonly voidReason: string | null;
}

export interface PrizeDeskDay {
  readonly day: string;
  readonly usdt: number;
  readonly places: number;
  /** AHEAD: still to come. LIVE: being played today. TO_CLOSE: over, places not fixed yet. CLOSED: fixed. */
  readonly state: 'AHEAD' | 'LIVE' | 'TO_CLOSE' | 'CLOSED';
  readonly claimBy: string;
  /** The table as it stands, while the places are not fixed. */
  readonly standing: readonly PrizeDeskRow[];
  /** The places as they were fixed. */
  readonly awards: readonly PrizeDeskAward[];
  /** USDT sent, and still owed to those who asked for it. */
  readonly paid: string;
  readonly owed: string;
}

/** What the owner sees of the prize days around today: what each will pay, the table before it is closed, the awards after. */
export async function prizeDesk(ex: Executor, days: readonly string[]): Promise<PrizeDeskDay[]> {
  const today = await playDay(ex);
  const out: PrizeDeskDay[] = [];
  for (const day of days) {
    const prize = prizeOn(day);
    if (!prize) continue;
    const closed = await ex.selectFrom('play_day').select('awards_at').where('day', '=', day).executeTakeFirst();
    const state = closed?.awards_at ? 'CLOSED' : day > today ? 'AHEAD' : day === today ? 'LIVE' : 'TO_CLOSE';
    const facts = async (userIds: readonly string[]) => {
      if (userIds.length === 0) return new Map<string, { client: string | null; joinedAt: Date; innings: number; tooTrue: number }>();
      const rows = await ex.selectFrom('auth_user as u')
        .select(['u.id', 'u.created_at'])
        .select((eb) => eb.selectFrom('client_user as cu').innerJoin('client as c', 'c.id', 'cu.client_id').select('c.display_name')
          .whereRef('cu.user_id', '=', 'u.id').where('cu.status', '=', 'ACTIVE').orderBy('c.created_at').limit(1).as('client'))
        .select((eb) => eb.selectFrom('play_innings as i').select(sql<number>`count(*)::int`.as('n')).whereRef('i.user_id', '=', 'u.id').where('i.day', '=', day).as('innings'))
        .select((eb) => eb.selectFrom('play_innings as i').select(sql<number>`count(*)::int`.as('n')).whereRef('i.user_id', '=', 'u.id').where('i.day', '=', day).where('i.too_true', '=', true).as('too_true'))
        .where('u.id', 'in', [...userIds]).execute();
      return new Map(rows.map((r) => [r.id, { client: r.client ?? null, joinedAt: r.created_at, innings: r.innings ?? 0, tooTrue: r.too_true ?? 0 }]));
    };
    if (state !== 'CLOSED') {
      const top = state === 'AHEAD' ? [] : await ex.selectFrom('play_best as b').innerJoin('play_batter as n', 'n.user_id', 'b.user_id')
        .select(['b.user_id', 'b.runs', 'n.name'])
        .where('b.day', '=', day).where('n.struck_at', 'is', null).orderBy('b.runs', 'desc').orderBy('b.at').limit(prize.places).execute();
      const known = await facts(top.map((t) => t.user_id));
      out.push({
        day, usdt: prize.usdt, places: prize.places, state, claimBy: claimBy(day), awards: [], paid: '0', owed: '0',
        standing: top.map((t, i) => {
          const f = known.get(t.user_id);
          return { userId: t.user_id, place: i + 1, name: t.name, runs: t.runs, usdt: String(prizeAt(prize, i + 1)), client: f?.client ?? null, joinedAt: (f?.joinedAt ?? new Date(0)).toISOString(), innings: f?.innings ?? 0, tooTrue: f?.tooTrue ?? 0 };
        }),
      });
      continue;
    }
    const awards = await ex.selectFrom('play_award').selectAll().where('day', '=', day).orderBy('place').execute();
    const known = await facts(awards.map((a) => a.user_id));
    let paid = 0n;
    let owed = 0n;
    for (const a of awards) {
      if (a.status === 'PAID') paid += a.amount_minor;
      if (a.status === 'CLAIMED') owed += a.amount_minor;
    }
    out.push({
      day, usdt: prize.usdt, places: prize.places, state, claimBy: claimBy(day), standing: [], paid: usdtText(paid), owed: usdtText(owed),
      awards: awards.map((a) => {
        const f = known.get(a.user_id);
        return {
          id: a.id, userId: a.user_id, place: a.place, name: a.name, runs: a.runs, usdt: usdtText(a.amount_minor), status: a.status,
          address: a.address, claimedAt: a.claimed_at?.toISOString() ?? null, txHash: a.tx_hash, voidReason: a.void_reason,
          client: f?.client ?? null, joinedAt: (f?.joinedAt ?? new Date(0)).toISOString(), innings: f?.innings ?? 0, tooTrue: f?.tooTrue ?? 0,
        };
      }),
    });
  }
  return out;
}

// Telling the head the cap left -----------------------------------------------------------------------------------------

export interface PlayChannels {
  readonly telegram?: { readonly adapter: TelegramAdapter; readonly linkBase?: string | undefined } | null | undefined;
  readonly push?: WebPushAdapter | null | undefined;
}

/** Where the game's page is, on the app's host. */
export const PLAY_PATH = '/supercricket';

/** The words of the note: who took the cap, with how many, and what the reader had. */
export function capTakenWords(p: { readonly by: string; readonly runs: number; readonly had: number }): { readonly title: string; readonly body: string } {
  return { title: `${p.by} took your Orange Cap`, body: `${p.by} made ${p.runs} on today’s SuperCricket balls. You had ${p.had}. Take it back.` };
}

/**
 * `play.cap_taken`: the person a cap just left is told once, on one channel — Telegram where they linked it, their
 * devices where they did not (ADR 0042 §2.7). An ordinary note, never a call: a call is for a deal (ADR 0047).
 */
export function capTakenHandler(db: Db, channels: PlayChannels): OutboxHandler {
  return {
    name: 'play_cap_taken',
    handles: (type) => type === 'play.cap_taken',
    run: async (event: OutboxEvent) => {
      const p = (event.payload ?? {}) as Record<string, unknown>;
      if (typeof p.userId !== 'string' || typeof p.by !== 'string' || typeof p.runs !== 'number' || typeof p.had !== 'number') return;
      if (!channels.telegram && !channels.push) return;
      const member = await db.selectFrom('client_user as cu').innerJoin('client as c', 'c.id', 'cu.client_id').innerJoin('auth_user as u', 'u.id', 'cu.user_id')
        .select('cu.client_id').where('cu.user_id', '=', p.userId).where('cu.status', '=', 'ACTIVE').where('c.status', '=', 'ACTIVE').where('u.status', '=', 'ACTIVE')
        .orderBy('c.created_at').executeTakeFirst();
      if (!member) return;
      const words = capTakenWords({ by: p.by, runs: p.runs, had: p.had });
      const key = `play-cap:${event.id}`;
      if (channels.telegram) {
        const card = { tone: 'MOVE' as const, headline: words.title, text: words.body, ref: null, buttons: [linkButton('Take it back', productLink(channels.telegram.linkBase, PLAY_PATH))] };
        const ids = await queueTelegram(db, { clientId: member.client_id, userId: p.userId, dedupeKey: key, card });
        if (ids.length > 0) await sendTelegramDeliveries(db, channels.telegram.adapter, ids);
      }
      if (channels.push) {
        // Whoever Telegram has it for does not hear it twice — also when this event is delivered again.
        const exceptUsers = channels.telegram ? await heardOnTelegram(db, { clientId: member.client_id, userId: p.userId, key, mayHoldBack: false }) : undefined;
        const ids = await queuePush(db, { clientId: member.client_id, userId: p.userId, dedupeKey: key, title: words.title, body: words.body, url: PLAY_PATH, exceptUsers });
        if (ids.length > 0) await sendPushDeliveries(db, channels.push, ids);
      }
    },
  };
}

/** The words of a prize note: won (ask for it), or sent (where to). */
export function prizeWords(p: { readonly kind: 'won' | 'paid'; readonly usdt: string; readonly day: string; readonly place?: number | undefined; readonly address?: string | null | undefined }): { readonly title: string; readonly body: string } {
  if (p.kind === 'won') {
    return {
      title: `You won ${p.usdt} USDT in SuperCricket`,
      body: `You finished #${p.place ?? '?'} on ${dayLabel(p.day)}. Ask for it by ${dayLabel(claimBy(p.day))} and it goes to your USDT (TRC20) wallet.`,
    };
  }
  const to = p.address ? ` to ${p.address.slice(0, 5)}…${p.address.slice(-4)}` : '';
  return { title: `${p.usdt} USDT is on its way`, body: `Your SuperCricket prize of ${dayLabel(p.day)} was sent${to}. You can sell it for rupees on INRP2P whenever you like.` };
}

/**
 * `play.prize_won` and `play.prize_paid`: the winner is told once a day is closed, and again when their prize is sent —
 * on one channel, Telegram where they linked it, their devices where they did not (ADR 0042 §2.7).
 */
export function prizeNoteHandler(db: Db, channels: PlayChannels): OutboxHandler {
  return {
    name: 'play_prize_note',
    handles: (type) => type === 'play.prize_won' || type === 'play.prize_paid',
    run: async (event: OutboxEvent) => {
      const p = (event.payload ?? {}) as Record<string, unknown>;
      if (typeof p.userId !== 'string' || typeof p.usdt !== 'string' || typeof p.day !== 'string') return;
      if (!channels.telegram && !channels.push) return;
      const member = await db.selectFrom('client_user as cu').innerJoin('client as c', 'c.id', 'cu.client_id').innerJoin('auth_user as u', 'u.id', 'cu.user_id')
        .select('cu.client_id').where('cu.user_id', '=', p.userId).where('cu.status', '=', 'ACTIVE').where('c.status', '=', 'ACTIVE').where('u.status', '=', 'ACTIVE')
        .orderBy('c.created_at').executeTakeFirst();
      if (!member) return;
      const won = event.type === 'play.prize_won';
      const words = prizeWords({ kind: won ? 'won' : 'paid', usdt: p.usdt, day: p.day, place: typeof p.place === 'number' ? p.place : undefined, address: typeof p.address === 'string' ? p.address : null });
      const key = `play-prize:${event.id}`;
      if (channels.telegram) {
        // A prize that was sent can be sold for rupees (ADR 0051): the Exchange, in the sell direction, with its amount.
        const sell = won ? [] : [linkButton('Sell for rupees', productLink(channels.telegram.linkBase, `/exchange?direction=sell&amount=${encodeURIComponent(p.usdt)}`))];
        const card = { tone: 'MOVE' as const, headline: words.title, text: words.body, ref: null, buttons: [linkButton(won ? 'Ask for it' : 'See it', productLink(channels.telegram.linkBase, PLAY_PATH)), ...sell] };
        const ids = await queueTelegram(db, { clientId: member.client_id, userId: p.userId, dedupeKey: key, card });
        if (ids.length > 0) await sendTelegramDeliveries(db, channels.telegram.adapter, ids);
      }
      if (channels.push) {
        const exceptUsers = channels.telegram ? await heardOnTelegram(db, { clientId: member.client_id, userId: p.userId, key, mayHoldBack: false }) : undefined;
        const ids = await queuePush(db, { clientId: member.client_id, userId: p.userId, dedupeKey: key, title: words.title, body: words.body, url: PLAY_PATH, exceptUsers });
        if (ids.length > 0) await sendPushDeliveries(db, channels.push, ids);
      }
    },
  };
}
