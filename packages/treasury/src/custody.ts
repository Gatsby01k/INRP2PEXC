import { sql } from 'kysely';
import { DomainError, type Money, isTronAddress, optionalText, parseTronAddress, requireOneOf, requireText, requireUuid } from '@inrp2p/kernel';
import { type DepositReleaseReason, type Executor, type TxContext, assertLockOrder, isUniqueViolation } from '@inrp2p/db';
import { appendAudit } from '@inrp2p/audit';
import { type CustodyAdapter, type CustodyNetwork, type DepositAddressCapability, type GasFreeChain, gasFreeAddressOf, gasFreeChainOfController } from '@inrp2p/adapters';
import { type OperatorActor, actorLabel, operatorCommand } from '@inrp2p/identity';

/** Default cooldown before a pool address can be reused (STATE_MACHINES §11, D-02). */
export const DEFAULT_DEPOSIT_COOLDOWN_SECONDS = 7 * 24 * 3600;
const NETWORKS = ['TRON'] as const;

export interface CustodyCapability {
  readonly network: CustodyNetwork;
  readonly capability: DepositAddressCapability;
  readonly provider: string | null;
  readonly verifiedAt: Date | null;
  readonly configId: string | null;
}

/**
 * Recorded D-02 capability for a network — the latest `custody_provider_config` row. With nothing recorded the
 * capability is UNSUPPORTED. This is what quote acceptance reads (enforced from Phase 3).
 */
export async function getDepositAddressCapability(ex: Executor, network: CustodyNetwork): Promise<CustodyCapability> {
  const row = await ex
    .selectFrom('custody_provider_config')
    .select(['id', 'provider', 'deposit_address_capability', 'verified_at'])
    .where('network', '=', requireOneOf(network, 'network', NETWORKS))
    .orderBy('verified_at', 'desc')
    .orderBy('id', 'desc')
    .limit(1)
    .executeTakeFirst();
  if (!row) return { network, capability: 'UNSUPPORTED', provider: null, verifiedAt: null, configId: null };
  return { network, capability: row.deposit_address_capability, provider: row.provider, verifiedAt: row.verified_at, configId: row.id };
}

/** Guard for SELL acceptance (Phase 3): no unique deposit address capability, no SELL trades — no fallback attribution. */
export async function assertSellAcceptanceSupported(ex: Executor, network: CustodyNetwork): Promise<CustodyCapability> {
  const cap = await getDepositAddressCapability(ex, network);
  if (cap.capability === 'UNSUPPORTED') {
    throw new DomainError('CUSTODY_CAPABILITY_UNSUPPORTED', 'SELL acceptance is disabled: no confirmed unique deposit address capability (D-02)', { network });
  }
  return cap;
}

export interface RecordCapabilityPayload {
  readonly provider: string;
  readonly network: CustodyNetwork;
  readonly capability: DepositAddressCapability;
  /** Required unless UNSUPPORTED: how funds on deposit addresses are consolidated and what that needs (e.g. TRX for energy). */
  readonly consolidationNotes?: string | null;
  readonly notes?: string | null;
}

/** `custody.record_capability` — `custody:configure` (⧗). Append-only; the gate evidence of D-02. */
export function recordCustodyCapability(actor: OperatorActor) {
  return operatorCommand(actor, 'custody:configure', async (ctx, p: RecordCapabilityPayload) => {
    const network = requireOneOf(p.network, 'network', NETWORKS);
    const capability = requireOneOf(p.capability, 'capability', ['DERIVED', 'POOL', 'UNSUPPORTED'] as const);
    const provider = requireText(p.provider, 'provider', 41).toLowerCase();
    if (!/^[a-z0-9][a-z0-9_-]{1,40}$/.test(provider)) throw new DomainError('INVALID_ARGUMENT', 'provider must be a lowercase slug');
    const consolidationNotes = optionalText(p.consolidationNotes, 'consolidationNotes', 4000);
    if (capability !== 'UNSUPPORTED' && !consolidationNotes) throw new DomainError('INVALID_ARGUMENT', 'consolidation notes are required for DERIVED or POOL capability (D-02 gate)');
    await sql`select pg_advisory_xact_lock(hashtext(${`inrp2p.custody:${network}`}))`.execute(ctx.tx);
    const before = await getDepositAddressCapability(ctx.tx, network);
    const row = await ctx.tx
      .insertInto('custody_provider_config')
      .values({ provider, network, deposit_address_capability: capability, consolidation_notes: consolidationNotes, notes: optionalText(p.notes, 'notes', 4000), verified_by: actorLabel(ctx) })
      .returning(['id', 'verified_at'])
      .executeTakeFirstOrThrow();
    await appendAudit(ctx, {
      action: 'custody.capability_changed', entityType: 'custody_provider_config', entityId: row.id,
      before: { provider: before.provider, capability: before.capability },
      after: { provider, network, capability, consolidation_notes: consolidationNotes },
    });
    return { configId: row.id };
  });
}

