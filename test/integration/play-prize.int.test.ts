import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomBytes, randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import type { Db } from '@inrp2p/db';
import { encodeTronAddress } from '@inrp2p/kernel';
import { FakeWebPush } from '@inrp2p/adapters';
import { FakeTelegram } from '@inrp2p/adapters/testing';
import { executeCommand } from '@inrp2p/commands';
import { addWallet, completeTelegramLink, createClient, linkClientUser, startTelegramLink, subscribePush } from '@inrp2p/clients';
import { type TestOperator, createTestClientLogin, runAs } from '@inrp2p/identity/testing';
import type { OutboxEvent } from '@inrp2p/outbox';
import {
  type InningsPost, awardPrizeDay, claimPrize, nameBatter, payPrize, playBoard, playSides, postInnings, postOpenInnings, prizeDesk, prizeNoteHandler, prizeResults,
  prizesOf, restoreBatter, strikeBatter, voidPrize,
} from '@inrp2p/robot';
import { BALLS, type Tap, daySeed, isScam, replay, scamsOn } from '@inrp2p/robot/super-over';
import { type World, createWorld } from '../../packages/settlement/test/world.ts';
import { traderClient } from './traders-world.ts';

/**
 * SuperCricket's prize day (ADR 0050), on a real database. On India's match day an innings is batted for a side, and each
 * side's fans add up their runs; the day's table is the table every day has. Once the day is over in India the owner
 * closes it: its top places, as they stand then and without anybody taken off the table, become awards of what the day
 * promised, and each winner is told. A winner asks for it to their account's own TRC20 wallet within seven days; the owner
 * or finance record it sent with the TRON transaction that carried it, or the owner records why it is not paid. The
 * places never move again, and nothing of an award is deleted or rewritten.
 */
type Person = { readonly userId: string; readonly actor: Parameters<typeof postInnings>[0]; readonly ref: Parameters<typeof runAs>[2] };

let w: World;
let clock: { readonly db: Db; set(at: Date | null): Promise<void> };
/** A player whose account has no wallet to receive at yet. */
let asha: Person;
let ashaClient: string;
let ravi: Person;
let kabir: Person;
let meera: Person;
let raviWallet: string;
/** The wallet Asha's prize was asked for to, last. */
let ashaWallet: string;

/** India v Sri Lanka, 1st ODI: 500 USDT to the top 30 (`prize.ts`). */
const DAY = '2026-12-13';
/** 12:00 in India on DAY. */
const NOON = new Date('2026-12-13T06:30:00Z');
/** 12:00 in India the day after: the day is over. */
const NEXT_DAY = new Date('2026-12-14T06:30:00Z');

/** `n` of a day's balls swung at like this, and its scams left alone, as a batter does. */
const swung = (n: number, tap: (k: number) => Tap, day = DAY): Tap[] => {
  const seed = daySeed(day);
  return Array.from({ length: n }, (_, k) => (scamsOn(day) && isScam(seed, 1 + Math.floor(k / BALLS), k % BALLS) ? null : tap(k)));
};
const sixes = (n: number, day = DAY): Tap[] => swung(n, (k) => [-40, 30, -20, 45, -35, 25][k % 6]!, day);
const allOut = (taps: readonly Tap[], day = DAY): Tap[] => {
  const t = [...taps];
  while (!replay(t, day).out) t.push(null);
  return t;
};

const SIX = allOut(sixes(6));
const TWELVE = allOut(sixes(12));
const EIGHTEEN = allOut(sixes(18));
const THREE = allOut(sixes(3));
const runsOf = (taps: readonly Tap[]): number => replay(taps, DAY).runs;

/** The clock, `m` minutes after noon on DAY in India. */
const after = (m: number) => clock.set(new Date(NOON.getTime() + m * 60_000));
const post = (who: Person, taps: readonly Tap[], extra: Partial<InningsPost> = {}) =>
  runAs(clock.db, postInnings(who.actor), who.ref, 'play.post', { ref: randomUUID(), day: DAY, taps, ...extra }, null);
