import { sql } from 'kysely';
import { DomainError, optionalText, requireText, requireUuid } from '@inrp2p/kernel';
import type { TxContext } from '@inrp2p/db';
import { appendAudit } from '@inrp2p/audit';
import { type OperatorActor, actorLabel, operatorCommand } from '@inrp2p/identity';
import { type OrderRow, closeUnstartedOrder, lockBlock, lockOrder, lockTrader } from '@inrp2p/trader-core';
import { lockRow } from './actors.ts';
import { endMeetingsOfRequestInTx } from './peer.ts';
import { cancelSentQuoteOfRequest, closeRequest } from './requests.ts';

/**
 * The desk's trash (ADR 0046). An account the desk no longer wants — the owner's own test accounts first — goes to the
 * trash instead of being deleted: off every list and every figure, unable to ask, accept or offer, and back with one tap.
 * Nothing it already did changes: its deals, its money, its history and its audit stay as they are. While a deal, a
 * dispute or a reserve withdrawal of its is still moving, it cannot go: the trash never strands money.
 */

const OPEN_REQUEST = ['OPEN', 'QUOTED'] as const;

const reasonOf = (v: unknown): string => {
  const r = requireText(v, 'reason', 500);
  if (r.length < 3) throw new DomainError('INVALID_ARGUMENT', 'say why, in a few words (at least 3 characters)', { field: 'reason' });
  return r;
};

export interface TrashResult {
  readonly ref: string;
  readonly changed: boolean;
  readonly requestsClosed: number;
  readonly offersWithdrawn: number;
  readonly blocksPaused: number;
  readonly deskClosed: boolean;
  readonly sessionsEnded: number;
}

/** What still moves for this account and so keeps it out of the trash, in plain words; null when nothing does. */
async function stillMoving(ctx: TxContext, clientId: string, traderId: string | null): Promise<string | null> {
  const deal = await ctx.tx.selectFrom('trade').select('ref').where('client_id', '=', clientId)
    .where('lifecycle_state', 'not in', ['COMPLETED', 'CANCELLED']).orderBy('id').executeTakeFirst();
  if (deal) return `its deal ${deal.ref} is not finished`;
  const dispute = await sql<{ ref: string }>`
    select d.ref from p2p_dispute d join trade t on t.id = d.trade_id
     where d.status = 'OPEN'
       and (t.client_id = ${clientId}::uuid
            or exists (select 1 from trader_order o where o.trade_id = t.id and o.trader_id = ${traderId}::uuid))
     order by d.id limit 1`.execute(ctx.tx);
  if (dispute.rows[0]) return `its dispute ${dispute.rows[0].ref} is open`;
  if (traderId === null) return null;
  const withdrawal = await ctx.tx.selectFrom('trader_reserve_withdrawal').select('ref').where('trader_id', '=', traderId)
    .where('status', 'in', ['REQUESTED', 'SENT']).orderBy('id').executeTakeFirst();
  if (withdrawal) return `its reserve withdrawal ${withdrawal.ref} is on its way`;
  return null;
}

/**
 * `client.trash` — `client:trash` (⧗), with the reason. The account goes to the trash:
 * - what it asks now is withdrawn — its open requests, the prices sent on them, the meetings and the traders' offers on
 *   them — and so is what is asked of its desk;
 * - as a trader it goes offline, its sides pause (a firm offer ends) and its open offers are withdrawn;
 * - its desk is suspended and its page taken down, without a message: the desk is its own;
 * - its people are signed out, and every gate that refuses a suspended client refuses it.
 * A deal, a dispute or a reserve withdrawal still moving refuses the trash (CLIENT_BUSY), and so does an offer its trader
 * accepted for someone else's request: the client that offer was priced for may be accepting it right now.
 * Trashing an account already in the trash changes nothing.
 */
