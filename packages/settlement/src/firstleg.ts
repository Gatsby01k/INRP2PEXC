import { sql } from 'kysely';
import { DomainError, Money, requireOneOf, requireText, requireUuid } from '@inrp2p/kernel';
import type { Executor, FiatRail, TxContext } from '@inrp2p/db';
import { appendAudit } from '@inrp2p/audit';
import { enqueueOutbox } from '@inrp2p/outbox';
import { type OperatorActor, operatorCommand } from '@inrp2p/identity';
import { type TradeRow, effectiveObligations, legTotals, lockTrade, transitionTrade } from '@inrp2p/trades';
import { openExceptionInTx } from './exceptions.ts';
import { lockLeg, nextLegSeq } from './legs.ts';
import { lockMovement, markFiatFailed, postMovement, recordCryptoTransfer, recordFiatTransfer, verifyCryptoTransfer } from './movements.ts';
import { allocateToObligation, lockObligation, obligationOfTrade, obligationRemaining } from './obligations.ts';
import type { SettlementDeps } from './policy.ts';
import { advanceTrade, clientLegsInFlight } from './progress.ts';
import { assertSenderVerified } from './sender.ts';

/**
 * A BUY client's INR payment to its trader, as the client files it (`fiat_in.claim`). The trade must be locked by the
 * caller.
 */
export async function recordClientInrInTx(
  ctx: TxContext,
  trade: TradeRow,
  p: {
    rail: FiatRail; utr: string; amount: Money<'INR'>;
    /** The trade's route: its trader, who the rupees went straight to (ADR 0019). */
    routeId: string;
    valueDate?: string | null; payerBankAccountId?: string | null;
    /** ADR 0029: the client's own verified UPI ID it paid from, instead of a bank account. */
    payerUpiId?: string | null;
  },
): Promise<{ legId: string; ref: string; transferId: string }> {
  if (trade.direction !== 'BUY_USDT') throw new DomainError('INVALID_ARGUMENT', 'only a BUY trade receives INR from the client');
  if (trade.lifecycle_state !== 'AWAITING_FIRST_LEG' && trade.lifecycle_state !== 'FIRST_LEG_DETECTED') {
    throw new DomainError('INVALID_TRANSITION', `trade is ${trade.lifecycle_state}`);
  }
  if (!p.amount.isPositive()) throw new DomainError('INVALID_AMOUNT', 'the amount paid must be positive');
  const e = await ctx.tx.selectFrom('trade_economics').select('route_id').where('trade_id', '=', trade.id).executeTakeFirstOrThrow();
  if (e.route_id !== p.routeId) throw new DomainError('INVALID_ARGUMENT', 'a client pays the route of its own trade');
  if (p.payerBankAccountId) {
    // IX118 says it again at insert: the account a payment is declared from is the client's own.
    const own = await ctx.tx.selectFrom('bank_account').select(['client_id', 'status']).where('id', '=', requireUuid(p.payerBankAccountId, 'payerBankAccountId')).executeTakeFirst();
    if (!own || own.client_id !== trade.client_id) throw new DomainError('NOT_OWN_ACCOUNT', 'pay only from one of your own registered bank accounts');
    if (own.status !== 'ACTIVE') throw new DomainError('ACCOUNT_NOT_ACTIVE', 'that bank account is not active');
  }
  if (p.payerUpiId) {
    // IX145 says it again at insert: the UPI ID a payment is declared from is the client's own, and verified.
    if (p.payerBankAccountId) throw new DomainError('INVALID_ARGUMENT', 'say which one you paid from: a bank account or a UPI ID, not both');
    const own = await ctx.tx.selectFrom('upi_id').select(['client_id', 'status']).where('id', '=', requireUuid(p.payerUpiId, 'payerUpiId')).executeTakeFirst();
    if (!own || own.client_id !== trade.client_id) throw new DomainError('NOT_OWN_ACCOUNT', 'pay only from one of your own registered UPI IDs');
    if (own.status !== 'ACTIVE') throw new DomainError('ACCOUNT_NOT_ACTIVE', 'that UPI ID is not verified yet');
  }

  const seq = await nextLegSeq(ctx, trade.id);
  const leg = await ctx.tx
    .insertInto('settlement_leg')
    .values({
      trade_id: trade.id, seq, side: 'CLIENT_TO_EXCHANGE', asset: 'INR', amount_minor: p.amount.minor, status: 'PROCESSING',
      payer: 'CLIENT', created_by: ctx.actor.id ?? 'SYSTEM', sent_at: sql<Date>`inrp2p_now()`,
    })
    .returning(['id', 'ref'])
    .executeTakeFirstOrThrow();
  const movement = await recordFiatTransfer(ctx, {
    rail: requireOneOf(p.rail, 'rail', ['IMPS', 'NEFT', 'RTGS', 'UPI'] as const),
    utr: p.utr,
    amount: p.amount,
    payerType: 'CLIENT',
    payerId: trade.client_id,
    payeeType: 'ROUTE',
    payeeId: p.routeId,
    destinationMasked: 'the trader\'s registered account',
    valueDate: p.valueDate ?? null,
    payerBankAccountId: p.payerBankAccountId ?? null,
    payerUpiId: p.payerUpiId ?? null,
    filedBy: 'CLIENT',
  });
  await ctx.tx
    .insertInto('transfer_allocation')
    .values({ transfer_kind: 'FIAT', fiat_transfer_id: movement.transferId, dimension: 'CLIENT', settlement_leg_id: leg.id, amount_minor: p.amount.minor, allocated_by: ctx.actor.id ?? 'SYSTEM' })
    .execute();
  if (trade.lifecycle_state === 'AWAITING_FIRST_LEG') await transitionTrade(ctx, trade, 'FIRST_LEG_DETECTED', { extra: { leg_ref: leg.ref, amount: p.amount } });
  await appendAudit(ctx, { action: 'leg.created', entityType: 'settlement_leg', entityId: leg.id, after: { ref: leg.ref, side: 'CLIENT_TO_EXCHANGE', amount: p.amount, route_id: p.routeId, filed_by: 'CLIENT' } });
  return { legId: leg.id, ref: leg.ref, transferId: movement.transferId };
}