async function requireAdapterMatchesRecord(ex: Executor, adapter: CustodyAdapter, network: CustodyNetwork, expected: DepositAddressCapability): Promise<CustodyCapability> {
  const cap = await getDepositAddressCapability(ex, network);
  if (cap.capability === 'UNSUPPORTED') throw new DomainError('CUSTODY_CAPABILITY_UNSUPPORTED', 'no unique deposit address capability recorded (D-02)');
  if (cap.capability !== expected) throw new DomainError('CUSTODY_CAPABILITY_MISMATCH', `recorded capability is ${cap.capability}, operation needs ${expected}`);
  if (cap.provider !== adapter.provider) throw new DomainError('CUSTODY_CAPABILITY_MISMATCH', `recorded provider ${cap.provider} does not match adapter ${adapter.provider}`);
  const live = await adapter.capabilities(network);
  if (live.depositAddress !== cap.capability) throw new DomainError('CUSTODY_CAPABILITY_MISMATCH', `provider now reports ${live.depositAddress}, recorded ${cap.capability}`);
  return cap;
}

async function requireDepositPoolWallet(ctx: TxContext, network: CustodyNetwork, walletId?: string): Promise<string> {
  let q = ctx.tx.selectFrom('treasury_wallet').select(['id']).where('network', '=', network).where('role', '=', 'DEPOSIT_POOL').where('status', '=', 'ACTIVE');
  if (walletId) q = q.where('id', '=', requireUuid(walletId, 'treasuryWalletId'));
  const rows = await q.orderBy('created_at').limit(2).execute();
  if (rows.length === 0) throw new DomainError('WALLET_NOT_ACTIVE', 'no ACTIVE DEPOSIT_POOL treasury wallet for this network');
  if (!walletId && rows.length > 1) throw new DomainError('INVALID_ARGUMENT', 'several DEPOSIT_POOL wallets are active; specify treasuryWalletId');
  return rows[0]!.id;
}

/**
 * `custody.import_pool_addresses` — `custody:configure` (⧗). POOL mode only: imports provider-provisioned addresses as
 * AVAILABLE. Addresses already known (any status) are skipped, never reset.
 */
export function importPoolAddresses(actor: OperatorActor, adapter: CustodyAdapter) {
  return operatorCommand(actor, 'custody:configure', async (ctx, p: { network: CustodyNetwork; treasuryWalletId?: string }) => {
    const network = requireOneOf(p.network, 'network', NETWORKS);
    await requireAdapterMatchesRecord(ctx.tx, adapter, network, 'POOL');
    const walletId = await requireDepositPoolWallet(ctx, network, p.treasuryWalletId);
    const provided = await adapter.listDepositAddresses(network);
    let imported = 0;
    for (const a of provided) {
      if (!isTronAddress(a.address)) throw new DomainError('INVALID_ADDRESS', 'provider returned an invalid TRON address');
      const r = await ctx.tx
        .insertInto('deposit_address')
        .values({ treasury_wallet_id: walletId, network, address: a.address, source: 'POOL', provider: adapter.provider, custody_reference: a.custodyReference, status: 'AVAILABLE', created_by: actorLabel(ctx) })
        .onConflict((oc) => oc.doNothing())
        .returning('id')
        .executeTakeFirst();
      if (r) imported++;
    }
    await appendAudit(ctx, { action: 'deposit_address.imported', entityType: 'treasury_wallet', entityId: walletId, after: { network, provider: adapter.provider, offered: provided.length, imported } });
    return { imported, skipped: provided.length - imported };
  });
}

export interface AllocateDepositAddressInput {
  readonly network: CustodyNetwork;
  readonly tradeId: string;
  /** Human trade reference passed to DERIVED providers (e.g. IX-260916-1842). */
  readonly tradeRef: string;
  readonly expectedAmount: Money<'USDT'>;
  readonly treasuryWalletId?: string;
}

