import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { Money, Rate, encodeTronAddress } from '@inrp2p/kernel';
import { pgErrorCode } from '@inrp2p/db';
import { executeCommand } from '@inrp2p/commands';
import { runAs } from '@inrp2p/identity/testing';
import { networkView } from '@inrp2p/desk';
import { globalImbalance } from '@inrp2p/ledger';
import { setNetworkFeePolicy, warmAccountsFree } from '@inrp2p/network';
import { acceptQuote, createRequest, quoteDeskDealInTx } from '@inrp2p/quotes';
import { watchedAddresses } from '@inrp2p/scanner';
import { claimIncomingFiat, confirmClientReceipt } from '@inrp2p/settlement';
import { attachDeskClientInTx, configureTraderProgram } from '@inrp2p/trader-core';
import { confirmOrderPaymentReceived, openDesk, orderDeliveryAddress, reconcileOrderNow, setDeskPrices, setDeskStatus, submitOrderPayment } from '@inrp2p/traders';
import { registerTreasuryWallet, releaseCooledDownAddresses } from '@inrp2p/treasury';
import { CLIENT_SENDER, balanceOf, settleFirstLeg } from '../../packages/settlement/test/world.ts';
import { confirmOnChain, sendUsdt, utr } from './traders-world.ts';
import { type RailsWorld, createRailsWorld, railsSettle, railsTrader, railsTurn } from './rails-world.ts';

/**
 * A deal carries its own path (ADR 0038): a GasFree deal account is used again once its deal is over and it has rested, so
 * a deal pays for an activation only on an account nobody used yet; INRP2P's fee stays at the account and is swept when
 * the fees there are worth a transfer, which they pay themselves. Under the `POOLED` policy — the tests of ADR 0022
 * (`gasfree.int`) hold the `SWEPT` one exactly as it was.
 */
let w: RailsWorld;
let desk: Awaited<ReturnType<typeof railsTrader>>;
let deskId: string;
let revenue: string;

const SYSTEM = { type: 'SYSTEM' as const, id: null, surface: 'SYSTEM' as const };
const usdt = (d: string) => Money.parse(d, 'USDT').minor;
const system = <R>(name: string, fn: Parameters<typeof executeCommand<Record<string, unknown>, R>>[1]['handle']) =>
  executeCommand(w.app, { authorize: async () => {}, handle: fn }, { name, actor: SYSTEM, payload: {}, idempotencyKey: randomUUID(), financial: true }).then((o) => o.result);
const quoteDeal = (requestId: string, clientRate: string | null = null) =>
  system('desk_deal.quote', (ctx) => quoteDeskDealInTx(ctx, w.railsDeps, { requestId, clientRateMicro: clientRate ? Rate.parse(clientRate, 'CLIENT').micro : null, validitySeconds: 120, committedBy: desk.admin.userId }));
const deskRequest = (direction: 'SELL_USDT' | 'BUY_USDT', amount: string) =>
  runAs(w.app, createRequest(w.acceptor.actor, {}), w.acceptor.ref, 'request.create', {
    clientId: w.clientId, direction, fixedSide: 'BASE' as const, amount, deskId, ...(direction === 'SELL_USDT' ? { bankAccountId: w.bankAccountId } : { walletId: w.walletId }),
  });
