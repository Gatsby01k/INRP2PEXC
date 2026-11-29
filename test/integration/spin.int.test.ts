import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { Rate } from '@inrp2p/kernel';
import { createTestClientLogin, runAs } from '@inrp2p/identity/testing';
import { createClient, linkClientUser } from '@inrp2p/clients';
import { runMarketReferenceRefresh } from '@inrp2p/quotes';
import { configureTraderProgram } from '@inrp2p/trader-core';
import {
  ODDS_PER_MILLION, addToSpinPot, currentRobotPolicy, currentSpinPolicy, istDay, markSpinPaid, playSpin, potMinor, setRobotPolicy, setSpinPolicy, spinDesk, spinState,
  sweepSpinMorning, sweepSpinPot,
} from '@inrp2p/robot';
import { type RailsWorld, completeDeal, createRailsWorld, railsTrade, railsTrader } from './rails-world.ts';

/**
 * Bhai Pot (ADR 0037), end to end on a real database: off until the owner switches it on; a completed deal earns its client
 * one spin and each day one more, each played once; the server's draw decides what it pays — coins always, a prize in USDT
 * the desk then pays and records, the whole pot for three Bhai, once; the pot fills from each deal's take, once a deal;
 * and Bhai's morning message goes only to someone who asked to hear everything, once a day, in India's late morning.
 */
let w: RailsWorld;
let ravi: Awaited<ReturnType<typeof railsTrader>>;

const r = (d: string) => Rate.parse(d, 'ROUTE').micro;
const o = ODDS_PER_MILLION;
/** The server's dice, scripted: the first number decides the payout, the rest which symbols show it. */
const dice = (...xs: number[]) => {
  let i = 0;
  return () => xs[i++] ?? 0;
};
const MISS = [999_999, 0, 0, 0];
const PAIR = [o.JACKPOT + o.SIX + o.RUPEES + o.TRIPLE, 0, 0, 0];
const SIX = [o.JACKPOT];
const JACKPOT = [0];

const play = (pick: () => number, tradeRef?: string) =>
  runAs(w.app, playSpin(w.acceptor.actor, pick), w.acceptor.ref, 'spin.play', tradeRef ? { tradeRef } : {});
const spins = async (change: Record<string, unknown>, who = w.owner) =>
  runAs(w.app, setSpinPolicy(who.actor), who.ref, 'spin_policy.set', { expectedPolicyId: (await currentSpinPolicy(w.app)).id, reason: 'Bhai Pot in this test', ...change });
const deal = async () => {
  const sale = await railsTrade(w, ravi, { direction: 'SELL_USDT', amount: '150', clientRate: '100.40', plannedClientRate: '100.40' });
  await completeDeal(w, ravi, sale);
  return sale;
};

beforeAll(async () => {
  w = await createRailsWorld('spin', { resourceMode: 'GASFREE' });
  const program = await w.app.selectFrom('trader_program').select('version').where('id', '=', 1).executeTakeFirstOrThrow();
  await runAs(w.app, configureTraderProgram(w.finance.actor), w.finance.ref, 'trader_program.configure', { expectedVersion: program.version, reason: 'no INR account: P2P escrow' });
  await runMarketReferenceRefresh(w.app, async () => ({ bidMicro: r('101.00'), askMicro: r('102.00'), source: 'market: test books' }));
  ravi = await railsTrader(w, 'Ravi Capital', { buy: { capacity: '5000000', rate: '100.50', min: '10000', max: '100000' } });
}, 180_000);
afterAll(async () => w.close());

