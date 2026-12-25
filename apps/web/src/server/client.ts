import 'server-only';
import { cache } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { isDomainError } from '@inrp2p/kernel';
import type { ActorRef, Db } from '@inrp2p/db';
import { executeCommand, limitFinancialMutations } from '@inrp2p/commands';
import { type ClientActor, type ClientSession, type DomainCommand, clientSession, sessionFactors } from '@inrp2p/identity';
import { carriesSessionCookie } from '@inrp2p/identity/session-cookie';
import { type PortalAccess, type WorkspaceAccess, exchangeMember, workspaceAccess } from '@inrp2p/portal';
import type { QuoteDeps } from '@inrp2p/quotes';
import { getRuntime, telegramLoginConfigured } from './runtime.ts';
import { quoteDepsForWeb } from './quotes.ts';
import { failure, type CommandResult } from './command.ts';
import { toPerson } from './refusals.ts';
import { dealOnTheWay } from '../components/asked-deal.ts';
import { RETURN_PATH_HEADER, safeReturnPath } from './surface.ts';

export interface ClientContext {
  readonly actor: ClientActor;
  readonly db: Db;
  /** Who this user is to the exchange: their client, their role, and whether they may decide on a quote (D-01). */
  readonly access: PortalAccess;
  /** True when this session verified TOTP inside the step-up window (SECURITY §2.2) — needed to add a destination. */
  readonly stepUpFresh: boolean;
}

/**
 * The session behind the current request — the check that decides. The proxy only sends a request without a client
 * cookie to sign in; whether the session is real, live and on this host is read here, next to the database, inside
 * every page, route and action, for the same reason the desk does — a page that trusts routing alone is one mistake
 * away from showing someone else's trades.
 *
 * Once per request: the workspace frame and the page rendered inside it share one read (React `cache` is scoped to a
 * single server request).
 */
const sessionOfRequest = cache(async (): Promise<ClientSession> => {
  const rt = getRuntime();
  return clientSession(rt.clientAuth, rt.appDb, await headers());
});

/**
 * The client user behind the current request. The client id comes from the membership, never from the URL. The
 * membership is the one the workspace frame read for this same request (`workspaceContext`), held to the Exchange's
 * gate — not read a second time.
 */
export const clientContext = cache(async (): Promise<ClientContext> => {
  const [{ stepUpFresh }, ws] = await Promise.all([sessionOfRequest(), workspaceContext()]);
  return { actor: ws.actor, db: ws.db, access: exchangeMember(ws.access), stepUpFresh };
});

const SIGN_IN_CODES = ['UNAUTHENTICATED', 'SESSION_IDLE_TIMEOUT', 'SESSION_SURFACE_MISMATCH'];

/**
 * Sign-in, and back to where this person was going once signed in — the path the proxy recorded for this request
 * (SECURITY §2.3a). It is checked again here, so nothing but a path on this host is ever followed.
 */
async function signInAgain(): Promise<never> {
  const back = await pathAskedFor();
  redirect(back ? `/sign-in?${new URLSearchParams({ next: back }).toString()}` : '/sign-in');
}

async function pathAskedFor(): Promise<string | null> {
  return safeReturnPath((await headers()).get(RETURN_PATH_HEADER));
}

/** Opening an account, and on to the deal this person has already written, when they came with one (D-52). */
async function openAccountFirst(): Promise<never> {
  const back = await pathAskedFor();
  redirect(back && dealOnTheWay(back) ? `/open-account?${new URLSearchParams({ next: back }).toString()}` : '/open-account');
}

/**
 * Page-level variant, for the Exchange's own pages. An expired or missing session goes to sign in; someone signed in
 * with no account yet goes to open one (D-17); a client without the Exchange — one that provides capacity only — goes
 * to Traders, which is the whole of their workspace. The server decides from what the account is, never from where
 * it came in.
 */
export async function clientPage(): Promise<ClientContext> {
  try {
    return await clientContext();
  } catch (e) {
    if (isDomainError(e) && SIGN_IN_CODES.includes(e.code)) await signInAgain();
    if (isDomainError(e, 'EXCHANGE_NOT_ENABLED')) {
      if ((await workspaceContext()).access.kind === 'NEW') await openAccountFirst();
      redirect('/traders');
    }
    throw e;
  }
}

/**
 * Anyone who may hold a client session: a member of a client (with or without the Exchange) or a person who
 * verified their email to apply as a trader and has no client yet. The workspace frame and the Traders pages use
 * this; everything that touches the Exchange uses `clientContext`.
 */
export interface WorkspaceContext {
  readonly actor: ClientActor;
  readonly db: Db;
  readonly access: WorkspaceAccess;
  /** How this session was opened (ADR 0026): what may confirm a change is anything but this. */
  readonly signInMethod: 'EMAIL' | 'TELEGRAM';
}

export const workspaceContext = cache(async (): Promise<WorkspaceContext> => {
  const rt = getRuntime();
  const { actor, signInMethod } = await sessionOfRequest();
  return { actor, db: rt.appDb, access: await workspaceAccess(rt.appDb, actor.userId), signInMethod };
});

/**
 * The signed-in person behind this request, or nobody — for the pages anybody may open (SuperCricket, ADR 0048). No client
 * cookie, a session that is over or one of another surface is nobody, never a trip to sign in: such a page works without
 * one, and only puts a name to what the person does when there is one.
 */
export async function clientActorIfSignedIn(): Promise<ClientActor | null> {
  const h = await headers();
  if (!carriesSessionCookie(new Headers(h), 'CLIENT')) return null;
  try {
    return (await sessionOfRequest()).actor;
  } catch (e) {
    if (isDomainError(e) && SIGN_IN_CODES.includes(e.code)) return null;
    throw e;
  }
}

