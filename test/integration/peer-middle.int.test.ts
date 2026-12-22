import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Money, Rate, addAwakeMinutes, awakeMsBetween } from '@inrp2p/kernel';
import { type P2pTradeType, readBinanceP2p, readMarketReference } from '@inrp2p/adapters';
import { runAs } from '@inrp2p/identity/testing';
import { currentPricingPolicy, setPricingPolicy } from '@inrp2p/pricing';
import {
  PEER_YES_MINUTES, acceptQuoteStandingInTx, completePeerStart, deskPeerBook, meetMiddle, meetPeer, peerFactsOf, requestInstantQuote, runMarketReferenceRefresh, runPeerSweep,
  setPeerPolicy, startPeer, withdrawRequest,
} from '@inrp2p/quotes';
import { configureTraderProgram } from '@inrp2p/trader-core';
import { clientInbox, peerNotificationHandler } from '@inrp2p/notifications';
import type { OutboxEvent } from '@inrp2p/outbox';
import { traderClient } from './traders-world.ts';
import { type RailsWorld, createRailsWorld } from './rails-world.ts';

/**
 * Meeting in the middle (ADR 0033 addendum). A buyer of ₹25,000 up to ₹101 and a seller of 2,000 USDT at the market (bid
 * ₹103.35) wait with nobody else in the book, each once offered only the other's whole price. Now each is offered one
 * deal half way between them; the first yes stands an hour, the other's start is its yes, and the
 * deal opens at the middle. Neither client's own price moves; a middle nobody took costs nobody anything and is not
 * offered to the same two again.
 */
let w: RailsWorld;
let seller: Awaited<ReturnType<typeof traderClient>>;
let buyId: string;
let sellId: string;
let matchRef: string;

const r = (d: string) => Rate.parse(d, 'ROUTE').micro;
const requestOf = (id: string) => w.app.selectFrom('trade_request').selectAll().where('id', '=', id).executeTakeFirstOrThrow();
const matchOf = (ref: string) => w.app.selectFrom('peer_match').selectAll().where('ref', '=', ref).executeTakeFirstOrThrow();
const inboxOf = (clientId: string) => clientInbox(w.app, clientId, { limit: 200 });
const eventsOf = async (aggregateId: string, types: readonly string[]): Promise<OutboxEvent[]> =>
  (await w.app.selectFrom('outbox_event').select(['id', 'type', 'aggregate_type', 'aggregate_id', 'payload', 'correlation_id']).where('aggregate_id', '=', aggregateId).where('type', 'in', [...types]).orderBy('created_at').execute())
    .map((e) => ({ id: e.id, type: e.type, aggregateType: e.aggregate_type, aggregateId: e.aggregate_id, payload: e.payload, correlationId: e.correlation_id }));
const tell = async (aggregateId: string, types: readonly string[]) => {
  const handler = peerNotificationHandler(w.app);
  for (const e of await eventsOf(aggregateId, types)) await handler.run(e);
};

type Person = { actor: Parameters<typeof requestInstantQuote>[0]; ref: Parameters<typeof runAs>[2] };
const askAs = (who: Person, p: Record<string, unknown>) => runAs(w.app, requestInstantQuote(who.actor, w.railsDeps), who.ref, 'request.instant_quote', p as any);
const middleAs = (who: Person, requestId: string, rate: string) => runAs(w.app, meetMiddle(who.actor), who.ref, 'peer.meet_middle', { requestId, rate });
const start = async (who: Person, ref: string) => {
  const out = await runAs(w.app, startPeer(who.actor), who.ref, 'peer.start', { matchRef: ref });
  const standing = out.standing ? await completePeerStart(w.app, (ctx, quoteId, userId) => acceptQuoteStandingInTx(ctx, w.railsDeps, quoteId, userId), out.matchId) : 'GONE';
  return { ...out, standingResult: standing };
};

beforeAll(async () => {
  w = await createRailsWorld('peer-middle', { resourceMode: 'GASFREE' });
  const program = await w.app.selectFrom('trader_program').select('version').where('id', '=', 1).executeTakeFirstOrThrow();
  await runAs(w.app, configureTraderProgram(w.finance.actor), w.finance.ref, 'trader_program.configure', { expectedVersion: program.version, reason: 'no INR account: P2P escrow' });
  await runMarketReferenceRefresh(w.app, async () => ({ bidMicro: r('103.35'), askMicro: r('103.89'), source: 'market: test books' }));
  await runAs(w.app, setPricingPolicy(w.owner.actor), w.owner.ref, 'pricing.set_policy', { expectedPolicyId: (await currentPricingPolicy(w.app)).id, reason: 'automatic prices', autoQuote: true });
  await runAs(w.app, setPeerPolicy(w.owner.actor), w.owner.ref, 'peer_policy.set', { enabled: true, feeBps: 50, minDealUsdt: '20', reason: 'clients meet clients' });
  seller = await traderClient(w, 'Ravi Seller');
});
afterAll(async () => w.close());

