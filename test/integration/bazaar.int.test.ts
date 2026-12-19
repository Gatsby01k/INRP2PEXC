import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { Money, Rate, encodeTronAddress, nextBazaar } from '@inrp2p/kernel';
import { runTronConfirm } from '@inrp2p/scanner';
import { submitTxForVerification } from '@inrp2p/settlement';
import { orderDeliveryAddress } from '@inrp2p/traders';
import type { Db } from '@inrp2p/db';
import { runAs } from '@inrp2p/identity/testing';
import { runGasFreeFeeRefresh } from '@inrp2p/onchain';
import { currentPricingPolicy, setPricingPolicy } from '@inrp2p/pricing';
import {
  WAIT_ENDED_TEXT, acceptQuoteStandingInTx, bazaarSummary, bazaarViewOf, leaveSeat, requestInstantQuote, runBazaar, runMarketReferenceRefresh, runWaitingSweep, setPeerPolicy,
  setWait, takeSeat, withdrawRequest,
} from '@inrp2p/quotes';
import { setRobotConsent } from '@inrp2p/robot';
import { configureTraderProgram } from '@inrp2p/trader-core';
import { clientInbox, peerNotificationHandler, pushInboxHandler } from '@inrp2p/notifications';
import { subscribePush } from '@inrp2p/clients';
import { FakeWebPush } from '@inrp2p/adapters';
import type { OutboxEvent } from '@inrp2p/outbox';
import { traderClient } from './traders-world.ts';
import { type RailsWorld, createRailsWorld } from './rails-world.ts';

/**
 * Bhai ka Bazaar (ADR 0054): a buyer and two sellers wait, with no trader online — the production case. Each takes a
 * seat; an hour before the session a seller whose request went unserved is invited (one who turned Bhai off is not);
 * a quarter of an hour before, the seats are told; at 22:00 IST (or 13:00) the buyer meets the best seated seller and the
 * deal starts on the two seats — nobody is asked again. A buyer deals once a session; what a deal leaves keeps its seat;
 * when the hour is over the session is closed and each seat it did not deal is told, once, that it is kept.
 */
let w: RailsWorld;
let clock: { db: Db; set(at: Date | null): Promise<void> };
let s1: Awaited<ReturnType<typeof traderClient>>;
let s2: Awaited<ReturnType<typeof traderClient>>;
let b2: Awaited<ReturnType<typeof traderClient>>;
let priya: Awaited<ReturnType<typeof traderClient>>;
let arjun: Awaited<ReturnType<typeof traderClient>>;
let dev: Awaited<ReturnType<typeof traderClient>>;

// The next session at least three hours from now: everything below runs on the database's clock, pinned to it.
const session = nextBazaar(new Date(Date.now() + 3 * 3_600_000));
const at = (minutes: number) => new Date(session.getTime() + minutes * 60_000);
const r = (d: string) => Rate.parse(d, 'ROUTE').micro;
const usdt = (d: string) => Money.parse(d, 'USDT').minor;

type Person = { actor: Parameters<typeof requestInstantQuote>[0]; ref: Parameters<typeof runAs>[2]; userId: string };
const askAs = (who: Person, p: Record<string, unknown>) => runAs(clock.db, requestInstantQuote(who.actor, w.railsDeps), who.ref, 'request.instant_quote', p as any);
const seat = (who: Person, requestId: string, bound?: string) => runAs(clock.db, takeSeat(who.actor), who.ref, 'bazaar.take_seat', { requestId, ...(bound ? { bound } : {}) });
const requestOf = (id: string) => clock.db.selectFrom('trade_request').selectAll().where('id', '=', id).executeTakeFirstOrThrow();
const accept = { accept: (ctx: Parameters<typeof acceptQuoteStandingInTx>[0], quoteId: string, userId: string) => acceptQuoteStandingInTx(ctx, w.railsDeps, quoteId, userId) };
const sweep = () => runBazaar(clock.db, accept);
const events = async (types: readonly string[], aggregateId?: string): Promise<OutboxEvent[]> =>
  (await clock.db.selectFrom('outbox_event').select(['id', 'type', 'aggregate_type', 'aggregate_id', 'payload', 'correlation_id'])
    .where('type', 'in', [...types]).$if(aggregateId !== undefined, (q) => q.where('aggregate_id', '=', aggregateId!)).orderBy('created_at').orderBy('id').execute())
    .map((e) => ({ id: e.id, type: e.type, aggregateType: e.aggregate_type, aggregateId: e.aggregate_id, payload: e.payload, correlationId: e.correlation_id }));
