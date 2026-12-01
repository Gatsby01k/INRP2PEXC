import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { encodeTronAddress } from '@inrp2p/kernel';
import { pgErrorCode } from '@inrp2p/db';
import type { OutboxEvent } from '@inrp2p/outbox';
import { createTestClientLogin, runAs } from '@inrp2p/identity/testing';
import { fundBudget } from '@inrp2p/network/testing';
import {
  DEFAULT_RISK_POLICY, type RiskPolicy, acceptOrder, applyAsTrader, approveTrader, assignRequest, programmeStartsOpen, readStanding, requireRiskPolicy,
  reviewTraderDestination, setAvailability, setTraderRequiredReserve, sharedReserveAddress, switchOnIssues, traderApplicationOptions, traderHome, traderReviewHandler, updateBlock,
} from '@inrp2p/traders';
import { type TraderPerson, type TradersWorld, clientRequest, configureProgram, confirmOnChain, createTradersWorld, sendUsdt, traderIdOf } from './traders-world.ts';

/**
 * ADR 0040: a trader may start without a Security Reserve. A level of the risk policy carries a limit of its own that
 * needs no reserve, the reserve multiplies on top, and — only while the first level has such a limit — the programme
 * may ask for no reserve at all: a clean applicant is then approved by rule with nothing sent, and deals within that
 * limit from its first order. Nothing of this is on until a person sets it, and the database refuses the half-set pair.
 */

/** What the exchange already allows a client meeting a client (ADR 0033), said for traders, in USDT. */
const START: RiskPolicy = {
  cleanDays: 30,
  tiers: [
    { minDeals: 0, minDays: 0, dealX: 2, openX: 4, baseDeal: 300, baseOpen: 600 },
    { minDeals: 10, minDays: 7, dealX: 5, openX: 15, baseDeal: 1000, baseOpen: 3000 },
    { minDeals: 50, minDays: 30, dealX: 10, openX: 30, baseDeal: 5000, baseOpen: 15000 },
  ],
};

let w: TradersWorld;
let reserveAddress: string;
beforeAll(async () => {
  w = await createTradersWorld('trader_start');
  await configureProgram(w, { reserve: '500', autoReview: true, riskPolicy: DEFAULT_RISK_POLICY });
  reserveAddress = (await sharedReserveAddress(w.app))!.address;
});
afterAll(async () => w.close());

async function stranger(): Promise<TraderPerson> {
  const login = await createTestClientLogin(w.t.owner, { emailVerified: true });
  return { userId: login.userId, actor: { kind: 'CLIENT', userId: login.userId, sessionId: login.sessionId }, ref: login.ref as TraderPerson['ref'] };
}

let accountSeq = 830000000000;
const application = (name: string, opts: { holder?: string } = {}) => ({
  fullName: name, entityType: 'INDIVIDUAL' as const, telegram: '@p2p_trader', experience: 'BINANCE' as const, offersBuy: false, offersSell: true,
  typicalUsdt: '250', dailyUsdt: '2000',
  bank: { holderName: opts.holder ?? name, bankName: 'ICICI Bank', accountNumber: String(accountSeq++), ifsc: 'ICIC0001234', rails: ['IMPS'] as const },
  wallet: { address: encodeTronAddress(randomBytes(20)), label: 'Trading wallet' }, confirmOwnership: true,
});

async function applied(name: string, opts: Parameters<typeof application>[1] = {}) {
  const who = await stranger();
  const payload = application(name, opts);
  await runAs(w.app, applyAsTrader(who.actor, w.traderDeps), who.ref, 'trader.apply', payload);
  const cu = await w.app.selectFrom('client_user').select('client_id').where('user_id', '=', who.userId).executeTakeFirstOrThrow();
  return { who, traderId: await traderIdOf(w.app, cu.client_id), clientId: cu.client_id, wallet: payload.wallet.address };
}

/** Hands the review handler every event it has not seen, each once, as the dispatcher would. */
const seen = new Set<string>();
async function review(): Promise<void> {
  const handler = traderReviewHandler(w.app);
  const rows = await w.app.selectFrom('outbox_event').select(['id', 'type', 'aggregate_type', 'aggregate_id', 'payload', 'correlation_id']).orderBy('created_at').execute();
  for (const e of rows) {
    if (seen.has(e.id) || !handler.handles(e.type)) continue;
    seen.add(e.id);
    await handler.run({ id: e.id, type: e.type, aggregateType: e.aggregate_type, aggregateId: e.aggregate_id, payload: e.payload, correlationId: e.correlation_id } as OutboxEvent);
  }
}

