import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { pgErrorCode } from '@inrp2p/db';
import { executeCommand } from '@inrp2p/commands';
import { createTestOperator, runAs, type TestOperator } from '@inrp2p/identity/testing';
import { addUpiId, setClientStatus } from '@inrp2p/clients';
import { attachDeskClientInTx, configureTraderProgram } from '@inrp2p/trader-core';
import { acceptOrder, assignRequest, deskTraders, openDesk, opsDesks, setAvailability, setDeskPrices, setDeskStatus, updateBlock } from '@inrp2p/traders';
import { createRequest, hideDeskPage, restoreClient, trashClient } from '@inrp2p/quotes';
import { clientBook, clientDetail, pultFacts } from '@inrp2p/desk';
import { workspaceAccess } from '../../packages/portal/src/index.ts';
import { type TraderSetup, traderClient } from './traders-world.ts';
import { type RailsWorld, createRailsWorld, railsTrade, railsTrader } from './rails-world.ts';

/**
 * The desk's trash (ADR 0046): an account the desk no longer wants — the owner's own test accounts first — leaves every
 * list and figure, stops asking and offering, and comes back as it was. It never strands money: while a deal, a dispute,
 * a reserve withdrawal or an accepted offer of its still moves, it stays.
 */
let w: RailsWorld;
/** A real trader with a deal under way, and one holding an offer it accepted. */
let seller: Awaited<ReturnType<typeof railsTrader>>;
let holder: Awaited<ReturnType<typeof railsTrader>>;
/** The owner's own test trader, with a desk of its own: the one that goes to the trash. */
let mine: Awaited<ReturnType<typeof railsTrader>>;
let deskId: string;
let support: TestOperator;
let staleDealer: TestOperator;

const SYSTEM = { type: 'SYSTEM' as const, id: null, surface: 'SYSTEM' as const };
const system = <R>(name: string, fn: Parameters<typeof executeCommand<Record<string, unknown>, R>>[1]['handle']) =>
  executeCommand(w.app, { authorize: async () => {}, handle: fn }, { name, actor: SYSTEM, payload: {}, idempotencyKey: randomUUID(), financial: true }).then((o) => o.result);
const dbCode = (p: Promise<unknown>) => p.then(() => null, (e) => pgErrorCode(e) ?? e);
const trash = (clientId: string, by: TestOperator = w.owner, reason = 'the owner’s own test account') =>
  runAs(w.app, trashClient(by.actor), by.ref, 'client.trash', { clientId, reason });
const restore = (clientId: string, note = 'moved by mistake') => runAs(w.app, restoreClient(w.owner.actor), w.owner.ref, 'client.restore', { clientId, note });
const clientRow = (clientId: string) => w.app.selectFrom('client').selectAll().where('id', '=', clientId).executeTakeFirstOrThrow();
const sessionsOf = async (s: TraderSetup) =>
  Number((await w.app.selectFrom('auth_session').select((eb) => eb.fn.countAll<string>().as('n')).where('user_id', 'in', [s.admin.userId, s.member.userId]).executeTakeFirstOrThrow()).n);
const request = (clientId: string, direction: 'SELL_USDT' | 'BUY_USDT', amount: string, dest: { bankAccountId?: string; walletId?: string }, deskOf?: string) =>
  runAs(w.app, createRequest(w.dealer.actor, {}), w.dealer.ref, 'request.create', { clientId, direction, fixedSide: 'BASE' as const, amount, ...dest, ...(deskOf ? { deskId: deskOf } : {}) });