const name = (who: Person, value: string) => runAs(clock.db, nameBatter(who.actor), who.ref, 'play.name', { name: value }, null);
const close = (who: TestOperator, day = DAY) => runAs(clock.db, awardPrizeDay(who.actor), who.ref, 'play.award', { day });
const claim = (who: Person, awardId: string) => runAs(clock.db, claimPrize(who.actor), who.ref, 'play.prize_claim', { awardId }, null);
const pay = (who: TestOperator, awardId: string, txHash: string) => runAs(clock.db, payPrize(who.actor), who.ref, 'play.prize_paid', { awardId, txHash });
const voidIt = (who: TestOperator, awardId: string, reason: string) => runAs(clock.db, voidPrize(who.actor), who.ref, 'play.prize_void', { awardId, reason });
const awardOf = async (who: Person): Promise<string> =>
  (await w.app.selectFrom('play_award').select('id').where('day', '=', DAY).where('user_id', '=', who.userId).executeTakeFirstOrThrow()).id;
const notes = async (type: 'play.prize_won' | 'play.prize_paid'): Promise<OutboxEvent[]> =>
  (await w.app.selectFrom('outbox_event').select(['id', 'type', 'aggregate_type', 'aggregate_id', 'payload', 'correlation_id']).where('type', '=', type).orderBy('created_at').orderBy('id').execute())
    .map((e) => ({ id: e.id, type: e.type, aggregateType: e.aggregate_type, aggregateId: e.aggregate_id, payload: e.payload, correlationId: e.correlation_id }));
const addReceiving = async (clientId: string): Promise<string> => {
  const address = encodeTronAddress(randomBytes(20));
  await runAs(w.app, addWallet(w.owner.actor), w.owner.ref, 'client_wallet.add', { clientId, network: 'TRON' as const, address, purpose: 'DESTINATION' as const, label: 'Prize wallet' });
  return address;
};

beforeAll(async () => {
  w = await createWorld('play-prize');
  const r = await traderClient(w, 'Ravi Capital');
  const k = await traderClient(w, 'Kabir Exchange');
  const m = await traderClient(w, 'Meera Desk');
  // Asha opened her account to play: it has no wallet yet.
  ashaClient = (await runAs(w.app, createClient(w.dealer.actor), w.dealer.ref, 'client.create', { legalName: 'Asha Rao', displayName: 'Asha Rao', type: 'COMPANY' as const, typicalDirection: 'SELL_USDT' as const })).clientId;
  const login = await createTestClientLogin(w.t.owner, { emailVerified: true, stepUp: 'fresh' });
  await runAs(w.app, linkClientUser(w.owner.actor), w.owner.ref, 'client_user.link', { clientId: ashaClient, userId: login.userId, role: 'CLIENT_ADMIN' as const });
  asha = { userId: login.userId, actor: { kind: 'CLIENT', userId: login.userId, sessionId: login.sessionId }, ref: login.ref as Person['ref'] };
  ravi = r.admin;
  kabir = k.admin;
  meera = m.admin;
  raviWallet = r.walletAddress;
  clock = await w.t.pinnedClock();
  await clock.set(NOON);
}, 180_000);
afterAll(async () => w.close());

