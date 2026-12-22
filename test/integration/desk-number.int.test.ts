import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { pgErrorCode } from '@inrp2p/db';
import { runAs } from '@inrp2p/identity/testing';
import { configureTraderProgram, deskOfTrader } from '@inrp2p/trader-core';
import { deskPage, deskWorkspace, nextDeskNumber, openDesk, setDeskStatus, traderHome } from '@inrp2p/traders';
import { type RailsWorld, createRailsWorld, railsTrader } from './rails-world.ts';

/**
 * A desk's number (migration 0069, ADR 0052): 1, 2, 3 … in the order desks first went live, given by the database once
 * and kept for good. It is what "desk №N is the next one" on the trader page counts, so it counts real desks only.
 */
let w: RailsWorld;
type Trader = Awaited<ReturnType<typeof railsTrader>>;
let first: Trader;
let second: Trader;
let probe: Trader;

const SELL = { sell: { capacity: '500000', rate: '101.70', min: '10', max: '200000' } };
const dbCode = (p: Promise<unknown>) => p.then(() => null, (e) => pgErrorCode(e) ?? e);
const numberOf = async (deskId: string) => (await w.app.selectFrom('desk').select('desk_no').where('id', '=', deskId).executeTakeFirstOrThrow()).desk_no;
const open = (t: Trader, handle: string, displayName: string) => runAs(w.app, openDesk(t.admin.actor), t.admin.ref, 'desk.open', { handle, displayName });
const set = async (t: Trader, status: 'LIVE' | 'PAUSED') =>
  runAs(w.app, setDeskStatus(t.admin.actor), t.admin.ref, 'desk.set_status', { expectedVersion: (await deskOfTrader(w.app, t.traderId))!.version, status });

beforeAll(async () => {
  w = await createRailsWorld('desk-number');
  const program = await w.app.selectFrom('trader_program').select('version').where('id', '=', 1).executeTakeFirstOrThrow();
  await runAs(w.app, configureTraderProgram(w.finance.actor), w.finance.ref, 'trader_program.configure', { expectedVersion: program.version, riskPolicy: null, reason: 'desks deal P2P' });
  first = await railsTrader(w, 'Sharma OTC', SELL, '0');
  second = await railsTrader(w, 'Verma Desk', SELL, '0');
  probe = await railsTrader(w, 'Probe Desk', SELL, '0');
});
afterAll(async () => w.close());

describe('a desk’s number', () => {
  it('is not given to a draft: the next one is still open', async () => {
    const a = await open(first, 'sharma-otc', 'Sharma OTC');
    expect(await numberOf(a.deskId)).toBeNull();
    expect(await nextDeskNumber(w.app)).toBe(1);
    // An insert that names a number gets none.
    await sql`insert into desk (trader_id, handle, display_name, created_by, desk_no) values (${second.traderId}, 'verma-desk', 'Verma Desk', ${second.admin.userId}, 41)`.execute(w.app);
    expect(await numberOf((await deskOfTrader(w.app, second.traderId))!.id)).toBeNull();
  });

  it('is given in the order desks first go live, and stands on the desk’s page', async () => {
    await set(second, 'LIVE');
    await set(first, 'LIVE');
    const [a, b] = [(await deskOfTrader(w.app, first.traderId))!.id, (await deskOfTrader(w.app, second.traderId))!.id];
    expect([await numberOf(b), await numberOf(a)]).toEqual([1, 2]);
    expect((await deskPage(w.app, 'sharma-otc'))?.deskNo).toBe(2);
    expect(await nextDeskNumber(w.app)).toBe(3);
  });

  it('is what the trader’s own window is painted by, wherever they stand in front of it (D-47)', async () => {
    expect((await deskWorkspace(w.app, first.admin.userId)).desk).toMatchObject({ displayName: 'Sharma OTC', no: 2 });
    expect((await traderHome(w.app, first.admin.userId)).desk).toEqual({ name: 'Sharma OTC', no: 2 });
    // Nobody's window yet.
    expect((await traderHome(w.app, probe.admin.userId)).desk).toBeNull();
  });

  it('is never written by a statement, and survives a pause', async () => {
    const a = (await deskOfTrader(w.app, first.traderId))!.id;
    // The login is not granted the column; the owner's own statement meets the guard on the table.
    expect(await dbCode(sql`update desk set desk_no = 7 where id = ${a}`.execute(w.app))).toBe('42501');
    expect(await dbCode(sql`update desk set desk_no = 7 where id = ${a}`.execute(w.t.owner))).toBe('IX041');
    expect(await dbCode(sql`update desk set desk_no = null where id = ${a}`.execute(w.t.owner))).toBe('IX041');
    await set(first, 'PAUSED');
    await set(first, 'LIVE');
    expect(await numberOf(a)).toBe(2);
  });

  it('is not given to a test account’s desk, so the count is of real desks', async () => {
    await w.t.owner.updateTable('client').set({ test_account: true }).where('id', '=', probe.clientId).execute();
    const p = await open(probe, 'probe-desk', 'Probe Desk');
    await set(probe, 'LIVE');
    expect(await numberOf(p.deskId)).toBeNull();
    expect(await nextDeskNumber(w.app)).toBe(3);
    // Once it is a real account's desk, it is numbered the next time it is live.
    await w.t.owner.updateTable('client').set({ test_account: false }).where('id', '=', probe.clientId).execute();
    await set(probe, 'PAUSED');
    await set(probe, 'LIVE');
    expect(await numberOf(p.deskId)).toBe(3);
  });
});

describe('the campaign’s events', () => {
  it('are kept for the claim field, the partner page and the rest of the site, and for nothing else', async () => {
    const visitor = (await sql<{ id: string }>`insert into acquisition_visitor (id, first_at) values (uuidv7(), inrp2p_now()) returning id`.execute(w.app)).rows[0]!.id;
    for (const [kind, page] of [['NAME', 'TRADERS'], ['NAME', 'SITE'], ['LEAD', 'PARTNERS'], ['VIEW', 'SITE'], ['VIEW', 'PARTNERS']] as const) {
      expect(await dbCode(sql`insert into acquisition_event (visitor_id, kind, page) values (${visitor}, ${kind}, ${page})`.execute(w.app))).toBeNull();
    }
    expect(await dbCode(sql`insert into acquisition_event (visitor_id, kind, page) values (${visitor}, 'SPIN', 'SITE')`.execute(w.app))).toBe('23514');
    expect(await dbCode(sql`insert into acquisition_event (visitor_id, kind, page) values (${visitor}, 'VIEW', 'DESK')`.execute(w.app))).toBe('23514');
  });
});