const accept = (quoteId: string) => runAs(w.app, acceptQuote(w.acceptor.actor, w.railsDeps), w.acceptor.ref, 'quote.accept', { quoteId });
const setPolicy = (payload: Record<string, unknown>) => runAs(w.app, setNetworkFeePolicy(w.owner.actor), w.owner.ref, 'settings.network_fees', { reason: 'test: what a deal carries', ...payload });
const refOf = async (tradeId: string) => (await w.app.selectFrom('trade').select('ref').where('id', '=', tradeId).executeTakeFirstOrThrow()).ref;
const stateOf = async (tradeId: string) => (await w.app.selectFrom('trade').select('lifecycle_state').where('id', '=', tradeId).executeTakeFirstOrThrow()).lifecycle_state;
const orderRefOf = async (orderId: string) => (await w.app.selectFrom('trader_order').select('ref').where('id', '=', orderId).executeTakeFirstOrThrow()).ref;
const sends = (tradeId: string) => w.app.selectFrom('chain_send').selectAll().where('trade_id', '=', tradeId).orderBy('created_at').execute();
const permitsOf = (sendId: string) => w.app.selectFrom('gasfree_permit').selectAll().where('send_id', '=', sendId).orderBy('seq').execute();
const holdOf = (tradeId: string) => w.app.selectFrom('network_budget_hold').selectAll().where('trade_id', '=', tradeId).executeTakeFirstOrThrow();
const termsOf = (quoteId: string) => w.app.selectFrom('quote_network_fee').selectAll().where('quote_id', '=', quoteId).executeTakeFirstOrThrow();
const accountOf = (address: string) => w.app.selectFrom('deposit_address').selectAll().where('address', '=', address).executeTakeFirstOrThrow();
const clientWallet = async () => (await w.app.selectFrom('crypto_wallet').select('address').where('id', '=', w.walletId).executeTakeFirstOrThrow()).address;
const dbCode = (p: Promise<unknown>) => p.then(() => null, (e) => pgErrorCode(e) ?? e);
const releaseJob = () => system('deposit_address.cooldown_release', (ctx) => releaseCooledDownAddresses(ctx));
const sweepsFrom = (address: string) => w.app.selectFrom('chain_send').selectAll().where('purpose', '=', 'FEE_SWEEP').where('from_address', '=', address).orderBy('created_at').execute();

/** The account's rest is over (its cooldown is put behind now, as the hours passing would), and the job that looks runs. */
async function rested(address: string) {
  await sql`update deposit_address set cooldown_until = statement_timestamp() - interval '1 second' where address = ${address} and status = 'COOLDOWN'`.execute(w.app);
  return releaseJob();
}

/** The address a sale's client sends its USDT to. */
const depositOf = async (tradeId: string) =>
  (await w.app.selectFrom('deposit_assignment as a').innerJoin('deposit_address as d', 'd.id', 'a.deposit_address_id').select(['d.address', 'd.id']).where('a.trade_id', '=', tradeId).executeTakeFirstOrThrow());

/** A client's sale to the desk, through to the desk's rupees confirmed by the client and the signer paying the desk. */
async function sellToDesk(amount: string) {
  const request = await deskRequest('SELL_USDT', amount);
  const quote = await quoteDeal(request.requestId);
  const accepted = await accept(quote.quoteId);
  await settleFirstLeg(w, accepted.tradeId);
  const paid = await runAs(w.app, submitOrderPayment(desk.admin.actor), desk.admin.ref, 'trader_order.submit_payment', { ref: await orderRefOf(quote.orderId), rail: 'IMPS' as const, utr: utr() });
  const holder = (await w.app.selectFrom('bank_account').select('holder_name').where('id', '=', desk.bankAccountId).executeTakeFirstOrThrow()).holder_name;
  await runAs(w.app, confirmClientReceipt(w.acceptor.actor, w.settlementDeps), w.acceptor.ref, 'payout.confirm_received', { tradeRef: await refOf(accepted.tradeId), legRef: paid.settlementRef, senderName: holder });
  await railsSettle(w, accepted.tradeId);
  return { quote, tradeId: accepted.tradeId, address: (await depositOf(accepted.tradeId)).address };
}

