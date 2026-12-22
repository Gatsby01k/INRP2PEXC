import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Money, encodeTronAddress } from '@inrp2p/kernel';
import { addWallet } from '@inrp2p/clients';
import { runAs } from '@inrp2p/identity/testing';
import { createQuote, createRequest, declineRequest, sendQuote } from '@inrp2p/quotes';
import { clientDestinations, clientHistory, exchangeView, historyCounts, historyMonths, passbookRows, portalAccess, portalTrade } from '../src/index.ts';
import { type World, clientPaysTrader, createWorld, openTrade, payClient, routeToTrader, settleFirstLeg } from '../../settlement/test/world.ts';

let w: World;
beforeAll(async () => {
  w = await createWorld('portal_views');
});
afterAll(async () => w.close());

describe('who is asking', () => {
  it('resolves the client from the session, never from the request', async () => {
    const access = await portalAccess(w.app, w.acceptor.userId);
    expect(access).toMatchObject({ clientId: w.clientId, canAcceptQuotes: true });
    expect(access.clientName.length).toBeGreaterThan(0);
  });

  it('refuses a user who is not a member of any client', async () => {
    await expect(portalAccess(w.app, randomUUID())).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('knows a member who may not accept quotes (D-01)', async () => {
    const viewer = await portalAccess(w.app, w.viewer.userId);
    expect(viewer.canAcceptQuotes).toBe(false);
  });
});

describe('the exchange screen', () => {
  it('offers the destinations the client can actually be paid to', async () => {
    const destinations = await clientDestinations(w.app, w.clientId);
    expect(destinations.banks.some((b) => b.id === w.bankAccountId)).toBe(true);
    expect(destinations.banks.every((b) => b.status === 'ACTIVE')).toBe(true);
    // The number itself stays sealed: a screen gets the four digits a person recognises, nothing more.
    expect(JSON.stringify(destinations)).not.toMatch(/account_number|accountNumber/);
    expect(destinations.banks[0]!.last4).toMatch(/^\d{4}$/);
  });

  it('shows the request being priced, then the quote the desk sent for it', async () => {
    const request = await runAs(w.app, createRequest(w.dealer.actor, {}), w.dealer.ref, 'request.create', {
      clientId: w.clientId, direction: 'SELL_USDT' as const, fixedSide: 'BASE' as const, amount: '400', targetRate: '90.000000', bankAccountId: w.bankAccountId,
    });

    const pricing = await exchangeView(w.app, w.clientId);
    expect(pricing.request).toMatchObject({ ref: request.ref, status: 'OPEN', amount: '400.000000', currency: 'USDT', targetRate: '90.000000' });
    expect(pricing.request?.destination).toMatch(/•••• \d{4}$/);
    expect(pricing.quote).toBeNull();

    const quote = await runAs(w.app, createQuote(w.dealer.actor, {}), w.dealer.ref, 'quote.create', {
      requestId: request.requestId, routeId: (await routeToTrader(w, request.requestId, '90.000000')).routeId, clientRate: '90.000000', validitySeconds: 120,
    });
    await runAs(w.app, sendQuote(w.dealer.actor, {}), w.dealer.ref, 'quote.send', { quoteId: quote.quoteId });

    const quoted = await exchangeView(w.app, w.clientId);
    expect(quoted.quote).toMatchObject({ status: 'SENT', clientRate: '90.000000', direction: 'SELL_USDT', network: 'TRON' });
    expect(quoted.quote?.inr.amount).toBe('36000.00');
    expect(quoted.quote?.expiresAt).toBeTruthy();
  });

  it('tells the client when the desk could not price their request, in the desk’s own words', async () => {
    const request = await runAs(w.app, createRequest(w.dealer.actor, {}), w.dealer.ref, 'request.create', {
      clientId: w.clientId, direction: 'SELL_USDT' as const, fixedSide: 'BASE' as const, amount: '11', bankAccountId: w.bankAccountId,
    });
    await runAs(w.app, declineRequest(w.dealer.actor), w.dealer.ref, 'request.decline', { requestId: request.requestId, reason: 'No liquidity for that size today' });
    const view = await exchangeView(w.app, w.clientId);
    expect(view.request).toMatchObject({ ref: request.ref, status: 'DECLINED', statusReason: 'No liquidity for that size today' });
  });

  it('shows only the latest request: a decline is not news once a later quote has been accepted', async () => {
    const declined = await runAs(w.app, createRequest(w.dealer.actor, {}), w.dealer.ref, 'request.create', {
      clientId: w.clientId, direction: 'SELL_USDT' as const, fixedSide: 'BASE' as const, amount: '12', bankAccountId: w.bankAccountId,
    });
    await runAs(w.app, declineRequest(w.dealer.actor), w.dealer.ref, 'request.decline', { requestId: declined.requestId, reason: 'Too small' });
    const trade = await openTrade(w, { baseUsdt: '30', clientRate: '90.000000' });

    const view = await exchangeView(w.app, w.clientId);
    expect(view.request).toBeNull();
    expect(view.quote).toBeNull();
    // The trade the latest request became, so the screen can point the client at it.
    expect(view.openTradeRef).toBe(trade.tradeRef);
  });
});

describe('one trade, as its client sees it', () => {
  it('walks the four stages as the money actually moves', async () => {
    const trade = await openTrade(w, { baseUsdt: '1000', clientRate: '90.000000' });

    const awaiting = await portalTrade(w.app, w.clientId, trade.tradeRef);
    expect(awaiting.trade.status).toBe('AWAITING_FIRST_LEG');
    expect(awaiting.stages.map((s) => s.status)).toEqual(['done', 'current', 'pending', 'pending']);
    expect(awaiting.stages[1]!.detail).toBe('waiting for your USDT');
    expect(awaiting.trade.depositInstructions).toMatchObject({ network: 'TRON', amount: '1000.000000' });
    expect(awaiting.incoming).toBeNull();

    await settleFirstLeg(w, trade.tradeId);
    const funded = await portalTrade(w.app, w.clientId, trade.tradeRef);
    expect(funded.stages.map((s) => s.status)).toEqual(['done', 'done', 'current', 'pending']);
    expect(funded.incoming).toMatchObject({ state: 'CONFIRMED', amount: '1000.000000', total: '1000.000000' });
    expect(funded.incoming?.txHash).toMatch(/^[0-9a-f]{64}$/i);

    const paid = await payClient(w, trade, { confirm: false });
    const sent = await portalTrade(w.app, w.clientId, trade.tradeRef);
    expect(sent.settlement.paid.amount).toBe('0.00');
    expect(sent.settlement.remaining.amount).toBe('90000.00');
    expect(sent.settlement.payments.map((p) => p.reference)).toContain(paid.utr);
    expect(sent.stages[2]!.detail).toBe('a payment is on its way');

    const { confirmClientReceipt } = await import('@inrp2p/settlement');
    await runAs(w.app, confirmClientReceipt(w.acceptor.actor, w.settlementDeps), w.acceptor.ref, 'payout.confirm_received', { tradeRef: trade.tradeRef, legRef: paid.legRef, senderName: 'Konkan Desk LLP' });
    const done = await portalTrade(w.app, w.clientId, trade.tradeRef);
    expect(done.trade.status).toBe('COMPLETED');
    expect(done.stages.map((s) => s.status)).toEqual(['done', 'done', 'done', 'done']);
    expect(done.completedAt).toBeTruthy();
    expect(Money.parse(done.settlement.remaining.amount, 'INR').isZero()).toBe(true);
  });

  it('counts a deposit that came in two parts as one: how much is here, over all of them', async () => {
    const { resolveException } = await import('@inrp2p/settlement');
    const trade = await openTrade(w, { baseUsdt: '100', clientRate: '90.000000' });
    await settleFirstLeg(w, trade.tradeId, { amountUsdt: '90' });
    expect((await portalTrade(w.app, w.clientId, trade.tradeRef)).incoming).toMatchObject({ amount: '90.000000', total: '90.000000' });

    // A sum that is not the deal's waits for INRP2P; it asks for the rest, and the rest comes to the same address.
    const cases = await w.app.selectFrom('exception_case').select('id').where('trade_id', '=', trade.tradeId).where('status', 'in', ['OPEN', 'IN_PROGRESS']).execute();
    for (const c of cases) await runAs(w.app, resolveException(w.dealer.actor), w.dealer.ref, 'exception.resolve', { exceptionId: c.id, resolution: 'await_top_up' as const, notes: 'the client sends the other 10' });
    await settleFirstLeg(w, trade.tradeId, { amountUsdt: '10' });
    const whole = await portalTrade(w.app, w.clientId, trade.tradeRef);
    expect(whole.incoming).toMatchObject({ state: 'CONFIRMED', amount: '10.000000', total: '100.000000' });
    expect(whole.stages.map((s) => s.status)).toEqual(['done', 'done', 'current', 'pending']);
  });

  it('names the wallets a client sells from while its USDT is still to be sent: from any other, the deal waits for a check', async () => {
    const add = async (purpose: 'DESTINATION' | 'BOTH') => {
      const address = encodeTronAddress(randomBytes(20));
      await runAs(w.app, addWallet(w.owner.actor), w.owner.ref, 'client_wallet.add', { clientId: w.clientId, network: 'TRON' as const, address, purpose, label: 'One more of its own' });
      return address;
    };
    const trade = await openTrade(w, { baseUsdt: '100', clientRate: '90.000000' });
    // One that only receives says nothing about where the USDT comes from.
    await add('DESTINATION');
    expect((await portalTrade(w.app, w.clientId, trade.tradeRef)).sendFrom).toEqual([w.clientSourceAddress]);
    const cold = await add('BOTH');
    expect((await portalTrade(w.app, w.clientId, trade.tradeRef)).sendFrom).toEqual([w.clientSourceAddress, cold]);

    await settleFirstLeg(w, trade.tradeId);
    expect((await portalTrade(w.app, w.clientId, trade.tradeRef)).sendFrom).toEqual([]);
  });

  it('walks a BUY the same way: the INR the client pays is their leg, confirmed by their trader', async () => {
    const trade = await openTrade(w, { direction: 'BUY_USDT', baseUsdt: '100', clientRate: '106.000000' });

    const awaiting = await portalTrade(w.app, w.clientId, trade.tradeRef);
    expect(awaiting.trade.direction).toBe('BUY_USDT');
    expect(awaiting.stages.map((s) => s.status)).toEqual(['done', 'current', 'pending', 'pending']);
    expect(awaiting.stages[1]!.detail).toBe('waiting for your INR');
    expect(awaiting.trade.depositInstructions).toBeNull();

    await clientPaysTrader(w, trade);
    const funded = await portalTrade(w.app, w.clientId, trade.tradeRef);
    expect(funded.trade.status).toBe('FIRST_LEG_CONFIRMED');
    expect(funded.stages.map((s) => s.status)).toEqual(['done', 'done', 'current', 'pending']);
    expect(funded.stages[2]!.detail).toBe('preparing your payment');
    expect(funded.incoming).toBeNull();
  });

  it('never tells one client about another client’s trade', async () => {
    const trade = await openTrade(w, { baseUsdt: '10', clientRate: '90.000000' });
    await expect(portalTrade(w.app, randomUUID(), trade.tradeRef)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('says a trade is on hold without explaining the desk’s problem to the client', async () => {
    const trade = await openTrade(w, { baseUsdt: '20', clientRate: '90.000000' });
    await settleFirstLeg(w, trade.tradeId, { amountUsdt: '19' });
    const held = await portalTrade(w.app, w.clientId, trade.tradeRef);
    expect(held.onHold).toBe(true);
    expect(JSON.stringify(held)).not.toMatch(/SHORT_PAYMENT|exception/i);
  });
});

describe('history', () => {
  it('lists the client’s own trades, newest first, and separates what is still running', async () => {
    const all = await clientHistory(w.app, w.clientId, { limit: 100 });
    expect(all.length).toBeGreaterThan(0);
    const times = all.map((r) => Date.parse(r.openedAt));
    expect([...times].sort((a, b) => b - a)).toEqual(times);

    const open = await clientHistory(w.app, w.clientId, { filter: 'open' });
    expect(open.every((r) => r.status !== 'COMPLETED' && r.status !== 'CANCELLED')).toBe(true);

    const completed = await clientHistory(w.app, w.clientId, { filter: 'completed' });
    expect(completed.every((r) => r.status === 'COMPLETED' && r.closedAt !== null)).toBe(true);
  });

  it('is empty for a client with no trades', async () => {
    expect(await clientHistory(w.app, randomUUID())).toEqual([]);
    expect(await historyCounts(w.app, randomUUID())).toEqual({ all: 0, open: 0, completed: 0 });
  });

  it('counts what each filter holds, over every trade and not only the page shown', async () => {
    const counts = await historyCounts(w.app, w.clientId);
    const all = await clientHistory(w.app, w.clientId, { limit: 200 });
    expect(counts.all).toBe(all.length);
    expect(counts.open).toBe((await clientHistory(w.app, w.clientId, { filter: 'open', limit: 200 })).length);
    expect(counts.completed).toBe((await clientHistory(w.app, w.clientId, { filter: 'completed', limit: 200 })).length);
    expect(counts.completed).toBeGreaterThan(0);
    expect(counts.open).toBeGreaterThan(0);
  });

  it('adds the finished deals up by the month they finished in, in India’s calendar', async () => {
    const done = await clientHistory(w.app, w.clientId, { filter: 'completed', limit: 200 });
    const india = (at: string) => new Date(Date.parse(at) + 5.5 * 3_600_000).toISOString().slice(0, 7);
    const sum = (rows: typeof done, of: 'inr' | 'base', currency: 'INR' | 'USDT') => rows.reduce((n, r) => n + Money.parse(r[of], currency).minor, 0n);

    const months = await historyMonths(w.app, w.clientId);
    expect(months.map((m) => m.month)).toEqual([...new Set(done.map((r) => india(r.closedAt!)))].sort().reverse());
    for (const m of months) {
      const sold = done.filter((r) => india(r.closedAt!) === m.month && r.direction === 'SELL_USDT');
      const bought = done.filter((r) => india(r.closedAt!) === m.month && r.direction === 'BUY_USDT');
      expect([m.sold, m.bought]).toEqual([sold.length, bought.length]);
      expect([Money.parse(m.inr, 'INR').minor, Money.parse(m.usdt, 'USDT').minor]).toEqual([sum(sold, 'inr', 'INR'), sum(bought, 'base', 'USDT')]);
    }
    expect(await historyMonths(w.app, randomUUID())).toEqual([]);
  });

  it('fills the passbook’s file with every finished deal of this client, and nobody else’s', async () => {
    const rows = await passbookRows(w.app, w.clientId);
    expect(rows).toEqual(await clientHistory(w.app, w.clientId, { filter: 'completed', limit: 200 }));
    expect(rows.length).toBeGreaterThan(0);
    expect(await passbookRows(w.app, randomUUID())).toEqual([]);
  });
});
