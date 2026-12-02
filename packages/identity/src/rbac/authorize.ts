import { sql } from 'kysely';
import { DomainError } from '@inrp2p/kernel';
import type { Executor } from '@inrp2p/db';
import { type OperatorRole, type Permission, OPERATOR_ROLES, STEP_UP_MAX_AGE_SECONDS, effectiveRequirement } from './matrix.ts';

export interface OperatorActor {
  readonly kind: 'OPERATOR';
  readonly userId: string;
  readonly sessionId: string;
  readonly roles: readonly OperatorRole[];
  readonly grants: readonly string[];
}

export interface AuthorizationDecision {
  readonly permission: Permission;
  readonly requirement: 'ALLOW' | 'STEP_UP' | 'STEP_UP_SECOND_APPROVER';
  /** Callers of ⧗✱ permissions must enforce a distinct second approver. */
  readonly requiresSecondApprover: boolean;
}

export async function loadOperatorGrants(ex: Executor, userId: string): Promise<{ roles: OperatorRole[]; grants: string[] }> {
  const [roles, grants] = await Promise.all([
    ex.selectFrom('operator_user_role').select('role_code').where('user_id', '=', userId).execute(),
    ex.selectFrom('operator_permission_grant').select('permission_code').where('user_id', '=', userId).execute(),
  ]);
  return {
    roles: roles.map((r) => r.role_code).filter((c): c is OperatorRole => (OPERATOR_ROLES as readonly string[]).includes(c)),
    grants: grants.map((g) => g.permission_code),
  };
}

/**
 * True when this session has a step-up younger than the step-up window (DB time) by a factor other than the one it was
 * signed in with (ADR 0026). On the desk that is the authenticator or a passkey (ADR 0044) — a passkey's step-up is a
 * fresh signature by the device each time, so it counts even in a session a passkey opened, while the operator still
 * has one; for a client, a code to the email does not confirm a session the email opened, nor Telegram one Telegram
 * opened.
 */
export async function hasFreshStepUp(ex: Executor, sessionId: string, maxAgeSeconds = STEP_UP_MAX_AGE_SECONDS): Promise<boolean> {
  const r = await sql<{ fresh: boolean }>`
    select exists (
      select 1 from step_up_verification v
      join auth_session s on s.id = v.session_id
      where v.session_id = ${sessionId}
        and (v.method = 'PASSKEY' or v.method <> coalesce(s.sign_in_method, 'EMAIL'))
        and (v.method <> 'PASSKEY' or exists (select 1 from auth_passkey p where p.user_id = s.user_id))
        and v.verified_at > statement_timestamp() - make_interval(secs => ${maxAgeSeconds})
    ) as fresh`.execute(ex);
  return r.rows[0]!.fresh;
}

/**
 * The operator behind a command, checked again inside its transaction: an ACTIVE operator account, and the very
 * session the command came from still open (not signed out, not expired, on the desk surface). A disabled account
 * or a revoked session stops the next command — including the replay of an earlier one (C2) — not just the next page.
 */
export async function assertLiveOperator(ex: Executor, actor: Pick<OperatorActor, 'userId' | 'sessionId'>): Promise<void> {
  const r = await sql<{ user_ok: boolean; session_ok: boolean }>`
    select
      exists (select 1 from auth_user where id = ${actor.userId} and kind = 'OPERATOR' and status = 'ACTIVE') as user_ok,
      exists (select 1 from auth_session where id = ${actor.sessionId} and user_id = ${actor.userId} and surface = 'OPERATOR'
                                           and expires_at > statement_timestamp()) as session_ok`.execute(ex);
  const row = r.rows[0]!;
  if (!row.user_ok) throw new DomainError('FORBIDDEN', 'this operator account is not active');
  if (!row.session_ok) throw new DomainError('UNAUTHENTICATED', 'this session has ended; sign in again');
}

/**
 * Command-level authorization (SECURITY §3). Roles and grants are re-read from the database in
 * the command transaction, never trusted from the session or UI.
 */
export async function authorizeOperator(ex: Executor, actor: OperatorActor, permission: Permission): Promise<AuthorizationDecision> {
  await assertLiveOperator(ex, actor);
  const { roles, grants } = await loadOperatorGrants(ex, actor.userId);
  const req = effectiveRequirement(permission, roles, grants);
  if (req === 'DENY') throw new DomainError('FORBIDDEN', `missing permission ${permission}`, { permission });
  if (req !== 'ALLOW' && !(await hasFreshStepUp(ex, actor.sessionId))) {
    throw new DomainError('STEP_UP_REQUIRED', `${permission} requires TOTP verification within ${STEP_UP_MAX_AGE_SECONDS}s`, { permission });
  }
  return { permission, requirement: req, requiresSecondApprover: req === 'STEP_UP_SECOND_APPROVER' };
}

/** Enforces the ✱ rule for a decision: approver must differ from the requester. */
export function assertSecondApprover(decision: AuthorizationDecision, requesterUserId: string, approverUserId: string): void {
  if (decision.requiresSecondApprover && requesterUserId === approverUserId) {
    throw new DomainError('SECOND_APPROVER_REQUIRED', `${decision.permission} must be approved by a different user`);
  }
}