describe('two clients 2.3% apart, met in the middle', () => {
  it('both are offered one deal half way between them — the buyer at ₹102.43, the seller at ₹101.91', async () => {
    const buy = await askAs(w.acceptor, { direction: 'BUY_USDT', fixedSide: 'QUOTE', amount: '25000', targetRate: '101', walletId: w.walletId });
    expect(buy.outcome).toMatchObject({ kind: 'WAITING', reason: 'NO_OFFER' });
    buyId = buy.requestId;
    const sell = await askAs(seller.admin, { direction: 'SELL_USDT', fixedSide: 'BASE', amount: '2000', bankAccountId: seller.bankAccountId });
    expect(sell.outcome.kind).toBe('WAITING');
    sellId = sell.requestId;

    // The other's whole price stays on offer as the second move; the middle leads.
    const buyer = await peerFactsOf(w.app, buyId);
    expect(buyer.offer).toMatchObject({ kind: 'NEAR', rate: '103.870000', middle: { rate: '102.430000', deal: { inr: '25000.00' } } });
    const got = Number(buyer.offer!.middle!.deal.base);
    expect(got).toBeGreaterThan(240);
    expect(got).toBeLessThan(25000 / 102.43);
    expect(await peerFactsOf(w.app, sellId)).toMatchObject({ offer: { kind: 'NEAR', rate: '100.490000', middle: { rate: '101.910000' } } });

    // The desk sees the same: 2.3% apart, the middle offered to both.
    const desk = await deskPeerBook(w.app);
    expect(desk.byRequest[buyId]).toMatchObject({ kind: 'GAP', gapPercent: '2.3', meetsAt: '103.870000', middleAt: '102.430000', shown: true });
    expect(desk.byRequest[sellId]).toMatchObject({ kind: 'GAP', middleAt: '101.910000', shown: true });

    // Each is told once, about the middle.
    expect((await runPeerSweep(w.app)).told).toBe(2);
    await tell(buyId, ['client.peer_nearby']);
    await tell(sellId, ['client.peer_nearby']);
    const toBuyer = (await inboxOf(w.clientId)).find((n) => n.kind === 'PEER_NEARBY')!;
    expect(toBuyer.title).toBe('Meet a seller in the middle at ₹102.43');
    expect(toBuyer.body).toBe('Another INRP2P client sells at ₹103.87 — you asked ₹101.00. Meet half way at ₹102.43 in one tap: when they say yes too, the deal starts. Nothing is committed until then.');
    expect((await inboxOf(seller.clientId)).find((n) => n.kind === 'PEER_NEARBY')!.title).toBe('Meet a buyer in the middle at ₹101.91');
  });

  it('the buyer says yes: neither price moves, its yes stands an hour, the seller is offered the same deal at its middle', async () => {
    const out = await middleAs(w.acceptor, buyId, '102.43');
    matchRef = out.matchRef;
    const m = await matchOf(matchRef);
    expect(m).toMatchObject({ status: 'WAITING_MAKER', halfway: true, taker_request_id: buyId, maker_request_id: sellId, taker_rate_micro: r('102.43'), maker_rate_micro: r('101.91'), fee_bps: 50 });
    // An hour of India's waking day (ADR 0047), so the test holds at whatever time it runs.
    expect(awakeMsBetween(m.taker_yes_at, m.taker_yes_until)).toBe(PEER_YES_MINUTES * 60_000);
    expect(m.inr_minor).toBe(Money.parse('25000', 'INR').minor);
    // Nobody's own price moved: if the seller lets it pass, both look on at their own.
    expect((await requestOf(buyId)).target_rate_micro).toBe(r('101'));
    expect((await requestOf(sellId)).target_rate_micro).toBeNull();

    expect((await peerFactsOf(w.app, sellId)).meeting).toMatchObject({ ref: matchRef, role: 'MAKER', halfway: true, rate: '101.910000' });
    expect((await peerFactsOf(w.app, buyId)).meeting).toMatchObject({ ref: matchRef, role: 'TAKER', halfway: true, rate: '102.430000' });
    const desk = await deskPeerBook(w.app);
    expect(desk.byRequest[buyId]).toMatchObject({ kind: 'MEETING', role: 'TAKER', halfway: true });
    expect(desk.byRequest[sellId]).toMatchObject({ kind: 'MEETING', role: 'MAKER', halfway: true });

    await tell(m.id, ['peer.offered', 'peer.waiting']);
    const offered = (await inboxOf(seller.clientId)).find((n) => n.kind === 'PEER_MATCH_OFFERED')!;
    expect(offered.title).toBe('A buyer offers to meet you in the middle');
    expect(offered.body).toMatch(/^Another INRP2P client buys [\d.]+ USDT from you for ₹25,000 at ₹101\.91 — half way between your price and theirs, network [\d.]+ USDT included\. Start the deal by \d\d:\d\d IST to say yes; or let it pass and keep your own price\.$/);
    expect((await inboxOf(w.clientId)).find((n) => n.kind === 'PEER_MATCH_WAITING')!.title).toBe('We asked the seller to meet you in the middle');
  });

  it('the seller starts — its yes — and the deal opens at the middle; the rest of its 2,000 USDT looks on at its own price', async () => {
    const out = await start(seller.admin, matchRef);
    expect(out).toMatchObject({ standing: true, standingResult: 'ACCEPTED' });
    const m = await matchOf(matchRef);
    expect(m.status).toBe('STARTED');
    const quote = await w.app.selectFrom('quote').selectAll().where('id', '=', m.quote_id!).executeTakeFirstOrThrow();
    expect(quote).toMatchObject({ status: 'ACCEPTED', accepted_via: 'STANDING', client_rate_micro: r('102.43'), route_rate_micro: r('101.91') });
    expect(await w.app.selectFrom('trade').select(['client_id', 'direction']).where('id', '=', m.trade_id!).executeTakeFirstOrThrow()).toEqual({ client_id: w.clientId, direction: 'BUY_USDT' });
    expect((await requestOf(sellId)).status).toBe('MATCHED');
    const rest = await w.app.selectFrom('trade_request').selectAll().where('continues_request_id', '=', sellId).executeTakeFirstOrThrow();
    expect(rest).toMatchObject({ status: 'OPEN', target_rate_micro: null });
    expect(rest.requested_base_minor).toBe(Money.parse('2000', 'USDT').minor - m.route_base_minor);
    // The rest is nobody's price while this deal runs; the seller withdraws it to leave the book to the next case.
    await runAs(w.app, withdrawRequest(seller.admin.actor), seller.admin.ref, 'request.withdraw', { requestId: rest.id });
  });
});

