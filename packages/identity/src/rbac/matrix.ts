/**
 * Operator RBAC matrix — the executable form of SECURITY.md §3. A unit test parses the table in
 * SECURITY.md and asserts it is identical to this matrix, so the two cannot drift.
 */
export const OPERATOR_ROLES = ['OWNER', 'DEALER', 'SETTLEMENT_OPERATOR', 'FINANCE', 'SUPPORT', 'READ_ONLY'] as const;
export type OperatorRole = (typeof OPERATOR_ROLES)[number];

/** ALLOW ✔ · STEP_UP ⧗ · STEP_UP_SECOND_APPROVER ⧗✱ · DENY — */
export type Requirement = 'ALLOW' | 'STEP_UP' | 'STEP_UP_SECOND_APPROVER' | 'DENY';

type Row = Readonly<Record<OperatorRole, Requirement>>;

const A: Requirement = 'ALLOW';
const S: Requirement = 'STEP_UP';
const S2: Requirement = 'STEP_UP_SECOND_APPROVER';
const D: Requirement = 'DENY';

//                                  OWNER DEALER SETTLE FINANCE SUPPORT READ_ONLY
const r = (o: Requirement, d: Requirement, s: Requirement, f: Requirement, su: Requirement, ro: Requirement): Row =>
  Object.freeze({ OWNER: o, DEALER: d, SETTLEMENT_OPERATOR: s, FINANCE: f, SUPPORT: su, READ_ONLY: ro });