describe('a match day’s sides', () => {
  it('an innings keeps the side it was batted for, and each side’s fans add up the day', async () => {
    await after(0);
    expect((await post(asha, SIX, { side: 'india' }))!.side).toEqual({ side: 'india', runs: runsOf(SIX), innings: 1 });
    await after(1);
    expect((await post(kabir, SIX, { side: 'india' }))!.side).toEqual({ side: 'india', runs: 2 * runsOf(SIX), innings: 2 });
    await after(2);
    expect((await post(ravi, TWELVE, { side: 'sri-lanka' }))!.side).toEqual({ side: 'sri-lanka', runs: runsOf(TWELVE), innings: 1 });
    await after(3);
    // A side the game has no kit for is not kept: the innings stands, for no side.
    const loose = (await post(meera, EIGHTEEN, { side: 'Not a side' }))!;
    expect(loose.side).toBeNull();
    expect(loose.innings).toMatchObject({ counts: true });
    // Played on the home page without an account: its runs are its side's all the same.
    await after(4);
    const open = (await postOpenInnings(clock.db, { ref: randomUUID(), day: DAY, taps: THREE, claim: randomBytes(24).toString('base64url'), side: 'india' }))!;
    const india = 2 * runsOf(SIX) + runsOf(THREE);
    expect(open.side).toEqual({ side: 'india', runs: india, innings: 3 });
    // What never stands adds nothing: an innings truer than a hand, and one on yesterday's balls.
    await after(5);
    expect((await post(kabir, allOut(swung(30, () => 5)), { side: 'india' }))!.side).toBeNull();
    expect((await post(asha, allOut(sixes(6, '2026-12-12'), '2026-12-12'), { day: '2026-12-12', side: 'india' }))!.side).toBeNull();

    const sides = [{ side: 'india', runs: india, innings: 3 }, { side: 'sri-lanka', runs: runsOf(TWELVE), innings: 1 }].sort((a, b) => b.runs - a.runs);
    expect(await playSides(clock.db, DAY)).toEqual(sides);
    expect(await playSides(clock.db, DAY, 'sri-lanka')).toEqual([{ side: 'sri-lanka', runs: runsOf(TWELVE), innings: 1 }]);
    expect(await playSides(clock.db, '2026-12-12')).toEqual([]);
    expect((await playBoard(clock.db, { sides: true })).sides).toEqual(sides);
    // Any other page's table does not ask.
    expect((await playBoard(clock.db)).sides).toBeUndefined();
  });

  it('a name puts each best of the day on the table; a tie goes to whoever made it first', async () => {
    await name(asha, 'Asha');
    await name(kabir, 'Kabir');
    await name(ravi, 'Ravi');
    await name(meera, 'Meera');
    const board = await playBoard(clock.db, { limit: 30 });
    expect(board.rows.map((r) => [r.place, r.name, r.runs])).toEqual([
      [1, 'Meera', runsOf(EIGHTEEN)],
      [2, 'Ravi', runsOf(TWELVE)],
      [3, 'Asha', runsOf(SIX)],
      [4, 'Kabir', runsOf(SIX)],
    ]);
  });
});

