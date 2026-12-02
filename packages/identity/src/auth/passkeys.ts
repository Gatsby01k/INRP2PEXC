import { randomUUID } from 'node:crypto';
import type { BetterAuthPlugin, InternalAdapter } from 'better-auth';
import { APIError, createAuthEndpoint, sessionMiddleware } from 'better-auth/api';
import { setSessionCookie } from 'better-auth/cookies';
import { sql } from 'kysely';
import type { Db } from '@inrp2p/db';
import { appendAuditDirect } from '@inrp2p/audit';
import { STEP_UP_MAX_AGE_SECONDS } from '../rbac/matrix.ts';
import { SESSION_POLICY } from './policy.ts';
import { originOf, recordSignIn } from './sign-ins.ts';
import {
  type PasskeyAlgorithm, type PasskeyJwk, WebAuthnError, assertionCredentialId, assertionUserHandle, creationOptions, newChallenge, requestOptions, userHandleOf,
  verifyAuthentication, verifyRegistration,
} from './webauthn.ts';

/**
 * Face ID on the desk (ADR 0044): an operator signs in, and confirms what matters, with a passkey — a key pair their own
 * device made, unlocked by their face, finger or device PIN. The private half never leaves the device; the desk keeps the
 * public half (`auth_passkey`) and checks a signature over a single-use challenge (`webauthn.ts`).
 *
 * - **Adding a device** is a change of how one signs in: it needs a desk session that is live and was confirmed by the
 *   authenticator or by another passkey in the last ten minutes — right after a sign-in with the code, that is the
 *   sign-in itself. At most ten per operator.
 * - **Signing in** with one opens a desk session like the password and the code together do: it is recorded as opened by
 *   PASSKEY, confirmed by PASSKEY, audited (`session.login_passkey`) and kept in the sign-ins. The authenticator stays the
 *   desk's way in for everyone, and the way back when a device is lost.
 * - **Confirming** a step-up with one is a fresh signature, so it counts as a fresh authenticator code does (`guard.ts`).
 * - **Removing one** needs the same recent confirmation, and ends every other session a passkey opened.
 *
 * The challenge lives five minutes, is spent by the first answer, and is bound to the session that asked for it — or, to
 * sign in, to a signed cookie of the browser that asked. Every refusal says the same thing to the page and its reason to
 * the audit trail.
 */
export const PASSKEY_CHALLENGE_SECONDS = 300;
export const PASSKEYS_PER_OPERATOR = 10;
const SIGN_IN_COOKIE = 'passkey_sign_in';

type Ceremony = 'register' | 'sign-in' | 'confirm';
const identifierOf = (ceremony: Ceremony, key: string) => `inrp2p-passkey-${ceremony}:${key}`;

export interface DeskPasskeysDeps {
  readonly appDb: Db;
  /** The desk's own address: its origin is what every ceremony must come from, its host the passkey's relying party. */
  readonly baseURL: string;
  readonly rpName: string;
}

interface PasskeyRow {
  readonly id: string;
  readonly user_id: string;
  readonly public_key: PasskeyJwk;
  readonly algorithm: number;
  readonly sign_count: bigint | number | string;
  readonly name: string;
}

/** What a device is called when the operator gives it no name: from its user agent, a word they recognise. */
export function deviceName(userAgent: string | null | undefined): string {
  const ua = userAgent ?? '';
  if (/iPhone/.test(ua)) return 'iPhone';
  if (/iPad/.test(ua)) return 'iPad';
  if (/Android/.test(ua)) return 'Android phone';
  if (/Macintosh|Mac OS X/.test(ua)) return 'Mac';
  if (/Windows/.test(ua)) return 'Windows PC';
  if (/CrOS/.test(ua)) return 'Chromebook';
  if (/Linux/.test(ua)) return 'Linux computer';
  return 'This device';
}

/** A name the operator typed, made safe to keep and show: printable, single-spaced, 1–60 characters. Otherwise null. */
export function passkeyName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const clean = value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim();
  return clean.length > 0 ? clean : null;
}

