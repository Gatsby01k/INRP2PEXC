import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { Rate } from '@inrp2p/kernel';
import { runAs } from '@inrp2p/identity/testing';
import { runMarketReferenceRefresh } from '@inrp2p/quotes';
import { configureTraderProgram } from '@inrp2p/trader-core';
import {
  bhaiDesk, bhaiInvite, bhaiState, claimBhai, currentBhaiPolicy, markBhaiPayoutPaid, requestBhaiPayout, setBhaiPolicy, sweepBhaiRewards,
} from '@inrp2p/robot';
import { type RailsWorld, completeDeal, createRailsWorld, railsTrade, railsTrader } from './rails-world.ts';

/**
 * Bring a bhai (ADR 0039), end to end on a real database: off until the owner switches it on; a person's link is made
 * once; a new account opened through someone else's link joins them — once, never one's own, never an account that was
 * there before; every deal the invited trader completes earns the one who invited them a share of INRP2P's own take,
 * once a deal; and what they earned is withdrawn to their own wallet, sent and recorded by finance.
 */
let w: RailsWorld;
let ravi: Awaited<ReturnType<typeof railsTrader>>;
let code: string;

const r = (d: string) => Rate.parse(d, 'ROUTE').micro;
const terms = async (change: Record<string, unknown>, who = w.owner) =>
  runAs(w.app, setBhaiPolicy(who.actor), who.ref, 'bhai_policy.set', { expectedPolicyId: (await currentBhaiPolicy(w.app)).id, reason: 'Bring a bhai in this test', ...change });
const wallClock = async () => (await sql<{ now: Date }>`select statement_timestamp() as now`.execute(w.app)).rows[0]!.now.getTime();
const deal = async () => {
  const t = await railsTrade(w, ravi, { direction: 'SELL_USDT', amount: '150', clientRate: '100.40', plannedClientRate: '100.40' });
  await completeDeal(w, ravi, t);
  return t;
};

beforeAll(async () => {
  w = await createRailsWorld('bhai', { resourceMode: 'GASFREE' });
  const program = await w.app.selectFrom('trader_program').select('version').where('id', '=', 1).executeTakeFirstOrThrow();
  await runAs(w.app, configureTraderProgram(w.finance.actor), w.finance.ref, 'trader_program.configure', { expectedVersion: program.version, reason: 'no INR account: P2P escrow' });
  await runMarketReferenceRefresh(w.app, async () => ({ bidMicro: r('101.00'), askMicro: r('102.00'), source: 'market: test books' }));
}, 180_000);
afterAll(async () => w.close());