/**
 * T2 (SELL): a TRC20 transfer is attributed to a trade **only** through the open deposit assignment of the
 * address it arrived at (D-02, FI-26) — never by amount or sender. Funds at a cooled-down or unknown address
 * become an exception and wait for an operator.
 */
export async function recordClientDeposit(
  ctx: TxContext,
  input: {
    txHash: string; logIndex: number; tokenContract: string; fromAddress: string; toAddress: string; amount: Money<'USDT'>;
    source: 'SCANNER' | 'OPERATOR_SUBMITTED' | 'CLIENT_SUBMITTED';
    /** When the chain says the transfer happened; attribution at the shared reserve address needs it (migration 0035). */
    blockTime?: Date;
  },
): Promise<{ transferId: string; tradeId: string | null; legId: string | null; exceptionId?: string }> {
  const address = await ctx.tx
    .selectFrom('deposit_address')
    .select(['id', 'status', 'treasury_wallet_id'])
    .where('address', '=', input.toAddress)
    .executeTakeFirst();
  const assignment = address
    ? await ctx.tx
        .selectFrom('deposit_assignment')
        .select(['id', 'trade_id', 'trader_id', 'route_obligation_id', 'released_at'])
        .where('deposit_address_id', '=', address.id)
        .orderBy('assigned_at', 'desc')
        .executeTakeFirst()
    : undefined;
  const open = assignment && !assignment.released_at ? assignment : undefined;

  if (!open) {
    // Funds straight to a treasury wallet still have a known destination account, so they can be parked in
    // suspense on confirmation; anything else is money at an address we do not recognise at all.
    const wallet = address
      ? null
      : await ctx.tx.selectFrom('treasury_wallet').select(['id', 'role']).where('network', '=', 'TRON').where('address', '=', input.toAddress).executeTakeFirst();
    if (wallet?.role === 'TRADER_RESERVE') return recordSharedReserveDeposit(ctx, input, wallet.id);
    const treasuryWalletId = address?.treasury_wallet_id ?? wallet?.id ?? null;
    const recorded = await recordCryptoTransfer(ctx, {
      ...input,
      payerType: 'UNKNOWN',
      payeeType: treasuryWalletId ? 'EXCHANGE_TREASURY' : 'UNKNOWN',
      payeeId: treasuryWalletId,
    });
    const type = assignment ? 'FUNDS_AFTER_TRADE_CLOSED' : 'UNALLOCATED_DEPOSIT';
    const opened = await openExceptionInTx(ctx, {
      type,
      subjectType: 'CRYPTO_TRANSFER',
      subjectId: recorded.transferId,
      tradeId: null,
      details: { to: input.toAddress, amount: input.amount.toDecimalString(), previous_trade_id: assignment?.trade_id ?? null },
    });
    return { transferId: recorded.transferId, tradeId: null, legId: null, exceptionId: opened.exceptionId };
  }

  // A trader's own address: its Security Reserve, or the USDT of one of its orders. The address attributes the
  // transfer exactly as a trade's does; only what it pays for differs.
  if (open.trader_id) return recordTraderReserveDeposit(ctx, input, { traderId: open.trader_id, treasuryWalletId: address!.treasury_wallet_id });
  if (open.route_obligation_id) return recordTraderDelivery(ctx, input, { routeObligationId: open.route_obligation_id, treasuryWalletId: address!.treasury_wallet_id });

  const trade = await lockTrade(ctx.tx, open.trade_id!);
  const existingTx = await ctx.tx
    .selectFrom('crypto_transfer')
    .select('id')
    .where('network', '=', 'TRON')
    .where('tx_hash', '=', input.txHash.toLowerCase())
    .where('log_index', '=', input.logIndex)
    .executeTakeFirst();
  if (existingTx) return { transferId: existingTx.id, tradeId: trade.id, legId: null };

  // What the client still owes on this trade, before this transfer: the effective receivable (after approved
  // adjustments) less every client leg already detected or confirmed. A top-up of exactly the shortfall is what
  // the desk asked for, not a second wrong amount; a repeat of a deposit that was already complete is an excess.
  const { receivable } = await effectiveObligations(ctx.tx, trade.id);
  const already = await sql<{ total: string }>`
    select coalesce(sum(amount_minor), 0)::text as total from settlement_leg
    where trade_id = ${trade.id} and side = 'CLIENT_TO_EXCHANGE' and status in ('PROCESSING', 'COMPLETED')`.execute(ctx.tx);
  const outstanding = receivable.minor - BigInt(already.rows[0]!.total);

  const recorded = await recordCryptoTransfer(ctx, {
    ...input,
    payerType: 'CLIENT',
    payerId: trade.client_id,
    payeeType: 'EXCHANGE_TREASURY',
    payeeId: address!.treasury_wallet_id,
  });
  const seq = await nextLegSeq(ctx, trade.id);
  const leg = await ctx.tx
    .insertInto('settlement_leg')
    .values({
      trade_id: trade.id, seq, side: 'CLIENT_TO_EXCHANGE', asset: 'USDT', amount_minor: input.amount.minor, status: 'PROCESSING',
      payer: 'CLIENT', created_by: ctx.actor.id ?? `SYSTEM:${ctx.commandName}`, sent_at: sql<Date>`inrp2p_now()`,
    })
    .returning(['id', 'ref'])
    .executeTakeFirstOrThrow();
  await ctx.tx
    .insertInto('transfer_allocation')
    .values({ transfer_kind: 'CRYPTO', crypto_transfer_id: recorded.transferId, dimension: 'CLIENT', settlement_leg_id: leg.id, amount_minor: input.amount.minor, allocated_by: ctx.actor.id ?? 'SYSTEM' })
    .execute();
  if (trade.lifecycle_state === 'AWAITING_FIRST_LEG') await transitionTrade(ctx, trade, 'FIRST_LEG_DETECTED', { extra: { leg_ref: leg.ref, amount: input.amount } });

  // The amount and the sender are checked, and disagreements become exceptions — never silent adjustments.
  if (input.amount.minor !== outstanding) {
    await openExceptionInTx(ctx, {
      type: input.amount.minor < outstanding ? 'USDT_WRONG_AMOUNT' : 'USDT_OVERPAYMENT',
      subjectType: 'CRYPTO_TRANSFER', subjectId: recorded.transferId, tradeId: trade.id,
      details: { expected: Money.ofMinor(outstanding < 0n ? 0n : outstanding, 'USDT').toDecimalString(), received: input.amount.toDecimalString() },
    });
  }
  const sources = await clientSourceWallets(ctx.tx, trade.client_id);
  if (sources.length > 0 && !sources.includes(input.fromAddress)) {
    await openExceptionInTx(ctx, {
      type: 'USDT_UNEXPECTED_SENDER', subjectType: 'CRYPTO_TRANSFER', subjectId: recorded.transferId, tradeId: trade.id,
      details: { from: input.fromAddress, registered: sources.length },
    });
  }
  return { transferId: recorded.transferId, tradeId: trade.id, legId: leg.id };
}

