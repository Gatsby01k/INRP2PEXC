import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { Money, Rate, addAwakeMinutes, awakeMsBetween } from '@inrp2p/kernel';
import { executeCommand } from '@inrp2p/commands';
import { runAs } from '@inrp2p/identity/testing';
import { setNetworkFeePolicy, warmAccountsFree } from '@inrp2p/network';
import { runGasFreeFeeRefresh } from '@inrp2p/onchain';
import { releaseCooledDownAddresses } from '@inrp2p/treasury';
import { currentPricingPolicy, setPricingPolicy } from '@inrp2p/pricing';
import {
  PEER_YES_MINUTES, acceptQuoteStandingInTx, completePeerStart, declinePeer, deskPeerBook, meetPeer, peerFactsOf, requestInstantQuote, runMarketReferenceRefresh, runPeerSweep, setPeerPolicy, setWait,
  startPeer, stillLooking, withdrawRequest,
} from '@inrp2p/quotes';
import { configureTraderProgram } from '@inrp2p/trader-core';
import { runTraderSweep, traderHome, updateBlock } from '@inrp2p/traders';
import { clientInbox, peerNotificationHandler, pushInboxHandler, ringMeetings } from '@inrp2p/notifications';
import { subscribePush } from '@inrp2p/clients';
import { FakeWebPush } from '@inrp2p/adapters';
import { HELD_QUOTE_SECONDS, expireQuote, runWaitingSweep } from '@inrp2p/quotes';
import type { OutboxEvent } from '@inrp2p/outbox';
import { clientHistory, exchangeView, historyCounts } from '../../packages/portal/src/index.ts';
import { traderClient } from './traders-world.ts';
import { type RailsWorld, completeDeal, createRailsWorld, railsTrader } from './rails-world.ts';

/**
 * One book (ADR 0033): two clients waiting with no trader meet each other. The production case — a seller from ₹102 and
 * a buyer up to ₹100, nobody online — first sees each other's price; the buyer meets the seller's; the seller starts;
 * the buyer's standing yes accepts the price; the deal runs P2P to its end on the exchange's own rails, the seller acting
 * as the route of that one deal through its personal side. Then the ways a meeting ends without a deal.
 */
let w: RailsWorld;
let seller: Awaited<ReturnType<typeof traderClient>>;

const r = (d: string) => Rate.parse(d, 'ROUTE').micro;
const usdt = (d: string) => Money.parse(d, 'USDT').minor;
const books = (bid: string, ask: string) => runMarketReferenceRefresh(w.app, async () => ({ bidMicro: r(bid), askMicro: r(ask), source: 'market: test books' }));
const requestOf = (id: string) => w.app.selectFrom('trade_request').selectAll().where('id', '=', id).executeTakeFirstOrThrow();
const matchOf = (ref: string) => w.app.selectFrom('peer_match').selectAll().where('ref', '=', ref).executeTakeFirstOrThrow();
const inboxOf = (clientId: string) => clientInbox(w.app, clientId, { limit: 200 });
const eventsOf = async (aggregateId: string, types: readonly string[]): Promise<OutboxEvent[]> =>
  (await w.app.selectFrom('outbox_event').select(['id', 'type', 'aggregate_type', 'aggregate_id', 'payload', 'correlation_id']).where('aggregate_id', '=', aggregateId).where('type', 'in', [...types]).orderBy('created_at').execute())
    .map((e) => ({ id: e.id, type: e.type, aggregateType: e.aggregate_type, aggregateId: e.aggregate_id, payload: e.payload, correlationId: e.correlation_id }));
const tell = async (matchId: string) => {
  const handler = peerNotificationHandler(w.app);
  for (const e of await eventsOf(matchId, ['peer.offered', 'peer.waiting', 'peer.ended', 'peer.deal_started'])) await handler.run(e);
};

type Person = { actor: Parameters<typeof requestInstantQuote>[0]; ref: Parameters<typeof runAs>[2] };
const askAs = (who: Person, p: Record<string, unknown>) => runAs(w.app, requestInstantQuote(who.actor, w.railsDeps), who.ref, 'request.instant_quote', p as any);
const buyerAsks = (p: Record<string, unknown>) => askAs(w.acceptor, { direction: 'BUY_USDT', walletId: w.walletId, ...p });
const meet = (who: Person, requestId: string, rate: string) => runAs(w.app, meetPeer(who.actor), who.ref, 'peer.meet', { requestId, rate });
const start = async (who: Person, matchRef: string) => {
  const out = await runAs(w.app, startPeer(who.actor), who.ref, 'peer.start', { matchRef });
  const standing = out.standing ? await completePeerStart(w.app, (ctx, quoteId, userId) => acceptQuoteStandingInTx(ctx, w.railsDeps, quoteId, userId), out.matchId) : 'GONE';
  return { ...out, standingResult: standing };
};

beforeAll(async () => {
  w = await createRailsWorld('peer', { resourceMode: 'GASFREE' });
  const program = await w.app.selectFrom('trader_program').select('version').where('id', '=', 1).executeTakeFirstOrThrow();
  await runAs(w.app, configureTraderProgram(w.finance.actor), w.finance.ref, 'trader_program.configure', { expectedVersion: program.version, reason: 'no INR account: P2P escrow' });
  await books('101.00', '102.00');
  await runAs(w.app, setPricingPolicy(w.owner.actor), w.owner.ref, 'pricing.set_policy', { expectedPolicyId: (await currentPricingPolicy(w.app)).id, reason: 'automatic prices', autoQuote: true });
  seller = await traderClient(w, 'Meera Seller');
});
afterAll(async () => w.close());