export interface DepositAddressAllocation {
  readonly depositAddressId: string;
  readonly assignmentId: string;
  readonly address: string;
  readonly source: 'DERIVED' | 'POOL';
}

/**
 * What a deposit address can be assigned to. A client trade (D-02), a trader's Security Reserve, or the USDT one
 * trader route owes the exchange on one obligation. In every case the address is the only attribution: whatever
 * arrives there belongs to its subject, and nothing is matched by amount or by sender (FI-26).
 */
export type DepositSubject =
  | { readonly kind: 'TRADE'; readonly tradeId: string }
  | { readonly kind: 'TRADER_RESERVE'; readonly traderId: string }
  | { readonly kind: 'ROUTE_OBLIGATION'; readonly routeObligationId: string };

const subjectColumns = (subject: DepositSubject) => ({
  trade_id: subject.kind === 'TRADE' ? requireUuid(subject.tradeId, 'tradeId') : null,
  trader_id: subject.kind === 'TRADER_RESERVE' ? requireUuid(subject.traderId, 'traderId') : null,
  route_obligation_id: subject.kind === 'ROUTE_OBLIGATION' ? requireUuid(subject.routeObligationId, 'routeObligationId') : null,
});

/**
 * Allocates the unique deposit address of a SELL trade (D-02, FI-26), inside the acceptance transaction (Phase 3).
 * POOL: locks one AVAILABLE address with `FOR UPDATE SKIP LOCKED`. DERIVED: records the provider's new address as
 * ASSIGNED. Uniqueness is enforced by the database (unique address, one open assignment per address, one
 * assignment per trade) — never trusted from the provider. No fallback: failures abort the caller's transaction.
 */
export async function allocateDepositAddress(ctx: TxContext, adapter: CustodyAdapter, input: AllocateDepositAddressInput): Promise<DepositAddressAllocation> {
  const tradeId = requireUuid(input.tradeId, 'tradeId');
  const existing = await ctx.tx.selectFrom('deposit_assignment').select('id').where('trade_id', '=', tradeId).executeTakeFirst();
  if (existing) throw new DomainError('DEPOSIT_ASSIGNMENT_EXISTS', 'trade already has a deposit assignment');
  return allocateAddressFor(ctx, adapter, {
    network: input.network,
    subject: { kind: 'TRADE', tradeId },
    reference: input.tradeRef,
    expectedAmount: input.expectedAmount,
    ...(input.treasuryWalletId ? { treasuryWalletId: input.treasuryWalletId } : {}),
  });
}

/**
 * The address a trader sends the USDT of one order to (its route obligation's route-delivers side). One per
 * obligation, ever: a second call returns the same address, and a released one is not reissued.
 */
export async function allocateObligationDeliveryAddress(
  ctx: TxContext,
  adapter: CustodyAdapter,
  input: { network: CustodyNetwork; routeObligationId: string; reference: string; expectedAmount: Money<'USDT'> },
): Promise<DepositAddressAllocation> {
  const any = await ctx.tx
    .selectFrom('deposit_assignment as a')
    .innerJoin('deposit_address as d', 'd.id', 'a.deposit_address_id')
    .select(['a.id', 'a.deposit_address_id', 'a.released_at', 'd.address', 'd.source'])
    .where('a.route_obligation_id', '=', requireUuid(input.routeObligationId, 'routeObligationId'))
    .executeTakeFirst();
  if (any) {
    if (any.released_at) throw new DomainError('DEPOSIT_ASSIGNMENT_CLOSED', 'the delivery address of this order is closed');
    return { depositAddressId: any.deposit_address_id, assignmentId: any.id, address: any.address, source: any.source };
  }
  return allocateAddressFor(ctx, adapter, {
    network: input.network,
    subject: { kind: 'ROUTE_OBLIGATION', routeObligationId: input.routeObligationId },
    reference: input.reference,
    expectedAmount: input.expectedAmount,
  });
}

async function openAssignment(ctx: TxContext, subject: DepositSubject): Promise<DepositAddressAllocation | null> {
  const cols = subjectColumns(subject);
  let q = ctx.tx
    .selectFrom('deposit_assignment as a')
    .innerJoin('deposit_address as d', 'd.id', 'a.deposit_address_id')
    .select(['a.id', 'a.deposit_address_id', 'd.address', 'd.source'])
    .where('a.released_at', 'is', null);
  if (cols.trade_id) q = q.where('a.trade_id', '=', cols.trade_id);
  if (cols.trader_id) q = q.where('a.trader_id', '=', cols.trader_id);
  if (cols.route_obligation_id) q = q.where('a.route_obligation_id', '=', cols.route_obligation_id);
  const row = await q.executeTakeFirst();
  return row ? { depositAddressId: row.deposit_address_id, assignmentId: row.id, address: row.address, source: row.source } : null;
}

