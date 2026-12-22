import 'server-only';
import { isDomainError } from '@inrp2p/kernel';
import type { Db } from '@inrp2p/db';
import { TELEGRAM_PROVIDER } from '@inrp2p/identity';
import { type RobotMind, robotMindFromEnv } from '@inrp2p/adapters';
import { type WorkspaceAccess, portalTrade, workspaceAccess } from '@inrp2p/portal';
import { type DealFacts, type DealWaiting, type RobotBrief, robotBriefOf } from '@inrp2p/robot';
import { traderOrderDetail } from '@inrp2p/traders';
import { clientDealFacts, traderDealFacts } from './deal-facts.ts';
import { type LiveDeal, liveDeal } from './live-deal.ts';
import { protectorForWeb } from './quotes.ts';
import { siteContacts } from './site.ts';

/**
 * The robot as the web app serves it (ADR 0034): its brief for the signed-in person — with the deal that waits on them,
 * read the way the bar reads it — and what it answers with. Everything it says comes from `@inrp2p/robot`; this file
 * only puts the person's session and the deployment's configuration around it.
 */
export async function robotBriefFor(db: Db, access: WorkspaceAccess): Promise<RobotBrief | null> {
  const deal = access.kind === 'MEMBER' ? await liveDeal(db, access.member, access.userId) : null;
  return robotBriefOf(db, access.userId, { deal: deal ? { ref: deal.ref, href: deal.href, move: deal.move, dueBy: deal.dueBy, more: deal.more } : null });
}

let mind: RobotMind | null | undefined;
/** The model, when `ANTHROPIC_API_KEY` is set on this deployment; null otherwise (rules and people answer). */
export function robotMind(): RobotMind | null {
  if (mind === undefined) mind = robotMindFromEnv(process.env);
  return mind;
}

/** Why a call to the model failed, as a line someone running the deployment can act on: a code and the API's own words — never the question. */
export function mindFailure(error: unknown): { readonly code: string; readonly detail: string } {
  const code = error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : 'UNKNOWN';
  return { code, detail: (error instanceof Error ? error.message : String(error)).slice(0, 200) };
}

/** A model that could not be asked is said in the server's log (ADR 0041): the person's question went to a person meanwhile. */
export function logMindError(error: unknown): void {
  console.error(JSON.stringify({ level: 'error', event: 'robot.mind_failed', ...mindFailure(error) }));
}

export function robotDeskEmail(): string | null {
  return siteContacts().desk;
}

/**
 * Who writes from a private Telegram chat: the person whose alerts chat it is, or — with no alerts chat — the person who
 * signs in with that Telegram (a private chat's id is its person's Telegram id). Null for a stranger.
 */
export async function personOfTelegramChat(db: Db, chatId: number): Promise<string | null> {
  const linked = await db.selectFrom('telegram_link as l').innerJoin('client_user as cu', 'cu.id', 'l.client_user_id')
    .select('cu.user_id').where('l.chat_id', '=', BigInt(chatId)).where('l.status', '=', 'ACTIVE').where('cu.status', '=', 'ACTIVE')
    .orderBy('l.linked_at', 'desc').executeTakeFirst();
  if (linked) return linked.user_id;
  const account = await db.selectFrom('auth_account as a').innerJoin('auth_user as u', 'u.id', 'a.user_id')
    .select('a.user_id').where('a.provider_id', '=', TELEGRAM_PROVIDER).where('a.account_id', '=', String(chatId)).where('u.status', '=', 'ACTIVE').where('u.kind', '=', 'CLIENT')
    .executeTakeFirst();
  return account?.user_id ?? null;
}

// The deal a conversation is about (ADR 0041) ---------------------------------------------------------------------------

/** What the person is looking at when they turn to Bhai: a trade of their client's, or an order of their trader's. */
export interface RobotFocus {
  readonly kind: 'trade' | 'order';
  readonly ref: string;
}

const REF = /^[A-Z]{2,4}-[0-9]{6}-[0-9]{3,8}$/;

/** A focus as the browser names it, checked: a kind and a reference of the shape references have — or nothing. */
export function robotFocusOf(value: unknown): RobotFocus | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as { kind?: unknown; ref?: unknown };
  if ((v.kind !== 'trade' && v.kind !== 'order') || typeof v.ref !== 'string' || !REF.test(v.ref)) return null;
  return { kind: v.kind, ref: v.ref };
}

/** The page a deal waiting on the person lives at, as a focus. */
function focusOfHref(href: string): RobotFocus | null {
  const order = /^\/(?:traders\/orders|deals)\/([^/?#]+)/.exec(href);
  if (order) return robotFocusOf({ kind: 'order', ref: decodeURIComponent(order[1]!) });
  const trade = /^\/trades\/([^/?#]+)/.exec(href);
  return trade ? robotFocusOf({ kind: 'trade', ref: decodeURIComponent(trade[1]!) }) : null;
}

async function factsOfFocus(db: Db, access: WorkspaceAccess, focus: RobotFocus): Promise<DealFacts | null> {
  if (access.kind !== 'MEMBER') return null;
  try {
    // No protector for a client's trade: Bhai never needs the account a buyer pays into, so it is never opened for him.
    if (focus.kind === 'trade') return clientDealFacts(await portalTrade(db, access.member.clientId, focus.ref));
    return traderDealFacts(await traderOrderDetail(db, access.userId, focus.ref, protectorForWeb()));
  } catch (e) {
    // Someone else's reference, or none: there is simply no deal in front of him.
    if (isDomainError(e) && (e.code === 'NOT_FOUND' || e.code === 'FORBIDDEN')) return null;
    throw e;
  }
}

/**
 * Everything the conversation needs that only the web app can read: the deal in front of the person — the one whose page
 * they are on, else the one waiting on them — and how to read another of their deals should Bhai need it.
 */
export interface RobotSceneInput {
  readonly userId: string;
  readonly deal: DealFacts | null;
  readonly waiting: DealWaiting | null;
  readonly dealOf: (tradeRef: string) => Promise<DealFacts | null>;
}

export async function robotSceneFor(db: Db, access: WorkspaceAccess, focus: RobotFocus | null, opts: { readonly pinned?: boolean } = {}): Promise<RobotSceneInput> {
  // A conversation that already has its subject (`pinned`) stays on it: looking through every open deal of the person
  // for the one that waits — a dozen reads a deal — is what its first line did, and is not done again for each next one.
  if (opts.pinned && focus) {
    return { userId: access.userId, deal: await factsOfFocus(db, access, focus), waiting: null, dealOf: () => Promise.resolve(null) };
  }
  const live: LiveDeal | null = access.kind === 'MEMBER' ? await liveDeal(db, access.member, access.userId) : null;
  const target = focus ?? (live ? focusOfHref(live.href) : null);
  return {
    userId: access.userId,
    deal: target ? await factsOfFocus(db, access, target) : null,
    // A deal in focus is spoken of from its own facts; the bar's word for it is for when none is.
    waiting: live ? { ref: live.ref, href: live.href, move: live.move, dueBy: live.dueBy, more: live.more } : null,
    dealOf: (tradeRef) => (REF.test(tradeRef) ? factsOfFocus(db, access, { kind: 'trade', ref: tradeRef }) : Promise.resolve(null)),
  };
}

/** The same for the bot's chat, where there is no page: the person's own deals, by whose chat it is. */
export async function robotSceneForUser(db: Db, userId: string): Promise<RobotSceneInput> {
  return robotSceneFor(db, await workspaceAccess(db, userId), null);
}
