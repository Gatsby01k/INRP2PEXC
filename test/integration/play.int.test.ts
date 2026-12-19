import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import type { Db } from '@inrp2p/db';
import { FakeWebPush } from '@inrp2p/adapters';
import { subscribePush } from '@inrp2p/clients';
import { runAs } from '@inrp2p/identity/testing';
import type { OutboxEvent } from '@inrp2p/outbox';
import {
  CAP_NOTES_A_DAY, type InningsPost, capTakenHandler, challengeOf, claimInnings, currentPlayPolicy, nameBatter, playBoard, playCaps, playDesk, postInnings, postOpenInnings,
  restoreBatter, setPlayPolicy, strikeBatter,
} from '@inrp2p/robot';
import { BALLS, type Tap, daySeed, isScam, replay, scamsOn } from '@inrp2p/robot/super-over';
import { type World, createWorld } from '../../packages/settlement/test/world.ts';
import { traderClient } from './traders-world.ts';

/**
 * SuperCricket's day, its table and the cap (ADR 0048), on a real database: the table is on from the start and only the
 * owner switches it; the runs of an innings are the server's count of its swings; a name puts a person's best of the day
 * on the table, and the top of it wears the cap; the head a cap leaves is told while India is awake, no more than three
 * times a day; an innings swung truer than a hand never stands; one played before signing in is claimed by whoever holds
 * its secret; a link asks a friend to beat an innings on its own balls; and the desk takes a name off the tables.
 */
type Person = { readonly userId: string; readonly actor: Parameters<typeof postInnings>[0]; readonly ref: Parameters<typeof runAs>[2] };

let w: World;
let clock: { readonly db: Db; set(at: Date | null): Promise<void> };
let asha: Person;
let ravi: Person;
let kabir: Person;

const DAY = '2026-12-13';
/** 12:00 in India on DAY. */
const NOON = new Date('2026-12-13T06:30:00Z');
/** 05:30 in India on the day after: night. */
const DAWN_NEXT = new Date('2026-12-14T00:00:00Z');

/** `n` of a day's balls swung at like this, and its scams (ADR 0049) left alone, as a batter does. */
const swung = (n: number, tap: (k: number) => Tap, day = DAY): Tap[] => {
  const seed = daySeed(day);
  return Array.from({ length: n }, (_, k) => (scamsOn(day) && isScam(seed, 1 + Math.floor(k / BALLS), k % BALLS) ? null : tap(k)));
};
/** Swings that all make sixes, scattered as a hand's are. */
const sixes = (n: number, day = DAY): Tap[] => swung(n, (k) => [-40, 30, -20, 45, -35, 25][k % 6]!, day);
/** The innings goes on with missed balls until it is all out. */
const allOut = (taps: readonly Tap[], day = DAY): Tap[] => {
  const t = [...taps];
  while (!replay(t, day).out) t.push(null);
  return t;
};
const post = (who: Person, taps: readonly Tap[], extra: Partial<InningsPost> = {}) =>
  runAs(clock.db, postInnings(who.actor), who.ref, 'play.post', { ref: randomUUID(), day: DAY, taps, ...extra }, null);
const name = (who: Person, value: string) => runAs(clock.db, nameBatter(who.actor), who.ref, 'play.name', { name: value }, null);
const capNotes = async (): Promise<OutboxEvent[]> =>
  (await w.app.selectFrom('outbox_event').select(['id', 'type', 'aggregate_type', 'aggregate_id', 'payload', 'correlation_id']).where('type', '=', 'play.cap_taken').orderBy('created_at').orderBy('id').execute())
    .map((e) => ({ id: e.id, type: e.type, aggregateType: e.aggregate_type, aggregateId: e.aggregate_id, payload: e.payload, correlationId: e.correlation_id }));