/** The path a deal's network was priced on (ADR 0038): what its account must be. */
type UsdtPath = 'SWEPT' | 'FRESH' | 'WARM';

/**
 * The GasFree deployment a deal address is issued on (ADR 0022 §2.1) and the path its price counted (ADR 0038 §2.2): a
 * trade — or the trade of a route obligation — whose network was priced in USDT, on the controller its fees were read
 * from. Null for everything else.
 */
async function gasFreeTermsFor(ctx: TxContext, subject: DepositSubject): Promise<{ chain: GasFreeChain; path: UsdtPath } | null> {
  const tradeId = subject.kind === 'TRADE'
    ? subject.tradeId
    : subject.kind === 'ROUTE_OBLIGATION'
      ? (await ctx.tx.selectFrom('route_obligation').select('trade_id').where('id', '=', subject.routeObligationId).executeTakeFirst())?.trade_id ?? null
      : null;
  if (!tradeId) return null;
  const terms = await ctx.tx
    .selectFrom('trade as t')
    .innerJoin('quote_network_fee as f', 'f.quote_id', 't.quote_id')
    .leftJoin('gasfree_fee_reading as r', 'r.id', 'f.gasfree_fee_reading_id')
    .select(['f.unit', 'f.usdt_path', 'r.controller'])
    .where('t.id', '=', tradeId)
    .executeTakeFirst();
  if (!terms || terms.unit !== 'USDT') return null;
  return { chain: gasFreeChainOfController(terms.controller!), path: terms.usdt_path ?? 'SWEPT' };
}

/** What the network policy in force says of deal accounts (ADR 0038): whether they are used again, and how long they rest. */
async function poolPolicy(ex: Executor): Promise<{ pooled: boolean; cooldownSeconds: number }> {
  const p = await ex.selectFrom('network_fee_policy').select(['usdt_path', 'pool_cooldown_seconds']).orderBy('set_at', 'desc').orderBy('id', 'desc').limit(1).executeTakeFirst();
  return { pooled: p?.usdt_path === 'POOLED', cooldownSeconds: p?.pool_cooldown_seconds ?? DEFAULT_DEPOSIT_COOLDOWN_SECONDS };
}

/**
 * Takes a warm deal account for a trade priced on one (ADR 0038 §2.2): an activated GasFree account of the trade's
 * controller that has rested its cooldown and holds nothing but INRP2P's earnings — the one that has waited longest. A
 * price counts on an account only while one is free, so none being left is a race between two acceptances: the later
 * one is refused and asks for its price again. The database checks the account again as it is assigned (IX149, IX150).
 */
async function takeWarmAccount(ctx: TxContext, adapter: CustodyAdapter, network: CustodyNetwork, controller: string): Promise<{ id: string; address: string }> {
  const candidate = await sql<{ id: string; address: string }>`
    select id, address from deposit_address
     where network = ${network} and status = 'AVAILABLE' and source = 'DERIVED' and provider = ${adapter.provider}
       and gasfree_controller = ${controller} and inrp2p_address_poolable(address)
     order by updated_at, id
     limit 1
     for update skip locked`.execute(ctx.tx);
  const row = candidate.rows[0];
  if (!row) {
    throw new DomainError('DEPOSIT_ADDRESS_UNAVAILABLE', 'the account this price was made on has just been taken by another deal: ask for the price again', { warm: true });
  }
  await ctx.tx.updateTable('deposit_address').set({ status: 'ASSIGNED', updated_at: sql<Date>`statement_timestamp()` }).where('id', '=', row.id).where('status', '=', 'AVAILABLE').execute();
  return row;
}