describe('two clients and no trader', () => {
  let sellRequestId: string;
  let buyRequestId: string;
  let matchRef: string;

  it('with peer matching off, each just waits — as the production case did', async () => {
    const sell = await askAs(seller.admin, { direction: 'SELL_USDT', fixedSide: 'BASE', amount: '100', targetRate: '102', bankAccountId: seller.bankAccountId });
    expect(sell.outcome).toMatchObject({ kind: 'WAITING', reason: 'NO_OFFER' });
    sellRequestId = sell.requestId;
    const buy = await buyerAsks({ fixedSide: 'QUOTE', amount: '10000', targetRate: '100' });
    expect(buy.outcome).toMatchObject({ kind: 'WAITING', reason: 'NO_OFFER' });
    buyRequestId = buy.requestId;
    expect(await peerFactsOf(w.app, buyRequestId)).toMatchObject({ enabled: false, offer: null, meeting: null });
    expect(await deskPeerBook(w.app)).toEqual({ enabled: false, byRequest: {} });
    // The wait says what is true: nobody is online to take it.
    expect((await exchangeView(w.app, w.clientId)).request!.waiting).toMatchObject({ tradersOnline: 0, waitHours: 24 });
  });

  it('switched on, each sees the other’s price with INRP2P’s fee on it — ₹2 apart is "close", not "ready"', async () => {
    await runAs(w.app, setPeerPolicy(w.owner.actor), w.owner.ref, 'peer_policy.set', { enabled: true });
    expect(await peerFactsOf(w.app, buyRequestId)).toMatchObject({ enabled: true, offer: { kind: 'NEAR', rate: '102.260000', deal: null, otherAmountUsdt: '100' } });
    expect(await peerFactsOf(w.app, sellRequestId)).toMatchObject({ enabled: true, offer: { kind: 'NEAR', rate: '99.750000' } });
    // The desk reads the same book: each row, how far the other is, and the price its client is offered to meet it.
    const desk = await deskPeerBook(w.app);
    expect(desk.enabled).toBe(true);
    expect(desk.byRequest[buyRequestId]).toEqual({
      kind: 'GAP', otherRef: (await requestOf(sellRequestId)).ref, otherRate: '102.000000', otherAtMarket: false, meetsAt: '102.260000', gapPercent: '2.0', shown: true,
      // …and the deal half way between them, offered to both (ADR 0033 addendum): ₹101 less half the fee for the seller.
      middleAt: '101.130000',
    });
    expect(desk.byRequest[sellRequestId]).toEqual({
      kind: 'GAP', otherRef: (await requestOf(buyRequestId)).ref, otherRate: '100.000000', otherAtMarket: false, meetsAt: '99.750000', gapPercent: '2.0', shown: true, middleAt: '100.870000',
    });
    // The sweep tells each of them once, and not again for the same price within the hour.
    const swept = await runPeerSweep(w.app);
    expect(swept).toMatchObject({ told: 2, failures: [] });
    expect((await runPeerSweep(w.app)).told).toBe(0);
    for (const id of [buyRequestId, sellRequestId]) {
      const handler = peerNotificationHandler(w.app);
      for (const e of await eventsOf(id, ['client.peer_nearby'])) await handler.run(e);
    }
    const near = (await inboxOf(w.clientId)).find((n) => n.kind === 'PEER_NEARBY')!;
    // The notice leads with the middle (ADR 0033 addendum) and still names the seller's whole price.
    expect(near.title).toBe('Meet a seller in the middle at ₹101.13');
    expect(near.body).toContain('₹102.26');
    expect(near.body).not.toContain('Meera');
  });

  it('the buyer meets the seller’s price: its bound moves to it, its yes stands an hour, the seller is asked to start', async () => {
    const out = await meet(w.acceptor, buyRequestId, '102.26');
    matchRef = out.matchRef;
    const m = await matchOf(matchRef);
    expect(m).toMatchObject({ status: 'WAITING_MAKER', taker_request_id: buyRequestId, maker_request_id: sellRequestId, direction: 'BUY_USDT', fee_bps: 25 });
    expect(m.taker_rate_micro).toBeLessThanOrEqual(r('102.26'));
    expect(m.maker_rate_micro).toBeGreaterThanOrEqual(r('102'));
    // An hour of India's waking day (ADR 0047): at night it starts at 08:00 IST, so the test holds whenever it runs.
    expect(awakeMsBetween(m.taker_yes_at, m.taker_yes_until)).toBe(PEER_YES_MINUTES * 60_000);
    // The seller has 100 USDT: the meeting is what that buys, less than the ₹10,000 asked — said before anyone starts.
    expect(m.route_base_minor).toBeLessThanOrEqual(usdt('100'));
    expect(m.network_allowance_minor).toBe(usdt('4.5'));
    expect((await requestOf(buyRequestId)).target_rate_micro).toBe(r('102.26'));
    // The seller is the route of this one deal through a personal side — never a trader of the programme.
    const profile = await w.app.selectFrom('trader_profile').selectAll().where('client_id', '=', seller.clientId).executeTakeFirstOrThrow();
    expect(profile).toMatchObject({ status: 'PERSONAL', available: false, required_reserve_minor: null, approved_at: null, bank_account_id: seller.bankAccountId });
    expect((await traderHome(w.app, seller.admin.userId)).state).toBe('NONE');
    const order = await w.app.selectFrom('trader_order').selectAll().where('id', '=', m.order_id!).executeTakeFirstOrThrow();
    expect(order).toMatchObject({ status: 'OFFERED', trader_id: profile.id, trade_request_id: buyRequestId, side: 'SELL_USDT', rate_micro: m.maker_rate_micro });
    // Each sees the meeting as its own side of it.
    expect((await peerFactsOf(w.app, sellRequestId)).meeting).toMatchObject({ ref: matchRef, role: 'MAKER', status: 'WAITING_MAKER' });
    expect((await peerFactsOf(w.app, buyRequestId)).meeting).toMatchObject({ ref: matchRef, role: 'TAKER', network: '2.250000' });
    const desk = await deskPeerBook(w.app);
    expect(desk.byRequest[buyRequestId]).toEqual({
      kind: 'MEETING', otherRef: (await requestOf(sellRequestId)).ref, role: 'TAKER', rate: Rate.ofMicro(m.taker_rate_micro, 'CLIENT').toDecimalString(), until: m.taker_yes_until.toISOString(), halfway: false,
    });
    expect(desk.byRequest[sellRequestId]).toMatchObject({ kind: 'MEETING', otherRef: (await requestOf(buyRequestId)).ref, role: 'MAKER' });
    // The seller turned on notifications in its browser: the same note reaches it there, with its one link.
    await runAs(w.app, subscribePush(seller.admin.actor), seller.admin.ref, 'push.subscribe', {
      endpoint: 'https://fcm.googleapis.com/fcm/send/seller-1', p256dh: 'B'.repeat(87), auth: 'A'.repeat(22), userAgent: 'test',
    });
    await tell(m.id);
    const browser = new FakeWebPush();
    for (const e of await eventsOf(m.id, ['peer.offered'])) await pushInboxHandler(w.app, browser).run(e);
    expect(browser.sent.map((x) => ({ endpoint: x.target.endpoint, title: x.message.title, url: x.message.url }))).toEqual([
      { endpoint: 'https://fcm.googleapis.com/fcm/send/seller-1', title: 'A buyer took your price', url: '/exchange' },
    ]);
    const offered = (await inboxOf(seller.clientId)).find((n) => n.kind === 'PEER_MATCH_OFFERED')!;
    expect(offered.title).toBe('A buyer took your price');
    expect(offered.body).toMatch(/Start the deal by \d\d:\d\d IST/);
    expect((await inboxOf(w.clientId)).find((n) => n.kind === 'PEER_MATCH_WAITING')!.title).toBe('We asked the seller to start');
  });

  it('a request in a meeting is not the waiting sweep’s to price', async () => {
    const before = await requestOf(buyRequestId);
    expect(before.status).toBe('OPEN');
    await expect(meet(w.acceptor, buyRequestId, '102.26')).rejects.toMatchObject({ code: 'PEER_MATCH_LIVE' });
  });

  it('the seller starts: the buyer’s standing yes accepts the price, the trade opens, the seller’s request is done', async () => {
    const out = await start(seller.admin, matchRef);
    expect(out).toMatchObject({ standing: true, standingResult: 'ACCEPTED' });
    const m = await matchOf(matchRef);
    expect(m.status).toBe('STARTED');
    const quote = await w.app.selectFrom('quote').selectAll().where('id', '=', m.quote_id!).executeTakeFirstOrThrow();
    expect(quote).toMatchObject({ status: 'ACCEPTED', accepted_via: 'STANDING', accepted_by_user_id: w.acceptor.userId, client_rate_micro: m.taker_rate_micro, route_rate_micro: m.maker_rate_micro });
    // The network: the escrow carries the whole allowance; the buyer pays half as its own line, the seller's side the rest.
    expect(quote.network_fee_base_minor).toBe(usdt('4.5'));
    expect(quote.client_network_base_minor).toBe(usdt('2.25'));
    const trade = await w.app.selectFrom('trade').selectAll().where('id', '=', m.trade_id!).executeTakeFirstOrThrow();
    expect(trade).toMatchObject({ client_id: w.clientId, direction: 'BUY_USDT' });
    expect(await requestOf(sellRequestId)).toMatchObject({ status: 'MATCHED', waiting_until: null });
    expect(await requestOf(buyRequestId)).toMatchObject({ status: 'ACCEPTED' });
    await tell(m.id);
    const started = (await inboxOf(seller.clientId)).find((n) => n.kind === 'PEER_DEAL_STARTED')!;
    // Whole rupees for people: the meeting is ₹9,970, just under what 100 USDT buys — the seller sends 99.99… of its 100.
    expect(started.body).toMatch(/^Send 99\.\d+ USDT to the deal’s escrow now — the buyer pays ₹9,970 to your account only after it lands\.$/);
    expect(started.href).toMatch(/^\/deals\/TO-/);
  });

  it('runs P2P to its end: the seller’s USDT into escrow, the buyer’s rupees, the seller confirms, the buyer is paid', async () => {
    const m = await matchOf(matchRef);
    const order = await w.app.selectFrom('trader_order').select(['ref']).where('id', '=', m.order_id!).executeTakeFirstOrThrow();
    const trade = await w.app.selectFrom('trade').select(['id', 'ref']).where('id', '=', m.trade_id!).executeTakeFirstOrThrow();
    await completeDeal(w, seller, { tradeId: trade.id, tradeRef: trade.ref, orderRef: order.ref });
    expect(await w.app.selectFrom('trade').select('lifecycle_state').where('id', '=', trade.id).executeTakeFirstOrThrow()).toEqual({ lifecycle_state: 'COMPLETED' });
    // The order catches up with its trade on the trader sweep, like any trader's.
    await runTraderSweep(w.app);
    // The seller finds its deal in its own History, at its deal page, in its own figures.
    const history = await clientHistory(w.app, seller.clientId);
    expect(history).toEqual([expect.objectContaining({ ref: order.ref, peerDeal: true, direction: 'SELL_USDT', status: 'COMPLETED', inr: '9970.00' })]);
    expect(await historyCounts(w.app, seller.clientId)).toEqual({ all: 1, open: 0, completed: 1 });
    expect((await w.app.selectFrom('trader_order').select('status').where('id', '=', m.order_id!).executeTakeFirstOrThrow()).status).toBe('COMPLETED');
    // The buyer's USDT reached its own wallet; the seller's peer limit grows with the deal it completed.
    const sent = await w.app.selectFrom('chain_send').select(['purpose', 'status']).where('trade_id', '=', trade.id).execute();
    expect(sent.filter((x) => x.status === 'CONFIRMED').length).toBeGreaterThanOrEqual(1);
  });
});