const notesTo = async (who: Person, day = DAY) => (await capNotes()).filter((e) => (e.payload as { userId: string; day: string }).userId === who.userId && (e.payload as { day: string }).day === day);
const policy = async (board: 'ON' | 'OFF', who = w.owner, reason = 'SuperCricket in this test') =>
  runAs(w.app, setPlayPolicy(who.actor), who.ref, 'play_policy.set', { expectedPolicyId: (await currentPlayPolicy(w.app)).id, board, reason });

beforeAll(async () => {
  w = await createWorld('play');
  const a = await traderClient(w, 'Ravi Capital');
  const b = await traderClient(w, 'Kabir Exchange');
  asha = w.acceptor;
  ravi = a.admin;
  kabir = b.admin;
  clock = await w.t.pinnedClock();
  await clock.set(NOON);
}, 180_000);
afterAll(async () => w.close());

describe('the switch', () => {
  it('is on from the start, and only the owner switches it, with a reason', async () => {
    expect((await currentPlayPolicy(w.app)).board).toBe('ON');
    await expect(policy('OFF', w.dealer)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(policy('OFF', w.owner, '')).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await policy('OFF');
    // Off: the game is a game — nothing is posted and there is no table.
    expect(await post(asha, allOut(sixes(6)))).toBeNull();
    expect(await playBoard(clock.db)).toMatchObject({ day: DAY, on: false, rows: [], cap: null });
    expect(await w.app.selectFrom('play_innings').select('id').execute()).toEqual([]);
    await policy('ON');
  });
});

describe('an innings', () => {
  let first: string;

  it('is the server’s count of its swings', async () => {
    const taps = allOut(sixes(6));
    const out = (await post(asha, taps))!;
    first = out.innings.code;
    expect(out.innings).toMatchObject({ day: DAY, runs: replay(taps, DAY).runs, overs: 2, allOut: true, counts: true, tooTrue: false });
    // 54 off an over of sixes; then the second over let through — the stumps, but for its scam, which is blocked for four.
    expect(out.innings.runs).toBe(58);
    expect(out.innings.code).toMatch(/^[a-hjkmnp-z2-9]{8}$/);
    // No name yet: it is the person's own best, on nobody's table.
    expect(out.standing).toMatchObject({ best: 58, place: 1, players: 0, named: false, cap: null, tookCap: false });
  });

  it('refuses one that cannot have been played, or is not on today’s balls', async () => {
    const refused = { code: 'INVALID_ARGUMENT' };
    await expect(post(asha, [...allOut(sixes(1)), -40])).rejects.toMatchObject(refused);
    await expect(post(asha, [-5000])).rejects.toMatchObject(refused);
    await expect(post(asha, [12.5])).rejects.toMatchObject(refused);
    await expect(post(asha, [500])).rejects.toMatchObject(refused);
    await expect(post(asha, [])).rejects.toMatchObject(refused);
    await expect(post(asha, allOut(sixes(2)), { day: '2026-12-11' })).rejects.toMatchObject(refused);
    await expect(post(asha, allOut(sixes(2)), { day: '13-12-2026' })).rejects.toMatchObject(refused);
  });

  it('posted twice under one name is one innings, and nobody else’s', async () => {
    const ref = randomUUID();
    const taps = allOut(sixes(3));
    const once = (await post(asha, taps, { ref }))!;
    const twice = (await post(asha, taps, { ref }))!;
    expect(twice.innings.code).toBe(once.innings.code);
    await expect(post(ravi, taps, { ref })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    // A smaller innings than the best leaves the best where it was.
    expect(twice.standing).toMatchObject({ best: 58 });
  });

  it('on yesterday’s balls is kept, and stands on no table', async () => {
    const out = (await post(asha, allOut(sixes(30, '2026-12-12'), '2026-12-12'), { day: '2026-12-12' }))!;
    expect(out.innings).toMatchObject({ day: '2026-12-12', counts: false });
    expect((await playBoard(clock.db, { day: '2026-12-12' })).rows).toEqual([]);
    expect(first).toBeDefined();
  });
});

describe('the table and the cap', () => {
  it('a name puts the best of the day on the table, and its top wears the cap', async () => {
    await expect(name(asha, 'Bhai')).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(name(asha, 'A')).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(name(asha, 'x'.repeat(17))).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(name(asha, 'As--ha')).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    const out = await name(asha, '  Asha   K ');
    expect(out).toMatchObject({ name: 'Asha K', standing: { best: 58, place: 1, players: 1, named: true, cap: { name: 'Asha K', runs: 58, mine: true }, tookCap: true } });
    // Nobody lost a cap to it.
    expect(await capNotes()).toEqual([]);
    await name(asha, 'Asha');
  });

  it('moves to whoever makes more, and the head it left is told — once, as a note', async () => {
    const more = allOut(sixes(12));
    const out = (await post(ravi, more))!;
    // Ravi has no name yet: the score is his, the cap is not.
    expect(out.standing).toMatchObject({ best: replay(more, DAY).runs, place: 1, named: false, cap: { name: 'Asha', mine: false }, tookCap: false });
    expect(await capNotes()).toEqual([]);

    const named = await name(ravi, 'Ravi');
    expect(named.standing).toMatchObject({ place: 1, players: 2, cap: { name: 'Ravi', runs: replay(more, DAY).runs, mine: true }, tookCap: true });
    const [note] = await notesTo(asha);
    expect(note!.payload).toEqual({ day: DAY, userId: asha.userId, by: 'Ravi', runs: replay(more, DAY).runs, had: 58 });

    await runAs(w.app, subscribePush(asha.actor), asha.ref, 'push.subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/asha-1', p256dh: 'B'.repeat(87), auth: 'A'.repeat(22), userAgent: 'test' });
    const phone = new FakeWebPush();
    const handler = capTakenHandler(w.app, { push: phone });
    expect(handler.handles('play.cap_taken')).toBe(true);
    await handler.run(note!);
    await handler.run(note!);
    expect(phone.sent.map((s) => s.message)).toEqual([
      expect.objectContaining({ title: 'Ravi took your Orange Cap', body: `Ravi made ${replay(more, DAY).runs} on today’s SuperCricket balls. You had 58. Take it back.`, url: '/supercricket' }),
    ]);
    // A note, never a call: calls are for deals.
    expect(phone.sent[0]!.message.call).toBeUndefined();

    const board = await playBoard(clock.db, { userId: asha.userId });
    expect(board).toMatchObject({ on: true, players: 2, cap: { name: 'Ravi', mine: false }, me: { place: 2, named: true } });
    expect(board.rows.map((r) => [r.place, r.name, r.me])).toEqual([[1, 'Ravi', false], [2, 'Asha', true]]);
  });

  it('a person is told no more than three times a day', async () => {
    // The cap goes back and forth: Asha loses it again and again.
    let n = 18;
    for (let i = 0; i < 4; i++) {
      await post(asha, allOut(sixes(n)));
      n += 6;
      await post(ravi, allOut(sixes(n)));
      n += 6;
    }
    expect(await notesTo(asha)).toHaveLength(CAP_NOTES_A_DAY);
    expect((await notesTo(ravi)).length).toBeGreaterThanOrEqual(3);
    const told = await w.app.selectFrom('play_batter').select(['told_on', 'told']).where('user_id', '=', asha.userId).executeTakeFirstOrThrow();
    expect(told).toEqual({ told_on: DAY, told: CAP_NOTES_A_DAY });
  });

  it('a cap that changes heads in India’s night tells nobody', async () => {
    await clock.set(DAWN_NEXT);
    const before = (await capNotes()).length;
    await post(asha, allOut(sixes(6, '2026-12-14'), '2026-12-14'), { day: '2026-12-14' });
    await post(ravi, allOut(sixes(12, '2026-12-14'), '2026-12-14'), { day: '2026-12-14' });
    expect((await playBoard(clock.db)).cap).toMatchObject({ name: 'Ravi' });
    expect(await capNotes()).toHaveLength(before);
    // The day before is over: its cap stays as its result.
    expect((await playBoard(clock.db)).yesterday).toMatchObject({ name: 'Ravi' });
    // A match played over several days reads each day's cap at once (ADR 0051): the days asked for, in their order, and
    // nothing for a day nobody batted on. A past day's table is read by its day.
    const caps = await playCaps(clock.db, ['2026-12-14', DAY, '2026-12-15']);
    expect(caps.map((c) => [c.day, c.name])).toEqual([[DAY, 'Ravi'], ['2026-12-14', 'Ravi']]);
    expect(caps.every((c) => c.runs > 0)).toBe(true);
    expect(await playCaps(clock.db, [])).toEqual([]);
    const past = await playBoard(clock.db, { day: DAY, limit: 10 });
    expect(past).toMatchObject({ day: DAY, on: true, cap: { name: 'Ravi' } });
    expect(past.rows[0]).toMatchObject({ place: 1, name: 'Ravi' });
    await clock.set(NOON);
  });
});

describe('what never stands', () => {
  it('an innings swung truer than a hand is kept, and never on a table or a link', async () => {
    const out = (await post(kabir, allOut(swung(30, () => 5))))!;
    expect(out.innings).toMatchObject({ tooTrue: true, counts: false });
    expect(out.standing).toBeNull();
    expect(await challengeOf(clock.db, out.innings.code)).toBeNull();
    expect((await playDesk(clock.db)).tooTrue).toBe(1);
  });
});

describe('before signing in', () => {
  const claim = randomBytes(24).toString('base64url');
  const ref = randomUUID();

  it('an innings is kept under its browser’s secret, and the answer says where it would stand', async () => {
    const taps = allOut(sixes(4));
    const out = (await postOpenInnings(clock.db, { ref, day: DAY, taps, claim }))!;
    expect(out.innings).toMatchObject({ runs: replay(taps, DAY).runs, counts: true });
    expect(out.standing).toMatchObject({ best: replay(taps, DAY).runs, place: 3, players: 2, named: false, cap: { name: 'Ravi', mine: false } });
    await expect(postOpenInnings(clock.db, { ref: randomUUID(), day: DAY, taps, claim: 'short' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  });

  it('is claimed once, by whoever holds the secret', async () => {
    expect(await runAs(clock.db, claimInnings(kabir.actor), kabir.ref, 'play.claim', { ref, claim: randomBytes(24).toString('base64url') }, null)).toBeNull();
    const out = await runAs(clock.db, claimInnings(kabir.actor), kabir.ref, 'play.claim', { ref, claim }, null);
    expect(out).toMatchObject({ innings: { counts: true }, standing: { named: false } });
    expect(await runAs(clock.db, claimInnings(ravi.actor), ravi.ref, 'play.claim', { ref, claim }, null)).toBeNull();
    expect(await runAs(clock.db, claimInnings(kabir.actor), kabir.ref, 'play.claim', { ref, claim }, null)).toBeNull();
    const named = await name(kabir, 'Kabir');
    expect(named.standing).toMatchObject({ place: 3, players: 3, named: true, tookCap: false });
  });
});

describe('a link to beat an innings', () => {
  it('names the innings, its day and its batter; a friend bats the same balls', async () => {
    const top = (await playBoard(clock.db)).rows[0]!;
    expect(await challengeOf(clock.db, top.code)).toEqual({ code: top.code, day: DAY, runs: top.runs, overs: top.overs, name: 'Ravi' });
    expect(await challengeOf(clock.db, 'nope')).toBeNull();
    expect(await challengeOf(clock.db, 'abcdefgh')).toBeNull();
    const answer = (await postOpenInnings(clock.db, { ref: randomUUID(), day: DAY, taps: allOut(sixes(2)), claim: randomBytes(24).toString('base64url'), answers: top.code }))!;
    const row = await w.app.selectFrom('play_innings as i').innerJoin('play_innings as a', 'a.id', 'i.answers').select('a.code').where('i.code', '=', answer.innings.code).executeTakeFirstOrThrow();
    expect(row.code).toBe(top.code);
  });

  it('an older day’s link is still played on its own balls, and stands on no table', async () => {
    await clock.set(new Date('2026-12-10T06:30:00Z'));
    const old = (await post(kabir, allOut(sixes(5, '2026-12-10'), '2026-12-10'), { day: '2026-12-10' }))!;
    await clock.set(NOON);
    const answer = (await post(asha, allOut(sixes(2, '2026-12-10'), '2026-12-10'), { day: '2026-12-10', answers: old.innings.code }))!;
    expect(answer.innings).toMatchObject({ day: '2026-12-10', counts: false });
    await expect(post(asha, allOut(sixes(2, '2026-12-09'), '2026-12-09'), { day: '2026-12-09', answers: old.innings.code })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  });
});

describe('the desk', () => {
  it('takes a name off the tables with a reason, and the cap goes to the next', async () => {
    const before = (await capNotes()).length;
    await expect(runAs(w.app, strikeBatter(w.financeOp.actor), w.financeOp.ref, 'play.strike', { userId: ravi.userId, reason: 'a name that should not stand' })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(runAs(w.app, strikeBatter(w.dealer.actor), w.dealer.ref, 'play.strike', { userId: ravi.userId, reason: '' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    const code = (await playBoard(clock.db)).rows[0]!.code;
    await runAs(clock.db, strikeBatter(w.dealer.actor), w.dealer.ref, 'play.strike', { userId: ravi.userId, reason: 'a name that should not stand' });
    const board = await playBoard(clock.db);
    expect(board.rows.map((r) => r.name)).toEqual(['Asha', 'Kabir']);
    expect(board.cap).toMatchObject({ name: 'Asha' });
    expect(await challengeOf(clock.db, code)).toBeNull();
    // Nobody is told about a cap the desk moved off a struck name.
    expect(await capNotes()).toHaveLength(before);
    await expect(runAs(w.app, strikeBatter(w.dealer.actor), w.dealer.ref, 'play.strike', { userId: ravi.userId, reason: 'again' })).rejects.toMatchObject({ code: 'NOT_FOUND' });

    const desk = await playDesk(clock.db);
    expect(desk).toMatchObject({ policy: { board: 'ON' }, day: DAY, players: 2 });
    expect(desk.rows.find((r) => r.userId === ravi.userId)).toMatchObject({ name: 'Ravi', place: null, struck: { reason: 'a name that should not stand' } });

    await runAs(clock.db, restoreBatter(w.dealer.actor), w.dealer.ref, 'play.restore', { userId: ravi.userId, reason: 'looked again: fine' });
    expect((await playBoard(clock.db)).cap).toMatchObject({ name: 'Ravi' });
  });

  it('keeps every innings and the switch as they were written', async () => {
    await expect(sql`update play_innings set runs = 1`.execute(w.app)).rejects.toThrow();
    await expect(sql`delete from play_innings`.execute(w.app)).rejects.toThrow();
    await expect(sql`update play_policy set board = 'OFF'`.execute(w.app)).rejects.toThrow();
    await expect(sql`delete from play_batter`.execute(w.app)).rejects.toThrow();
    // Not even the tables' owner: an innings' figures never change, and nothing is deleted.
    await expect(sql`update play_innings set runs = 1`.execute(w.t.owner)).rejects.toThrow();
    await expect(sql`delete from play_innings`.execute(w.t.owner)).rejects.toThrow();
    await expect(sql`update play_policy set board = 'OFF'`.execute(w.t.owner)).rejects.toThrow();
  });
});