export function deskPasskeys(deps: DeskPasskeysDeps) {
  const base = new URL(deps.baseURL);
  const expected = (challenge: string) => ({ challenge, origin: base.origin, rpId: base.hostname });
  const db = deps.appDb;

  const audit = (input: { userId: string | null; sessionId?: string; action: string; entityType: string; entityId: string; after?: Record<string, unknown> }) =>
    appendAuditDirect(db, {
      actorType: input.userId ? 'USER' : 'SYSTEM',
      actorId: input.userId,
      surface: 'OPERATOR',
      correlationId: randomUUID(),
      ...(input.sessionId ? { sessionId: input.sessionId } : {}),
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      ...(input.after ? { after: input.after } : {}),
    });

  /** One answer for every refused ceremony; the reason goes to the audit trail only. */
  const refuse = async (path: string, reason: string, userId: string | null = null): Promise<never> => {
    await audit({ userId, action: 'session.failed', entityType: 'auth_endpoint', entityId: path, after: { error: reason } });
    throw new APIError('BAD_REQUEST', { message: 'That passkey was not accepted. Try again, or use your password and code.', code: 'PASSKEY_NOT_ACCEPTED' });
  };

  /**
   * The INRP2P desk guard's own conditions (`guard.ts`), for an endpoint Better Auth serves: an operator's live desk
   * session — not expired, not idle, its account active with an authenticator, and signed in with the code or a passkey.
   * Better Auth's session middleware alone would take a session opened by the password before its code.
   */
  const requireLiveDeskSession = async (sessionId: string): Promise<void> => {
    const r = await sql<{ ok: boolean }>`
      select (s.surface = 'OPERATOR' and u.kind = 'OPERATOR' and u.status = 'ACTIVE'
              and s.expires_at > statement_timestamp()
              and coalesce(a.last_activity_at, s.created_at) > statement_timestamp() - make_interval(secs => ${SESSION_POLICY.OPERATOR.idleSeconds})
              and u.two_factor_enabled is true
              and exists (select 1 from step_up_verification v where v.session_id = s.id and v.method in ('TOTP', 'PASSKEY'))) as ok
      from auth_session s
      join auth_user u on u.id = s.user_id
      left join session_activity a on a.session_id = s.id
      where s.id = ${sessionId}`.execute(db);
    if (!r.rows[0]?.ok) throw new APIError('UNAUTHORIZED', { message: 'Sign in to the desk first.', code: 'UNAUTHENTICATED' });
  };

  /** Confirmed in the last ten minutes by the authenticator or by a passkey this operator still has. */
  const confirmedRecently = async (sessionId: string): Promise<boolean> => {
    const r = await sql<{ fresh: boolean }>`
      select exists (
        select 1 from step_up_verification v
        join auth_session s on s.id = v.session_id
        join auth_user u on u.id = s.user_id
        where v.session_id = ${sessionId}
          and ((v.method = 'TOTP' and u.two_factor_enabled is true)
               or (v.method = 'PASSKEY' and exists (select 1 from auth_passkey p where p.user_id = s.user_id)))
          and v.verified_at > statement_timestamp() - make_interval(secs => ${STEP_UP_MAX_AGE_SECONDS})) as fresh`.execute(db);
    return r.rows[0]!.fresh;
  };

  const requireConfirmed = async (sessionId: string): Promise<void> => {
    if (!(await confirmedRecently(sessionId))) {
      throw new APIError('FORBIDDEN', { message: 'Confirm it is you first.', code: 'STEP_UP_REQUIRED' });
    }
  };

  type Ctx = { readonly context: { readonly internalAdapter: InternalAdapter } };

  const issue = async (ctx: Ctx, identifier: string): Promise<string> => {
    const challenge = newChallenge();
    await ctx.context.internalAdapter.deleteVerificationByIdentifier(identifier);
    await ctx.context.internalAdapter.createVerificationValue({
      identifier,
      value: JSON.stringify({ c: challenge }),
      expiresAt: new Date(Date.now() + PASSKEY_CHALLENGE_SECONDS * 1000),
    });
    return challenge;
  };

  /** The challenge, spent: of two answers to one challenge only the first is ever checked. */
  const take = async (ctx: Ctx, identifier: string): Promise<string | null> => {
    const row = await ctx.context.internalAdapter.consumeVerificationValue(identifier);
    if (!row || new Date(row.expiresAt).getTime() <= Date.now()) return null;
    try {
      const value = JSON.parse(row.value) as { c?: unknown };
      return typeof value.c === 'string' ? value.c : null;
    } catch {
      return null;
    }
  };

  const findPasskey = (credentialId: string) =>
    db
      .selectFrom('auth_passkey as p')
      .innerJoin('auth_user as u', 'u.id', 'p.user_id')
      .select(['p.id', 'p.user_id', 'p.public_key', 'p.algorithm', 'p.sign_count', 'p.name', 'u.kind', 'u.status'])
      .where('p.credential_id', '=', credentialId)
      .executeTakeFirst();

  /** The assertion checked against the stored key, and the counter moved on — only from the value it was read at. */
  const check = async (response: unknown, challenge: string, passkey: PasskeyRow): Promise<string | null> => {
    const handle = assertionUserHandle(response);
    if (handle !== null && handle !== userHandleOf(passkey.user_id)) return 'PASSKEY_USER_HANDLE';
    let verified: { signCount: number; backedUp: boolean };
    try {
      verified = verifyAuthentication(response, expected(challenge), {
        publicKey: passkey.public_key,
        algorithm: passkey.algorithm as PasskeyAlgorithm,
        signCount: Number(passkey.sign_count),
      });
    } catch (e) {
      if (e instanceof WebAuthnError) return `PASSKEY_${e.reason}`;
      throw e;
    }
    const moved = await db
      .updateTable('auth_passkey')
      .set({ sign_count: verified.signCount, backed_up: verified.backedUp, last_used_at: new Date() })
      .where('id', '=', passkey.id)
      .where('sign_count', '=', BigInt(passkey.sign_count))
      .executeTakeFirst();
    return Number(moved.numUpdatedRows) === 1 ? null : 'PASSKEY_COUNTER_RACE';
  };

  const credentialOf = (response: unknown): string | null => {
    try {
      return assertionCredentialId(response);
    } catch {
      return null;
    }
  };

  return {
    id: 'inrp2p-desk-passkeys',
    endpoints: {
      passkeyRegisterOptions: createAuthEndpoint('/passkey/register-options', { method: 'POST', use: [sessionMiddleware] }, async (ctx) => {
        const { session, user } = ctx.context.session;
        await requireLiveDeskSession(session.id);
        await requireConfirmed(session.id);
        const known = await db.selectFrom('auth_passkey').select(['credential_id', 'transports']).where('user_id', '=', user.id).execute();
        if (known.length >= PASSKEYS_PER_OPERATOR) {
          throw new APIError('BAD_REQUEST', { message: `An operator can keep ${PASSKEYS_PER_OPERATOR} passkeys. Remove one you no longer use first.`, code: 'TOO_MANY_PASSKEYS' });
        }
        const challenge = await issue(ctx, identifierOf('register', session.id));
        return ctx.json(
          creationOptions({
            challenge,
            rpId: base.hostname,
            rpName: deps.rpName,
            userHandle: userHandleOf(user.id),
            userName: user.email,
            userDisplayName: user.name || user.email,
            exclude: known.map((k) => ({ id: k.credential_id, transports: k.transports })),
          }),
        );
      }),

      passkeyRegister: createAuthEndpoint('/passkey/register', { method: 'POST', use: [sessionMiddleware] }, async (ctx) => {
        const { session, user } = ctx.context.session;
        await requireLiveDeskSession(session.id);
        const body = (ctx.body ?? {}) as { response?: unknown; name?: unknown };
        const challenge = await take(ctx, identifierOf('register', session.id));
        if (!challenge) return refuse(ctx.path, 'PASSKEY_CHALLENGE_EXPIRED', user.id);
        await requireConfirmed(session.id);
        let created;
        try {
          created = verifyRegistration(body.response, expected(challenge));
        } catch (e) {
          if (e instanceof WebAuthnError) return refuse(ctx.path, `PASSKEY_${e.reason}`, user.id);
          throw e;
        }
        const name = passkeyName(body.name) ?? deviceName(ctx.headers?.get('user-agent'));
        let id: string;
        try {
          const row = await db
            .insertInto('auth_passkey')
            .values({
              user_id: user.id,
              credential_id: created.credentialId,
              public_key: JSON.stringify(created.publicKey),
              algorithm: created.algorithm,
              sign_count: created.signCount,
              transports: created.transports,
              backed_up: created.backedUp,
              name,
            })
            .returning('id')
            .executeTakeFirstOrThrow();
          id = row.id;
        } catch (e) {
          if ((e as { code?: string }).code === '23505') {
            throw new APIError('CONFLICT', { message: 'This device already signs you in.', code: 'PASSKEY_EXISTS' });
          }
          throw e;
        }
        await audit({ userId: user.id, sessionId: session.id, action: 'user.passkey_added', entityType: 'auth_passkey', entityId: id, after: { name, backed_up: created.backedUp, algorithm: created.algorithm } });
        return ctx.json({ added: true, id, name });
      }),

      passkeySignInOptions: createAuthEndpoint('/passkey/sign-in-options', { method: 'POST' }, async (ctx) => {
        const key = randomUUID();
        const challenge = await issue(ctx, identifierOf('sign-in', key));
        const cookie = ctx.context.createAuthCookie(SIGN_IN_COOKIE, { maxAge: PASSKEY_CHALLENGE_SECONDS });
        await ctx.setSignedCookie(cookie.name, key, ctx.context.secret, cookie.attributes);
        return ctx.json(requestOptions({ challenge, rpId: base.hostname }));
      }),

      passkeySignIn: createAuthEndpoint('/passkey/sign-in', { method: 'POST' }, async (ctx) => {
        const cookie = ctx.context.createAuthCookie(SIGN_IN_COOKIE, { maxAge: PASSKEY_CHALLENGE_SECONDS });
        const key = await ctx.getSignedCookie(cookie.name, ctx.context.secret);
        ctx.setCookie(cookie.name, '', { ...cookie.attributes, maxAge: 0 });
        const challenge = typeof key === 'string' && key.length > 0 ? await take(ctx, identifierOf('sign-in', key)) : null;
        if (!challenge) return refuse(ctx.path, 'PASSKEY_CHALLENGE_EXPIRED');
        const response = (ctx.body as { response?: unknown } | undefined)?.response;
        const credentialId = credentialOf(response);
        if (!credentialId) return refuse(ctx.path, 'PASSKEY_MALFORMED');
        const passkey = await findPasskey(credentialId);
        if (!passkey) return refuse(ctx.path, 'PASSKEY_UNKNOWN');
        if (passkey.kind !== 'OPERATOR' || passkey.status !== 'ACTIVE') return refuse(ctx.path, 'PASSKEY_ACCOUNT_INACTIVE', passkey.user_id);
        const problem = await check(response, challenge, passkey as unknown as PasskeyRow);
        if (problem) return refuse(ctx.path, problem, passkey.user_id);

        const user = await ctx.context.internalAdapter.findUserById(passkey.user_id);
        if (!user) return refuse(ctx.path, 'PASSKEY_ACCOUNT_INACTIVE', passkey.user_id);
        // The session guard (`config.ts`) decides again whether this user may hold a desk session, and records it as opened by PASSKEY.
        const session = await ctx.context.internalAdapter.createSession(user.id).catch(() => null);
        if (!session) return refuse(ctx.path, 'PASSKEY_SESSION_REFUSED', passkey.user_id);
        await setSessionCookie(ctx, { session, user });
        await db.insertInto('step_up_verification').values({ user_id: user.id, session_id: session.id, method: 'PASSKEY', ip_hash: null }).execute();
        await audit({ userId: user.id, sessionId: session.id, action: 'session.login_passkey', entityType: 'auth_session', entityId: session.id, after: { passkey: passkey.name } });
        await recordSignIn(db, {
          userId: user.id,
          sessionId: session.id,
          surface: 'OPERATOR',
          method: 'PASSKEY',
          origin: originOf(ctx.headers ?? ctx.request?.headers ?? null, session.ipAddress ?? null, session.userAgent ?? null),
        });
        return ctx.json({ signedIn: true });
      }),

      passkeyConfirmOptions: createAuthEndpoint('/passkey/confirm-options', { method: 'POST', use: [sessionMiddleware] }, async (ctx) => {
        const { session, user } = ctx.context.session;
        await requireLiveDeskSession(session.id);
        const known = await db.selectFrom('auth_passkey').select(['credential_id', 'transports']).where('user_id', '=', user.id).execute();
        if (known.length === 0) throw new APIError('BAD_REQUEST', { message: 'No passkey signs you in yet.', code: 'NO_PASSKEY' });
        const challenge = await issue(ctx, identifierOf('confirm', session.id));
        return ctx.json(requestOptions({ challenge, rpId: base.hostname, allow: known.map((k) => ({ id: k.credential_id, transports: k.transports })) }));
      }),

      passkeyConfirm: createAuthEndpoint('/passkey/confirm', { method: 'POST', use: [sessionMiddleware] }, async (ctx) => {
        const { session, user } = ctx.context.session;
        await requireLiveDeskSession(session.id);
        const challenge = await take(ctx, identifierOf('confirm', session.id));
        if (!challenge) return refuse(ctx.path, 'PASSKEY_CHALLENGE_EXPIRED', user.id);
        const response = (ctx.body as { response?: unknown } | undefined)?.response;
        const credentialId = credentialOf(response);
        if (!credentialId) return refuse(ctx.path, 'PASSKEY_MALFORMED', user.id);
        const passkey = await findPasskey(credentialId);
        // Only one of this operator's own passkeys confirms this operator's session.
        if (!passkey || passkey.user_id !== user.id) return refuse(ctx.path, 'PASSKEY_UNKNOWN', user.id);
        const problem = await check(response, challenge, passkey as unknown as PasskeyRow);
        if (problem) return refuse(ctx.path, problem, user.id);
        await db.insertInto('step_up_verification').values({ user_id: user.id, session_id: session.id, method: 'PASSKEY', ip_hash: null }).execute();
        await audit({ userId: user.id, sessionId: session.id, action: 'session.step_up', entityType: 'auth_session', entityId: session.id, after: { method: 'PASSKEY', passkey: passkey.name } });
        return ctx.json({ verified: true, method: 'PASSKEY' });
      }),

      passkeyList: createAuthEndpoint('/passkey/list', { method: 'GET', use: [sessionMiddleware] }, async (ctx) => {
        const { session, user } = ctx.context.session;
        await requireLiveDeskSession(session.id);
        const rows = await db
          .selectFrom('auth_passkey')
          .select(['id', 'credential_id', 'name', 'backed_up', 'created_at', 'last_used_at'])
          .where('user_id', '=', user.id)
          .orderBy('created_at', 'asc')
          .execute();
        return ctx.json({
          // The credential id lets a device find its own passkey in the list; it is no secret (every ceremony names it).
          passkeys: rows.map((r) => ({
            id: r.id,
            credentialId: r.credential_id,
            name: r.name,
            synced: r.backed_up,
            createdAt: r.created_at.toISOString(),
            lastUsedAt: r.last_used_at?.toISOString() ?? null,
          })),
          max: PASSKEYS_PER_OPERATOR,
        });
      }),

      passkeyRemove: createAuthEndpoint('/passkey/remove', { method: 'POST', use: [sessionMiddleware] }, async (ctx) => {
        const { session, user } = ctx.context.session;
        await requireLiveDeskSession(session.id);
        const id = (ctx.body as { id?: unknown } | undefined)?.id;
        if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) throw new APIError('BAD_REQUEST', { message: 'Choose a passkey to remove.', code: 'INVALID_PASSKEY' });
        await requireConfirmed(session.id);
        const removed = await db.deleteFrom('auth_passkey').where('id', '=', id).where('user_id', '=', user.id).returning(['name']).executeTakeFirst();
        if (!removed) throw new APIError('NOT_FOUND', { message: 'That passkey is already gone.', code: 'PASSKEY_NOT_FOUND' });
        // A device that was lost may still hold a session a passkey opened: every other one ends with it.
        const ended = await db
          .deleteFrom('auth_session')
          .where('user_id', '=', user.id)
          .where('sign_in_method', '=', 'PASSKEY')
          .where('id', '<>', session.id)
          .executeTakeFirst();
        await audit({ userId: user.id, sessionId: session.id, action: 'user.passkey_removed', entityType: 'auth_passkey', entityId: id, after: { name: removed.name, sessions_ended: String(ended.numDeletedRows) } });
        return ctx.json({ removed: true });
      }),
    },
    rateLimit: [
      { pathMatcher: (path: string) => path === '/passkey/sign-in-options', window: 600, max: 30 },
      { pathMatcher: (path: string) => path === '/passkey/sign-in', window: 600, max: 20 },
      { pathMatcher: (path: string) => path === '/passkey/register-options' || path === '/passkey/register', window: 600, max: 10 },
      { pathMatcher: (path: string) => path === '/passkey/confirm-options' || path === '/passkey/confirm', window: 300, max: 20 },
      { pathMatcher: (path: string) => path === '/passkey/remove', window: 600, max: 10 },
    ],
  } satisfies BetterAuthPlugin;
}