/**
 * The client's own wallets on file that it sells from. A deposit from any other holds the trade until the desk has looked at
 * it; with none on file, it may come from anywhere: an exchange, a wallet nobody named.
 */
export async function clientSourceWallets(ex: Executor, clientId: string): Promise<readonly string[]> {
  const rows = await ex
    .selectFrom('crypto_wallet')
    .select('address')
    .where('client_id', '=', clientId)
    .where('status', '=', 'ACTIVE')
    .where('purpose', 'in', ['SOURCE', 'BOTH'])
    .orderBy('created_at')
    .execute();
  return rows.map((w) => w.address);
}

type DepositInput = Parameters<typeof recordClientDeposit>[1];
type DepositOutcome = Awaited<ReturnType<typeof recordClientDeposit>>;

async function knownTransfer(ctx: TxContext, input: DepositInput): Promise<string | null> {
  const existing = await ctx.tx
    .selectFrom('crypto_transfer')
    .select('id')
    .where('network', '=', 'TRON')
    .where('tx_hash', '=', input.txHash.toLowerCase())
    .where('log_index', '=', input.logIndex)
    .executeTakeFirst();
  return existing?.id ?? null;
}

/**
 * USDT at a trader's reserve address. It is the trader's Security Reserve when it came from the trader's own
 * registered wallet; the ledger credits it when the chain makes it final (the scanner posts `TRADER_RESERVE`).
 * From any other wallet it is not credited — a reserve funded by a third party is exactly what the registered
 * wallet rule exists to prevent — so it is recorded as money of unknown origin, parked in suspense on
 * confirmation, and the desk gets a case (and the trader is told) instead.
 */