describe('off until the owner switches it on', () => {
  it('starts off: nobody can spin, and a deal completed while off earns nothing', async () => {
    await deal();
    expect(await spinState(w.app, w.acceptor.userId)).toMatchObject({ enabled: false, dealSpins: 0, daily: false, coins: 0, pot: '0' });
    await expect(play(dice(...MISS))).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('only the owner switches it on, with a reason; the prizes and the pot’s share with it', async () => {
    await expect(spins({ spins: 'ON' }, w.dealer)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(spins({ spins: 'ON', reason: '' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(spins({ spins: 'ON', prizeSix: '10001' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await spins({ spins: 'ON', potShareBps: 1000, prizeSix: '500', prizeRupees: '2' });
    expect(await currentSpinPolicy(w.app)).toMatchObject({ spins: 'ON', potShareBps: 1000, prizeSixMinor: 500_000_000n, prizeRupeesMinor: 2_000_000n });
    // Switched on now: the deal completed before it earned no spin.
    expect(await spinState(w.app, w.acceptor.userId)).toMatchObject({ enabled: true, dealSpins: 0, daily: true });
  });
});

describe('a deal earns a spin; a day brings one more', () => {
  let tradeRef: string;
  it('a completed deal earns its client one spin, played once', async () => {
    tradeRef = (await deal()).tradeRef;
    expect(await spinState(w.app, w.acceptor.userId, { tradeRef })).toMatchObject({ dealSpins: 1, deal: { status: 'READY', result: null } });
    const spun = await play(dice(...PAIR), tradeRef);
    expect(spun).toMatchObject({ source: 'DEAL', tradeRef, outcome: 'PAIR', coins: 50, prize: '0', payout: 'NONE' });
    await expect(play(dice(...PAIR), tradeRef)).rejects.toMatchObject({ code: 'NOT_DUE' });
    expect(await spinState(w.app, w.acceptor.userId, { tradeRef })).toMatchObject({ dealSpins: 0, deal: { status: 'SPUN', result: { outcome: 'PAIR', coins: 50 } } });
  });

  it('then the spin of the day, once', async () => {
    expect(await play(dice(...MISS))).toMatchObject({ source: 'DAILY', tradeRef: null, outcome: 'SPIN', coins: 10 });
    await expect(play(dice(...MISS))).rejects.toMatchObject({ code: 'NOT_DUE' });
    expect(await spinState(w.app, w.acceptor.userId)).toMatchObject({ daily: false, coins: 60 });
  });
});

describe('money won is paid by the desk and recorded', () => {
  let spinId: string;
  it('three sixes win the prize set, owed to the client', async () => {
    const t = await deal();
    const won = await play(dice(...SIX), t.tradeRef);
    expect(won).toMatchObject({ outcome: 'SIX', coins: 0, prize: '500', payout: 'DUE' });
    spinId = won.id;
    expect(await spinState(w.app, w.acceptor.userId)).toMatchObject({ due: '500', hasWallet: true });
    expect((await spinDesk(w.app, new Date())).due).toMatchObject([{ spinId, outcome: 'SIX', prize: '500' }]);
  });

  it('only the owner or finance record it paid, with the TRON transaction, once', async () => {
    const hash = 'ab'.repeat(32);
    await expect(runAs(w.app, markSpinPaid(w.dealer.actor), w.dealer.ref, 'spin.paid', { spinId, txHash: hash })).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(runAs(w.app, markSpinPaid(w.finance.actor), w.finance.ref, 'spin.paid', { spinId, txHash: 'not-a-hash' })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await runAs(w.app, markSpinPaid(w.finance.actor), w.finance.ref, 'spin.paid', { spinId, txHash: hash });
    await expect(runAs(w.app, markSpinPaid(w.finance.actor), w.finance.ref, 'spin.paid', { spinId, txHash: hash })).rejects.toMatchObject({ code: 'INVALID_TRANSITION' });
    expect(await spinState(w.app, w.acceptor.userId)).toMatchObject({ due: '0' });
    expect((await spinDesk(w.app, new Date())).paidOut).toBe('500');
  });
});

describe('the Bhai Pot', () => {
  it('fills from what a person puts in, and from each deal’s take — once a deal', async () => {
    await runAs(w.app, addToSpinPot(w.owner.actor), w.owner.ref, 'spin_pot.add', { amount: '100', reason: 'start the pot' });
    expect(await potMinor(w.app)).toBe(100_000_000n);
    const shares = await sweepSpinPot(w.app);
    expect(shares).toBeGreaterThan(0);
    const after = await potMinor(w.app);
    expect(after).toBeGreaterThan(100_000_000n);
    expect(await sweepSpinPot(w.app)).toBe(0);
    expect(await potMinor(w.app)).toBe(after);
    // The deal completed while spins were off put nothing in.
    const off = await w.app.selectFrom('spin_pot_entry').select('id').where('kind', '=', 'FEE_SHARE').execute();
    expect(off.length).toBe(shares);
  });

  it('three Bhai take the whole pot, once; on an empty pot they pay as any three alike', async () => {
    const pot = await potMinor(w.app);
    const t1 = await deal();
    await sweepSpinPot(w.app);
    const full = await potMinor(w.app);
    expect(full).toBeGreaterThanOrEqual(pot);
    const jackpot = await play(dice(...JACKPOT), t1.tradeRef);
    expect(jackpot).toMatchObject({ outcome: 'JACKPOT', payout: 'DUE' });
    expect(BigInt(Math.round(Number(jackpot.prize) * 1e6))).toBe(full);
    expect(await potMinor(w.app)).toBe(0n);

    const t2 = await deal();
    expect(await play(dice(...JACKPOT), t2.tradeRef)).toMatchObject({ outcome: 'TRIPLE', coins: 100, prize: '0' });
  });

  it('keeps its ledger append-only', async () => {
    await expect(sql`update spin_pot_entry set amount_minor = 1`.execute(w.app)).rejects.toThrow();
  });
});

describe('Bhai’s morning message', () => {
  it('goes only to someone who asked to hear everything, once a day, in India’s late morning', async () => {
    await runAs(w.app, setRobotPolicy(w.owner.actor), w.owner.ref, 'robot_policy.set', { expectedPolicyId: (await currentRobotPolicy(w.app)).id, reason: 'never quiet in this test', quietFrom: 0, quietTo: 0 });
    const c = await runAs(w.app, createClient(w.dealer.actor), w.dealer.ref, 'client.create', { legalName: 'Kavya Pvt Ltd', displayName: 'Kavya', type: 'COMPANY' as const, typicalDirection: 'SELL_USDT' as const });
    const login = await createTestClientLogin(w.t.owner, { emailVerified: true, stepUp: 'fresh' });
    await runAs(w.app, linkClientUser(w.owner.actor), w.owner.ref, 'client_user.link', { clientId: c.clientId, userId: login.userId, role: 'CLIENT_ADMIN' as const });
    await w.app.insertInto('robot_preference').values({ user_id: login.userId, outreach: 'ALL' }).execute();

    const now = new Date();
    const at = (h: number) => new Date(`${istDay(now)}T${String(h).padStart(2, '0')}:30:00+05:30`);
    expect(await sweepSpinMorning(w.app, at(8))).toBe(0);
    expect(await sweepSpinMorning(w.app, at(10))).toBe(1);
    expect(await sweepSpinMorning(w.app, at(11))).toBe(0);
    const touches = await w.app.selectFrom('robot_touch').selectAll().where('playbook', '=', 'spin_ready').execute();
    expect(touches).toMatchObject([{ user_id: login.userId, mode: 'DRY_RUN', subject: istDay(now), title: 'Your daily spin is ready', href: '/robot' }]);
    // The world's people kept the default consent: what they started, not this.
    expect(touches.some((t) => t.user_id === w.acceptor.userId)).toBe(false);
  });
});