describe('a middle nobody took', () => {
  let kiran: Awaited<ReturnType<typeof traderClient>>;
  let neha: Awaited<ReturnType<typeof traderClient>>;
  let kiranId: string;
  let nehaId: string;

  it('a seller silent on a middle it never asked for is neither struck nor paused; both look on at their own prices', async () => {
    kiran = await traderClient(w, 'Kiran Buyer');
    neha = await traderClient(w, 'Neha Seller');
    kiranId = (await askAs(kiran.admin, { direction: 'BUY_USDT', fixedSide: 'BASE', amount: '100', targetRate: '101', walletId: kiran.walletId })).requestId;
    nehaId = (await askAs(neha.admin, { direction: 'SELL_USDT', fixedSide: 'BASE', amount: '100', targetRate: '104', bankAccountId: neha.bankAccountId })).requestId;
    const offer = (await peerFactsOf(w.app, kiranId)).offer!;
    // ₹101 and ₹104: the middle is ₹102.50 — the buyer pays ₹102.76, the seller gets ₹102.24.
    expect(offer.middle?.rate).toBe('102.760000');
    const out = await middleAs(kiran.admin, kiranId, offer.middle!.rate);

    const clock = await w.t.pinnedClock();
    // Past the maker's hour, which does not run in India's night (ADR 0047).
    await clock.set(addAwakeMinutes(new Date(), PEER_YES_MINUTES + 1));
    try {
      expect(await runPeerSweep(clock.db)).toMatchObject({ ended: 1 });
    } finally {
      await clock.set(null);
    }
    const m = await matchOf(out.matchRef);
    expect(m).toMatchObject({ status: 'ENDED', end_reason: 'MAKER_SILENT', halfway: true });
    expect(await w.app.selectFrom('peer_strike').select('id').where('client_id', '=', neha.clientId).execute()).toEqual([]);
    expect(await requestOf(nehaId)).toMatchObject({ status: 'OPEN', peer_paused_at: null, target_rate_micro: r('104') });
    expect(await requestOf(kiranId)).toMatchObject({ status: 'OPEN', target_rate_micro: r('101') });
    await tell(m.id, ['peer.ended']);
    expect((await inboxOf(neha.clientId)).find((n) => n.kind === 'PEER_MATCH_ENDED')!.title).toBe('The offer to meet in the middle has passed');
    expect((await inboxOf(kiran.clientId)).find((n) => n.kind === 'PEER_MATCH_ENDED')!.title).toBe('The seller did not take the middle');
  });

  it('the same two are not walked to each other a half at a time: the middle is not offered again, the whole price still is', async () => {
    const offer = (await peerFactsOf(w.app, kiranId)).offer!;
    expect(offer).toMatchObject({ kind: 'NEAR', middle: null });
    await expect(middleAs(kiran.admin, kiranId, '102.76')).rejects.toMatchObject({ code: 'PEER_PRICE_MOVED' });
    expect((await deskPeerBook(w.app)).byRequest[kiranId]).toMatchObject({ kind: 'GAP', middleAt: null });
  });

  it('a middle that asks either side for more than 5% of its own price is not offered', async () => {
    const far = await traderClient(w, 'Far Buyer');
    const id = (await askAs(far.admin, { direction: 'BUY_USDT', fixedSide: 'BASE', amount: '100', targetRate: '90', walletId: far.walletId })).requestId;
    // ₹90 against Neha's ₹104: the middle asks the buyer for 7.8% more — and the whole price is too far to show at all.
    expect((await peerFactsOf(w.app, id)).offer).toBeNull();
    expect((await deskPeerBook(w.app)).byRequest[id]).toMatchObject({ kind: 'GAP', middleAt: null, shown: false });
  });
});