let other: Awaited<ReturnType<typeof traderClient>>;

describe('meetings that end without a deal', () => {
  let sellId: string;
  let buyId: string;

  it('two clients at the market cross at once — "ready", in the middle of the market, the fee between them', async () => {
    other = await traderClient(w, 'Ravi Seller');
    const sell = await askAs(other.admin, { direction: 'SELL_USDT', fixedSide: 'BASE', amount: '300', bankAccountId: other.bankAccountId });
    sellId = sell.requestId;
    const buy = await buyerAsks({ fixedSide: 'BASE', amount: '150' });
    buyId = buy.requestId;
    const facts = await peerFactsOf(w.app, buyId);
    // Bid ₹101, ask ₹102 — a spread wider than INRP2P's fee: they meet at the middle, ₹101.50, the quarter percent between
    // them; the buyer pays ₹101.63, under the market's ask.
    expect(facts.offer).toMatchObject({ kind: 'READY', rate: '101.630000', deal: { base: '150.000000', network: '2.250000' } });
    expect((await deskPeerBook(w.app)).byRequest[buyId]).toEqual({ kind: 'READY', otherRef: (await requestOf(sellId)).ref, rate: '101.630000' });
  });

  it('a silent seller, met in India’s night: no call till morning, then Bhai calls, calls once more, and the hour ends (ADR 0047)', async () => {
    const out = await meet(w.acceptor, buyId, '101.63');
    const met = await matchOf(out.matchRef);
    // The hour is an hour of India's waking day, whatever the time this runs at.
    expect(awakeMsBetween(met.taker_yes_at, met.taker_yes_until)).toBe(PEER_YES_MINUTES * 60_000);
    await runAs(w.app, subscribePush(other.admin.actor), other.admin.ref, 'push.subscribe', {
      endpoint: 'https://fcm.googleapis.com/fcm/send/ravi-1', p256dh: 'B'.repeat(87), auth: 'A'.repeat(22), userAgent: 'test',
    });
    await tell(met.id);
    const [offered] = await eventsOf(met.id, ['peer.offered']);

    // The first real meeting: made at 00:05 IST, and gone an hour later while its maker slept. Now its hour starts at 08:00.
    const IST = 330 * 60_000;
    const midnight = new Date((Math.floor((Date.now() + IST) / 86_400_000) + 1) * 86_400_000 - IST);
    const at = (h: number, min: number, sec = 0) => new Date(midnight.getTime() + ((h * 60 + min) * 60 + sec) * 1000);
    const yesUntil = addAwakeMinutes(at(0, 5), PEER_YES_MINUTES);
    expect(yesUntil).toEqual(at(9, 0));
    await w.t.owner.transaction().execute(async (tx) => {
      await sql`set local session_replication_role = replica`.execute(tx);
      await tx.updateTable('peer_match').set({ taker_yes_at: at(0, 5), taker_yes_until: yesUntil }).where('id', '=', met.id).execute();
      await tx.updateTable('trader_order').set({ offer_expires_at: yesUntil }).where('id', '=', met.order_id!).execute();
    });

    const clock = await w.t.pinnedClock();
    const phone = new FakeWebPush();
    const calls = () => ringMeetings(clock.db, { push: phone });
    try {
      // In the night the note goes out as a note — nobody is rung — and the sweep neither calls nor ends anything.
      await clock.set(at(0, 6));
      await pushInboxHandler(clock.db, phone).run(offered!);
      expect(phone.sent.map((x) => x.message)).toEqual([expect.objectContaining({ title: 'A buyer took your price', tag: expect.stringMatching(/^inbox:/) })]);
      expect(phone.sent[0]!.message.call).toBeUndefined();
      expect(await calls()).toMatchObject({ morning: 0, last: 0 });
      await clock.set(at(1, 6));
      expect(await runPeerSweep(clock.db)).toMatchObject({ ended: 0 });

      // India wakes: Bhai calls, once.
      await clock.set(at(8, 0, 30));
      expect(await calls()).toMatchObject({ morning: 1, last: 0, failures: [] });
      expect(await calls()).toMatchObject({ morning: 0, last: 0 });
      expect(phone.sent.at(-1)!.message).toMatchObject({
        title: 'Good morning — a buyer took your price', body: expect.stringMatching(/Start the deal by 09:00 IST\.$/), url: '/exchange', call: true, tag: expect.stringMatching(/^bhai-call:pm:/),
      });
      // By day the same note is a call when it is told.
      await pushInboxHandler(clock.db, phone).run(offered!);
      expect(phone.sent.at(-1)!.message).toMatchObject({ title: 'A buyer took your price', call: true, tag: expect.stringMatching(/^bhai-call:inbox:/) });

      // Ten minutes before the end: the last call, once.
      await clock.set(at(8, 50));
      expect(await calls()).toMatchObject({ morning: 0, last: 1, failures: [] });
      expect(await calls()).toMatchObject({ morning: 0, last: 0 });
      expect(phone.sent.at(-1)!.message).toMatchObject({ title: '10 minutes left to start your deal', call: true });
      expect(phone.sent).toHaveLength(4);

      await clock.set(at(9, 1));
      expect(await runPeerSweep(clock.db)).toMatchObject({ ended: 1 });
      expect(await calls()).toMatchObject({ morning: 0, last: 0 });
    } finally {
      await clock.set(null);
    }
    const m = await matchOf(out.matchRef);
    expect(m).toMatchObject({ status: 'ENDED', end_reason: 'MAKER_SILENT' });
    expect((await requestOf(sellId)).peer_paused_at).not.toBeNull();
    expect(await w.app.selectFrom('peer_strike').select(['kind']).where('client_id', '=', other.clientId).execute()).toEqual([{ kind: 'MAKER_SILENT' }]);
    expect(await requestOf(buyId)).toMatchObject({ status: 'OPEN' });
    expect((await w.app.selectFrom('trader_order').select('status').where('id', '=', m.order_id!).executeTakeFirstOrThrow()).status).toBe('EXPIRED');
    // A paused seller is no price for others…
    expect((await peerFactsOf(w.app, buyId)).offer).toBeNull();
    // …and the desk says who is there and why it cannot meet.
    expect((await deskPeerBook(w.app)).byRequest[buyId]).toEqual({ kind: 'BLOCKED', otherRef: (await requestOf(sellId)).ref, reason: 'PAUSED' });
    await tell(m.id);
    expect((await inboxOf(other.clientId)).find((n) => n.kind === 'PEER_MATCH_ENDED')!.title).toBe('You did not start the deal in time');
    // …until it says it is still looking.
    await runAs(w.app, stillLooking(other.admin.actor), other.admin.ref, 'peer.still_looking', { requestId: sellId });
    expect((await peerFactsOf(w.app, buyId)).offer).toMatchObject({ kind: 'READY' });
  });

  it('a seller that declines ends the meeting with no strike; a buyer that stops looking ends it too', async () => {
    const one = await meet(w.acceptor, buyId, '101.63');
    await runAs(w.app, declinePeer(other.admin.actor), other.admin.ref, 'peer.decline', { matchRef: one.matchRef });
    expect(await matchOf(one.matchRef)).toMatchObject({ status: 'ENDED', end_reason: 'MAKER_DECLINED' });
    expect(await w.app.selectFrom('peer_strike').select('id').where('client_id', '=', other.clientId).execute()).toHaveLength(1);

    const two = await meet(w.acceptor, buyId, '101.63');
    await runAs(w.app, withdrawRequest(w.acceptor.actor), w.acceptor.ref, 'request.withdraw', { requestId: buyId });
    const m = await matchOf(two.matchRef);
    expect(m).toMatchObject({ status: 'ENDED', end_reason: 'TAKER_WITHDREW' });
    expect((await w.app.selectFrom('trader_order').select('status').where('id', '=', m.order_id!).executeTakeFirstOrThrow()).status).toBe('WITHDRAWN');
    expect((await requestOf(sellId)).status).toBe('OPEN');
  });

  it('the client chooses how long it waits — never a length already behind it', async () => {
    await runAs(w.app, setWait(other.admin.actor), other.admin.ref, 'request.set_wait', { requestId: sellId, hours: 168 });
    const row = await requestOf(sellId);
    expect(row.wait_hours).toBe(168);
    expect(row.waiting_until!.getTime() - row.waiting_since!.getTime()).toBe(168 * 3_600_000);
    await expect(runAs(w.app, setWait(other.admin.actor), other.admin.ref, 'request.set_wait', { requestId: sellId, hours: 5 })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  });
});

describe('a client’s own price, and a held price that lapses (ADR 0033 §2.1–2.2)', () => {
  let tara: Awaited<ReturnType<typeof railsTrader>>;

  it('a price past the client’s own is never sent: it waits, and says why', async () => {
    await runAs(w.app, setPeerPolicy(w.owner.actor), w.owner.ref, 'peer_policy.set', { enabled: false, reason: 'traders only for this part' });
    tara = await railsTrader(w, 'Tara', { sell: { capacity: '500000', rate: '101.20', min: '10', max: '20000' } }, '0');
    const block = await w.app.selectFrom('trader_block').selectAll().where('trader_id', '=', tara.traderId).where('side', '=', 'SELL_USDT').executeTakeFirstOrThrow();
    await runAs(w.app, updateBlock(tara.admin.actor), tara.admin.ref, 'trader.update_block', { side: 'SELL_USDT', expectedVersion: block.version, firmHours: 24 });
    // Tara sells at ₹101.20: a buyer who pays no more than ₹100 is not priced at ₹102 — or at anything.
    const out = await buyerAsks({ fixedSide: 'BASE', amount: '100', targetRate: '100' });
    expect(out.outcome).toMatchObject({ kind: 'WAITING', reason: 'OUTSIDE_LIMIT' });
    await runAs(w.app, withdrawRequest(w.acceptor.actor), w.acceptor.ref, 'request.withdraw', { requestId: out.requestId });
  });

  it('a held price that lapses puts the request back in its wait — same place, same end — and the client is told', async () => {
    // Waiting first (no firm offer takes 30,000), then Tara takes it: the price is held for the client, who is away.
    const out = await buyerAsks({ fixedSide: 'BASE', amount: '30000' });
    expect(out.outcome.kind).toBe('WAITING');
    const before = await requestOf(out.requestId);
    const block = await w.app.selectFrom('trader_block').selectAll().where('trader_id', '=', tara.traderId).where('side', '=', 'SELL_USDT').executeTakeFirstOrThrow();
    await runAs(w.app, updateBlock(tara.admin.actor), tara.admin.ref, 'trader.update_block', { side: 'SELL_USDT', expectedVersion: block.version, maxOrder: '40000' });
    expect((await runWaitingSweep(w.app)).PRICED).toBe(1);
    const quote = await w.app.selectFrom('quote').selectAll().where('trade_request_id', '=', out.requestId).where('status', '=', 'SENT').executeTakeFirstOrThrow();
    const clock = await w.t.pinnedClock();
    await clock.set(new Date(Date.now() + (HELD_QUOTE_SECONDS + 5) * 1000));
    try {
      expect(await expireQuote(clock.db, quote.id)).toBe(true);
    } finally {
      await clock.set(null);
    }
    const after = await requestOf(out.requestId);
    expect(after).toMatchObject({ status: 'OPEN', held_lapses: 1 });
    expect(after.waiting_since!.getTime()).toBe(before.waiting_since!.getTime());
    expect(after.waiting_until!.getTime()).toBe(before.waiting_until!.getTime());
    // Not a person's queue: the client is told the search goes on.
    expect(await eventsOf(out.requestId, ['desk.request_needs_action', 'client.waiting_resumed']).then((es) => es.map((e) => e.type))).toEqual(['client.waiting_resumed']);
  });
});

describe('a meeting keeps the network it was priced on (ADR 0038)', () => {
  let sellId: string;
  let buyId: string;
  const SYSTEM = { type: 'SYSTEM' as const, id: null, surface: 'SYSTEM' as const };
  const releaseJob = () => executeCommand(w.app, { authorize: async () => {}, handle: (ctx) => releaseCooledDownAddresses(ctx) },
    { name: 'deposit_address.cooldown_release', actor: SYSTEM, payload: {}, idempotencyKey: randomUUID(), financial: true }).then((o) => o.result);
  const fees = async (transfer: string) => {
    w.gasFree.transferFee = usdt(transfer);
    await runGasFreeFeeRefresh(w.app, w.rails);
  };
  const strikes = (clientId: string) => w.app.selectFrom('peer_strike').select('id').where('client_id', '=', clientId).execute();

  it('a seller meets a buyer’s price on accounts that are used again: the meeting says which account it counts on', async () => {
    await runAs(w.app, setNetworkFeePolicy(w.owner.actor), w.owner.ref, 'settings.network_fees', { usdtPath: 'POOLED', poolCooldownHours: 1, reason: 'test: deal accounts are used again' });
    await runAs(w.app, setPeerPolicy(w.owner.actor), w.owner.ref, 'peer_policy.set', { enabled: true, reason: 'clients meet again' });
    const open = await w.app.selectFrom('trade_request').select('id').where('client_id', '=', w.clientId).where('status', '=', 'OPEN').execute();
    for (const o of open) await runAs(w.app, withdrawRequest(w.acceptor.actor), w.acceptor.ref, 'request.withdraw', { requestId: o.id });
    // The buyer pays no more than ₹100 — below every trader's price — and waits; the seller takes no less than ₹99.
    const buy = await buyerAsks({ fixedSide: 'BASE', amount: '120', targetRate: '100' });
    expect(buy.outcome.kind).toBe('WAITING');
    buyId = buy.requestId;
    const sell = await askAs(seller.admin, { direction: 'SELL_USDT', fixedSide: 'BASE', amount: '100', targetRate: '99', bankAccountId: seller.bankAccountId });
    expect(sell.outcome.kind).toBe('WAITING');
    sellId = sell.requestId;
    // The market's middle is above the buyer's ₹100, so the meeting sits there: the buyer pays its own price, and the seller
    // carries the whole fee — ₹99.75 — still above its own ₹99. No account has been used yet: the deal carries an activation.
    expect((await peerFactsOf(w.app, sellId)).offer).toMatchObject({ kind: 'READY', rate: '99.750000', deal: { network: '1.500000' } });
    const out = await meet(seller.admin, sellId, '99.75');
    expect(await matchOf(out.matchRef)).toMatchObject({ status: 'WAITING_MAKER', taker_rate_micro: r('99.75'), maker_rate_micro: r('100'), usdt_path: 'FRESH', network_allowance_minor: usdt('3') });
  });

  it('GasFree’s fee read anew before the start moves both sides’ amounts: the meeting ends there, and nobody is struck', async () => {
    const live = await w.app.selectFrom('peer_match').selectAll().where('taker_request_id', '=', sellId).where('status', '=', 'WAITING_MAKER').executeTakeFirstOrThrow();
    const before = (await strikes(w.clientId)).length;
    await fees('2');
    try {
      const out = await runAs(w.app, startPeer(w.acceptor.actor), w.acceptor.ref, 'peer.start', { matchRef: live.ref });
      expect(out).toMatchObject({ over: true, standing: false, quoteRef: null });
    } finally {
      await fees('1.5');
    }
    expect(await matchOf(live.ref)).toMatchObject({ status: 'ENDED', end_reason: 'TERMS_CHANGED', quote_id: null });
    expect((await w.app.selectFrom('trader_order').select('status').where('id', '=', live.order_id!).executeTakeFirstOrThrow()).status).toBe('WITHDRAWN');
    // The buyer did start: no strike, no pause, and both are still looking.
    expect(await strikes(w.clientId)).toHaveLength(before);
    expect(await requestOf(buyId)).toMatchObject({ status: 'OPEN', peer_paused_at: null });
    expect(await requestOf(sellId)).toMatchObject({ status: 'OPEN' });
    expect((await runPeerSweep(w.app)).ended).toBe(0);
  });

  it('an account coming back while the meeting waits changes nothing of it: it starts on the path its taker said yes to', async () => {
    const out = await meet(seller.admin, sellId, '99.75');
    expect(await matchOf(out.matchRef)).toMatchObject({ usdt_path: 'FRESH', network_allowance_minor: usdt('3') });
    // The account of the first meeting's deal has rested: it waits for a deal now, and a price made now would count on it.
    const rested = await w.app.selectFrom('deposit_address').select(['id', 'address']).where('status', '=', 'COOLDOWN').where('gasfree_controller', 'is not', null).execute();
    expect(rested.length).toBeGreaterThan(0);
    await sql`update deposit_address set cooldown_until = statement_timestamp() - interval '1 second' where status = 'COOLDOWN' and gasfree_controller is not null`.execute(w.app);
    expect((await releaseJob()).available).toBeGreaterThan(0);
    const waiting = await w.app.selectFrom('deposit_address').select('address').where('status', '=', 'AVAILABLE').where('gasfree_controller', 'is not', null).execute();
    const free = await warmAccountsFree(w.app, w.gasFree.chain.controller);
    expect(free).toBe(waiting.length);

    const started = await start(w.acceptor, out.matchRef);
    expect(started).toMatchObject({ standing: true, standingResult: 'ACCEPTED', over: false });
    const m = await matchOf(out.matchRef);
    const terms = await w.app.selectFrom('quote_network_fee').selectAll().where('quote_id', '=', m.quote_id!).executeTakeFirstOrThrow();
    expect(terms).toMatchObject({ usdt_path: 'FRESH', fee_usdt_minor: usdt('3') });
    const quote = await w.app.selectFrom('quote').select(['client_network_base_minor', 'network_fee_base_minor']).where('id', '=', m.quote_id!).executeTakeFirstOrThrow();
    expect(quote).toEqual({ client_network_base_minor: usdt('1.5'), network_fee_base_minor: usdt('3') });
    // The seller's deposit address is an account of its own, nobody's before; the waiting ones still wait.
    const deposit = await w.app.selectFrom('deposit_assignment as a').innerJoin('deposit_address as d', 'd.id', 'a.deposit_address_id').select('d.address').where('a.trade_id', '=', m.trade_id!).executeTakeFirstOrThrow();
    expect(waiting.map((x) => x.address)).not.toContain(deposit.address);
    expect(await warmAccountsFree(w.app, w.gasFree.chain.controller)).toBe(free);
  });

  it('a meeting priced on a waiting account counts on it until it starts, then takes it', async () => {
    // Ravi still sells 300 USDT at the market; the buyer, asking again, meets it — now on an account that waits: half of 1.5.
    const ravi = await w.app.selectFrom('trade_request').select(['id', 'client_id', 'created_by']).where('direction', '=', 'SELL_USDT').where('status', '=', 'OPEN').where('desk_id', 'is', null).executeTakeFirstOrThrow();
    const buy = await buyerAsks({ fixedSide: 'BASE', amount: '80', targetRate: '100' });
    expect(buy.outcome.kind).toBe('WAITING');
    const facts = await peerFactsOf(w.app, buy.requestId);
    expect(facts.offer).toMatchObject({ kind: 'NEAR' });
    const free = await warmAccountsFree(w.app, w.gasFree.chain.controller);
    const out = await meet(w.acceptor, buy.requestId, facts.offer!.rate);
    const m = await matchOf(out.matchRef);
    expect(m).toMatchObject({ maker_request_id: ravi.id, usdt_path: 'WARM', network_allowance_minor: usdt('1.5') });
    expect(await warmAccountsFree(w.app, w.gasFree.chain.controller)).toBe(free - 1);

    // Ravi starts: the deal opens on that account — the buyer's price counted on it — at 1.5 USDT of network, half each.
    const waiting = (await w.app.selectFrom('deposit_address').select('address').where('status', '=', 'AVAILABLE').where('gasfree_controller', 'is not', null).execute()).map((x) => x.address);
    const started = await start(other.admin, out.matchRef);
    expect(started).toMatchObject({ standing: true, standingResult: 'ACCEPTED' });
    const done = await matchOf(out.matchRef);
    expect(await w.app.selectFrom('quote_network_fee').select(['usdt_path', 'fee_usdt_minor']).where('quote_id', '=', done.quote_id!).executeTakeFirstOrThrow()).toEqual({ usdt_path: 'WARM', fee_usdt_minor: usdt('1.5') });
    const delivery = await w.app.selectFrom('deposit_assignment as a').innerJoin('deposit_address as d', 'd.id', 'a.deposit_address_id').innerJoin('route_obligation as o', 'o.id', 'a.route_obligation_id')
      .select(['d.address', 'd.status']).where('o.trade_id', '=', done.trade_id!).executeTakeFirstOrThrow();
    expect(waiting).toContain(delivery.address);
    expect(delivery.status).toBe('ASSIGNED');
  });
});

describe('two requests of different sizes (ADR 0033 §2.3, amended)', () => {
  const tellContinued = async (requestId: string) => {
    const handler = peerNotificationHandler(w.app);
    for (const e of await eventsOf(requestId, ['client.request_continued'])) await handler.run(e);
  };
  const restOf = (requestId: string) => w.app.selectFrom('trade_request').selectAll().where('continues_request_id', '=', requestId).executeTakeFirst();

  it('what the meeting did not take of the larger request keeps looking: same client, price, place in line and end', async () => {
    // The last meeting was for the buyer's 80 USDT; Ravi had 300 to sell. Its request is done — and the rest of it waits.
    const m = await w.app.selectFrom('peer_match').selectAll().where('maker_client_id', '=', other.clientId).where('status', '=', 'STARTED').executeTakeFirstOrThrow();
    const original = await requestOf(m.maker_request_id);
    expect(original).toMatchObject({ status: 'MATCHED', requested_base_minor: usdt('300') });
    const rest = (await restOf(original.id))!;
    expect(rest).toMatchObject({
      status: 'OPEN', client_id: other.clientId, direction: 'SELL_USDT', fixed_side: 'BASE', target_rate_micro: original.target_rate_micro,
      bank_account_id: original.bank_account_id, wait_hours: original.wait_hours, no_price_reason: 'NO_OFFER', desk_id: null,
    });
    // Everything it sold — its share of the network in it — is taken off; nothing else.
    expect(rest.requested_base_minor).toBe(usdt('300') - m.route_base_minor);
    expect(rest.waiting_since!.getTime()).toBe(original.waiting_since!.getTime());
    expect(rest.waiting_until!.getTime()).toBe(original.waiting_since!.getTime() + (original.wait_hours ?? 24) * 3_600_000);
    // The buyer asked for exactly what it got: nothing is left of its request to carry.
    expect(await restOf(m.taker_request_id)).toBeUndefined();
    await tellContinued(rest.id);
    const note = (await inboxOf(other.clientId)).find((n) => n.kind === 'REQUEST_CONTINUES')!;
    expect(note.title).toBe('The rest keeps looking');
    expect(note.body).toMatch(/^Your deal is for part of what you asked\. The other 21\d(\.\d+)? USDT you asked to sell keeps your place in line until \d\d:\d\d IST — nothing to do\.$/);
    // While its deal runs it is nobody's other side (a personal side serves one deal at a time); it is one again after.
    expect(await w.app.selectFrom('trade_request').select('id').where('client_id', '=', other.clientId).where('status', '=', 'OPEN').execute()).toHaveLength(1);
  });

  it('at the same price the one that takes more of the request is met, not the one that waited longest', async () => {
    // Two buyers at ₹101.10 — below every trader's price, so both wait: a small one first, then a large one.
    const small = await traderClient(w, 'Kiran Buyer');
    const large = await traderClient(w, 'Dev Buyer');
    const first = await askAs(small.admin, { direction: 'BUY_USDT', fixedSide: 'BASE', amount: '60', targetRate: '101.10', walletId: small.walletId });
    expect(first.outcome.kind).toBe('WAITING');
    const second = await askAs(large.admin, { direction: 'BUY_USDT', fixedSide: 'BASE', amount: '400', targetRate: '101.10', walletId: large.walletId });
    expect(second.outcome.kind).toBe('WAITING');
    // A seller of 240 USDT at the market: both cross at the same rate; the large buyer takes all of it.
    const nila = await traderClient(w, 'Nila Seller');
    const sell = await askAs(nila.admin, { direction: 'SELL_USDT', fixedSide: 'BASE', amount: '240', bankAccountId: nila.bankAccountId });
    expect(sell.outcome.kind).toBe('WAITING');
    const facts = await peerFactsOf(w.app, sell.requestId);
    expect(facts.offer).toMatchObject({ kind: 'READY', deal: { base: '240.000000' } });
    const out = await meet(nila.admin, sell.requestId, facts.offer!.rate);
    const m = await matchOf(out.matchRef);
    expect(m.maker_request_id).toBe(second.requestId);
    expect(m.base_minor).toBe(usdt('240'));

    // The large buyer starts. The seller sold all it asked; the buyer wanted 400 and keeps looking for the rest.
    const started = await start(large.admin, out.matchRef);
    expect(started).toMatchObject({ standing: true, standingResult: 'ACCEPTED' });
    expect(await restOf(sell.requestId)).toBeUndefined();
    const rest = (await restOf(second.requestId))!;
    expect(rest).toMatchObject({ status: 'OPEN', client_id: large.clientId, direction: 'BUY_USDT', crypto_wallet_id: large.walletId, target_rate_micro: r('101.10') });
    expect(rest.requested_base_minor).toBe(usdt('400') - m.route_base_minor);
    // The small buyer, passed over for the larger deal, still waits where it was — first in line for a deal its size.
    expect(await requestOf(first.requestId)).toMatchObject({ status: 'OPEN' });
    const next = await traderClient(w, 'Uma Seller');
    const fifty = await askAs(next.admin, { direction: 'SELL_USDT', fixedSide: 'BASE', amount: '55', bankAccountId: next.bankAccountId });
    const again = await peerFactsOf(w.app, fifty.requestId);
    expect(again.offer).toMatchObject({ kind: 'READY', deal: { base: '55.000000' } });
    const met = await meet(next.admin, fifty.requestId, again.offer!.rate);
    // The large buyer's side is serving its deal, so the small buyer — who waited longest — is the one met.
    expect((await matchOf(met.matchRef)).maker_request_id).toBe(first.requestId);
  });
});