export const PERMISSION_MATRIX = Object.freeze({
  'desk:view': r(A, A, A, A, A, A),
  'economics:view': r(A, A, D, A, D, D),
  // ADR 0025: switching the exchange's automatic prices on or off and setting their guard-rails.
  'pricing:configure': r(S, D, D, D, D, D),
  'request:create': r(A, A, D, D, A, D),
  'request:decline': r(A, A, D, D, D, D),
  'request:withdraw': r(A, A, D, D, D, D),
  'quote:create': r(A, A, D, D, D, D),
  'quote:send': r(A, A, D, D, D, D),
  'quote:cancel': r(A, A, D, D, D, D),
  'quote:send_negative_margin': r(S, D, D, D, D, D),
  'quote_link:create': r(A, A, D, D, D, D),
  'quote_link:revoke': r(A, A, D, D, D, D),
  'settlement:create_payout': r(A, D, A, D, D, D),
  'settlement:record_incoming': r(A, D, A, D, D, D),
  'settlement:confirm_payout': r(S, D, S, D, D, D),
  'settlement:confirm_incoming': r(S, D, S, D, D, D),
  'crypto:submit_tx_for_verification': r(A, D, A, A, D, D),
  'trade:cancel': r(S, S, D, D, D, D),
  'trade:request_destination_change': r(S, D, S, S, S, D),
  'trade:approve_destination_change': r(S2, D, D, S2, D, D),
  'exception:open': r(A, A, A, A, A, D),
  'exception:resolve': r(A, A, A, A, D, D),
  'adjustment:request': r(A, A, A, A, D, D),
  'adjustment:approve': r(S2, D, D, S2, D, D),
  'refund:approve': r(S2, D, D, S2, D, D),
  'treasury:manage_wallets': r(S, D, D, S, D, D),
  'client:manage': r(A, A, D, D, A, D),
  // ADR 0046: the trash takes a trader offline and suspends its desk too, so it asks what pausing a trader and
  // suspending a desk ask (`traders:pause`, `desks:moderate`): the owner or a dealer, with a fresh step-up.
  'client:trash': r(S, S, D, D, D, D),
  'client:manage_contacts': r(A, A, D, D, A, D),
  'client_bank:add': r(S, D, D, D, S, D),
  'client_wallet:manage': r(S, D, D, D, S, D),
  'client_user:grant_accept_quotes': r(S, D, D, D, S, D),
  'client_user:reset_mfa': r(S, D, D, D, S, D),
  'route_settlement:record': r(A, D, D, A, D, D),
  'route_settlement:confirm': r(S, D, D, S, D, D),
  'route_positions:view': r(A, A, D, A, D, D),
  'custody:configure': r(S, D, D, S, D, D),
  // TD-06: reading a historical block range again for named exchange addresses. Read-only towards the chain, but it
  // can record deposits that were never seen, so it is step-up and limited to the roles that configure custody.
  'chain:backfill': r(S, D, D, S, D, D),
  'custody:refresh_balance': r(A, D, A, A, D, D),
  'bank_account:reveal': r(S, D, S, S, D, D),
  'ledger:view': r(A, D, D, A, D, D),
  'pnl:view': r(A, A, D, A, D, D),
  'ledger:export': r(A, D, D, A, D, D),
  // Importing a bank statement is what checks the desk's own record against the bank's (SECURITY S7). It is
  // step-up because a forged statement is how a fake payment would be made to look reconciled.
  // Traders (docs/TRADERS.md). A trader's rate is a route rate, so seeing traders is limited to the roles that
  // already see route economics. Controls that change who may provide liquidity, and on what terms, are step-up.
  'traders:view': r(A, A, D, A, D, D),
  'traders:assign': r(A, A, D, D, D, D),
  'traders:pause': r(S, S, D, S, D, D),
  'traders:configure': r(S, D, D, S, D, D),
  'trader_payout:record': r(A, D, D, A, D, D),
  'trader_payout:confirm': r(S, D, D, S, D, D),
  // A trader's Security Reserve applied to USDT one of its orders did not deliver (TD-21): asked by one person,
  // approved by another.
  'trader_reserve:apply': r(S, D, D, S, D, D),
  'trader_reserve:approve': r(S2, D, D, S2, D, D),
  // Desks (ADR 0020 §2.17): every trader's own exchange, overseen by INRP2P's desk — seen like traders; suspended, hidden
  // or renamed with step-up; the platform's fee changed by one person and approved by another.
  'desks:view': r(A, A, D, A, D, D),
  'desks:moderate': r(S, S, D, D, D, D),
  'fees:propose': r(S, D, D, S, D, D),
  'fees:approve': r(S2, D, D, S2, D, D),
  // USDT TRC20 rails (ADR 0017): the TRX network budget and the exchange's own signer.
  'network:view': r(A, A, A, A, D, D),
  'network:manage': r(S, D, D, S, D, D),
  'chain_send:approve': r(S2, D, S2, S2, D, D),
  'chain_send:cancel': r(S, D, S, S, D, D),
  'network_withdrawal:decide': r(S, D, D, S, D, D),
  'receipt:view': r(A, A, A, A, A, A),
  'audit:view': r(A, D, D, A, D, D),
  'users:manage': r(S, D, D, D, D, D),
  'roles:assign': r(S, D, D, D, D, D),
  'settings:payout_approval': r(S, D, D, D, D, D),
  // Pausing new business (an incident, a market halt) is quick and two roles can do it; it never touches started trades.
  'settings:network_fees': r(S, D, D, D, D, D),
  'settings:new_business': r(S, D, D, S, D, D),
  // After a restore, outgoing payments are held until one person records the reconciliation and another approves it.
  'operations:restore_fence': r(S, D, D, S, D, D),
  'operations:approve_restore_fence_lift': r(S2, D, D, S2, D, D),
  // ADR 0034: the robot at the front line — its view of the exchange is everyone's; answering a question it passed on is the
  // roles that talk to clients; what it may do on its own is the owner's, with step-up.
  'robot:view': r(A, A, A, A, A, A),
  'robot:answer': r(A, A, D, D, A, D),
  'robot:configure': r(S, D, D, D, D, D),
  'referral:pay': r(S, D, D, S, D, D),
} as const satisfies Record<string, Row>);

export type Permission = keyof typeof PERMISSION_MATRIX;
export const PERMISSIONS = Object.freeze(Object.keys(PERMISSION_MATRIX) as Permission[]);

/** Permissions that may be granted individually to a role that is otherwise denied (SECURITY §3 "grantable"). */
export const GRANTABLE: Readonly<Partial<Record<Permission, readonly OperatorRole[]>>> = Object.freeze({
  'economics:view': Object.freeze(['READ_ONLY'] as const),
});

/** Step-up freshness window (SECURITY §2.1). */
export const STEP_UP_MAX_AGE_SECONDS = 600;

const RANK: Record<Requirement, number> = { ALLOW: 3, STEP_UP: 2, STEP_UP_SECOND_APPROVER: 1, DENY: 0 };

/** Most permissive requirement across a user's roles and individual grants. */
export function effectiveRequirement(permission: Permission, roles: readonly OperatorRole[], grants: readonly string[] = []): Requirement {
  let best: Requirement = 'DENY';
  for (const role of roles) {
    const req = PERMISSION_MATRIX[permission][role];
    if (RANK[req] > RANK[best]) best = req;
  }
  if (best === 'DENY' && grants.includes(permission)) {
    const allowedRoles = GRANTABLE[permission] ?? [];
    if (roles.some((role) => allowedRoles.includes(role))) best = 'ALLOW';
  }
  return best;
}