beforeAll(async () => {
  w = await createRailsWorld('trash');
  const program = await w.app.selectFrom('trader_program').select('version').where('id', '=', 1).executeTakeFirstOrThrow();
  await runAs(w.app, configureTraderProgram(w.finance.actor), w.finance.ref, 'trader_program.configure', { expectedVersion: program.version, riskPolicy: null, reason: 'the trash deals P2P' });
  support = await createTestOperator(w.t.owner, ['SUPPORT']);
  staleDealer = await createTestOperator(w.t.owner, ['DEALER'], 'stale');

  // A real seller with a deal under way: the client's purchase, its USDT not yet in escrow.
  seller = await railsTrader(w, 'Real Seller', { sell: { capacity: '500000', rate: '105.20', min: '10', max: '200000' } }, '5000');
  await runAs(w.app, addUpiId(w.owner.actor), w.owner.ref, 'client_upi.add', { clientId: seller.clientId, vpa: 'real.seller.trash@okaxis', holderName: 'Real Seller LLP' });
  await railsTrade(w, seller, { direction: 'BUY_USDT', amount: '700', clientRate: '106.500000', plannedClientRate: '106.500000' });

  // A second seller that accepted an offer whose price the client has not seen yet: the only seller online when it came.
  holder = await railsTrader(w, 'Offer Holder', { sell: { capacity: '500000', rate: '105.30', min: '10', max: '200000' } }, '5000');
  await runAs(w.app, setAvailability(seller.admin.actor), seller.admin.ref, 'trader.set_availability', { available: false });
  const held = await request(w.clientId, 'BUY_USDT', '300', { walletId: w.walletId });
  const offered = await runAs(w.app, assignRequest(w.dealer.actor), w.dealer.ref, 'trader_order.assign', { requestId: held.requestId, plannedClientRate: '106.500000' });
  await runAs(w.app, acceptOrder(holder.admin.actor), holder.admin.ref, 'trader_order.accept', { ref: offered.ref });
  await runAs(w.app, setAvailability(holder.admin.actor), holder.admin.ref, 'trader.set_availability', { available: false });

  // The owner's test trader: both sides, a desk of its own that is live, and a client of that desk.
  mine = await railsTrader(w, 'My Test Desk', {
    buy: { capacity: '50000000', rate: '101.20', min: '100', max: '20000000' },
    sell: { capacity: '500000', rate: '101.80', min: '10', max: '200000' },
  }, '1000');
  const opened = await runAs(w.app, openDesk(mine.admin.actor), mine.admin.ref, 'desk.open', { handle: 'my-test-desk', displayName: 'My Test Desk' });
  deskId = opened.deskId;
  await runAs(w.app, setDeskStatus(mine.admin.actor), mine.admin.ref, 'desk.set_status', { expectedVersion: opened.version, status: 'LIVE' as const });
  await runAs(w.app, setDeskPrices(mine.admin.actor), mine.admin.ref, 'desk.set_prices', {
    prices: [{ direction: 'SELL_USDT' as const, rate: '100.900000', min: '100', max: '20000', live: true }],
    validForHours: 12,
  });
  await system('desk_client.attach', (ctx) => attachDeskClientInTx(ctx, { deskId, clientId: w.clientId, source: 'PAGE' }));
});
afterAll(async () => w.close());