async function recordTraderReserveDeposit(ctx: TxContext, input: DepositInput, target: { traderId: string; treasuryWalletId: string }): Promise<DepositOutcome> {
  const known = await knownTransfer(ctx, input);
  if (known) return { transferId: known, tradeId: null, legId: null };
  const expected = await sql<{ address: string | null }>`select inrp2p_trader_wallet_address(${target.traderId}) as address`.execute(ctx.tx);
  const registered = expected.rows[0]?.address ?? null;
  if (registered !== null && registered === input.fromAddress) {
    const recorded = await recordCryptoTransfer(ctx, { ...input, payerType: 'TRADER', payerId: target.traderId, payeeType: 'EXCHANGE_TREASURY', payeeId: target.treasuryWalletId });
    await appendAudit(ctx, { action: 'trader_reserve.deposit_detected', entityType: 'trader_profile', entityId: target.traderId, after: { transfer_id: recorded.transferId, amount: input.amount } });
    return { transferId: recorded.transferId, tradeId: null, legId: null };
  }
  const recorded = await recordCryptoTransfer(ctx, { ...input, payerType: 'UNKNOWN', payeeType: 'EXCHANGE_TREASURY', payeeId: target.treasuryWalletId });
  const opened = await openExceptionInTx(ctx, {
    type: 'USDT_UNEXPECTED_SENDER', subjectType: 'CRYPTO_TRANSFER', subjectId: recorded.transferId, tradeId: null,
    details: { reason: 'RESERVE_FROM_UNREGISTERED_WALLET', trader_id: target.traderId, from: input.fromAddress, amount: input.amount.toDecimalString() },
  });
  await enqueueOutbox(ctx, { type: 'trader.reserve_issue', aggregateType: 'trader_profile', aggregateId: target.traderId, payload: { traderId: target.traderId, reason: 'UNREGISTERED_SENDER', amount: input.amount.toDecimalString() } });
  return { transferId: recorded.transferId, tradeId: null, legId: null, exceptionId: opened.exceptionId };
}

/**
 * USDT at the shared Security Reserve address (migration 0035, D-17). Every trader sends to the same address, so the
 * address cannot say whose money it is; the sender does. It is the reserve of the one trader whose registered wallet
 * sent it and was on file before the transfer (`inrp2p_reserve_sender_trader`) — whether or not that trader has been
 * approved yet: topping up is not admission to trading. Credited when the chain makes it final, like any reserve
 * deposit (the scanner posts `TRADER_RESERVE`).
 *
 * From a wallet no trader registered, or one two traders have on file, it is nobody's reserve: recorded as money of
 * unknown origin, parked in suspense on confirmation, and the desk gets a case. The database refuses any other
 * attribution (IX102), and one row per on-chain transfer keeps it from being counted twice.
 */
async function recordSharedReserveDeposit(ctx: TxContext, input: DepositInput, treasuryWalletId: string): Promise<DepositOutcome> {
  const known = await knownTransfer(ctx, input);
  if (known) return { transferId: known, tradeId: null, legId: null };
  const attribution = await reserveSenderOf(ctx.tx, input.fromAddress, input.blockTime ?? null);
  if (attribution.traderId) {
    const recorded = await recordCryptoTransfer(ctx, { ...input, payerType: 'TRADER', payerId: attribution.traderId, payeeType: 'EXCHANGE_TREASURY', payeeId: treasuryWalletId });
    await appendAudit(ctx, {
      action: 'trader_reserve.deposit_detected', entityType: 'trader_profile', entityId: attribution.traderId,
      after: { transfer_id: recorded.transferId, amount: input.amount, address: 'SHARED', source: input.source },
    });
    return { transferId: recorded.transferId, tradeId: null, legId: null };
  }
  const recorded = await recordCryptoTransfer(ctx, { ...input, payerType: 'UNKNOWN', payeeType: 'EXCHANGE_TREASURY', payeeId: treasuryWalletId });
  const opened = await openExceptionInTx(ctx, {
    type: 'USDT_UNEXPECTED_SENDER', subjectType: 'CRYPTO_TRANSFER', subjectId: recorded.transferId, tradeId: null,
    details: { reason: attribution.reason, address: 'SHARED_TRADER_RESERVE', from: input.fromAddress, amount: input.amount.toDecimalString() },
  });
  return { transferId: recorded.transferId, tradeId: null, legId: null, exceptionId: opened.exceptionId };
}

/**
 * Whose reserve a transfer from `from` is, at the time the chain gives (the moment of reading when it gives none):
 * the trader, or why nobody — no trader has that wallet on file from before the transfer, or more than one has.
 */
export async function reserveSenderOf(
  ex: Executor,
  from: string,
  at: Date | null,
): Promise<{ readonly traderId: string; readonly reason: null } | { readonly traderId: null; readonly reason: 'RESERVE_SENDER_NOT_REGISTERED' | 'RESERVE_SENDER_AMBIGUOUS' }> {
  const r = await sql<{ trader: string | null; candidates: string }>`
    select inrp2p_reserve_sender_trader(${from}, coalesce(${at}::timestamptz, statement_timestamp())) as trader,
           (select count(*) from trader_profile t join crypto_wallet w on w.id = t.wallet_id
             where t.status <> 'PERSONAL' and w.network = 'TRON' and w.address = ${from} and w.status in ('ACTIVE', 'PENDING_REVIEW')
               and w.created_at <= coalesce(${at}::timestamptz, statement_timestamp()))::text as candidates`.execute(ex);
  const row = r.rows[0]!;
  if (row.trader) return { traderId: row.trader, reason: null };
  return { traderId: null, reason: BigInt(row.candidates) > 1n ? 'RESERVE_SENDER_AMBIGUOUS' : 'RESERVE_SENDER_NOT_REGISTERED' };
}

/**
 * Who sent USDT to an order's own delivery address, as far as it matters (TD-52, ADR 0054 §2.6): the route's registered
 * wallet; an address of this exchange (never a delivery, IX095); a wallet another person has on file — someone else's
 * money reaching an address that served a deal before (ADR 0038); or any other wallet, an exchange's hot wallet included.
 */
