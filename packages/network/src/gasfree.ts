import { sql } from 'kysely';
import { DomainError, Money, normalizeTronAddress, requireUuid } from '@inrp2p/kernel';
import type { Executor, TxContext } from '@inrp2p/db';
import { appendAudit } from '@inrp2p/audit';
import { networkSettleJournal, postJournal } from '@inrp2p/ledger';
import { networkFeePolicy } from './policy.ts';

/**
 * GasFree (docs/adr/0022-usdt-network-fees.md): what the controller charges, the network a P2P deal carries in USDT, the
 * fee cap of each send out of a GasFree account, and the deal's allowance held and settled at cost. The worker reads the
 * fees from the chain and signs the permits; the web app only reads what was recorded.
 */

// ---- fees -------------------------------------------------------------------------------------------------------

export interface GasFreeFees {
  readonly id: string;
  /** The controller the fees were read from: the deployment a deal priced on them is issued on. */
  readonly controller: string;
  readonly transferFeeMinor: bigint;
  readonly activateFeeMinor: bigint;
  readonly observedAt: Date;
  readonly ageSeconds: number;
}

/** One reading of the controller's USDT fees, as the worker read them on chain (`gasfree_fee_refresh`). */
export async function recordGasFreeFees(ctx: TxContext, input: { controller: string; token: string; transferFeeMinor: bigint; activateFeeMinor: bigint }): Promise<{ readingId: string }> {
  const row = await ctx.tx
    .insertInto('gasfree_fee_reading')
    .values({
      controller: normalizeTronAddress(input.controller), token: normalizeTronAddress(input.token), transfer_fee_minor: input.transferFeeMinor,
      activate_fee_minor: input.activateFeeMinor, observed_by: ctx.actor.id ?? `SYSTEM:${ctx.commandName}`,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await appendAudit(ctx, {
    action: 'network.gasfree_fees_observed', entityType: 'gasfree_fee_reading', entityId: row.id,
    after: { transfer: Money.ofMinor(input.transferFeeMinor, 'USDT'), activation: Money.ofMinor(input.activateFeeMinor, 'USDT') },
  });
  return { readingId: row.id };
}

/** The latest reading, with its age by the business clock; null when GasFree's fees were never read. */
export async function latestGasFreeFees(ex: Executor): Promise<GasFreeFees | null> {
  const r = await sql<{ id: string; controller: string; transfer_fee_minor: bigint; activate_fee_minor: bigint; observed_at: Date; age: string }>`
    select id, controller, transfer_fee_minor, activate_fee_minor, observed_at, floor(greatest(extract(epoch from (inrp2p_now() - observed_at)), 0))::bigint::text as age
      from gasfree_fee_reading order by observed_at desc, id desc limit 1`.execute(ex);
  const x = r.rows[0];
  return x
    ? { id: x.id, controller: x.controller, transferFeeMinor: BigInt(x.transfer_fee_minor), activateFeeMinor: BigInt(x.activate_fee_minor), observedAt: x.observed_at, ageSeconds: Number.parseInt(x.age, 10) }
    : null;
}

/** The fees a quote may be priced on now: a reading within the policy's age, or `NETWORK_FEES_UNKNOWN`. */
export async function currentGasFreeFees(ex: Executor): Promise<GasFreeFees> {
  const [fees, policy] = await Promise.all([latestGasFreeFees(ex), networkFeePolicy(ex)]);
  if (!fees || fees.ageSeconds > policy.gasfreeFeeMaxAgeSeconds) {
    throw new DomainError('NETWORK_FEES_UNKNOWN', `GasFree's fees were not read in the last ${policy.gasfreeFeeMaxAgeSeconds}s: the worker reads them (gasfree_fee_refresh)`);
  }
  return fees;
}

// ---- what a deal carries -------------------------------------------------------------------------------------------

/**
 * The path a deal's network is priced on (ADR 0038 §2.2). `SWEPT` (ADR 0022, as before): activation, payout and the sweep of
 * INRP2P's fee, on an account used once. `FRESH`: activation and payout, on an account nobody used yet. `WARM`: the payout
 * alone, from an account an earlier deal activated. On `FRESH` and `WARM` INRP2P sweeps its fee itself, out of the fee.
 */
export type UsdtPath = 'SWEPT' | 'FRESH' | 'WARM';

/**
 * A P2P deal's network in USDT (ADR 0022 §2.2, ADR 0038 §2.2), before its economics: its own path at the fees in force.
 * Carried by whoever owns the client: a desk's deal in its USDT side (`funderTraderId` = the desk's trader), INRP2P's own
 * deal by its client as its own line (null).
 */
export interface UsdtNetworkTerms {
  readonly funderTraderId: string | null;
  readonly readingId: string;
  readonly transferFeeMinor: bigint;
  readonly activateFeeMinor: bigint;
  readonly path: UsdtPath;
  readonly allowanceUsdtMinor: bigint;
  readonly minNetMarginInrMinor: bigint;
}

export const allowanceOf = (fees: { readonly transferFeeMinor: bigint; readonly activateFeeMinor: bigint }, path: UsdtPath = 'SWEPT'): bigint =>
  path === 'WARM' ? fees.transferFeeMinor : path === 'FRESH' ? fees.activateFeeMinor + fees.transferFeeMinor : fees.activateFeeMinor + 2n * fees.transferFeeMinor;

/**
 * Activated deal accounts of a controller that wait for a deal, beyond those the prices now standing already count on
 * (ADR 0038 §2.2): a price is made on a warm account only while one is left for it. An accepted price took its account in
 * its acceptance, so only prices not yet decided are counted — a draft for ten minutes, a sent one until it runs out, and a
 * meeting of two clients priced on one (ADR 0033) from the taker's yes until its maker starts it, when its quote counts.
 * An account that waits but cannot be given now (a case open on money sent to it, its sweep under way) is not one; no more
 * accounts are looked at than it takes to know one is left.
 */
export async function warmAccountsFree(ex: Executor, controller: string): Promise<number> {
  const counted = await sql<{ n: number }>`
    select ((select count(*) from quote q join quote_network_fee f on f.quote_id = q.id
              where f.usdt_path = 'WARM'
                and ((q.status = 'SENT' and (q.expires_at is null or q.expires_at > inrp2p_now()))
                  or (q.status = 'DRAFT' and q.created_at > inrp2p_now() - interval '10 minutes')))
          + (select count(*) from peer_match pm where pm.status = 'WAITING_MAKER' and pm.quote_id is null and pm.usdt_path = 'WARM'))::int as n`.execute(ex);
  const standing = counted.rows[0]!.n;
  const waiting = await sql<{ n: number }>`
    select count(*)::int as n from (
      select 1 from deposit_address d
       where d.network = 'TRON' and d.status = 'AVAILABLE' and d.source = 'DERIVED' and d.gasfree_controller = ${normalizeTronAddress(controller)}
         and inrp2p_address_poolable(d.address)
       limit ${standing + 1}) x`.execute(ex);
  return waiting.rows[0]!.n - standing;
}

/** The path a deal priced now would carry: the policy's, and under `POOLED` a warm account while one is free. */
export async function usdtPathNow(ex: Executor, fees: Pick<GasFreeFees, 'controller'>, policy: { readonly usdtPath: 'SWEPT' | 'POOLED' }): Promise<UsdtPath> {
  if (policy.usdtPath !== 'POOLED') return 'SWEPT';
  return (await warmAccountsFree(ex, fees.controller)) > 0 ? 'WARM' : 'FRESH';
}

/**
 * The network terms of a deal priced now. `path` names the path a price already counted on — a meeting of two clients
 * keeps the one its taker said yes to (and the account it counted, `warmAccountsFree`) when its maker starts it.
 */
export async function usdtNetworkTerms(ex: Executor, input: { funderTraderId: string | null; path?: UsdtPath | null }): Promise<UsdtNetworkTerms> {
  const [fees, policy] = await Promise.all([currentGasFreeFees(ex), networkFeePolicy(ex)]);
  const path = input.path ?? (await usdtPathNow(ex, fees, policy));
  return {
    funderTraderId: input.funderTraderId, readingId: fees.id, transferFeeMinor: fees.transferFeeMinor, activateFeeMinor: fees.activateFeeMinor,
    path, allowanceUsdtMinor: allowanceOf(fees, path), minNetMarginInrMinor: policy.minNetMarginInrMinor,
  };
}

// ---- sends ------------------------------------------------------------------------------------------------------

/** The HD key that owns a deal address when it is a GasFree account; null for a plain HD address. */
export async function gasFreeOwnerOf(ex: Executor, address: string): Promise<string | null> {
  const r = await ex.selectFrom('deposit_address').select('owner_address').where('network', '=', 'TRON').where('address', '=', normalizeTronAddress(address)).executeTakeFirst();
  return r?.owner_address ?? null;
}

/**
 * The fee cap of a send out of a GasFree account (ADR 0022 §2.3): one transfer at the fees its trade was priced on, and
 * the account's activation unless one of its permits already executed. It is the permits' `maxFee`.
 */
export async function gasFreeSendCap(ex: Executor, input: { tradeId: string; fromAddress: string }): Promise<bigint> {
  const terms = await ex
    .selectFrom('trade as t')
    .innerJoin('quote_network_fee as f', 'f.quote_id', 't.quote_id')
    .select(['f.unit', 'f.transfer_fee_usdt_minor', 'f.activate_fee_usdt_minor'])
    .where('t.id', '=', requireUuid(input.tradeId, 'tradeId'))
    .executeTakeFirst();
  if (!terms || terms.unit !== 'USDT') throw new DomainError('INVALID_ARGUMENT', `trade ${input.tradeId} was not priced on GasFree: it has no USDT network terms`);
  const active = await ex.selectFrom('gasfree_permit').select('id').where('gasfree_address', '=', normalizeTronAddress(input.fromAddress)).where('status', '=', 'CONFIRMED').executeTakeFirst();
  return terms.transfer_fee_usdt_minor! + (active ? 0n : terms.activate_fee_usdt_minor!);
}

/** What a send from `fromAddress` of a trade leaves for its own network: its fee cap from a GasFree account, else nothing. */
export async function escrowSendFee(ex: Executor, input: { tradeId: string; fromAddress: string }): Promise<bigint> {
  return (await gasFreeOwnerOf(ex, input.fromAddress)) ? gasFreeSendCap(ex, input) : 0n;
}

/**
 * The fee cap of a sweep of INRP2P's fees out of a GasFree account (ADR 0038 §2.3): one transfer — and the account's
 * activation, had none of its permits executed — at GasFree's fees as read now. The sweep is INRP2P's own transfer, paid
 * out of the fees it moves, so no deal's terms price it; without a fresh reading no sweep is planned.
 */
export async function gasFreeSweepCap(ex: Executor, fromAddress: string): Promise<bigint> {
  const fees = await currentGasFreeFees(ex);
  const active = await ex.selectFrom('gasfree_permit').select('id').where('gasfree_address', '=', normalizeTronAddress(fromAddress)).where('status', '=', 'CONFIRMED').executeTakeFirst();
  return fees.transferFeeMinor + (active ? 0n : fees.activateFeeMinor);
}

/** What a fee sweep from `fromAddress` leaves for its own network: its cap from a GasFree account, else nothing (TRX pays it). */
export async function sweepSendFee(ex: Executor, fromAddress: string): Promise<bigint> {
  return (await gasFreeOwnerOf(ex, fromAddress)) ? gasFreeSweepCap(ex, fromAddress) : 0n;
}

// ---- the deal's allowance -----------------------------------------------------------------------------------------

/** Holds a GasFree-priced trade's network at acceptance (FI-103): the allowance its escrow carries — nobody else's money. */
export async function holdUsdtNetwork(ctx: TxContext, input: { tradeId: string; funderTraderId: string | null; allowanceUsdtMinor: bigint; path?: UsdtPath | null }): Promise<{ holdId: string }> {
  // The transfers the allowance pays: the payout and the sweep on `SWEPT`, the payout alone otherwise (ADR 0038).
  const sends = (input.path ?? 'SWEPT') === 'SWEPT' ? 2 : 1;
  const row = await ctx.tx
    .insertInto('network_budget_hold')
    .values({ trade_id: requireUuid(input.tradeId, 'tradeId'), trader_id: input.funderTraderId, unit: 'USDT', sends, deal_funded_usdt_minor: input.allowanceUsdtMinor })
    .returning('id')
    .executeTakeFirstOrThrow();
  await appendAudit(ctx, {
    action: 'network.budget_held', entityType: 'trade', entityId: input.tradeId,
    after: { carried_by: input.funderTraderId ?? 'PLATFORM', unit: 'USDT', path: input.path ?? 'SWEPT', allowance_in_escrow: Money.ofMinor(input.allowanceUsdtMinor, 'USDT') },
  });
  return { holdId: row.id };
}

/**
 * What GasFree charged a trade's own allowance-funded transfers — its payout or payment, never a refund (the client's) or a
 * return (the trader's), nor the sweep that follows completion — and how many of its permits are still live.
 */
export async function tradeGasFreeCharges(ex: Executor, tradeId: string): Promise<{ spent: bigint; live: number }> {
  const r = await sql<{ spent: string; live: number }>`
    select coalesce(sum(p.fee_minor) filter (where p.status = 'CONFIRMED' and s.purpose in ('CLIENT_PAYOUT', 'ROUTE_PAYMENT')), 0)::text as spent,
           count(*) filter (where p.status in ('SIGNED', 'SUBMITTED'))::int as live
      from gasfree_permit p join chain_send s on s.id = p.send_id
     where s.trade_id = ${tradeId} and s.purpose <> 'FEE_SWEEP'`.execute(ex);
  return { spent: BigInt(r.rows[0]!.spent), live: r.rows[0]!.live };
}

/**
 * Settles a finished GasFree trade's allowance (ADR 0022 §2.5): on a completed trade, what its transfers cost is recovered
 * and the rest is INRP2P's margin — the sweep's own network is paid out of it later (`network:{trade}:settle`). A cancelled
 * trade's allowance never became INRP2P's: it went back with the escrow, less the return's own network. Waits, closing
 * nothing, while a permit of the trade may still execute. The caller has checked that no transfer of it can still happen.
 */
export async function closeUsdtNetworkHold(ctx: TxContext, tradeId: string, reason: string): Promise<{ closed: boolean; spentMinor: bigint; unusedMinor: bigint }> {
  const none = { closed: false, spentMinor: 0n, unusedMinor: 0n };
  const hold = await ctx.tx.selectFrom('network_budget_hold').selectAll().where('trade_id', '=', tradeId).forUpdate().executeTakeFirst();
  if (!hold || hold.status !== 'ACTIVE' || hold.unit !== 'USDT') return none;
  const { spent, live } = await tradeGasFreeCharges(ctx.tx, tradeId);
  if (live > 0) return none;
  const trade = await ctx.tx.selectFrom('trade').select('lifecycle_state').where('id', '=', tradeId).executeTakeFirstOrThrow();
  const allowance = hold.deal_funded_usdt_minor!;
  if (trade.lifecycle_state === 'COMPLETED') {
    const journal = networkSettleJournal({ tradeId, allowance: Money.ofMinor(allowance, 'USDT'), spent: Money.ofMinor(spent, 'USDT') });
    if (journal) await postJournal(ctx, journal);
  }
  const unused = allowance > spent ? allowance - spent : 0n;
  await ctx.tx
    .updateTable('network_budget_hold')
    .set({ status: 'CLOSED', closed_at: sql<Date>`inrp2p_now()`, close_reason: reason.slice(0, 500), spent_usdt_minor: spent, unused_usdt_minor: unused })
    .where('id', '=', hold.id)
    .execute();
  await appendAudit(ctx, {
    action: 'network.budget_released', entityType: 'trade', entityId: tradeId,
    after: { carried_by: hold.trader_id ?? 'PLATFORM', unit: 'USDT', allowance: Money.ofMinor(allowance, 'USDT'), spent: Money.ofMinor(spent, 'USDT'), unused: Money.ofMinor(unused, 'USDT'), state: trade.lifecycle_state, reason },
  });
  return { closed: true, spentMinor: spent, unusedMinor: unused };
}
