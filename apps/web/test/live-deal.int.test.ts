import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { portalAccess } from '@inrp2p/portal';
import { type World, createWorld, fundEscrow, openTrade, payClient, scenarioTrader, settleFirstLeg } from '../../../packages/settlement/test/world.ts';

vi.mock('server-only', () => ({}));
const { clientMoves, liveDeal, recentDeals } = await import('../src/server/live-deal.ts');

/**
 * The deal the workspace's bar shows as waiting on someone (`LiveDeal`): it follows the deal's own turn, step by step,
 * for the client and for its trader — never the page's guess. A SELL deal: the client funds the escrow, the trader pays
 * the rupees, the client confirms them.
 */
let w: World;
beforeAll(async () => {
  w = await createWorld('web_live_deal');
});
afterAll(async () => w.close());

describe('the deal waiting on you', () => {
  it('follows a SELL deal’s turn between the client and its trader', async () => {
    const client = await portalAccess(w.app, w.acceptor.userId);
    const trader = await scenarioTrader(w);
    const traderMember = await portalAccess(w.app, trader.admin.userId);
    const forClient = () => liveDeal(w.app, client, w.acceptor.userId);
    const forTrader = () => liveDeal(w.app, traderMember, trader.admin.userId);

    expect(await forClient()).toBeNull();

    const opened = await openTrade(w);
    // The client sells: its USDT into the escrow first, on a clock.
    const funding = await forClient();
    expect(funding).toMatchObject({ ref: opened.tradeRef, href: `/trades/${opened.tradeRef}`, move: 'send USDT', more: 0 });
    expect(funding?.dueBy).not.toBeNull();
    expect(await forTrader()).toBeNull();

    // The escrow is funded: the rupees are the trader's to pay.
    await settleFirstLeg(w, opened.tradeId);
    expect(await forClient()).toBeNull();
    expect(await forTrader()).toMatchObject({ ref: opened.orderRef, href: `/traders/orders/${opened.orderRef}`, move: 'pay INR' });

    // The trader says it paid: the client confirms the rupees.
    await payClient(w, opened, { confirm: false });
    expect(await forClient()).toMatchObject({ ref: opened.tradeRef, move: 'confirm the INR' });
    expect(await forTrader()).toBeNull();
  });

  it('asks a buyer for nothing while the seller still locks the USDT: the passbook marks the deals the bar does', async () => {
    const client = await portalAccess(w.app, w.acceptor.userId);
    const waiting = async () => (await clientMoves(w.app, client.clientId)).moves.map((m) => `${m.ref} ${m.move}`);
    const opened = await openTrade(w, { direction: 'BUY_USDT', baseUsdt: '100', clientRate: '106.000000' });
    expect((await waiting()).join()).not.toContain(opened.tradeRef);
    await fundEscrow(w, opened);
    expect(await waiting()).toContain(`${opened.tradeRef} pay INR`);

    // The passbook beside a slip says the same of every deal but the one the page is about.
    const beside = await recentDeals(w.app, client.clientId);
    expect(beside.yours).toContain(opened.tradeRef);
    expect(beside.rows.map((r) => r.ref)).toContain(opened.tradeRef);
  });

  it('asks nothing more of the database for a passbook whose other deals are all done', async () => {
    const fresh = await createWorld('web_live_deal_done');
    try {
      const client = await portalAccess(fresh.app, fresh.acceptor.userId);
      const opened = await openTrade(fresh);
      expect((await recentDeals(fresh.app, client.clientId)).yours).toEqual([opened.tradeRef]);
      // On its own page the deal is not in the passbook: nothing else runs, so nobody's move is looked up.
      expect((await recentDeals(fresh.app, client.clientId, opened.tradeRef)).yours).toEqual([]);
    } finally {
      await fresh.close();
    }
  });

  it('names a client’s own side of a meeting, on its own page (ADR 0033)', async () => {
    const trader = await scenarioTrader(w);
    const member = await portalAccess(w.app, trader.admin.userId);
    const forMaker = () => liveDeal(w.app, member, trader.admin.userId);
    const opened = await openTrade(w);
    await settleFirstLeg(w, opened.tradeId);

    // The other side of a meeting is a client with a personal side, never a trader of the programme. No command turns one
    // into the other, so the guard is stepped round here: the deal is the same deal, its route is a client.
    await w.t.owner.transaction().execute(async (tx) => {
      await sql`set local session_replication_role = replica`.execute(tx);
      await tx.updateTable('trader_profile')
        .set({ status: 'PERSONAL', available: false, required_reserve_minor: null, reviewed_at: null, approved_at: null })
        .where('id', '=', trader.traderId).execute();
    });
    const paying = await forMaker();
    expect(paying).toMatchObject({ ref: opened.orderRef, href: `/deals/${opened.orderRef}`, move: 'pay INR' });
    expect(paying?.dueBy).not.toBeNull();

    // It said it paid: the next move is the other client's, and nothing waits on this one.
    await payClient(w, opened, { confirm: false });
    expect(await forMaker()).toBeNull();
  });
});