async function deliverySender(ex: Executor, from: string, route: { registered_route_address: string | null; trader_id: string | null }): Promise<'REGISTERED' | 'EXCHANGE' | 'ANOTHER' | 'ANY'> {
  if (route.registered_route_address !== null && route.registered_route_address === from) return 'REGISTERED';
  const r = await sql<{ exchange: boolean; another: boolean }>`
    select exists (select 1 from treasury_wallet where address = ${from}) or exists (select 1 from deposit_address where address = ${from}) as exchange,
           exists (select 1 from crypto_wallet w where w.network = 'TRON' and w.address = ${from} and w.status in ('ACTIVE', 'PENDING_REVIEW')
                    and w.client_id is distinct from (select t.client_id from trader_profile t where t.id = ${route.trader_id})) as another`.execute(ex);
  const row = r.rows[0]!;
  return row.exchange ? 'EXCHANGE' : row.another ? 'ANOTHER' : 'ANY';
}

/**
 * USDT at a trader order's delivery address: the trader funding the escrow of its deal (ADR 0019). Within what the side
 * still owes, it becomes a RECORDED route settlement with its ROUTE allocation, which the scanner confirms — posting the
 * one movement journal and allocating the side — once the chain makes it final. The chain, never an operator, decides
 * that USDT arrived (S6).
 *
 * TD-52 (ADR 0054 §2.6): the address is the deal's alone, so it says whose USDT this is — from the registered wallet or
 * straight from an exchange where the seller keeps its USDT. What ever goes back goes to the registered wallet only
 * (IX-checked on the send). From an address of this exchange, or a wallet another person has on file, or more than the
 * side still owes, nothing is allocated: the transfer is recorded, parked in suspense on confirmation, and the desk gets a
 * case — the client trade is untouched either way (FI-62).
 */
async function recordTraderDelivery(ctx: TxContext, input: DepositInput, target: { routeObligationId: string; treasuryWalletId: string }): Promise<DepositOutcome> {
  const obligation = await lockObligation(ctx, target.routeObligationId);
  const known = await knownTransfer(ctx, input);
  if (known) return { transferId: known, tradeId: null, legId: null };
  const route = await ctx.tx.selectFrom('liquidity_route').select(['id', 'registered_route_address', 'trader_id']).where('id', '=', obligation.route_id).executeTakeFirstOrThrow();

  const sender = await deliverySender(ctx.tx, input.fromAddress, route);
  if (sender === 'EXCHANGE' || sender === 'ANOTHER' || !route.registered_route_address) {
    const recorded = await recordCryptoTransfer(ctx, { ...input, payerType: 'UNKNOWN', payeeType: 'EXCHANGE_TREASURY', payeeId: target.treasuryWalletId });
    const opened = await openExceptionInTx(ctx, {
      type: 'USDT_UNEXPECTED_SENDER', subjectType: 'CRYPTO_TRANSFER', subjectId: recorded.transferId, tradeId: null,
      details: {
        reason: sender === 'EXCHANGE' ? 'DELIVERY_FROM_EXCHANGE_ADDRESS' : sender === 'ANOTHER' ? 'DELIVERY_FROM_ANOTHER_PARTY' : 'DELIVERY_WITHOUT_REGISTERED_WALLET',
        route_obligation_id: obligation.id, from: input.fromAddress, amount: input.amount.toDecimalString(),
      },
    });
    return { transferId: recorded.transferId, tradeId: null, legId: null, exceptionId: opened.exceptionId };
  }

  const remaining = await obligationRemaining(ctx.tx, obligation.id);
  const pending = await sql<{ total: string }>`
    select coalesce(sum(amount_minor), 0)::text as total from route_settlement
    where route_obligation_id = ${obligation.id} and obligation_side = 'ROUTE_DELIVERS' and status = 'RECORDED'`.execute(ctx.tx);
  const open = remaining.routeDelivers.minor - BigInt(pending.rows[0]!.total);
  const recorded = await recordCryptoTransfer(ctx, { ...input, payerType: 'ROUTE', payerId: route.id, payeeType: 'EXCHANGE_TREASURY', payeeId: target.treasuryWalletId });
  if ((obligation.status !== 'OPEN' && obligation.status !== 'PARTIALLY_SETTLED') || input.amount.minor > open) {
    const opened = await openExceptionInTx(ctx, {
      type: 'ROUTE_SETTLEMENT_MISMATCH', subjectType: 'CRYPTO_TRANSFER', subjectId: recorded.transferId, tradeId: null,
      details: { reason: 'DELIVERY_EXCEEDS_OBLIGATION', route_obligation_id: obligation.id, owed: Money.ofMinor(open < 0n ? 0n : open, 'USDT').toDecimalString(), received: input.amount.toDecimalString() },
    });
    return { transferId: recorded.transferId, tradeId: null, legId: null, exceptionId: opened.exceptionId };
  }

  const settlement = await ctx.tx
    .insertInto('route_settlement')
    .values({
      route_id: route.id,
      route_obligation_id: obligation.id,
      obligation_side: 'ROUTE_DELIVERS',
      flow: 'FROM_ROUTE_TO_EXCHANGE',
      asset: 'USDT',
      amount_minor: input.amount.minor,
      transfer_kind: 'CRYPTO',
      crypto_transfer_id: recorded.transferId,
      created_by: ctx.actor.id ?? `SYSTEM:${ctx.commandName}`,
    })
    .returning(['id', 'ref'])
    .executeTakeFirstOrThrow();
  await ctx.tx
    .insertInto('transfer_allocation')
    .values({ transfer_kind: 'CRYPTO', crypto_transfer_id: recorded.transferId, dimension: 'ROUTE', route_settlement_id: settlement.id, amount_minor: input.amount.minor, allocated_by: ctx.actor.id ?? `SYSTEM:${ctx.commandName}` })
    .execute();
  await appendAudit(ctx, {
    action: 'route_settlement.recorded', entityType: 'route_settlement', entityId: settlement.id,
    after: {
      ref: settlement.ref, flow: 'FROM_ROUTE_TO_EXCHANGE', asset: 'USDT', amount: input.amount, route_obligation_id: obligation.id, side: 'ROUTE_DELIVERS', evidence: 'CRYPTO', via: 'DELIVERY_ADDRESS',
      sender: sender === 'REGISTERED' ? 'REGISTERED_WALLET' : 'OTHER_WALLET', from: input.fromAddress,
    },
  });
  return { transferId: recorded.transferId, tradeId: null, legId: null };
}