describe('closing the day', () => {
  it('waits until the day is over in India, and is the owner’s', async () => {
    await expect(close(w.owner)).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    await expect(close(w.owner, '2026-12-12')).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(close(w.owner, 'tomorrow')).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(close(w.dealer)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(close(w.financeOp)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect((await prizeDesk(clock.db, [DAY]))[0]).toMatchObject({ day: DAY, usdt: 500, places: 30, state: 'LIVE', claimBy: '2026-12-20', awards: [] });
    // A day with no prize has nothing on the desk.
    expect(await prizeDesk(clock.db, ['2026-12-12'])).toEqual([]);
  });

  it('fixes the top places as the table stands, without whoever was taken off it', async () => {
    await runAs(clock.db, strikeBatter(w.dealer.actor), w.dealer.ref, 'play.strike', { userId: meera.userId, reason: 'a second account of somebody' });
    await clock.set(NEXT_DAY);

    const before = (await prizeDesk(clock.db, [DAY]))[0]!;
    expect(before.state).toBe('TO_CLOSE');
    expect(before.standing.map((r) => [r.place, r.name, r.usdt])).toEqual([[1, 'Ravi', '150'], [2, 'Asha', '80'], [3, 'Kabir', '50']]);
    // What the owner looks at before paying anybody: the account, and how the day was played.
    expect(before.standing[0]).toMatchObject({ userId: ravi.userId, client: 'Ravi Capital', innings: 1, tooTrue: 0 });
    expect(before.standing[2]).toMatchObject({ userId: kabir.userId, client: 'Kabir Exchange', innings: 2, tooTrue: 1 });

    expect(await close(w.owner)).toEqual({ day: DAY, awards: 3, usdt: '280' });
    const rows = await w.app.selectFrom('play_award').select(['place', 'user_id', 'name', 'runs', 'amount_minor', 'status', 'address']).where('day', '=', DAY).orderBy('place').execute();
    expect(rows).toEqual([
      { place: 1, user_id: ravi.userId, name: 'Ravi', runs: runsOf(TWELVE), amount_minor: 150_000_000n, status: 'AWARDED', address: null },
      { place: 2, user_id: asha.userId, name: 'Asha', runs: runsOf(SIX), amount_minor: 80_000_000n, status: 'AWARDED', address: null },
      { place: 3, user_id: kabir.userId, name: 'Kabir', runs: runsOf(SIX), amount_minor: 50_000_000n, status: 'AWARDED', address: null },
    ]);
    // Each winner is told, once.
    const won = (await notes('play.prize_won')).map((e) => e.payload as { place: number }).sort((a, b) => a.place - b.place);
    expect(won).toEqual([
      { awardId: await awardOf(ravi), userId: ravi.userId, day: DAY, place: 1, usdt: '150' },
      { awardId: await awardOf(asha), userId: asha.userId, day: DAY, place: 2, usdt: '80' },
      { awardId: await awardOf(kabir), userId: kabir.userId, day: DAY, place: 3, usdt: '50' },
    ]);
  });

  it('once: the places never move again, whoever is put back on the table', async () => {
    await expect(close(w.owner)).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    await runAs(clock.db, restoreBatter(w.dealer.actor), w.dealer.ref, 'play.restore', { userId: meera.userId, reason: 'looked again: hers' });
    expect((await prizeResults(clock.db, DAY)).rows.map((r) => [r.place, r.name])).toEqual([[1, 'Ravi'], [2, 'Asha'], [3, 'Kabir']]);
    expect((await notes('play.prize_won')).length).toBe(3);
    // Not even the tables' owner opens a closed day again.
    await expect(sql`update play_day set awards_at = null, awards_by = null where day = ${DAY}`.execute(w.t.owner)).rejects.toThrow(/closed already/);
    await expect(sql`update play_day set awards_by = 'somebody else' where day = ${DAY}`.execute(w.t.owner)).rejects.toThrow(/closed already/);
    expect((await prizeDesk(clock.db, [DAY]))[0]).toMatchObject({ state: 'CLOSED', standing: [], paid: '0', owed: '0' });
  });
});

describe('asking for a prize', () => {
  it('goes to the account’s own TRC20 wallet to receive at, which is added under Bank and wallet first', async () => {
    const mine = await awardOf(asha);
    // Asha's account has no wallet to receive at yet.
    await expect(claim(asha, mine)).rejects.toMatchObject({ code: 'INVALID_ARGUMENT', message: expect.stringContaining('Bank and wallet') });
    await expect(claim(kabir, mine)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(claim(asha, 'not-an-id')).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });

    const first = await addReceiving(ashaClient);
    expect(await claim(asha, mine)).toEqual({ address: first });
    // Asked for again before it is sent: to the newest wallet.
    ashaWallet = await addReceiving(ashaClient);
    expect(await claim(asha, mine)).toEqual({ address: ashaWallet });
    expect(await w.app.selectFrom('play_award').select(['status', 'client_id', 'address']).where('id', '=', mine).executeTakeFirstOrThrow()).toEqual({ status: 'CLAIMED', client_id: ashaClient, address: ashaWallet });
    expect(await prizesOf(clock.db, asha.userId)).toEqual({
      awards: [{ id: mine, day: DAY, place: 2, runs: runsOf(SIX), usdt: '80', status: 'CLAIMED', address: ashaWallet, txHash: null, claimBy: '2026-12-20', open: true }],
      wallet: { address: ashaWallet },
    });
    expect(await claim(ravi, await awardOf(ravi))).toEqual({ address: raviWallet });
  });

  it('is open until the seventh India day after the match', async () => {
    const kabirs = await awardOf(kabir);
    await clock.set(new Date('2026-12-20T18:29:00Z'));
    expect((await prizesOf(clock.db, kabir.userId)).awards).toMatchObject([{ id: kabirs, status: 'AWARDED', open: true }]);
    await clock.set(new Date('2026-12-20T18:30:00Z'));
    expect((await prizesOf(clock.db, kabir.userId)).awards).toMatchObject([{ id: kabirs, status: 'AWARDED', open: false }]);
    await expect(claim(kabir, kabirs)).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    await clock.set(NEXT_DAY);
  });
});

describe('paying a prize', () => {
  const HASH = 'AB'.repeat(32);

  it('is recorded with the TRON transaction that carried it, by the owner or finance, once it was asked for', async () => {
    const ashas = await awardOf(asha);
    await expect(pay(w.dealer, ashas, HASH)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    // Not asked for: there is no address to have sent it to.
    await expect(pay(w.financeOp, await awardOf(kabir), HASH)).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    for (const bad of ['', 'ab'.repeat(31), 'zz'.repeat(32), `0x${'ab'.repeat(32)}`]) await expect(pay(w.financeOp, ashas, bad)).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });

    await pay(w.financeOp, ashas, ` ${HASH} `);
    expect(await w.app.selectFrom('play_award').select(['status', 'tx_hash', 'paid_by']).where('id', '=', ashas).executeTakeFirstOrThrow())
      .toEqual({ status: 'PAID', tx_hash: HASH.toLowerCase(), paid_by: w.financeOp.actor.userId });
    expect((await notes('play.prize_paid')).map((e) => e.payload)).toEqual([{ awardId: ashas, userId: asha.userId, day: DAY, usdt: '80', address: ashaWallet }]);

    // Sent is sent: not again, and not asked for anew.
    await expect(pay(w.owner, ashas, 'cd'.repeat(32))).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    await expect(claim(asha, ashas)).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    // One transaction carries one prize.
    await expect(pay(w.owner, await awardOf(ravi), HASH.toLowerCase())).rejects.toMatchObject({ code: 'INVALID_ARGUMENT', message: expect.stringContaining('another prize') });

    expect((await prizeResults(clock.db, DAY)).rows.map((r) => [r.place, r.name, r.usdt, r.paid])).toEqual([[1, 'Ravi', '150', false], [2, 'Asha', '80', true], [3, 'Kabir', '50', false]]);
    expect((await prizeDesk(clock.db, [DAY]))[0]).toMatchObject({ state: 'CLOSED', paid: '80', owed: '150' });
    expect((await prizesOf(clock.db, asha.userId)).awards[0]).toMatchObject({ status: 'PAID', txHash: HASH.toLowerCase(), open: false });
  });

  it('or is not paid, with why — and nobody moves up into its place', async () => {
    const ravis = await awardOf(ravi);
    await expect(voidIt(w.financeOp, ravis, 'a second account')).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(voidIt(w.owner, ravis, ' ')).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await voidIt(w.owner, ravis, 'a second account');
    await expect(claim(ravi, ravis)).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    await expect(pay(w.owner, ravis, 'cd'.repeat(32))).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    await expect(voidIt(w.owner, await awardOf(asha), 'sent by mistake')).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    await voidIt(w.owner, await awardOf(kabir), 'not asked for in time');

    expect((await prizesOf(clock.db, ravi.userId)).awards[0]).toMatchObject({ status: 'VOID', open: false });
    // What everybody sees: what was paid. The desk sees why the rest was not.
    expect((await prizeResults(clock.db, DAY)).rows.map((r) => [r.place, r.name, r.paid])).toEqual([[2, 'Asha', true]]);
    const desk = (await prizeDesk(clock.db, [DAY]))[0]!;
    expect(desk).toMatchObject({ paid: '80', owed: '0' });
    expect(desk.awards.map((a) => [a.place, a.status, a.voidReason])).toEqual([[1, 'VOID', 'a second account'], [2, 'PAID', null], [3, 'VOID', 'not asked for in time']]);
  });
});