const tellAll = async (types: readonly string[]) => {
  const handler = peerNotificationHandler(clock.db);
  for (const e of await events(types)) await handler.run(e);
};
const inboxOf = (clientId: string) => clientInbox(clock.db, clientId, { limit: 200 });
/**
 * The market and the network's fees, read again at the pinned time: a reading is only good for minutes. A market
 * reference is timed by the wall clock on purpose (as the visual world says): it is moved to the instant the pinned
 * business clock reports, and nothing else changes.
 */
const market = async (now: Date) => {
  // The books' reading of ₹101 / ₹102 recorded once, before the clock was pinned, keeps being the market's.
  await w.t.owner.transaction().execute(async (tx) => {
    await sql`set local session_replication_role = replica`.execute(tx);
    await sql`update rate_snapshot set effective_at = ${now} where kind = 'REFERENCE'`.execute(tx);
  });
  await runGasFreeFeeRefresh(clock.db, w.rails);
};
const moveTo = async (minutes: number) => {
  await clock.set(at(minutes));
  await market(at(minutes));
};

beforeAll(async () => {
  w = await createRailsWorld('bazaar', { resourceMode: 'GASFREE' });
  const program = await w.app.selectFrom('trader_program').select('version').where('id', '=', 1).executeTakeFirstOrThrow();
  await runAs(w.app, configureTraderProgram(w.finance.actor), w.finance.ref, 'trader_program.configure', { expectedVersion: program.version, reason: 'no INR account: P2P escrow' });
  await runMarketReferenceRefresh(w.app, async () => ({ bidMicro: r('101.00'), askMicro: r('102.00'), source: 'market: test books' }));
  await runAs(w.app, setPricingPolicy(w.owner.actor), w.owner.ref, 'pricing.set_policy', { expectedPolicyId: (await currentPricingPolicy(w.app)).id, reason: 'automatic prices', autoQuote: true });
  s1 = await traderClient(w, 'Meera Seller');
  s2 = await traderClient(w, 'Ravi Seller');
  b2 = await traderClient(w, 'Kiran Buyer');
  priya = await traderClient(w, 'Priya Seller');
  arjun = await traderClient(w, 'Arjun Seller');
  dev = await traderClient(w, 'Dev Seller');
  clock = await w.t.pinnedClock();
  await moveTo(-120);
});
afterAll(async () => w.close());