/**
 * `crypto.submit_tx_for_verification` — `crypto:submit_tx_for_verification`. An operator (or the client through
 * the desk) hands over a tx hash; the chain, not the operator, decides what it was (FI-24, FI-26).
 *
 * A transaction can move USDT several times (a batch payout, a contract call), so the log is never assumed to be
 * the first one: with no `logIndex` the transaction must contain exactly one USDT transfer into an address this
 * exchange watches, and otherwise the operator names the log.
 */
export function submitTxForVerification(actor: OperatorActor, deps: SettlementDeps) {
  return operatorCommand(actor, 'crypto:submit_tx_for_verification', async (ctx, p: { txHash: string; logIndex?: number }) => {
    const txHash = requireText(p.txHash, 'txHash', 66).toLowerCase().replace(/^0x/, '');
    const tx = await deps.chain.transactionTransfers('TRON', txHash);
    if (tx.status === 'NOT_FOUND') throw new DomainError('NOT_FOUND', 'the chain does not know this transaction');
    if (tx.status === 'TX_FAILED') throw new DomainError('INVALID_ARGUMENT', 'this transaction failed on chain; it moved no USDT');
    const usdt = tx.transfers.filter((t) => t.tokenContract === deps.chain.tokenContract && t.amountMinor > 0n);
    let chosen;
    if (p.logIndex !== undefined && p.logIndex !== null) {
      chosen = tx.transfers.find((t) => t.logIndex === p.logIndex);
      if (!chosen) throw new DomainError('NOT_FOUND', `log ${p.logIndex} of this transaction is not a TRC20 transfer`);
      if (chosen.tokenContract !== deps.chain.tokenContract) throw new DomainError('INVALID_ARGUMENT', 'this transfer is not a USDT transfer on the configured contract');
    } else {
      const ours = [];
      for (const t of usdt) {
        const watched = await ctx.tx.selectFrom('deposit_address').select('id').where('address', '=', t.toAddress).executeTakeFirst()
          ?? await ctx.tx.selectFrom('treasury_wallet').select('id').where('network', '=', 'TRON').where('address', '=', t.toAddress).executeTakeFirst();
        if (watched) ours.push(t);
      }
      if (ours.length === 0) throw new DomainError('NOT_FOUND', 'this transaction moves no USDT into an address of this exchange');
      if (ours.length > 1) {
        throw new DomainError('INVALID_ARGUMENT', `this transaction moves USDT into our addresses ${ours.length} times; name the log`, { logIndexes: ours.map((t) => t.logIndex) });
      }
      chosen = ours[0]!;
    }
    return recordClientDeposit(ctx, {
      txHash,
      logIndex: chosen.logIndex,
      tokenContract: chosen.tokenContract,
      fromAddress: chosen.fromAddress,
      toAddress: chosen.toAddress,
      amount: Money.ofMinor(chosen.amountMinor, 'USDT'),
      source: 'OPERATOR_SUBMITTED',
      // The chain's time, not the moment the desk handed the hash in: a wallet registered in between never makes a
      // deposit to the shared reserve address its registrant's (D-17).
      blockTime: chosen.blockTime,
    });
  });
}

export interface ClientLegConfirmation {
  readonly status: 'AWAITING_FIRST_LEG' | 'FIRST_LEG_DETECTED' | 'FIRST_LEG_CONFIRMED' | 'SETTLING' | 'PARTIALLY_SETTLED' | 'COMPLETED' | 'CANCELLED';
  readonly confirmed: boolean;
  readonly matchedObligation: boolean;
}

/**
 * The client-leg confirmation itself (T4), with no actor policy of its own: the TRON scanner reaches it as a system job
 * once the chain has made the transfer final, the trader's own confirmation or INRP2P's decision for rupees paid to the
 * trader. Either way the movement posts its one journal (FI-27) and the leg completes.
 */