export function trashClient(actor: OperatorActor) {
  return operatorCommand(actor, 'client:trash', async (ctx, p: { clientId: string; reason: string }): Promise<TrashResult> => {
    const reason = reasonOf(p.reason);
    // The client first: no new request, price acceptance or deal of its can start once it is held.
    const client = await ctx.tx.selectFrom('client').select(['id', 'ref', 'status', 'version']).where('id', '=', requireUuid(p.clientId, 'clientId')).forUpdate().executeTakeFirst();
    if (!client) throw new DomainError('NOT_FOUND', 'client not found');
    const none: TrashResult = { ref: client.ref, changed: false, requestsClosed: 0, offersWithdrawn: 0, blocksPaused: 0, deskClosed: false, sessionsEnded: 0 };
    if (client.status === 'TRASHED') return none;
    const trader = await ctx.tx.selectFrom('trader_profile').select('id').where('client_id', '=', client.id).executeTakeFirst();
    const desk = trader ? await ctx.tx.selectFrom('desk').select('id').where('trader_id', '=', trader.id).executeTakeFirst() : undefined;
    const moving = await stillMoving(ctx, client.id, trader?.id ?? null);
    if (moving) throw new DomainError('CLIENT_BUSY', `${client.ref} cannot go to the trash while ${moving}.`);

    // Its open requests and the ones asked of its desk, in the global lock order: requests, their prices, traders, orders, blocks.
    let q = ctx.tx.selectFrom('trade_request').select('id').where('status', 'in', [...OPEN_REQUEST]);
    q = desk ? q.where((eb) => eb.or([eb('client_id', '=', client.id), eb('desk_id', '=', desk.id)])) : q.where('client_id', '=', client.id);
    const requestIds = (await q.orderBy('id').execute()).map((r) => r.id);
    for (const id of requestIds) await lockRow(ctx.tx, 'trade_request', 'trade_request', id);
    const requests = requestIds.length
      ? await ctx.tx.selectFrom('trade_request').select(['id', 'status', 'version', 'client_id']).where('id', 'in', requestIds).where('status', 'in', [...OPEN_REQUEST]).orderBy('id').execute()
      : [];
    const closing = requests.map((r) => r.id);
    // A meeting ends first, before any quote is touched (lock order); it takes no lock of its own.
    for (const id of closing) await endMeetingsOfRequestInTx(ctx, id, 'CLOSED');
    for (const id of closing) await cancelSentQuoteOfRequest(ctx, id, 'WITHDRAWN');

    // Every trader whose order the closing touches, then every order: the offers on the closing requests (whoever's) and
    // this trader's own offers anywhere. The requests' orders cannot change under their locks; the trader's own are read
    // again under the trader's lock, so an offer made a moment ago is not left behind.
    const onRequests = closing.length
      ? await ctx.tx.selectFrom('trader_order').select(['id', 'trader_id']).where('trade_request_id', 'in', closing).where('status', 'in', ['OFFERED', 'ACCEPTED']).execute()
      : [];
    const traderIds = new Set(onRequests.map((o) => o.trader_id));
    if (trader) traderIds.add(trader.id);
    const lockedTraders = new Map<string, Awaited<ReturnType<typeof lockTrader>>>();
    for (const id of [...traderIds].sort()) lockedTraders.set(id, await lockTrader(ctx, id));
    let own: { id: string }[] = [];
    if (trader) {
      // An offer it accepted for a request that is not closing here is the one thing a client may be accepting now.
      const held = await ctx.tx.selectFrom('trader_order').select('ref').where('trader_id', '=', trader.id).where('status', '=', 'ACCEPTED')
        .$if(closing.length > 0, (qb) => qb.where('trade_request_id', 'not in', closing)).orderBy('id').executeTakeFirst();
      if (held) throw new DomainError('CLIENT_BUSY', `${client.ref} cannot go to the trash while its accepted offer ${held.ref} waits for the client: try again in a few minutes.`);
      const started = await ctx.tx.selectFrom('trader_order').select('ref').where('trader_id', '=', trader.id).where('status', '=', 'IN_PROGRESS').orderBy('id').executeTakeFirst();
      if (started) throw new DomainError('CLIENT_BUSY', `${client.ref} cannot go to the trash while its order ${started.ref} is a deal in progress.`);
      own = await ctx.tx.selectFrom('trader_order').select('id').where('trader_id', '=', trader.id).where('status', '=', 'OFFERED').execute();
    }
    const requestOrders = new Set(onRequests.map((o) => o.id));
    const orderIds = [...new Set([...requestOrders, ...own.map((o) => o.id)])].sort();
    const orders: OrderRow[] = [];
    for (const id of orderIds) orders.push(await lockOrder(ctx, id));
    let offersWithdrawn = 0;
    for (const order of orders) {
      if (requestOrders.has(order.id)) {
        if (order.status === 'OFFERED') await closeUnstartedOrder(ctx, order, 'WITHDRAWN', 'REQUEST_CLOSED');
        else if (order.status === 'ACCEPTED') await closeUnstartedOrder(ctx, order, 'RELEASED', 'REQUEST_CLOSED');
        else continue;
      } else if (order.status === 'OFFERED') {
        await closeUnstartedOrder(ctx, order, 'WITHDRAWN', 'TRADER_PAUSED');
      } else continue;
      offersWithdrawn += 1;
    }

    for (const r of requests) {
      // A client of its desk reads the desk's own words; its own requests close with the account.
      const why = r.client_id === client.id ? 'this account is closed' : 'the desk is not taking deals right now';
      await closeRequest(ctx.tx, r.id, 'WITHDRAWN', why, r.version);
      await appendAudit(ctx, { action: 'request.withdrawn', entityType: 'trade_request', entityId: r.id, before: { status: r.status }, after: { status: 'WITHDRAWN', reason: why, by: 'client.trash' } });
    }

    // One moment for everything the trash sets, so that `client.restore` knows what it did and undoes only that.
    const now = (await sql<{ now: string }>`select inrp2p_now()::text as now`.execute(ctx.tx)).rows[0]!.now;
    const at = sql<Date>`${now}::timestamptz`;

    let blocksPaused = 0;
    if (trader) {
      const t = lockedTraders.get(trader.id)!;
      if (t.available) {
        await ctx.tx.updateTable('trader_profile').set({ available: false, updated_at: at, version: t.version + 1 }).where('id', '=', t.id).execute();
        await appendAudit(ctx, { action: 'trader.availability_changed', entityType: 'trader_profile', entityId: t.id, before: { available: true }, after: { available: false, by: 'client.trash' } });
      }
      const blocks = await ctx.tx.selectFrom('trader_block').select('id').where('trader_id', '=', t.id).orderBy('id').execute();
      for (const { id } of blocks) {
        const b = await lockBlock(ctx, id);
        if (b.status !== 'ACTIVE' && b.instant_until === null && !b.instant_open_ended) continue;
        await ctx.tx.updateTable('trader_block')
          .set({ status: 'PAUSED', instant_until: null, instant_set_by: null, instant_open_ended: false, updated_at: at, version: b.version + 1 })
          .where('id', '=', b.id).execute();
        await appendAudit(ctx, { action: 'trader.block_updated', entityType: 'trader_block', entityId: b.id, before: { status: b.status, instant_until: b.instant_until, instant_open_ended: b.instant_open_ended, version: b.version }, after: { status: 'PAUSED', instant_until: null, instant_open_ended: false, by: 'client.trash' } });
        blocksPaused += 1;
      }
    }

    let deskClosed = false;
    if (desk) {
      const d = (await sql<{ id: string; status: string; page_hidden_reason: string | null; version: number }>`
        select id, status, page_hidden_reason, version from desk where id = ${desk.id} for update`.execute(ctx.tx)).rows[0]!;
      const suspend = d.status !== 'SUSPENDED';
      const hide = d.page_hidden_reason === null;
      if (suspend || hide) {
        const words = `Moved to the trash: ${reason}`.slice(0, 500);
        await ctx.tx.updateTable('desk')
          .set({
            ...(suspend ? { status: 'SUSPENDED' as const, suspension_reason: words, suspended_at: at } : {}),
            ...(hide ? { page_hidden_reason: words, page_hidden_at: at } : {}),
            updated_at: at, version: d.version + 1,
          })
          .where('id', '=', d.id).execute();
        if (suspend) await appendAudit(ctx, { action: 'desk.suspended', entityType: 'desk', entityId: d.id, before: { status: d.status }, after: { status: 'SUSPENDED', reason: words, by: 'client.trash' } });
        if (hide) await appendAudit(ctx, { action: 'desk.page_hidden', entityType: 'desk', entityId: d.id, after: { reason: words, by: 'client.trash' } });
        deskClosed = true;
      }
    }

    await ctx.tx.updateTable('client')
      .set({ status: 'TRASHED', status_before_trash: client.status, trashed_at: at, trashed_by: actorLabel(ctx), trash_reason: reason, updated_at: at, version: client.version + 1 })
      .where('id', '=', client.id).execute();
    const members = await ctx.tx.selectFrom('client_user').select('user_id').where('client_id', '=', client.id).execute();
    const ended = members.length
      ? await ctx.tx.deleteFrom('auth_session').where('user_id', 'in', members.map((m) => m.user_id)).where('surface', '=', 'CLIENT').returning('id').execute()
      : [];
    const sessionsEnded = ended.length;
    const result: TrashResult = { ref: client.ref, changed: true, requestsClosed: requests.length, offersWithdrawn, blocksPaused, deskClosed, sessionsEnded };
    await appendAudit(ctx, {
      action: 'client.trashed', entityType: 'client', entityId: client.id,
      before: { status: client.status },
      after: { status: 'TRASHED', reason, requests_closed: requests.length, offers_withdrawn: offersWithdrawn, blocks_paused: blocksPaused, desk_closed: deskClosed, sessions_ended: sessionsEnded },
    });
    return result;
  });
}