export async function workspacePage(): Promise<WorkspaceContext> {
  try {
    return await workspaceContext();
  } catch (e) {
    if (isDomainError(e) && SIGN_IN_CODES.includes(e.code)) await signInAgain();
    throw e;
  }
}

/**
 * What protects this person's changes (ADR 0026), for the pages that make them: whether something other than the
 * factor this session was opened with can confirm a change here and now, and which second factors they have or could
 * add. The server decides again on every change; this only lets a page offer the right step first.
 */
export interface Protection {
  readonly canConfirm: boolean;
  readonly signInMethod: 'EMAIL' | 'TELEGRAM';
  readonly authenticator: boolean;
  /** Whether they have an email to confirm with: false while an account Telegram opened has added none (ADR 0026). */
  readonly email: boolean;
  /** LINKED, or OFFER when Log In with Telegram is set up and this person has not linked one yet. */
  readonly telegram: 'LINKED' | 'OFFER' | 'NONE';
}

export const protectionOfRequest = cache(async (): Promise<Protection> => {
  const { actor } = await sessionOfRequest();
  const f = await sessionFactors(getRuntime().appDb, actor.sessionId);
  return {
    canConfirm: f.independent.length > 0,
    signInMethod: f.signInMethod,
    authenticator: f.available.includes('TOTP'),
    email: f.available.includes('EMAIL'),
    telegram: f.available.includes('TELEGRAM') ? 'LINKED' : telegramLoginConfigured() ? 'OFFER' : 'NONE',
  };
});

/** A member of a client, with or without the Exchange — notifications and a working trader's pages. */
export async function memberPage(): Promise<WorkspaceContext & { readonly member: PortalAccess }> {
  const ctx = await workspacePage();
  if (ctx.access.kind !== 'MEMBER') redirect('/traders');
  return { ...ctx, member: ctx.access.member };
}

/**
 * Runs one domain command as the signed-in client user. As on the desk, the app layer contributes nothing to the
 * decision: the command authorizes itself against the membership, locks its own rows and writes its own journal.
 */
export async function runClientCommand<P, R>(
  build: (ctx: ClientContext, deps: QuoteDeps) => DomainCommand<P, R>,
  payload: P,
  opts: { name: string; idempotencyKey: string; financial?: boolean; keepMessages?: ReadonlySet<string> },
): Promise<CommandResult<R>> {
  let ctx: ClientContext;
  try {
    ctx = await clientContext();
  } catch (e) {
    return toPerson(failure(e, opts.keepMessages));
  }
  const ref: ActorRef = { type: 'USER', id: ctx.actor.userId, surface: 'CLIENT', sessionId: ctx.actor.sessionId };
  try {
    // The same ceiling as the desk's (SECURITY §7). A client acts through this runner and no other.
    if (opts.financial ?? true) await limitFinancialMutations(ctx.db, ref);
    const out = await executeCommand(ctx.db, build(ctx, quoteDepsForWeb()), {
      name: opts.name,
      actor: ref,
      payload,
      idempotencyKey: opts.idempotencyKey,
      financial: opts.financial ?? true,
    });
    return { ok: true, result: out.result };
  } catch (e) {
    return toPerson(failure(e, opts.keepMessages));
  }
}

/**
 * Runs a Traders command as the signed-in person, member of a client or not: trader commands authorize against the
 * trader membership themselves (and `trader.apply` accepts a person with no client yet), so the Exchange's gate
 * does not apply here.
 */
export async function runWorkspaceCommand<P, R>(
  build: (ctx: WorkspaceContext, deps: QuoteDeps) => DomainCommand<P, R>,
  payload: P,
  opts: { name: string; idempotencyKey: string | null; financial?: boolean; keepMessages?: ReadonlySet<string> },
): Promise<CommandResult<R>> {
  let ctx: WorkspaceContext;
  try {
    ctx = await workspaceContext();
  } catch (e) {
    return toPerson(failure(e, opts.keepMessages));
  }
  const ref: ActorRef = { type: 'USER', id: ctx.actor.userId, surface: 'CLIENT', sessionId: ctx.actor.sessionId };
  try {
    if (opts.financial ?? true) await limitFinancialMutations(ctx.db, ref);
    const out = await executeCommand(ctx.db, build(ctx, quoteDepsForWeb()), {
      name: opts.name,
      actor: ref,
      payload,
      idempotencyKey: opts.idempotencyKey,
      financial: opts.financial ?? true,
    });
    return { ok: true, result: out.result };
  } catch (e) {
    return toPerson(failure(e, opts.keepMessages));
  }
}

/** A read as a member of a client, Exchange or not (notifications). */
export async function withMember<R>(fn: (ctx: WorkspaceContext, member: PortalAccess) => Promise<R>): Promise<CommandResult<R>> {
  try {
    const ctx = await workspaceContext();
    if (ctx.access.kind !== 'MEMBER') return { ok: false, code: 'FORBIDDEN', message: 'This account is not linked to a client yet.' };
    return { ok: true, result: await fn(ctx, ctx.access.member) };
  } catch (e) {
    return failure(e);
  }
}

/** Same, for reads and for the few flows that need the database handle rather than a single command. */
export async function withClient<R>(fn: (ctx: ClientContext) => Promise<R>): Promise<CommandResult<R>> {
  try {
    return { ok: true, result: await fn(await clientContext()) };
  } catch (e) {
    return failure(e);
  }
}