export async function confirmClientLegInTx(ctx: TxContext, deps: SettlementDeps, legId: string): Promise<ClientLegConfirmation> {
  const id = requireUuid(legId, 'legId');
  const legPeek = await ctx.tx.selectFrom('settlement_leg').select('trade_id').where('id', '=', id).executeTakeFirstOrThrow();
  const trade = await lockTrade(ctx.tx, legPeek.trade_id);
  // A client buying USDT paid the trader directly, which is the exchange's own side of the obligation — so the
  // obligation is locked too, in the global order (trade → route obligation → leg → movement). A client selling sends
  // its USDT to the escrow, an ordinary first leg.
  const p2pObligation = trade.direction === 'BUY_USDT' ? await lockObligation(ctx, (await obligationOfTrade(ctx.tx, trade.id)).id) : null;
  const leg = await lockLeg(ctx, id);
  if (leg.side !== 'CLIENT_TO_EXCHANGE') throw new DomainError('INVALID_ARGUMENT', 'this is not the client leg');
  if (leg.status !== 'PROCESSING') throw new DomainError('INVALID_TRANSITION', `leg is ${leg.status}`);
  // A detected client leg belongs to a live trade (cancellation fails and detaches it). A trade past its first leg
  // can still have one: the client sent again after the deposit was complete. That money is real and is confirmed
  // below like any other; it just cannot move the trade.
  if (trade.lifecycle_state === 'AWAITING_FIRST_LEG' || trade.lifecycle_state === 'CANCELLED') {
    throw new DomainError('INVALID_TRANSITION', `trade is ${trade.lifecycle_state}`);
  }

  const allocation = await ctx.tx
    .selectFrom('transfer_allocation')
    .select(['transfer_kind', 'fiat_transfer_id', 'crypto_transfer_id'])
    .where('settlement_leg_id', '=', leg.id)
    .where('voided_at', 'is', null)
    .executeTakeFirstOrThrow();
  const movementId = (allocation.fiat_transfer_id ?? allocation.crypto_transfer_id)!;
  await lockMovement(ctx, allocation.transfer_kind, movementId);
  const amount = Money.ofMinor(leg.amount_minor, leg.asset);

  let payeeAccount: { kind: 'EXCHANGE_TREASURY'; walletId: string } | { kind: 'ROUTE'; routeId: string; routeObligationId: string };
  if (allocation.transfer_kind === 'FIAT') {
    const f = await ctx.tx.selectFrom('fiat_transfer').select(['status', 'payee_id', 'payee_type']).where('id', '=', movementId).executeTakeFirstOrThrow();
    if (f.status !== 'RECORDED') throw new DomainError('INVALID_TRANSITION', `the payment reference is ${f.status}`);
    // ADR 0018 (IX116): the client's rupees count only once someone has seen they came from the client's own account.
    await assertSenderVerified(ctx.tx, movementId);
    if (f.payee_type !== 'ROUTE' || !p2pObligation) throw new DomainError('INVALID_ARGUMENT', 'a client pays its trader directly');
    const remaining = await obligationRemaining(ctx.tx, p2pObligation.id);
    if (remaining.exchangeDelivers.currency !== 'INR' || amount.minor > remaining.exchangeDelivers.minor) {
      throw new DomainError('OVER_ALLOCATION', `the trader is owed only ${remaining.exchangeDelivers.toDecimalString()} INR on this trade`);
    }
    await ctx.tx.updateTable('fiat_transfer').set({ status: 'CONFIRMED', confirmed_at: sql<Date>`inrp2p_now()` }).where('id', '=', movementId).execute();
    payeeAccount = { kind: 'ROUTE', routeId: f.payee_id, routeObligationId: p2pObligation.id };
  } else {
    const verified = await verifyCryptoTransfer(ctx, deps, movementId);
    if (!verified.confirmed) throw new DomainError('TRANSFER_NOT_CONFIRMED', verified.reason ?? 'the transfer is not final on chain');
    const c = await ctx.tx.selectFrom('crypto_transfer').select('payee_id').where('id', '=', movementId).executeTakeFirstOrThrow();
    if (!c.payee_id) throw new DomainError('INVALID_ARGUMENT', 'the transfer has no treasury destination');
    payeeAccount = { kind: 'EXCHANGE_TREASURY', walletId: c.payee_id };
  }

  await postMovement(ctx, {
    kind: allocation.transfer_kind,
    movementId,
    amount,
    from: { kind: 'CLIENT', clientId: trade.client_id },
    to: payeeAccount,
    tradeId: trade.id,
    purpose: 'CLIENT_FIRST_LEG',
  });
  await ctx.tx.updateTable('settlement_leg').set({ status: 'COMPLETED', confirmed_at: sql<Date>`inrp2p_now()` }).where('id', '=', leg.id).execute();
  await appendAudit(ctx, { action: 'leg.confirmed', entityType: 'settlement_leg', entityId: leg.id, before: { status: 'PROCESSING' }, after: { status: 'COMPLETED', side: leg.side, amount } });
  if (p2pObligation) {
    // The same rupees are the exchange's side of the route obligation: one movement, one journal, two obligations met.
    const settlement = await ctx.tx
      .insertInto('route_settlement')
      .values({
        route_id: p2pObligation.route_id, route_obligation_id: p2pObligation.id, obligation_side: 'EXCHANGE_DELIVERS', flow: 'DIRECT_FROM_CLIENT', asset: 'INR',
        amount_minor: amount.minor, transfer_kind: 'FIAT', fiat_transfer_id: movementId, crypto_transfer_id: null, status: 'CONFIRMED',
        confirmed_at: sql<Date>`inrp2p_now()`, created_by: `SYSTEM:${ctx.commandName}`,
      })
      .returning(['id', 'ref'])
      .executeTakeFirstOrThrow();
    await ctx.tx
      .insertInto('transfer_allocation')
      .values({ transfer_kind: 'FIAT', fiat_transfer_id: movementId, dimension: 'ROUTE', route_settlement_id: settlement.id, amount_minor: amount.minor, allocated_by: `SYSTEM:${ctx.commandName}` })
      .execute();
    await allocateToObligation(ctx, { obligation: p2pObligation, side: 'EXCHANGE_DELIVERS', routeSettlementId: settlement.id, amount, allocatedBy: `SYSTEM:${ctx.commandName}` });
    await appendAudit(ctx, { action: 'route_settlement.confirmed', entityType: 'route_settlement', entityId: settlement.id, after: { ref: settlement.ref, flow: 'DIRECT_FROM_CLIENT', amount, route_obligation_id: p2pObligation.id, trade_id: trade.id, leg_ref: leg.ref } });
  }

  const { receivable } = await effectiveObligations(ctx.tx, trade.id);
  const totals = await legTotals(ctx.tx, trade.id);
  const matched = totals.received === receivable.minor;
  // While another part of the client's funds is still being confirmed, the total is not final yet.
  if (trade.lifecycle_state === 'FIRST_LEG_DETECTED' && (await clientLegsInFlight(ctx.tx, trade.id)) > 0) {
    return { status: trade.lifecycle_state, confirmed: true, matchedObligation: false };
  }
  if (!matched) {
    await openExceptionInTx(ctx, {
      type: totals.received < receivable.minor ? 'USDT_WRONG_AMOUNT' : 'USDT_OVERPAYMENT',
      subjectType: 'TRADE', subjectId: trade.id, tradeId: trade.id,
      details: { expected: receivable.toDecimalString(), received: Money.ofMinor(totals.received, receivable.currency).toDecimalString() },
    });
    return { status: trade.lifecycle_state, confirmed: true, matchedObligation: false };
  }
  const status = await advanceTrade(ctx, trade.id);
  return { status, confirmed: true, matchedObligation: true };
}