async function allocateAddressFor(
  ctx: TxContext,
  adapter: CustodyAdapter,
  input: { network: CustodyNetwork; subject: DepositSubject; reference: string; expectedAmount: Money<'USDT'>; treasuryWalletId?: string },
): Promise<DepositAddressAllocation> {
  const network = requireOneOf(input.network, 'network', NETWORKS);
  if (input.expectedAmount.currency !== 'USDT' || !input.expectedAmount.isPositive()) throw new DomainError('INVALID_AMOUNT', 'expected amount must be positive USDT');
  const cap = await getDepositAddressCapability(ctx.tx, network);
  if (cap.capability === 'UNSUPPORTED') throw new DomainError('CUSTODY_CAPABILITY_UNSUPPORTED', 'no unique deposit address capability recorded (D-02)');
  await requireAdapterMatchesRecord(ctx.tx, adapter, network, cap.capability);
  assertLockOrder(ctx.tx, 'deposit_address');

  let address: { id: string; address: string };
  // What the deal's account must be, when its network was priced in USDT; a provider's pool issues plain addresses.
  const gasFree = cap.capability === 'DERIVED' ? await gasFreeTermsFor(ctx, input.subject) : null;
  if (cap.capability === 'POOL') {
    const candidate = await sql<{ id: string; address: string }>`
      select id, address from deposit_address
      where network = ${network} and status = 'AVAILABLE' and provider = ${adapter.provider}
      order by created_at, id
      limit 1
      for update skip locked`.execute(ctx.tx);
    const row = candidate.rows[0];
    if (!row) throw new DomainError('DEPOSIT_ADDRESS_UNAVAILABLE', 'deposit address pool is empty');
    await ctx.tx.updateTable('deposit_address').set({ status: 'ASSIGNED', updated_at: sql<Date>`statement_timestamp()` }).where('id', '=', row.id).where('status', '=', 'AVAILABLE').execute();
    address = row;
  } else if (gasFree?.path === 'WARM') {
    // ADR 0038: a deal priced on a warm account takes one a finished deal activated; nothing is derived.
    address = await takeWarmAccount(ctx, adapter, network, gasFree.chain.controller);
  } else {
    const walletId = await requireDepositPoolWallet(ctx, network, input.treasuryWalletId);
    // A number the database never issues twice, drawn even if this transaction rolls back: the HD account's index.
    const seq = await sql<{ n: string }>`select nextval('custody_derivation_index_seq')::text as n`.execute(ctx.tx);
    const provided = await adapter.allocateDepositAddress(network, requireText(input.reference, 'reference', 40), BigInt(seq.rows[0]!.n));
    if (!isTronAddress(provided.address)) throw new DomainError('INVALID_ADDRESS', 'provider returned an invalid TRON address');
    // ADR 0022: a deal priced on GasFree gets the GasFree account of that key as its address — computed here, from the
    // key alone, never asked of GasFree; the key itself stays its owner. Its controller is kept with it (ADR 0038): only
    // an account that names the deployment it belongs to may ever be used by another deal.
    const issued = gasFree ? gasFreeAddressOf(provided.address, gasFree.chain) : provided.address;
    try {
      address = await ctx.tx
        .insertInto('deposit_address')
        .values({
          treasury_wallet_id: walletId, network, address: issued, owner_address: gasFree ? provided.address : null, gasfree_controller: gasFree ? gasFree.chain.controller : null,
          source: 'DERIVED', provider: adapter.provider,
          custody_reference: provided.custodyReference, status: 'ASSIGNED', created_by: actorLabel(ctx),
        })
        .returning(['id', 'address'])
        .executeTakeFirstOrThrow();
    } catch (e) {
      if (isUniqueViolation(e)) throw new DomainError('DEPOSIT_ADDRESS_UNAVAILABLE', 'provider returned an address that was already issued; refusing to reuse it (FI-26)');
      throw e;
    }
  }

  const assignment = await ctx.tx
    .insertInto('deposit_assignment')
    .values({ deposit_address_id: address.id, ...subjectColumns(input.subject), expected_amount_minor: input.expectedAmount.minor, created_by: actorLabel(ctx) })
    .returning('id')
    .executeTakeFirstOrThrow();
  await appendAudit(ctx, {
    action: 'deposit_address.assigned', entityType: 'deposit_address', entityId: address.id,
    after: {
      ...(input.subject.kind === 'TRADE' ? { trade_id: input.subject.tradeId } : { subject: input.subject }),
      assignment_id: assignment.id, source: cap.capability, provider: adapter.provider, expected: input.expectedAmount,
    },
  });
  return { depositAddressId: address.id, assignmentId: assignment.id, address: address.address, source: cap.capability };
}

/**
 * Releases a trade's deposit assignment when the trade reaches a terminal state (T7, T9); the address enters
 * COOLDOWN. State-idempotent. Funds arriving later are handled as FUNDS_AFTER_TRADE_CLOSED (Phase 5).
 */