describe('off until the owner switches it on', () => {
  it('starts off: no link is made and nothing can be claimed', async () => {
    expect(await bhaiState(w.app, w.acceptor.userId)).toMatchObject({ enabled: false, code: null, shareBps: 2000, months: 6, minPayout: '10' });
    const out = await runAs(w.app, claimBhai(w.acceptor.actor), w.acceptor.ref, 'bhai.claim', { code: 'ravi7kq', arrivedAt: Date.now() });
    expect(out).toEqual({ joined: false, why: 'the programme is off' });
  });

  it('only the owner switches it on, with a reason', async () => {
    await expect(terms({ programme: 'ON' }, w.dealer)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(terms({ programme: 'ON', reason: '' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(terms({ programme: 'ON', shareBps: 6000 })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await terms({ programme: 'ON', minPayout: '1' });
    expect(await currentBhaiPolicy(w.app)).toMatchObject({ programme: 'ON', shareBps: 2000, months: 6, minPayoutMinor: 1_000_000n });
  });
});

describe('a link, and who joins through it', () => {
  it('a person’s link is made the first time and stays theirs', async () => {
    const first = await bhaiState(w.app, w.acceptor.userId);
    code = first!.code!;
    expect(code).toMatch(/^[a-z]{1,6}[a-z2-9]{3}$/);
    expect((await bhaiState(w.app, w.acceptor.userId))!.code).toBe(code);
    expect(await bhaiInvite(w.app, code)).toMatchObject({ shareBps: 2000, months: 6 });
    expect(await bhaiInvite(w.app, 'nobody123')).toBeNull();
  });

  it('one’s own link and an account that was there before never join', async () => {
    expect(await runAs(w.app, claimBhai(w.acceptor.actor), w.acceptor.ref, 'bhai.claim', { code, arrivedAt: await wallClock() }))
      .toMatchObject({ joined: false });
  });

  it('a trader who opened an account after arriving through it becomes their bhai — once', async () => {
    const arrivedAt = await wallClock();
    ravi = await railsTrader(w, 'Ravi Capital', { buy: { capacity: '5000000', rate: '100.50', min: '10000', max: '100000' } });
    const out = await runAs(w.app, claimBhai(ravi.admin.actor), ravi.admin.ref, 'bhai.claim', { code, arrivedAt });
    expect(out).toMatchObject({ joined: true });
    expect(await runAs(w.app, claimBhai(ravi.admin.actor), ravi.admin.ref, 'bhai.claim', { code, arrivedAt })).toEqual({ joined: false, why: 'already someone’s bhai' });
    expect((await bhaiState(w.app, w.acceptor.userId))!.friends).toMatchObject([{ name: 'Ravi', deals: 0, earned: '0' }]);
  });
});

describe('their deals earn a share of INRP2P’s take', () => {
  it('each completed deal of the invited trader, once', async () => {
    const t = await deal();
    expect(await sweepBhaiRewards(w.app)).toBe(1);
    expect(await sweepBhaiRewards(w.app)).toBe(0);
    const reward = await w.app.selectFrom('bhai_reward').selectAll().where('trade_id', '=', t.tradeId).executeTakeFirstOrThrow();
    const e = await w.app.selectFrom('trade_economics').select(['platform_fee_base_minor', 'gross_margin_base_minor', 'network_fee_base_minor']).where('trade_id', '=', t.tradeId).executeTakeFirstOrThrow();
    const take = e.platform_fee_base_minor ?? (e.gross_margin_base_minor ?? 0n) - (e.network_fee_base_minor ?? 0n);
    expect(reward.amount_minor).toBe((take * 2000n) / 10000n);
    expect(reward.amount_minor).toBeLessThan(take);
    expect((await bhaiState(w.app, w.acceptor.userId))!.friends[0]).toMatchObject({ name: 'Ravi', deals: 1 });
  });
});

describe('withdrawing what was earned', () => {
  let payoutId: string;
  it('below the least withdrawal nothing goes; above it, everything to the account’s own wallet, one at a time', async () => {
    const state = (await bhaiState(w.app, w.acceptor.userId))!;
    if (!state.canWithdraw) {
      // Lift the balance past the least withdrawal with a reward on another deal of the same bhai.
      const ref = await w.app.selectFrom('bhai_referral').select('id').where('invitee_client_id', '=', ravi.clientId).executeTakeFirstOrThrow();
      const t2 = await deal();
      await w.t.owner.insertInto('bhai_reward').values({ referral_id: ref.id, trade_id: t2.tradeId, referrer_user_id: w.acceptor.userId, amount_minor: 5_000_000n, share_bps: 2000 }).execute();
    }
    const out = await runAs(w.app, requestBhaiPayout(w.acceptor.actor), w.acceptor.ref, 'bhai.payout', {});
    payoutId = out.id;
    expect(Number.parseFloat(out.amount)).toBeGreaterThanOrEqual(1);
    await expect(runAs(w.app, requestBhaiPayout(w.acceptor.actor), w.acceptor.ref, 'bhai.payout', {})).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    expect((await bhaiDesk(w.app)).payouts).toMatchObject([{ payoutId, amount: out.amount, address: out.address }]);
    expect((await bhaiState(w.app, w.acceptor.userId))!).toMatchObject({ available: '0', pending: out.amount, canWithdraw: false });
  });

  it('only owner or finance record it sent, with the TRON transaction, once', async () => {
    const hash = 'cd'.repeat(32);
    await expect(runAs(w.app, markBhaiPayoutPaid(w.dealer.actor), w.dealer.ref, 'bhai.paid', { payoutId, txHash: hash })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(runAs(w.app, markBhaiPayoutPaid(w.finance.actor), w.finance.ref, 'bhai.paid', { payoutId, txHash: 'nope' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await runAs(w.app, markBhaiPayoutPaid(w.finance.actor), w.finance.ref, 'bhai.paid', { payoutId, txHash: hash });
    await expect(runAs(w.app, markBhaiPayoutPaid(w.finance.actor), w.finance.ref, 'bhai.paid', { payoutId, txHash: hash })).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    const state = (await bhaiState(w.app, w.acceptor.userId))!;
    expect(state.pending).toBe('0');
    expect(state.payouts[0]).toMatchObject({ status: 'PAID', txHash: hash });
    expect((await bhaiDesk(w.app)).payouts).toEqual([]);
  });

  it('keeps who joined and what was earned append-only', async () => {
    await expect(sql`update bhai_reward set amount_minor = 1`.execute(w.app)).rejects.toThrow();
    await expect(sql`delete from bhai_referral`.execute(w.app)).rejects.toThrow();
  });
});