/**
 * T3: the detected transfer turned out to be failed or orphaned, so the leg fails, its evidence link is voided (the
 * transfer never satisfied anything) and the trade goes back to awaiting the client. The scanner reaches this as a
 * system job when a transfer disappears from the chain.
 */
export async function revertClientLegInTx(ctx: TxContext, legId: string, reason: string): Promise<{ status: 'FAILED' }> {
  const text = requireText(reason, 'reason', 500);
  const id = requireUuid(legId, 'legId');
  const legPeek = await ctx.tx.selectFrom('settlement_leg').select('trade_id').where('id', '=', id).executeTakeFirstOrThrow();
  const trade = await lockTrade(ctx.tx, legPeek.trade_id);
  const leg = await lockLeg(ctx, id);
  if (leg.side !== 'CLIENT_TO_EXCHANGE' || leg.status !== 'PROCESSING') throw new DomainError('INVALID_TRANSITION', `leg ${leg.ref} is ${leg.status}`);
  await ctx.tx.updateTable('settlement_leg').set({ status: 'FAILED', failed_at: sql<Date>`inrp2p_now()`, failure_reason: text }).where('id', '=', leg.id).execute();
  const voided = await ctx.tx
    .updateTable('transfer_allocation')
    .set({ voided_at: sql<Date>`inrp2p_now()`, voided_by: ctx.actor.id ?? `SYSTEM:${ctx.commandName}`, void_reason: text })
    .where('settlement_leg_id', '=', leg.id)
    .where('voided_at', 'is', null)
    .returning('fiat_transfer_id')
    .execute();
  // A recorded INR payment that never arrived is closed, not left as a live claim with nothing attached.
  for (const v of voided) if (v.fiat_transfer_id) await markFiatFailed(ctx, v.fiat_transfer_id, `not received: ${text}`.slice(0, 500));
  await appendAudit(ctx, { action: 'leg.failed', entityType: 'settlement_leg', entityId: leg.id, before: { status: 'PROCESSING' }, after: { status: 'FAILED', reason: text } });
  if (trade.lifecycle_state === 'FIRST_LEG_DETECTED') {
    // Back to awaiting the client only if nothing else of theirs has arrived. When another part of the client's
    // funds is detected or already confirmed (a top-up beside a first transfer), the trade stays where it is and
    // is judged on what remains.
    const others = await ctx.tx.selectFrom('settlement_leg').select('id').where('trade_id', '=', trade.id).where('side', '=', 'CLIENT_TO_EXCHANGE')
      .where('status', 'in', ['PROCESSING', 'COMPLETED']).executeTakeFirst();
    if (others) await advanceTrade(ctx, trade.id);
    else await transitionTrade(ctx, trade, 'AWAITING_FIRST_LEG', { reason: text });
  }
  return { status: 'FAILED' as const };
}