export async function releaseDepositAssignment(ctx: TxContext, input: { tradeId: string; reason: 'TRADE_COMPLETED' | 'TRADE_CANCELLED'; cooldownSeconds?: number }): Promise<{ released: boolean }> {
  const reason = requireOneOf(input.reason, 'reason', ['TRADE_COMPLETED', 'TRADE_CANCELLED'] as const);
  const a = await ctx.tx.selectFrom('deposit_assignment').select(['id']).where('trade_id', '=', requireUuid(input.tradeId, 'tradeId')).executeTakeFirst();
  if (!a) throw new DomainError('NOT_FOUND', 'deposit assignment not found');
  return releaseAssignment(ctx, a.id, reason, input.cooldownSeconds, { trade_id: input.tradeId });
}

/**
 * Releases the open assignment of a trader reserve or a trader delivery, if there is one (the address goes to
 * COOLDOWN, so a late transfer is still seen and becomes a case). State-idempotent; nothing open is a no-op.
 */
export async function releaseSubjectAssignment(
  ctx: TxContext,
  input: { subject: Exclude<DepositSubject, { kind: 'TRADE' }>; reason: 'OBLIGATION_SETTLED' | 'OBLIGATION_CANCELLED' | 'TRADER_CLOSED'; cooldownSeconds?: number },
): Promise<{ released: boolean }> {
  const reason = requireOneOf(input.reason, 'reason', ['OBLIGATION_SETTLED', 'OBLIGATION_CANCELLED', 'TRADER_CLOSED'] as const);
  const open = await openAssignment(ctx, input.subject);
  if (!open) return { released: false };
  return releaseAssignment(ctx, open.assignmentId, reason, input.cooldownSeconds, { subject: input.subject });
}

async function releaseAssignment(ctx: TxContext, assignmentId: string, reason: DepositReleaseReason, cooldownSeconds: number | undefined, auditSubject: Record<string, unknown>): Promise<{ released: boolean }> {
  const a = await ctx.tx.selectFrom('deposit_assignment').select(['id', 'deposit_address_id']).where('id', '=', assignmentId).executeTakeFirstOrThrow();
  assertLockOrder(ctx.tx, 'deposit_address');
  const held = await ctx.tx.selectFrom('deposit_address').select(['id', 'gasfree_controller']).where('id', '=', a.deposit_address_id).forUpdate().executeTakeFirstOrThrow();
  // ADR 0038: a GasFree deal account that may be used again rests as long as the policy says; everything else, a week.
  const pool = cooldownSeconds === undefined && held.gasfree_controller ? await poolPolicy(ctx.tx) : null;
  const cooldown = cooldownSeconds ?? (pool?.pooled ? pool.cooldownSeconds : DEFAULT_DEPOSIT_COOLDOWN_SECONDS);
  if (!Number.isInteger(cooldown) || cooldown < 0) throw new DomainError('INVALID_ARGUMENT', 'cooldown must be a non-negative integer of seconds');
  const current = await ctx.tx.selectFrom('deposit_assignment').select(['released_at']).where('id', '=', a.id).executeTakeFirstOrThrow();
  if (current.released_at) return { released: false };
  await ctx.tx.updateTable('deposit_assignment').set({ released_at: sql<Date>`statement_timestamp()`, release_reason: reason }).where('id', '=', a.id).execute();
  await ctx.tx
    .updateTable('deposit_address')
    .set({ status: 'COOLDOWN', cooldown_until: sql<Date>`statement_timestamp() + make_interval(secs => ${cooldown})`, updated_at: sql<Date>`statement_timestamp()` })
    .where('id', '=', a.deposit_address_id)
    .execute();
  await appendAudit(ctx, { action: 'deposit_address.released', entityType: 'deposit_address', entityId: a.deposit_address_id, after: { ...auditSubject, reason, cooldown_seconds: cooldown } });
  return { released: true };
}