describe('what keeps an account out of the trash', () => {
  it('a deal not finished, an order in progress, an offer accepted for a client: it stays, and says why', async () => {
    const client = await clientRow(w.clientId);
    await expect(trash(w.clientId)).rejects.toMatchObject({ code: 'CLIENT_BUSY', message: expect.stringMatching(new RegExp(`^${client.ref} cannot go to the trash while its deal .+ is not finished\\.$`)) });
    await expect(trash(seller.clientId)).rejects.toMatchObject({ code: 'CLIENT_BUSY', message: expect.stringContaining('is a deal in progress') });
    await expect(trash(holder.clientId)).rejects.toMatchObject({ code: 'CLIENT_BUSY', message: expect.stringContaining('waits for the client') });
    // Nothing of theirs changed.
    for (const id of [w.clientId, seller.clientId, holder.clientId]) expect((await clientRow(id)).status).toBe('ACTIVE');
  });

  it('only the owner or a dealer, with a fresh step-up: support, which may suspend a client, may not trash one', async () => {
    const spare = await traderClient(w, 'Spare Account');
    await expect(trash(spare.clientId, support)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(trash(spare.clientId, staleDealer)).rejects.toMatchObject({ code: 'STEP_UP_REQUIRED' });
    await expect(trash(spare.clientId, w.owner, ' a ')).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect((await clientRow(spare.clientId)).status).toBe('ACTIVE');
  });
});

describe('a client in the trash', () => {
  let spam: TraderSetup;
  let requestId: string;

  it('has what it asks withdrawn, whoever was offered it, and its people signed out', async () => {
    spam = await traderClient(w, 'Spam Co');
    const asked = await request(spam.clientId, 'SELL_USDT', '1000', { bankAccountId: spam.bankAccountId });
    requestId = asked.requestId;
    // The only buyer online is the owner's test trader: it is offered the request.
    const offered = await runAs(w.app, assignRequest(w.dealer.actor), w.dealer.ref, 'trader_order.assign', { requestId, plannedClientRate: '101.000000' });
    expect(await sessionsOf(spam)).toBe(2);

    const out = await trash(spam.clientId, w.dealer, 'a double of another account');
    expect(out).toMatchObject({ changed: true, requestsClosed: 1, offersWithdrawn: 1, blocksPaused: 0, deskClosed: false, sessionsEnded: 2 });
    expect(await w.app.selectFrom('trade_request').select(['status', 'status_reason']).where('id', '=', requestId).executeTakeFirstOrThrow())
      .toEqual({ status: 'WITHDRAWN', status_reason: 'this account is closed' });
    expect(await w.app.selectFrom('trader_order').select(['status', 'close_reason']).where('id', '=', offered.orderId).executeTakeFirstOrThrow())
      .toEqual({ status: 'WITHDRAWN', close_reason: 'The other side no longer needs it.' });
    const row = await clientRow(spam.clientId);
    expect(row).toMatchObject({ status: 'TRASHED', status_before_trash: 'ACTIVE', trashed_by: w.dealer.actor.userId, trash_reason: 'a double of another account' });
    expect(row.trashed_at).toBeInstanceOf(Date);
    expect(await sessionsOf(spam)).toBe(0);
    const audit = await w.app.selectFrom('audit_event').select(['action', 'after']).where('entity_id', '=', spam.clientId).where('action', '=', 'client.trashed').executeTakeFirstOrThrow();
    expect(audit.after).toMatchObject({ status: 'TRASHED', requests_closed: 1, offers_withdrawn: 1, sessions_ended: 2 });
  });

  it('is refused by every gate a suspended client is: the workspace, a request, its status', async () => {
    await expect(workspaceAccess(w.app, spam.admin.userId)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(request(spam.clientId, 'BUY_USDT', '100', { walletId: spam.walletId })).rejects.toMatchObject({ code: 'CLIENT_NOT_ACTIVE' });
    await expect(runAs(w.app, setClientStatus(w.owner.actor), w.owner.ref, 'client.set_status', { clientId: spam.clientId, status: 'ACTIVE' as const, reason: 'back' }))
      .rejects.toMatchObject({ code: 'CLIENT_NOT_ACTIVE', message: expect.stringContaining('restore it first') });
    // In the trash already: nothing more happens.
    expect(await trash(spam.clientId)).toMatchObject({ changed: false, requestsClosed: 0 });
  });

  it('is off the book, its search and the Pult — and in the Trash, with when, who and why', async () => {
    expect((await clientBook(w.app, { limit: 500 })).some((c) => c.clientId === spam.clientId)).toBe(false);
    expect((await clientBook(w.app, { search: 'Spam', limit: 5 })).length).toBe(0);
    const inTrash = (await clientBook(w.app, { limit: 500, withTrash: true })).find((c) => c.clientId === spam.clientId)!;
    expect(inTrash).toMatchObject({ status: 'TRASHED', trash: { by: 'Test Operator', reason: 'a double of another account' } });
    expect((await clientDetail(w.app, spam.clientId, { economics: true, routePositions: true, pnl: true })).trash).toMatchObject({ reason: 'a double of another account' });
    expect((await pultFacts(w.app)).test.trashed).toBe(1);
  });
});

describe('a trader in the trash', () => {
  let deskRequestId: string;
  let networkOrderId: string;

  it('goes offline with every side paused, its offers withdrawn, its desk closed and its page down', async () => {
    // A client of its desk asks the desk; a client of the network is offered to it; its selling side is firm for two hours.
    deskRequestId = (await request(w.clientId, 'SELL_USDT', '1000', { bankAccountId: w.bankAccountId }, deskId)).requestId;
    const network = await request(w.clientId, 'SELL_USDT', '1200', { bankAccountId: w.bankAccountId });
    networkOrderId = (await runAs(w.app, assignRequest(w.dealer.actor), w.dealer.ref, 'trader_order.assign', { requestId: network.requestId, plannedClientRate: '101.000000' })).orderId;
    expect((await w.app.selectFrom('trader_order').select('trader_id').where('id', '=', networkOrderId).executeTakeFirstOrThrow()).trader_id).toBe(mine.traderId);
    const sell = await w.app.selectFrom('trader_block').select('version').where('trader_id', '=', mine.traderId).where('side', '=', 'SELL_USDT').executeTakeFirstOrThrow();
    await runAs(w.app, updateBlock(mine.admin.actor), mine.admin.ref, 'trader.update_block', { side: 'SELL_USDT' as const, expectedVersion: sell.version, firmHours: 2 });
    const realBefore = (await pultFacts(w.app)).real.traders;
    expect((await deskTraders(w.app)).traders.some((t) => t.traderId === mine.traderId)).toBe(true);

    const out = await trash(mine.clientId);
    expect(out).toMatchObject({ changed: true, requestsClosed: 1, offersWithdrawn: 1, blocksPaused: 2, deskClosed: true, sessionsEnded: 2 });

    // What its desk was asked is closed in the desk's own words; the network's request goes on without it.
    expect(await w.app.selectFrom('trade_request').select(['status', 'status_reason']).where('id', '=', deskRequestId).executeTakeFirstOrThrow())
      .toEqual({ status: 'WITHDRAWN', status_reason: 'the desk is not taking deals right now' });
    expect((await w.app.selectFrom('trade_request').select('status').where('id', '=', network.requestId).executeTakeFirstOrThrow()).status).toBe('OPEN');
    expect(await w.app.selectFrom('trader_order').select(['status', 'close_reason']).where('id', '=', networkOrderId).executeTakeFirstOrThrow())
      .toEqual({ status: 'WITHDRAWN', close_reason: 'Your trader account was paused.' });
    expect((await w.app.selectFrom('trader_profile').select('available').where('id', '=', mine.traderId).executeTakeFirstOrThrow()).available).toBe(false);
    const blocks = await w.app.selectFrom('trader_block').select(['status', 'instant_until', 'instant_set_by', 'instant_open_ended']).where('trader_id', '=', mine.traderId).execute();
    expect(blocks).toHaveLength(2);
    for (const b of blocks) expect(b).toEqual({ status: 'PAUSED', instant_until: null, instant_set_by: null, instant_open_ended: false });
    const desk = await w.app.selectFrom('desk').select(['status', 'suspension_reason', 'suspended_at', 'page_hidden_reason', 'page_hidden_at']).where('id', '=', deskId).executeTakeFirstOrThrow();
    const client = await clientRow(mine.clientId);
    expect(desk).toMatchObject({ status: 'SUSPENDED', suspension_reason: 'Moved to the trash: the owner’s own test account', page_hidden_reason: 'Moved to the trash: the owner’s own test account' });
    expect(desk.suspended_at!.getTime()).toBe(client.trashed_at!.getTime());
    expect(desk.page_hidden_at!.getTime()).toBe(client.trashed_at!.getTime());
    // No word to the desk: it is the account's own.
    expect(await w.app.selectFrom('outbox_event').select('id').where('type', '=', 'trader.desk_moderated').where('aggregate_id', '=', deskId).execute()).toHaveLength(0);

    // Off the lists, off the figures; its people can no longer act for it.
    expect((await deskTraders(w.app)).traders.some((t) => t.traderId === mine.traderId)).toBe(false);
    expect((await opsDesks(w.app)).some((d) => d.deskId === deskId)).toBe(false);
    expect((await pultFacts(w.app)).real.traders).toBe(realBefore - 1);
    await expect(runAs(w.app, setAvailability(mine.admin.actor), mine.admin.ref, 'trader.set_availability', { available: true })).rejects.toMatchObject({ code: 'CLIENT_NOT_ACTIVE' });
  });

  it('comes back as it was: its desk paused, its page shown, its trader offline until it switches on', async () => {
    const out = await restore(mine.clientId);
    expect(out).toMatchObject({ changed: true, status: 'ACTIVE', deskReopened: true });
    expect(await clientRow(mine.clientId)).toMatchObject({ status: 'ACTIVE', status_before_trash: null, trashed_at: null, trashed_by: null, trash_reason: null });
    expect(await w.app.selectFrom('desk').select(['status', 'suspension_reason', 'suspended_at', 'page_hidden_reason', 'page_hidden_at']).where('id', '=', deskId).executeTakeFirstOrThrow())
      .toEqual({ status: 'PAUSED', suspension_reason: null, suspended_at: null, page_hidden_reason: null, page_hidden_at: null });
    expect((await w.app.selectFrom('trader_profile').select('available').where('id', '=', mine.traderId).executeTakeFirstOrThrow()).available).toBe(false);
    expect((await deskTraders(w.app)).traders.some((t) => t.traderId === mine.traderId)).toBe(true);
    // Back on the book, and it may act again: it switches on itself.
    await runAs(w.app, setAvailability(mine.admin.actor), mine.admin.ref, 'trader.set_availability', { available: true });
    // Restoring an account that is not in the trash changes nothing.
    expect(await restore(mine.clientId)).toMatchObject({ changed: false, status: 'ACTIVE' });
  });

  it('undoes only what the trash did: a page INRP2P hid before stays hidden', async () => {
    await runAs(w.app, hideDeskPage(w.owner.actor), w.owner.ref, 'desk.hide_page', { deskId, reason: 'the name copies another brand' });
    await trash(mine.clientId);
    const during = await w.app.selectFrom('desk').select(['status', 'page_hidden_reason']).where('id', '=', deskId).executeTakeFirstOrThrow();
    expect(during).toEqual({ status: 'SUSPENDED', page_hidden_reason: 'the name copies another brand' });
    await restore(mine.clientId);
    expect(await w.app.selectFrom('desk').select(['status', 'page_hidden_reason']).where('id', '=', deskId).executeTakeFirstOrThrow())
      .toEqual({ status: 'PAUSED', page_hidden_reason: 'the name copies another brand' });
  });
});

describe('the database keeps the trash whole', () => {
  it('in the trash with who, when and why, or none of them; out of it only to ACTIVE or SUSPENDED', async () => {
    const spare = await traderClient(w, 'Shape Check');
    expect(await dbCode(w.app.updateTable('client').set({ status: 'TRASHED' }).where('id', '=', spare.clientId).execute())).toBe('23514');
    expect(await dbCode(w.app.updateTable('client').set({ trashed_at: new Date(), trashed_by: 'x', trash_reason: 'why', status_before_trash: 'ACTIVE' }).where('id', '=', spare.clientId).execute())).toBe('23514');
    await trash(spare.clientId);
    expect(await dbCode(w.app.updateTable('client').set({ status: 'SUSPENDED' }).where('id', '=', spare.clientId).execute())).toBe('23514');
    // Only the trash's own columns may change on it, and the status the trigger allows.
    expect(await dbCode(sql`update client set created_by = 'someone' where id = ${spare.clientId}`.execute(w.app))).toBe('42501');
  });
});