/**
 * `client.restore` — `client:trash` (⧗). The account is back as it was before the trash (ACTIVE or SUSPENDED), and its desk
 * as the trash found it — paused rather than live, so its people choose when to take deals again; a suspension or a
 * hidden page the desk had before (or was given since) stays. Its trader stays offline with its sides paused: it switches
 * on itself. Restoring an account that is not in the trash changes nothing.
 */
export function restoreClient(actor: OperatorActor) {
  return operatorCommand(actor, 'client:trash', async (ctx, p: { clientId: string; note?: string | null }) => {
    const note = optionalText(p.note, 'note', 500);
    const client = await ctx.tx.selectFrom('client').select(['id', 'ref', 'status', 'status_before_trash', 'trashed_at', 'trash_reason', 'version'])
      .where('id', '=', requireUuid(p.clientId, 'clientId')).forUpdate().executeTakeFirst();
    if (!client) throw new DomainError('NOT_FOUND', 'client not found');
    if (client.status !== 'TRASHED') return { ref: client.ref, changed: false, status: client.status, deskReopened: false };
    const back = client.status_before_trash ?? 'ACTIVE';

    // What the trash set carries its moment exactly: only that is undone.
    const d = (await sql<{ id: string; status: string; version: number; suspended_by_trash: boolean; hidden_by_trash: boolean }>`
      select d.id, d.status, d.version,
             coalesce(d.status = 'SUSPENDED' and d.suspended_at = c.trashed_at, false) as suspended_by_trash,
             coalesce(d.page_hidden_at = c.trashed_at, false) as hidden_by_trash
        from desk d join trader_profile t on t.id = d.trader_id join client c on c.id = t.client_id
       where c.id = ${client.id}::uuid
         for update of d`.execute(ctx.tx)).rows[0];
    let deskReopened = false;
    if (d && (d.suspended_by_trash || d.hidden_by_trash)) {
      await ctx.tx.updateTable('desk')
        .set({
          ...(d.suspended_by_trash ? { status: 'PAUSED' as const, suspension_reason: null, suspended_at: null } : {}),
          ...(d.hidden_by_trash ? { page_hidden_reason: null, page_hidden_at: null } : {}),
          updated_at: sql<Date>`inrp2p_now()`, version: d.version + 1,
        })
        .where('id', '=', d.id).execute();
      if (d.suspended_by_trash) await appendAudit(ctx, { action: 'desk.resumed', entityType: 'desk', entityId: d.id, before: { status: 'SUSPENDED' }, after: { status: 'PAUSED', note, by: 'client.restore' } });
      if (d.hidden_by_trash) await appendAudit(ctx, { action: 'desk.page_shown', entityType: 'desk', entityId: d.id, after: { note, by: 'client.restore' } });
      deskReopened = true;
    }

    await ctx.tx.updateTable('client')
      .set({ status: back, status_before_trash: null, trashed_at: null, trashed_by: null, trash_reason: null, updated_at: sql<Date>`inrp2p_now()`, version: client.version + 1 })
      .where('id', '=', client.id).execute();
    await appendAudit(ctx, {
      action: 'client.restored', entityType: 'client', entityId: client.id,
      before: { status: 'TRASHED', trashed_at: client.trashed_at, reason: client.trash_reason },
      after: { status: back, note, desk_reopened: deskReopened },
    });
    return { ref: client.ref, changed: true, status: back, deskReopened };
  });
}