/**
 * Job `deposit_address.cooldown_release`: POOL addresses whose cooldown elapsed return to AVAILABLE. A DERIVED address is
 * RETIRED — unless it is a GasFree deal account under the `POOLED` policy (ADR 0038 §2.1): activated, with its controller
 * on record, holding nothing but INRP2P's own earnings, no transfer of it under way and no case open on money sent to it.
 * That one returns to the pool, its earnings staying where they are until they are worth a sweep. Retry-safe; skips rows
 * locked by concurrent work.
 *
 * An address still holding a counterparty-funded trade's money that is not yet paid on (D-16) stays in COOLDOWN —
 * whatever its cooldown says — until that money has left: it is neither handed to another client (the database
 * refuses that, IX088, IX149) nor retired from watching. So does a deal account holding INRP2P's earnings that cannot be
 * used again now (the policy is `SWEPT`, or its sweep is under way), and an activated account that only waits for a case
 * on money sent to it to be closed. It is passed over here rather than tried, so one such address never stops the others
 * from being released.
 */
export async function releaseCooledDownAddresses(ctx: TxContext, limit = 500): Promise<{ available: number; retired: number }> {
  assertLockOrder(ctx.tx, 'deposit_address');
  const { pooled } = await poolPolicy(ctx.tx);
  const due = await sql<{ id: string; source: 'DERIVED' | 'POOL'; empty: boolean; warm: boolean; poolable: boolean }>`
    select id, source, inrp2p_address_earmarked(address) = 0 as empty,
           source = 'DERIVED' and gasfree_controller is not null and inrp2p_gasfree_active(address) as warm,
           source = 'DERIVED' and gasfree_controller is not null and inrp2p_address_poolable(address) as poolable
      from deposit_address
     where status = 'COOLDOWN' and cooldown_until <= statement_timestamp()
       and (inrp2p_address_earmarked(address) = 0
            or (${pooled} and source = 'DERIVED' and gasfree_controller is not null and inrp2p_address_poolable(address)))
     order by cooldown_until, id
     limit ${limit}
     for update skip locked`.execute(ctx.tx);
  let available = 0;
  let retired = 0;
  for (const row of due.rows) {
    // An activated deal account under the pooled policy is used again as soon as it may be, and waits in COOLDOWN until
    // then; anything else that is derived is retired once nothing of a trade is left at it — never while INRP2P's
    // earnings are still there to be swept.
    const next = row.source === 'POOL' ? 'AVAILABLE' : pooled && row.warm ? (row.poolable ? 'AVAILABLE' : null) : row.empty ? 'RETIRED' : null;
    if (!next) continue;
    await ctx.tx.updateTable('deposit_address').set({ status: next, cooldown_until: null, updated_at: sql<Date>`statement_timestamp()` }).where('id', '=', row.id).execute();
    await appendAudit(ctx, {
      action: next === 'AVAILABLE' ? 'deposit_address.cooldown_elapsed' : 'deposit_address.retired', entityType: 'deposit_address', entityId: row.id,
      after: { status: next, by: 'cooldown', ...(row.source === 'DERIVED' && next === 'AVAILABLE' ? { warm: true } : {}) },
    });
    if (next === 'AVAILABLE') available++;
    else retired++;
  }
  return { available, retired };
}

/** `custody.retire_deposit_address` — `custody:configure` (⧗). Only AVAILABLE or COOLDOWN addresses; assigned ones must be released first. */
export function retireDepositAddress(actor: OperatorActor) {
  return operatorCommand(actor, 'custody:configure', async (ctx, p: { depositAddressId: string; reason: string }) => {
    const reason = requireText(p.reason, 'reason', 500);
    assertLockOrder(ctx.tx, 'deposit_address');
    const before = await ctx.tx.selectFrom('deposit_address').select(['id', 'status']).where('id', '=', requireUuid(p.depositAddressId, 'depositAddressId')).forUpdate().executeTakeFirst();
    if (!before) throw new DomainError('NOT_FOUND', 'deposit address not found');
    if (before.status === 'RETIRED') return { changed: false };
    if (before.status === 'ASSIGNED') throw new DomainError('INVALID_TRANSITION', 'an assigned deposit address cannot be retired');
    await ctx.tx.updateTable('deposit_address').set({ status: 'RETIRED', cooldown_until: null, updated_at: sql<Date>`statement_timestamp()` }).where('id', '=', before.id).execute();
    await appendAudit(ctx, { action: 'deposit_address.retired', entityType: 'deposit_address', entityId: before.id, before: { status: before.status }, after: { status: 'RETIRED', reason } });
    return { changed: true };
  });
}

export interface DepositPoolStatus {
  readonly network: CustodyNetwork;
  readonly capability: DepositAddressCapability;
  readonly provider: string | null;
  readonly available: number;
  readonly assigned: number;
  readonly cooldown: number;
  readonly retired: number;
}