describe('Bhai ka Bazaar', () => {
  let buyId: string;
  let s1Id: string;
  let s2Id: string;

  it('is off until the owner switches it on, and needs clients meeting clients', async () => {
    const buy = await askAs(w.acceptor, { direction: 'BUY_USDT', walletId: w.walletId, fixedSide: 'BASE', amount: '400' });
    expect(buy.outcome).toMatchObject({ kind: 'WAITING' });
    buyId = buy.requestId;
    expect(await bazaarViewOf(clock.db, buyId)).toMatchObject({ on: false, blocked: 'OFF', seat: null, offer: null });
    await expect(seat(w.acceptor, buyId)).rejects.toMatchObject({ code: 'BAZAAR_OFF' });
    await expect(runAs(clock.db, setPeerPolicy(w.owner.actor), w.owner.ref, 'peer_policy.set', { enabled: false, bazaar: true })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await runAs(clock.db, setPeerPolicy(w.owner.actor), w.owner.ref, 'peer_policy.set', { enabled: true, bazaar: true });
    expect(await sweep()).toMatchObject({ session: null, met: 0, invited: 0, reminded: 0, failures: [] });
  });

  it('shows a waiting request its seat: the next session, and the market’s price 1% to the worse as its bound', async () => {
    const view = await bazaarViewOf(clock.db, buyId);
    expect(view).toEqual({
      on: true, at: session.toISOString(), openNow: false, seat: null, blocked: null,
      // The ask is ₹102: a buyer's seat is never above ₹103.02 unless it named its own price.
      offer: { bound: '103.020000', own: false },
      others: { clients: 0, usdt: '0' },
    });
  });

  it('a seat is a decider’s: one who may not accept prices cannot take it', async () => {
    await expect(seat(w.viewer, buyId)).rejects.toMatchObject({ code: 'NOT_AUTHORIZED_TO_ACCEPT' });
  });

  it('the buyer takes its seat at the bound it was shown, and waits a week; two sellers take theirs at the bid less 1%', async () => {
    const out = await seat(w.acceptor, buyId, '103.02');
    expect(out).toMatchObject({ at: session.toISOString(), bound: '103.020000', already: false });
    const b = await requestOf(buyId);
    expect(b).toMatchObject({ bazaar_seat_by: w.acceptor.userId, target_rate_micro: r('103.02'), wait_hours: 168 });
    expect(b.waiting_until!.getTime() - b.waiting_since!.getTime()).toBe(168 * 3_600_000);
    // Taking it again changes nothing.
    expect(await seat(w.acceptor, buyId)).toMatchObject({ already: true });

    s1Id = (await askAs(s1.admin, { direction: 'SELL_USDT', fixedSide: 'BASE', amount: '300', bankAccountId: s1.bankAccountId })).requestId;
    s2Id = (await askAs(s2.admin, { direction: 'SELL_USDT', fixedSide: 'BASE', amount: '100', bankAccountId: s2.bankAccountId })).requestId;
    expect(await seat(s1.admin, s1Id)).toMatchObject({ bound: '99.990000' });
    expect(await seat(s2.admin, s2Id)).toMatchObject({ bound: '99.990000' });
    expect((await bazaarViewOf(clock.db, buyId)).others).toEqual({ clients: 2, usdt: '400' });
    expect((await bazaarViewOf(clock.db, s1Id)).others).toEqual({ clients: 1, usdt: '400' });
    expect(await bazaarSummary(clock.db)).toMatchObject({ on: true, next: session.toISOString(), seats: { buyers: 1, sellers: 2 } });
  });

  it('leaving a seat keeps the request, its price and its wait; it can be taken again', async () => {
    expect(await runAs(clock.db, leaveSeat(s2.admin.actor), s2.admin.ref, 'bazaar.leave_seat', { requestId: s2Id })).toEqual({ left: true });
    expect(await requestOf(s2Id)).toMatchObject({ status: 'OPEN', bazaar_seat_by: null, bazaar_seat_at: null, target_rate_micro: r('99.99'), wait_hours: 168 });
    await seat(s2.admin, s2Id);
  });

  it('an hour before, a seller whose request went unserved is invited — not one who turned Bhai off, not twice', async () => {
    for (const who of [priya, arjun]) {
      const gone = await askAs(who.admin, { direction: 'SELL_USDT', fixedSide: 'BASE', amount: '200', bankAccountId: who.bankAccountId });
      await runAs(clock.db, withdrawRequest(who.admin.actor), who.admin.ref, 'request.withdraw', { requestId: gone.requestId });
    }
    await runAs(clock.db, setRobotConsent(arjun.admin.actor), arjun.admin.ref, 'robot.consent_set', { outreach: 'NONE' });
    // The usual way a request goes unserved: it waited its hour and nobody priced it — the system closed it, declined.
    const lapsed = await askAs(dev.admin, { direction: 'SELL_USDT', fixedSide: 'BASE', amount: '150', bankAccountId: dev.bankAccountId });
    await runAs(clock.db, setWait(dev.admin.actor), dev.admin.ref, 'request.set_wait', { requestId: lapsed.requestId, hours: 1 });
    await moveTo(-59);
    await runWaitingSweep(clock.db);
    expect(await requestOf(lapsed.requestId)).toMatchObject({ status: 'DECLINED', status_reason: WAIT_ENDED_TEXT });
    expect(await sweep()).toMatchObject({ invited: 2, reminded: 0, met: 0, failures: [] });
    expect(await sweep()).toMatchObject({ invited: 0 });
    const invites = await events(['bazaar.invite']);
    expect(invites.map((e) => e.aggregateId).sort()).toEqual([priya.clientId, dev.clientId].sort());
    await tellAll(['bazaar.invite']);
    const note = (await inboxOf(priya.clientId)).find((n) => n.kind === 'BAZAAR_INVITE')!;
    expect(note.title).toMatch(/^1 buyer want 400 USDT at \d\d:00 IST$/);
    expect(note.body).toContain('take a seat');
    expect(note.href).toBe('/exchange?direction=sell');
    expect(await inboxOf(arjun.clientId)).toEqual([]);
  });

  it('a quarter of an hour before, every seat is told — once', async () => {
    await moveTo(-14);
    expect(await sweep()).toMatchObject({ reminded: 3, met: 0 });
    expect(await sweep()).toMatchObject({ reminded: 0 });
    await tellAll(['bazaar.soon']);
    const soon = (await inboxOf(w.clientId)).find((n) => n.kind === 'BAZAAR_SOON')!;
    expect(soon.title).toMatch(/^Bazaar at \d\d:00 IST — you’re in$/);
    expect(soon.body).toBe('Your seat: buy 400 USDT, never above ₹103.02. When Bhai finds your seller the deal starts by itself — you pay only after their USDT is in escrow. Keep your phone near.');
    const seller = (await inboxOf(s1.clientId)).find((n) => n.kind === 'BAZAAR_SOON')!;
    expect(seller.body).toMatch(/^Your seat: sell 300 USDT, never below ₹99\.99\. When Bhai finds your buyer/);
  });

  it('at the minute, the buyer meets the best seated seller and the deal starts on both seats — no second yes', async () => {
    await runAs(clock.db, subscribePush(s1.admin.actor), s1.admin.ref, 'push.subscribe', {
      endpoint: 'https://fcm.googleapis.com/fcm/send/meera-1', p256dh: 'B'.repeat(87), auth: 'A'.repeat(22), userAgent: 'test',
    });
    await moveTo(1);
    const out = await sweep();
    expect(out).toMatchObject({ session: session.toISOString(), met: 1, dealt: 1, failures: [] });
    const m = await clock.db.selectFrom('peer_match').selectAll().where('taker_request_id', '=', buyId).executeTakeFirstOrThrow();
    // The larger seller at the same rate; the middle of the market, the fee between them — a buyer's ₹101.63.
    expect(m).toMatchObject({
      status: 'STARTED', bazaar_at: session, maker_request_id: s1Id, direction: 'BUY_USDT', halfway: false,
      taker_yes_by: w.acceptor.userId, maker_yes_by: s1.admin.userId, taker_rate_micro: r('101.63'), maker_rate_micro: r('101.37'),
    });
    // A newcomer's deal: ₹25,000 at most, so less than the 400 asked.
    expect(m.inr_minor).toBeLessThanOrEqual(Money.parse('25000', 'INR').minor);
    const quote = await clock.db.selectFrom('quote').selectAll().where('id', '=', m.quote_id!).executeTakeFirstOrThrow();
    expect(quote).toMatchObject({ status: 'ACCEPTED', accepted_via: 'STANDING', accepted_by_user_id: w.acceptor.userId });
    const order = await clock.db.selectFrom('trader_order').selectAll().where('id', '=', m.order_id!).executeTakeFirstOrThrow();
    expect(order).toMatchObject({ status: 'IN_PROGRESS', accepted_by: s1.admin.userId });
    expect(await requestOf(buyId)).toMatchObject({ status: 'ACCEPTED' });
    expect(await requestOf(s1Id)).toMatchObject({ status: 'MATCHED' });
    // What the deal left of each keeps its seat and its place in line.
    for (const id of [buyId, s1Id]) {
      const before = await requestOf(id);
      const rest = await clock.db.selectFrom('trade_request').selectAll().where('continues_request_id', '=', id).executeTakeFirstOrThrow();
      expect(rest).toMatchObject({ status: 'OPEN', bazaar_seat_by: before.bazaar_seat_by, bazaar_seat_at: before.bazaar_seat_at, target_rate_micro: before.target_rate_micro, wait_hours: 168 });
    }
    // Neither was asked anything: no offer to start, no "we asked the seller".
    expect(await events(['peer.offered', 'peer.waiting'], m.id)).toEqual([]);
    await tellAll(['peer.deal_started']);
    const sellerNote = (await inboxOf(s1.clientId)).find((n) => n.kind === 'PEER_DEAL_STARTED')!;
    expect(sellerNote.title).toBe('Bazaar: Bhai found your buyer');
    expect(sellerNote.href).toMatch(/^\/deals\/TO-/);
    const buyerNote = (await inboxOf(w.clientId)).find((n) => n.kind === 'PEER_DEAL_STARTED')!;
    expect(buyerNote.title).toBe('Bazaar: Bhai found your seller');
    expect(buyerNote.body).toContain('₹101.63');
    expect(buyerNote.href).toMatch(/^\/trades\//);
    // The seller's phone rings: its USDT to escrow is the deal's first step.
    const phone = new FakeWebPush();
    for (const e of await events(['peer.deal_started'], m.id)) await pushInboxHandler(clock.db, phone).run(e);
    expect(phone.sent.map((x) => ({ endpoint: x.target.endpoint, title: x.message.title, call: x.message.call }))).toEqual([
      { endpoint: 'https://fcm.googleapis.com/fcm/send/meera-1', title: 'Bazaar: Bhai found your buyer', call: true },
    ]);
  });

  it('the seller funds its escrow straight from an exchange’s wallet and it counts; someone else’s wallet is a case (TD-52)', async () => {
    const m = await clock.db.selectFrom('peer_match').select(['order_id']).where('taker_request_id', '=', buyId).executeTakeFirstOrThrow();
    const order = await clock.db.selectFrom('trader_order').select(['ref', 'route_obligation_id']).where('id', '=', m.order_id!).executeTakeFirstOrThrow();
    const { address, amount } = await runAs(clock.db, orderDeliveryAddress(s1.admin.actor, w.traderDeps), s1.admin.ref, 'trader_order.delivery_address', { ref: order.ref });
    const send = async (from: string, value: string) => {
      const receipt = w.chain.add({ from, to: address, amountMinor: usdt(value) });
      await runAs(clock.db, submitTxForVerification(w.settlementOp.actor, w.settlementDeps), w.settlementOp.ref, 'crypto.submit_tx_for_verification', { txHash: receipt.txHash, logIndex: receipt.logIndex });
      return clock.db.selectFrom('crypto_transfer').select(['id', 'payer_type']).where('tx_hash', '=', receipt.txHash.toLowerCase()).executeTakeFirstOrThrow();
    };
    // A wallet another client has on file is that client's money reaching this address: a case for the desk, nothing counted.
    const stray = await send(s2.walletAddress, '1');
    expect(stray.payer_type).toBe('UNKNOWN');
    expect(await clock.db.selectFrom('exception_case').select(['type', 'details']).where('subject_id', '=', stray.id).execute())
      .toEqual([{ type: 'USDT_UNEXPECTED_SENDER', details: expect.objectContaining({ reason: 'DELIVERY_FROM_ANOTHER_PARTY' }) }]);
    // An exchange's hot wallet — on nobody's file — is the seller sending from where its USDT is kept: the escrow is funded.
    const fromExchange = await send(encodeTronAddress(randomBytes(20)), amount);
    expect(fromExchange.payer_type).toBe('ROUTE');
    await runTronConfirm(clock.db, { chain: w.chain, providers: [] });
    expect(await clock.db.selectFrom('route_settlement').select(['status', 'amount_minor']).where('route_obligation_id', '=', order.route_obligation_id).execute())
      .toEqual([{ status: 'CONFIRMED', amount_minor: usdt(amount) }]);
  });

  it('a buyer deals once a session: its rest waits for the next, even with a free seller seated', async () => {
    const out = await sweep();
    expect(out).toMatchObject({ met: 0, failures: [] });
    expect(await requestOf(s2Id)).toMatchObject({ status: 'OPEN' });
  });

  it('a buyer who sits during the session meets the free seller; the one in a deal is not offered', async () => {
    const buy = await askAs(b2.admin, { direction: 'BUY_USDT', walletId: b2.walletId, fixedSide: 'BASE', amount: '90' });
    await seat(b2.admin, buy.requestId);
    expect(await sweep()).toMatchObject({ met: 1, dealt: 1, failures: [] });
    const m = await clock.db.selectFrom('peer_match').selectAll().where('taker_request_id', '=', buy.requestId).executeTakeFirstOrThrow();
    expect(m).toMatchObject({ status: 'STARTED', maker_request_id: s2Id, bazaar_at: session });
  });

  it('the database keeps a Bazaar meeting’s start to its seller’s seat (IX152)', async () => {
    const m = await clock.db.selectFrom('peer_match').select('id').where('taker_request_id', '=', buyId).executeTakeFirstOrThrow();
    await expect(sql`update peer_match set maker_yes_by = ${w.acceptor.userId} where id = ${m.id}`.execute(clock.db)).rejects.toMatchObject({ code: 'IX152' });
  });

  it('when the hour is over the session closes, and each seat it did not deal is told once that it is kept', async () => {
    await moveTo(61);
    const out = await sweep();
    expect(out).toMatchObject({ session: null, closed: 1, met: 0, failures: [] });
    // The buyer's rest and the first seller's rest are still seated.
    expect(out.carried).toBe(2);
    expect(await sweep()).toMatchObject({ closed: 0, carried: 0 });
    const row = await clock.db.selectFrom('bazaar_session').selectAll().where('opens_at', '=', session).executeTakeFirstOrThrow();
    expect(row).toMatchObject({ deals: 2, seats: 2 });
    expect(row.usdt_minor).toBeGreaterThan(usdt('300'));
    await tellAll(['bazaar.carried']);
    const kept = (await inboxOf(w.clientId)).find((n) => n.kind === 'BAZAAR_CARRIED')!;
    expect(kept.title).toMatch(/^Your seat is kept for \d\d:00 IST$/);
    expect(kept.body).toMatch(/^No seller met your price in this Bazaar\./);
    expect((await bazaarSummary(clock.db)).recent).toEqual([expect.objectContaining({ at: session.toISOString(), deals: 2, kept: 2 })]);
  });

  it('switched off, nothing runs and no seat is offered', async () => {
    await runAs(clock.db, setPeerPolicy(w.owner.actor), w.owner.ref, 'peer_policy.set', { enabled: true, bazaar: false });
    const rest = await clock.db.selectFrom('trade_request').select('id').where('continues_request_id', '=', buyId).executeTakeFirstOrThrow();
    expect(await bazaarViewOf(clock.db, rest.id)).toMatchObject({ on: false, seat: expect.anything() });
    expect(await runBazaar(clock.db, accept)).toEqual({ session: null, invited: 0, reminded: 0, met: 0, dealt: 0, closed: 0, carried: 0, failures: [] });
  });
});