describe('the winner is told', () => {
  it('when the day is closed, and again when the prize is sent: once each, as a note', async () => {
    await runAs(w.app, subscribePush(asha.actor), asha.ref, 'push.subscribe', { endpoint: 'https://fcm.googleapis.com/fcm/send/asha-prize', p256dh: 'B'.repeat(87), auth: 'A'.repeat(22), userAgent: 'test' });
    const phone = new FakeWebPush();
    const handler = prizeNoteHandler(w.app, { push: phone });
    expect(['play.prize_won', 'play.prize_paid', 'play.cap_taken'].map((t) => handler.handles(t))).toEqual([true, true, false]);
    const won = (await notes('play.prize_won')).find((e) => (e.payload as { userId: string }).userId === asha.userId)!;
    const [paid] = await notes('play.prize_paid');
    await handler.run(won);
    await handler.run(won);
    await handler.run(paid!);
    expect(phone.sent.map((s) => s.message)).toEqual([
      expect.objectContaining({ title: 'You won 80 USDT in SuperCricket', body: 'You finished #2 on Sun 13 Dec. Ask for it by Sun 20 Dec and it goes to your USDT (TRC20) wallet.', url: '/supercricket' }),
      expect.objectContaining({ title: '80 USDT is on its way', body: `Your SuperCricket prize of Sun 13 Dec was sent to ${ashaWallet.slice(0, 5)}…${ashaWallet.slice(-4)}. You can sell it for rupees on INRP2P whenever you like.`, url: '/supercricket' }),
    ]);
    // A note, never a call: calls are for deals.
    expect(phone.sent.every((s) => s.message.call === undefined)).toBe(true);
  });

  it('on Telegram a prize that was sent comes with the way to sell it for rupees; one still to ask for does not (ADR 0051)', async () => {
    let code = '';
    await runAs(w.app, startTelegramLink(asha.actor, (c) => { code = c; }), asha.ref, 'telegram_link.start', {});
    await executeCommand(w.app, completeTelegramLink(), {
      name: 'telegram_link.complete', actor: { type: 'SYSTEM', id: null, surface: 'SYSTEM' }, payload: { code, chatId: '880101', username: null }, idempotencyKey: `prize-note:${code}`, financial: false,
    });
    const tg = new FakeTelegram();
    const handler = prizeNoteHandler(w.app, { telegram: { adapter: tg, linkBase: 'https://app.inrp2p.test' } });
    const won = (await notes('play.prize_won')).find((e) => (e.payload as { userId: string }).userId === asha.userId)!;
    const [paid] = await notes('play.prize_paid');
    await handler.run(won);
    await handler.run(paid!);
    expect(tg.to('880101').map((m) => m.buttons)).toEqual([
      [[{ text: 'Ask for it', url: 'https://app.inrp2p.test/supercricket' }]],
      [[{ text: 'See it', url: 'https://app.inrp2p.test/supercricket' }], [{ text: 'Sell for rupees', url: 'https://app.inrp2p.test/exchange?direction=sell&amount=80' }]],
    ]);
    expect(tg.to('880101')[1]!.text).toContain('You can sell it for rupees on INRP2P whenever you like.');
  });
});

describe('what is kept', () => {
  it('an award is never deleted, its place and money never change, and it never goes back', async () => {
    await expect(sql`delete from play_award`.execute(w.app)).rejects.toThrow();
    await expect(sql`delete from play_award`.execute(w.t.owner)).rejects.toThrow();
    await expect(sql`update play_award set amount_minor = 1`.execute(w.app)).rejects.toThrow();
    await expect(sql`update play_award set amount_minor = 1`.execute(w.t.owner)).rejects.toThrow();
    await expect(sql`update play_award set place = place + 10`.execute(w.t.owner)).rejects.toThrow();
    await expect(sql`update play_award set status = 'CLAIMED' where status = 'PAID'`.execute(w.t.owner)).rejects.toThrow();
    await expect(sql`update play_award set status = 'AWARDED', voided_by = null, voided_at = null, void_reason = null where status = 'VOID'`.execute(w.t.owner)).rejects.toThrow();
    await expect(sql`update play_innings set side = 'india'`.execute(w.app)).rejects.toThrow();
  });
});