beforeAll(async () => {
  w = await createRailsWorld('warm', { resourceMode: 'GASFREE' });
  const program = await w.app.selectFrom('trader_program').select('version').where('id', '=', 1).executeTakeFirstOrThrow();
  await runAs(w.app, configureTraderProgram(w.finance.actor), w.finance.ref, 'trader_program.configure', { expectedVersion: program.version, riskPolicy: null, reason: 'desks deal P2P' });
  desk = await railsTrader(w, 'Malabar Desk', {
    buy: { capacity: '50000000', rate: '101.20', min: '100', max: '20000000' },
    sell: { capacity: '500000', rate: '101.80', min: '10', max: '200000' },
  }, '0');
  const opened = await runAs(w.app, openDesk(desk.admin.actor), desk.admin.ref, 'desk.open', { handle: 'malabar', displayName: 'Malabar' });
  await runAs(w.app, setDeskStatus(desk.admin.actor), desk.admin.ref, 'desk.set_status', { expectedVersion: opened.version, status: 'LIVE' as const });
  await runAs(w.app, setDeskPrices(desk.admin.actor), desk.admin.ref, 'desk.set_prices', {
    prices: [{ direction: 'SELL_USDT' as const, rate: '100.900000', min: '10', max: '20000', live: true }, { direction: 'BUY_USDT' as const, rate: '102.100000', min: '10', max: '20000', live: true }],
    validForHours: 48,
  });
  await system('desk_client.attach', (ctx) => attachDeskClientInTx(ctx, { deskId: opened.deskId, clientId: w.clientId, source: 'PAGE' }));
  deskId = opened.deskId;
  revenue = encodeTronAddress(Buffer.alloc(20, 9));
  await runAs(w.app, registerTreasuryWallet(w.owner.actor), w.owner.ref, 'treasury.register_wallet', { network: 'TRON' as const, address: revenue, label: 'INRP2P revenue', role: 'REVENUE' as const });
  // Accounts are used again after an hour's rest; an account is swept once it holds 2 USDT of INRP2P's fees.
  await setPolicy({ usdtPath: 'POOLED', poolCooldownHours: 1, feeSweepMin: '2' });
});
afterAll(async () => w.close());