const profileOf = (traderId: string) =>
  w.app.selectFrom('trader_profile').select(['status', 'auto_review_flags', 'required_reserve_minor', 'reviewed_by', 'review_note', 'bank_account_id', 'wallet_id']).where('id', '=', traderId).executeTakeFirstOrThrow();
const statusOf = async (table: 'bank_account' | 'crypto_wallet', id: string) => (await w.app.selectFrom(table).select('status').where('id', '=', id).executeTakeFirstOrThrow()).status;

describe('the programme asks for no reserve only together with a limit a new trader can deal within', () => {
  it('refuses the reserve at zero while the first level has no limit of its own — in the command and in the database', async () => {
    await expect(configureProgram(w, { reserve: '0', autoReview: true, riskPolicy: DEFAULT_RISK_POLICY })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT', details: { field: 'defaultRequiredReserve' } });
    await expect(sql`update trader_program set default_required_reserve_minor = 0 where id = 1`.execute(w.t.owner)).rejects.toSatisfy((e) => pgErrorCode(e) === '23514');
    expect(await programmeStartsOpen(w.app)).toBe(false);
    // A limit of its own beside a reserve still asked for is a programme like any other: the reserve is the way in.
    await configureProgram(w, { reserve: '500', autoReview: true, riskPolicy: START });
    expect(await programmeStartsOpen(w.app)).toBe(false);
    await configureProgram(w, { reserve: '500', autoReview: true, riskPolicy: DEFAULT_RISK_POLICY });
  });

  it('reads a policy the database and the code agree on, case for case', async () => {
    const [a, b, c] = START.tiers;
    const cases: unknown[] = [
      START,
      DEFAULT_RISK_POLICY,
      { ...START, tiers: [{ ...a, baseDeal: 300, baseOpen: 200 }, b, c] },
      { ...START, tiers: [{ ...a, baseDeal: 300.5 }, b, c] },
      { ...START, tiers: [{ ...a, baseDeal: '300' }, b, c] },
      { ...START, tiers: [a, { ...b, baseDeal: 100, baseOpen: 3000 }, c] },
      { ...START, tiers: [a, b, { ...c, baseDeal: 5000, baseOpen: 2000 }] },
      { ...START, tiers: [a, b, { ...c, baseDeal: 1_000_001, baseOpen: 1_000_001 }] },
      { ...START, tiers: [{ minDeals: 0, minDays: 0, dealX: 2, openX: 4, baseOpen: 600 }, b, c] },
    ];
    for (const x of cases) {
      let code = true;
      try {
        requireRiskPolicy(x);
      } catch {
        code = false;
      }
      const db = await sql<{ ok: boolean }>`select inrp2p_valid_trader_risk_policy(${JSON.stringify(x)}::jsonb) as ok`.execute(w.app);
      expect([JSON.stringify(x), db.rows[0]!.ok]).toEqual([JSON.stringify(x), code]);
    }
  });
});

describe('under a programme that asks for a reserve, zero is nobody’s to set', () => {
  it('refuses an approval at zero — the desk’s command, and IX138 for any writer', async () => {
    const x = await applied('Kiran Das');
    await review();
    expect(await profileOf(x.traderId)).toMatchObject({ status: 'UNDER_REVIEW', auto_review_flags: ['WALLET_NOT_PROVEN', 'RESERVE_SHORT'] });
    const p = await profileOf(x.traderId);
    await runAs(w.app, reviewTraderDestination(w.finance.actor), w.finance.ref, 'trader.review_destination', { traderId: x.traderId, destination: 'WALLET', decision: 'VERIFY', note: null });
    expect(await statusOf('bank_account', p.bank_account_id)).toBe('ACTIVE');
    await expect(runAs(w.app, approveTrader(w.finance.actor), w.finance.ref, 'trader.approve', { traderId: x.traderId, requiredReserve: '0' })).rejects.toMatchObject({ code: 'TRADER_RESERVE_NOT_SET' });
    await expect(sql`update trader_profile set status = 'APPROVED', required_reserve_minor = 0, approved_at = now(), reviewed_at = now(), reviewed_by = 'TEST' where id = ${x.traderId}`.execute(w.t.owner))
      .rejects.toSatisfy((e) => pgErrorCode(e) === 'IX138' && /start without one/.test((e as Error).message));
    // The same trader, approved with a reserve as always: a requirement of zero is still refused afterwards.
    await runAs(w.app, approveTrader(w.finance.actor), w.finance.ref, 'trader.approve', { traderId: x.traderId, requiredReserve: '500' });
    await expect(runAs(w.app, setTraderRequiredReserve(w.finance.actor), w.finance.ref, 'trader.set_required_reserve', { traderId: x.traderId, requiredReserve: '0', reason: 'test' })).rejects.toMatchObject({ code: 'INVALID_AMOUNT' });
  });
});

describe('a trader starts without a Security Reserve', () => {
  let waiting: Awaited<ReturnType<typeof applied>>;

  it('an applicant who waited for its reserve is reviewed again the moment the programme stops asking for one', async () => {
    waiting = await applied('Meera Pillai');
    await review();
    expect(await profileOf(waiting.traderId)).toMatchObject({ status: 'UNDER_REVIEW', auto_review_flags: ['WALLET_NOT_PROVEN', 'RESERVE_SHORT'] });
    expect((await traderHome(w.app, waiting.who.userId)).review).toEqual({ automatic: true, waitingOn: 'RESERVE', reserveToSend: '500.000000' });

    await configureProgram(w, { reserve: '0', autoReview: true, riskPolicy: START });
    expect(await programmeStartsOpen(w.app)).toBe(true);
    // The policy that makes it possible cannot be taken away while the reserve stays at zero.
    await expect(configureProgram(w, { autoReview: true, riskPolicy: DEFAULT_RISK_POLICY })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(sql`update trader_program set risk_policy = ${JSON.stringify(DEFAULT_RISK_POLICY)}::jsonb where id = 1`.execute(w.t.owner)).rejects.toSatisfy((e) => pgErrorCode(e) === '23514');

    await review();
    const approved = await profileOf(waiting.traderId);
    expect(approved).toMatchObject({ status: 'APPROVED', auto_review_flags: [], reviewed_by: 'SYSTEM', required_reserve_minor: 0n });
    expect(approved.review_note).toMatch(/no Security Reserve to start/);
  });

  it('a clean applicant is approved by rule with nothing sent: bank and wallet verified, the authority to commit, nothing switched on', async () => {
    const a = await applied('Asha Menon');
    // Before the rules have read it: nothing to send, nobody to wait for.
    const before = await traderHome(w.app, a.who.userId);
    expect(before.review).toEqual({ automatic: true, waitingOn: 'RULES', reserveToSend: '0.000000' });
    expect(before).toMatchObject({ programmeReserve: '0.000000', levels: [{ level: 'NEW', baseDeal: '300.000000', baseOpen: '600.000000', dealX: 2 }, { level: 'PROVEN', deals: 10, days: 7, baseDeal: '1000.000000' }, { level: 'TRUSTED', baseDeal: '5000.000000' }] });
    expect((await traderApplicationOptions(w.app, (await stranger()).userId)).levels?.[0]).toMatchObject({ baseDeal: '300.000000' });

    await review();
    const p = await profileOf(a.traderId);
    expect(p).toMatchObject({ status: 'APPROVED', auto_review_flags: [], reviewed_by: 'SYSTEM', required_reserve_minor: 0n });
    expect(await statusOf('bank_account', p.bank_account_id)).toBe('ACTIVE');
    expect(await statusOf('crypto_wallet', p.wallet_id)).toBe('ACTIVE');
    const walletAudit = await w.app.selectFrom('audit_event').select('after').where('entity_id', '=', a.traderId).where('action', '=', 'trader.destination_verified').execute();
    expect(walletAudit.map((r) => (r.after as { note: string }).note)).toContain('Checked by the programme’s rules: on no other file, never rejected');
    const cu = await w.app.selectFrom('client_user').select('can_accept_quotes').where('user_id', '=', a.who.userId).executeTakeFirstOrThrow();
    expect(cu.can_accept_quotes).toBe(true);

    const { standing, reserve } = await readStanding(w.app, a.traderId);
    expect(standing).toMatchObject({ status: 'APPROVED', available: false, reserveSet: true, reserveFunded: true, destinationsActive: true });
    expect(switchOnIssues(standing)).toEqual([]);
    expect(reserve.limits).toMatchObject({ tier: { name: 'NEW' }, baseDealMinor: 300_000_000n, maxDealMinor: 300_000_000n, maxOpenMinor: 600_000_000n });
    expect((await traderHome(w.app, a.who.userId)).limits).toMatchObject({ level: 'NEW', maxDeal: '300.000000', maxOpen: '600.000000', baseDeal: '300.000000', next: { level: 'PROVEN', deals: 10, days: 7 } });
  });

  it('what a rule cannot settle still waits for a person — and nothing else is asked of the applicant', async () => {
    const b = await applied('Rohan Verma', { holder: 'Sunita Traders' });
    await review();
    expect(await profileOf(b.traderId)).toMatchObject({ status: 'UNDER_REVIEW', auto_review_flags: ['BANK_NAME_MISMATCH'] });
    expect((await traderHome(w.app, b.who.userId)).review).toMatchObject({ automatic: true, waitingOn: 'DESK', reserveToSend: '0.000000' });
  });

  describe('and deals within its level’s own limit', () => {
    const admin = () => waiting.who;
    const offer = async (amount: string) => {
      const requestId = await clientRequest(w, 'BUY_USDT', amount);
      return runAs(w.app, assignRequest(w.dealer.actor), w.dealer.ref, 'trader_order.assign', { requestId, plannedClientRate: '97.000000' });
    };
    const accept = (ref: string) => runAs(w.app, acceptOrder(admin().actor), admin().ref, 'trader_order.accept', { ref });

    beforeAll(async () => {
      // The only trader online in this world: prices set, the network's own deposit in, switched on — no reserve anywhere.
      await fundBudget(w.app, { traderId: waiting.traderId, amountSun: 10_000_000_000n, from: waiting.wallet });
      const block = await w.app.selectFrom('trader_block').select('version').where('trader_id', '=', waiting.traderId).where('side', '=', 'SELL_USDT').executeTakeFirstOrThrow();
      await runAs(w.app, updateBlock(admin().actor), admin().ref, 'trader.update_block', { side: 'SELL_USDT', expectedVersion: block.version, capacity: '20000', rate: '97.00', minOrder: '20', maxOrder: '20000', status: 'ACTIVE' as const });
      await runAs(w.app, setAvailability(admin().actor), admin().ref, 'trader.set_availability', { available: true });
    });

    it('is offered a deal inside the limit, none above it, and no more than the level allows open together', async () => {
      await expect(offer('301')).rejects.toMatchObject({ code: 'TRADER_NONE_ELIGIBLE', details: { excluded: { DEAL_ABOVE_LIMIT: 1 } } });
      await accept((await offer('250')).ref);
      await accept((await offer('250')).ref);
      await expect(offer('150')).rejects.toMatchObject({ code: 'TRADER_NONE_ELIGIBLE', details: { excluded: { OPEN_ABOVE_LIMIT: 1 } } });
      const { reserve } = await readStanding(w.app, waiting.traderId);
      // Nothing was asked for, nothing is held, and nothing backs deals the level's own limit covers.
      expect(reserve).toMatchObject({ engaged: true, openOrders: 2 });
      expect([reserve.balance.toDecimalString(), reserve.locked.toDecimalString(), reserve.shortfall.toDecimalString()]).toEqual(['0.000000', '0.000000', '0.000000']);
      expect(reserve.limits).toMatchObject({ backingMinor: 0n, exposure: { totalMinor: 500_000_000n, largestMinor: 250_000_000n } });
    });

    it('a reserve it chooses to send adds to the limit at once — and what its larger deals stand on is locked', async () => {
      await sendUsdt(w, waiting.wallet, reserveAddress, '500');
      await confirmOnChain(w);
      // 300 of its own + 500 × 2 a deal; 600 + 500 × 4 open.
      expect((await traderHome(w.app, admin().userId)).limits).toMatchObject({ maxDeal: '1300.000000', maxOpen: '2600.000000', baseDeal: '300.000000', open: '500.000000' });
      await accept((await offer('1300')).ref);
      await expect(offer('1301')).rejects.toMatchObject({ code: 'TRADER_NONE_ELIGIBLE', details: { excluded: { DEAL_ABOVE_LIMIT: 1 } } });
      const { reserve } = await readStanding(w.app, waiting.traderId);
      // The 1,300 deal is 1,000 beyond the level's own limit: at ×2 it stands on 500 of reserve — all of it.
      expect(reserve.limits?.backingMinor).toBe(500_000_000n);
      // …so none of it can be taken back while that deal is open (a withdrawal is never more than `available`).
      expect([reserve.locked.toDecimalString(), reserve.available.toDecimalString()]).toEqual(['500.000000', '0.000000']);
    });
  });
});