/** Read model for the USDT screen's DepositPoolStatus component. */
export async function getDepositPoolStatus(ex: Executor, network: CustodyNetwork): Promise<DepositPoolStatus> {
  const cap = await getDepositAddressCapability(ex, network);
  const rows = await ex.selectFrom('deposit_address').select(['status', sql<string>`count(*)::text`.as('n')]).where('network', '=', network).groupBy('status').execute();
  const count = (s: string) => parseInt(rows.find((r) => r.status === s)?.n ?? '0', 10);
  return { network, capability: cap.capability, provider: cap.provider, available: count('AVAILABLE'), assigned: count('ASSIGNED'), cooldown: count('COOLDOWN'), retired: count('RETIRED') };
}

/**
 * `custody.record_hd_account` — `custody:configure` (⧗). Puts the exchange's own HD wallet in charge of deposit addresses
 * (ADR 0017 §3), once: the account's extended public key (every deal address is derived from it — by the web app, which
 * holds nothing that can spend), the budget wallet the signer tops addresses up from, and the capability DERIVED for the
 * provider. The key itself is never here: the worker's signer proves at start that its seed is this account's.
 */
export function recordCustodyHdAccount(actor: OperatorActor, adapter: CustodyAdapter & { readonly account?: { readonly xpub: string } }) {
  return operatorCommand(actor, 'custody:configure', async (ctx, p: { accountXpub: string; feeWalletAddress: string; depositPoolAddress: string; notes?: string | null }) => {
    if (!adapter.account || adapter.account.xpub !== p.accountXpub.trim()) throw new DomainError('CUSTODY_CAPABILITY_MISMATCH', 'the adapter runs with another extended public key');
    const live = await adapter.capabilities('TRON');
    if (live.depositAddress !== 'DERIVED') throw new DomainError('CUSTODY_CAPABILITY_MISMATCH', 'the adapter does not derive addresses');
    const feeWallet = parseTronAddress(p.feeWalletAddress.trim());
    const pool = parseTronAddress(p.depositPoolAddress.trim());
    const existing = await ctx.tx.selectFrom('custody_hd_account').select('provider').executeTakeFirst();
    if (existing) throw new DomainError('INVALID_TRANSITION', `the HD account of ${existing.provider} is already recorded; it is never replaced in place`);
    const by = actorLabel(ctx);
    await ctx.tx.insertInto('custody_hd_account').values({
      provider: adapter.provider, network: 'TRON', account_xpub: p.accountXpub.trim(), deposit_path_prefix: "m/44'/195'/0'/0", fee_wallet_path: "m/44'/195'/1'/0/0", fee_wallet_address: feeWallet, recorded_by: by,
    }).execute();
    const budget = await ctx.tx.insertInto('treasury_wallet')
      .values({ network: 'TRON', address: feeWallet, label: 'Network budget (TRX)', role: 'NETWORK_BUDGET', custody: 'HD_SIGNER', created_by: by })
      .returning('id').executeTakeFirstOrThrow();
    const hasPool = await ctx.tx.selectFrom('treasury_wallet').select('id').where('role', '=', 'DEPOSIT_POOL').where('status', '=', 'ACTIVE').executeTakeFirst();
    const poolId = hasPool?.id ?? (await ctx.tx.insertInto('treasury_wallet')
      .values({ network: 'TRON', address: pool, label: 'Deal addresses (HD)', role: 'DEPOSIT_POOL', custody: 'HD_SIGNER', created_by: by })
      .returning('id').executeTakeFirstOrThrow()).id;
    const config = await ctx.tx.insertInto('custody_provider_config').values({
      provider: adapter.provider, network: 'TRON', deposit_address_capability: 'DERIVED',
      consolidation_notes: 'Own HD wallet (BIP-44, coin 195): one address per trade, paid out directly by the worker\'s signer; TRX for each transfer topped up from the network budget wallet (ADR 0017). No consolidation.',
      notes: optionalText(p.notes, 'notes', 4000), verified_by: by,
    }).returning('id').executeTakeFirstOrThrow();
    await appendAudit(ctx, {
      action: 'custody.hd_account_recorded', entityType: 'custody_provider_config', entityId: config.id,
      after: { provider: adapter.provider, account_xpub: p.accountXpub.trim(), fee_wallet: feeWallet, budget_wallet_id: budget.id, deposit_pool_wallet_id: poolId },
    });
    return { configId: config.id, budgetWalletId: budget.id, depositPoolWalletId: poolId };
  });
}