describe('a P2P market whose buyers pay more than its sellers ask (ADR 0053)', () => {
  /** India's P2P market with ten ads a side: what its buyers pay a seller, what its sellers ask a buyer. */
  const read = (paid: string, asked: string) => runMarketReferenceRefresh(w.app, (lastP2p) => readMarketReference({
    books: async () => ({ bidMicro: r('99.20'), askMicro: r('99.30'), source: 'market: test books' }),
    p2p: () => readBinanceP2p(async () => ({
      region: null,
      answers: ([['BUY', 'SELL', asked], ['SELL', 'BUY', paid]] as [P2pTradeType, string, string][]).map(([tradeType, advertiser, price]) => ({
        tradeType, status: 200, code: '000000',
        ads: Array.from({ length: 10 }, () => ({ tradeType: advertiser, asset: 'USDT', fiatUnit: 'INR', price, isTradable: true, methods: ['UPI'] })),
      })),
    })),
    lastP2p,
  }));

  it.each([
    // The middle on a whole paisa: one rate for both.
    { paid: '103.25', asked: '102.27', buys: '102.760000', sells: '102.760000' },
    // Between two paise: the buyer’s up, the seller’s down, a paisa apart.
    { paid: '102.85', asked: '102.145', buys: '102.500000', sells: '102.490000' },
  ])('a client selling and one buying at the market still meet, in the middle of ₹$paid and ₹$asked, and the deal opens there', async ({ paid, asked, buys, sells }) => {
    expect(await read(paid, asked)).toMatchObject({ feed: 'P2P', skipped: [] });
    const buyer = await traderClient(w, `Asha Buyer ${paid}`);
    const maker = await traderClient(w, `Vikram Seller ${paid}`);
    const sell = await askAs(maker.admin, { direction: 'SELL_USDT', fixedSide: 'BASE', amount: '100', bankAccountId: maker.bankAccountId });
    const buy = await askAs(buyer.admin, { direction: 'BUY_USDT', fixedSide: 'BASE', amount: '100', walletId: buyer.walletId });
    expect((await peerFactsOf(w.app, buy.requestId)).offer).toMatchObject({ kind: 'READY', rate: buys });
    const out = await runAs(w.app, meetPeer(buyer.admin.actor), buyer.admin.ref, 'peer.meet', { requestId: buy.requestId, rate: buys });
    expect(await matchOf(out.matchRef)).toMatchObject({ maker_request_id: sell.requestId, halfway: false, taker_rate_micro: r(buys), maker_rate_micro: r(sells) });
    expect(await start(maker.admin, out.matchRef)).toMatchObject({ standing: true, standingResult: 'ACCEPTED' });
    expect((await matchOf(out.matchRef)).trade_id).not.toBeNull();
  });
});