describe('a deal carries its own path', () => {
  let account: string;
  let first: string;
  let second: string;
  let spare: string;

  it('on an account nobody used: its activation and its payout — no sweep, and INRP2P’s fee stays at the account', async () => {
    const before = w.chain.balanceOf(desk.walletAddress);
    const deal = await sellToDesk('75');
    account = deal.address;
    first = deal.tradeId;
    expect(await termsOf(deal.quote.quoteId)).toMatchObject({ unit: 'USDT', usdt_path: 'FRESH', fee_usdt_minor: usdt('3'), transfer_fee_usdt_minor: usdt('1.5'), activate_fee_usdt_minor: usdt('1.5'), sends_priced: 1 });
    // 75 USDT less INRP2P's 1% and the network: 3 USDT, where it was 4.5.
    expect(usdt(deal.quote.deskBase)).toBe(usdt('75') - usdt('0.75') - usdt('3'));
    expect(await stateOf(deal.tradeId)).toBe('COMPLETED');
    expect(w.chain.balanceOf(desk.walletAddress) - before).toBe(usdt(deal.quote.deskBase));
    const [payment] = await sends(deal.tradeId);
    expect(payment).toMatchObject({ purpose: 'ROUTE_PAYMENT', status: 'CONFIRMED', fee_cap_usdt_minor: usdt('3') });
    expect((await permitsOf(payment!.id))[0]).toMatchObject({ status: 'CONFIRMED', nonce: 0n, fee_minor: usdt('3'), activate_fee_minor: usdt('1.5') });
    // What is left at the account is INRP2P's fee and nothing else: no network was carried for a sweep.
    expect(w.chain.balanceOf(account)).toBe(usdt('0.75'));
    expect(await holdOf(deal.tradeId)).toMatchObject({ status: 'CLOSED', sends: 1, deal_funded_usdt_minor: usdt('3'), spent_usdt_minor: usdt('3'), unused_usdt_minor: 0n });
    expect(await balanceOf(w.app, 'LIAB:NETWORK_ALLOWANCE', 'USDT', { tradeId: deal.tradeId })).toBe(0n);
    // Under the threshold nothing is swept; the account rests for the hour the policy says.
    for (let i = 0; i < 3; i++) await railsTurn(w);
    expect(await sweepsFrom(account)).toHaveLength(0);
    const resting = await accountOf(account);
    expect(resting).toMatchObject({ status: 'COOLDOWN', gasfree_controller: w.gasFree.chain.controller });
    const rest = (resting.cooldown_until!.getTime() - Date.now()) / 1000;
    expect(rest).toBeGreaterThan(3500);
    expect(rest).toBeLessThan(3700);
    expect(await globalImbalance(w.app)).toEqual([]);
  });

  it('the account rests, then waits for the next deal — watched while it waits', async () => {
    expect(await releaseJob()).toEqual({ available: 0, retired: 0 });
    expect(await warmAccountsFree(w.app, w.gasFree.chain.controller)).toBe(0);
    expect(await rested(account)).toEqual({ available: 1, retired: 0 });
    expect(await accountOf(account)).toMatchObject({ status: 'AVAILABLE', cooldown_until: null });
    expect((await watchedAddresses(w.app)).find((a) => a.address === account)).toMatchObject({ kind: 'DEPOSIT', status: 'AVAILABLE' });
    expect(await warmAccountsFree(w.app, w.gasFree.chain.controller)).toBe(1);
    const view = await networkView(w.app);
    expect(view.gasFree).toMatchObject({ path: 'POOLED', pool: { warm: 1, resting: 0, cooldownHours: 1 } });
    expect(view.gasFree.fees).toMatchObject({ perDeal: '1.500000', perDealWarm: '1.500000', perDealFresh: '3.000000' });
  });

  it('the next deal is priced on it: its payout alone, 1.5 USDT, from the same account', async () => {
    const before = w.chain.balanceOf(desk.walletAddress);
    const deal = await sellToDesk('75');
    second = deal.tradeId;
    expect(deal.address).toBe(account);
    expect(await termsOf(deal.quote.quoteId)).toMatchObject({ usdt_path: 'WARM', fee_usdt_minor: usdt('1.5'), sends_priced: 1 });
    expect(usdt(deal.quote.deskBase)).toBe(usdt('75') - usdt('0.75') - usdt('1.5'));
    expect(w.chain.balanceOf(desk.walletAddress) - before).toBe(usdt(deal.quote.deskBase));
    const [payment] = await sends(deal.tradeId);
    expect(payment).toMatchObject({ purpose: 'ROUTE_PAYMENT', status: 'CONFIRMED', fee_cap_usdt_minor: usdt('1.5') });
    // The account's second permit: no activation is charged twice.
    expect((await permitsOf(payment!.id))[0]).toMatchObject({ status: 'CONFIRMED', nonce: 1n, fee_minor: usdt('1.5'), activate_fee_minor: 0n });
    expect(await holdOf(deal.tradeId)).toMatchObject({ status: 'CLOSED', deal_funded_usdt_minor: usdt('1.5'), spent_usdt_minor: usdt('1.5'), unused_usdt_minor: 0n });
    // Two deals' fees wait there together — still under the threshold.
    expect(w.chain.balanceOf(account)).toBe(usdt('1.5'));
    for (let i = 0; i < 3; i++) await railsTurn(w);
    expect(await sweepsFrom(account)).toHaveLength(0);
    expect(await globalImbalance(w.app)).toEqual([]);
  });

  it('a client buys on it: the account is taken when the price is accepted, the desk funds it, the client gets its USDT in full', async () => {
    await rested(account);
    const before = w.chain.balanceOf(await clientWallet());
    const request = await deskRequest('BUY_USDT', '75');
    const quote = await quoteDeal(request.requestId, '102.500000');
    expect(await termsOf(quote.quoteId)).toMatchObject({ usdt_path: 'WARM', fee_usdt_minor: usdt('1.5') });
    expect(usdt(quote.deskBase)).toBe(usdt('75') + usdt('0.75') + usdt('1.5'));
    const accepted = await accept(quote.quoteId);
    // Taken in the acceptance: no other deal can be given it while the desk has yet to open its order.
    expect(await accountOf(account)).toMatchObject({ status: 'ASSIGNED' });
    expect(await warmAccountsFree(w.app, w.gasFree.chain.controller)).toBe(0);
    const orderRef = await orderRefOf(quote.orderId);
    const { address } = await runAs(w.app, orderDeliveryAddress(desk.admin.actor, w.traderDeps), desk.admin.ref, 'trader_order.delivery_address', { ref: orderRef });
    expect(address).toBe(account);
    await sendUsdt(w, desk.walletAddress, address, quote.deskBase);
    await confirmOnChain(w);
    await runAs(w.app, claimIncomingFiat(w.acceptor.actor), w.acceptor.ref, 'fiat_in.claim', { tradeRef: await refOf(accepted.tradeId), rail: 'IMPS' as const, utr: utr(), fromBankAccountId: w.bankAccountId });
    await runAs(w.app, confirmOrderPaymentReceived(desk.admin.actor, w.traderDeps), desk.admin.ref, 'trader_order.confirm_received', { ref: orderRef, senderName: CLIENT_SENDER });
    await railsSettle(w, accepted.tradeId);
    expect(await stateOf(accepted.tradeId)).toBe('COMPLETED');
    expect(w.chain.balanceOf(await clientWallet()) - before).toBe(usdt('75'));
    const payout = (await sends(accepted.tradeId)).find((s) => s.purpose === 'CLIENT_PAYOUT')!;
    expect((await permitsOf(payout.id))[0]).toMatchObject({ status: 'CONFIRMED', fee_minor: usdt('1.5'), activate_fee_minor: 0n });

    // Three deals' fees — 2.25 USDT — are now worth a transfer: one sweep, its network paid out of them, by the deals that
    // earned them. INRP2P receives what is left; nothing of it was any deal's allowance.
    const earned = w.chain.balanceOf(revenue);
    // The desk's order ends with its deal (the worker's own step), and its delivery address — the account — is free again.
    expect(await reconcileOrderNow(w.app, quote.orderId)).toBe('COMPLETED');
    expect(await accountOf(account)).toMatchObject({ status: 'COOLDOWN' });
    for (let i = 0; i < 4; i++) await railsTurn(w);
    const [sweep, ...more] = await sweepsFrom(account);
    expect(more).toHaveLength(0);
    expect(sweep).toMatchObject({ status: 'CONFIRMED', amount_minor: usdt('0.75'), fee_cap_usdt_minor: usdt('1.5') });
    expect(w.chain.balanceOf(revenue) - earned).toBe(usdt('0.75'));
    expect(w.chain.balanceOf(account)).toBe(0n);
    const network = await w.app.selectFrom('funding_allocation').select(['trade_id', 'amount_minor', 'status']).where('use_chain_send_id', '=', sweep!.id).where('use_kind', '=', 'NETWORK_FEE').execute();
    expect(network.every((a) => a.status === 'CONSUMED')).toBe(true);
    expect(network.reduce((t, a) => t + a.amount_minor, 0n)).toBe(usdt('1.5'));
    expect(new Set(network.map((a) => a.trade_id)).size).toBe(2);
    const moved = await w.app.selectFrom('funding_allocation').select(['amount_minor']).where('use_chain_send_id', '=', sweep!.id).where('use_kind', '=', 'FEE_SWEEP').where('status', '=', 'CONSUMED').execute();
    expect(moved.reduce((t, a) => t + a.amount_minor, 0n)).toBe(usdt('0.75'));
    for (const t of [first, second, accepted.tradeId]) {
      const left = await sql<{ n: string }>`select inrp2p_trade_sweepable(${t}::uuid, ${`TRON:${account}`})::text as n`.execute(w.app);
      expect(left.rows[0]!.n).toBe('0');
    }
    expect(await globalImbalance(w.app)).toEqual([]);
  });

  it('money sent to a waiting account is a case, and the account serves no deal until it is closed (IX149)', async () => {
    await rested(account);
    expect(await warmAccountsFree(w.app, w.gasFree.chain.controller)).toBe(1);
    await sendUsdt(w, encodeTronAddress(Buffer.alloc(20, 3)), account, '25');
    await confirmOnChain(w);
    const opened = await w.app.selectFrom('exception_case as c').innerJoin('crypto_transfer as x', 'x.id', 'c.subject_id')
      .select(['c.type', 'c.status']).where('x.to_address', '=', account).where('c.status', 'in', ['OPEN', 'IN_PROGRESS']).execute();
    expect(opened).toEqual([{ type: 'FUNDS_AFTER_TRADE_CLOSED', status: 'OPEN' }]);
    const poolable = await sql<{ ok: boolean }>`select inrp2p_address_poolable(${account}) as ok`.execute(w.app);
    expect(poolable.rows[0]!.ok).toBe(false);
    expect(await warmAccountsFree(w.app, w.gasFree.chain.controller)).toBe(0);
    expect(await dbCode(sql`update deposit_address set status = 'ASSIGNED' where address = ${account}`.execute(w.app))).toBe('IX149');
    // The next deal is priced with an activation and gets an account of its own.
    const deal = await sellToDesk('75');
    spare = deal.address;
    expect(spare).not.toBe(account);
    expect(await termsOf(deal.quote.quoteId)).toMatchObject({ usdt_path: 'FRESH', fee_usdt_minor: usdt('3') });
    expect(await accountOf(account)).toMatchObject({ status: 'AVAILABLE' });
  });

  it('two prices never count on one account: the second carries an activation and gets an account of its own', async () => {
    await rested(spare);
    expect(await warmAccountsFree(w.app, w.gasFree.chain.controller)).toBe(1);
    const a = await quoteDeal((await deskRequest('SELL_USDT', '400')).requestId);
    expect(await termsOf(a.quoteId)).toMatchObject({ usdt_path: 'WARM', fee_usdt_minor: usdt('1.5') });
    expect(await warmAccountsFree(w.app, w.gasFree.chain.controller)).toBe(0);
    const b = await quoteDeal((await deskRequest('SELL_USDT', '500')).requestId);
    expect(await termsOf(b.quoteId)).toMatchObject({ usdt_path: 'FRESH', fee_usdt_minor: usdt('3') });
    const tradeB = await accept(b.quoteId);
    const tradeA = await accept(a.quoteId);
    expect((await depositOf(tradeA.tradeId)).address).toBe(spare);
    const other = await depositOf(tradeB.tradeId);
    expect(other.address).not.toBe(spare);
    expect(await accountOf(other.address)).toMatchObject({ status: 'ASSIGNED', gasfree_controller: w.gasFree.chain.controller });
    // An account still used by a deal never becomes available, whatever its row is told.
    expect(await dbCode(sql`update deposit_address set status = 'AVAILABLE' where address = ${other.address}`.execute(w.app))).not.toBeNull();
  });

  it('a price with an activation is never opened on an account already activated (IX150)', async () => {
    const request = await deskRequest('BUY_USDT', '200');
    const quote = await quoteDeal(request.requestId, '102.500000');
    expect(await termsOf(quote.quoteId)).toMatchObject({ usdt_path: 'FRESH' });
    const accepted = await accept(quote.quoteId);
    const obligation = await w.app.selectFrom('route_obligation').select('id').where('trade_id', '=', accepted.tradeId).executeTakeFirstOrThrow();
    const warm = await accountOf(account);
    expect(await dbCode(w.app.insertInto('deposit_assignment').values({ deposit_address_id: warm.id, route_obligation_id: obligation.id, expected_amount_minor: usdt('200'), created_by: 'test' }).execute())).toBe('IX150');
  });
});

describe('the switch', () => {
  it('back to accounts used once: a new deal carries activation, payout and sweep again; the policy says which is in force', async () => {
    await setPolicy({ usdtPath: 'SWEPT' });
    const quote = await quoteDeal((await deskRequest('SELL_USDT', '600')).requestId);
    expect(await termsOf(quote.quoteId)).toMatchObject({ usdt_path: 'SWEPT', fee_usdt_minor: usdt('4.5'), sends_priced: 2 });
    expect((await networkView(w.app)).gasFree).toMatchObject({ path: 'SWEPT' });
    await setPolicy({ usdtPath: 'POOLED' });
    await expect(setPolicy({ usdtPath: 'SOMETHING' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(setPolicy({ poolCooldownHours: 0 })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
  });
});
