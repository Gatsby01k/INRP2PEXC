'use server';

import { after } from 'next/server';
import { telegramFromEnv, telegramWebhookSecret } from '@inrp2p/adapters';
import { hitRateLimit } from '@inrp2p/commands';
import { type InningsResult, type NameBatterResult, batterOf, claimInnings, claimPrize, nameBatter, postInnings, postOpenInnings } from '@inrp2p/robot';
import type { Tap } from '@inrp2p/robot/super-over';
import { type CommandResult, failure } from '../command.ts';
import { clientActorIfSignedIn, runWorkspaceCommand } from '../client.ts';
import { callerIpHash } from '../link.ts';
import { getRuntime } from '../runtime.ts';
import { readGamePass, reportGameScore } from '../telegram-game.ts';

/**
 * SuperCricket's table (ADR 0048), from the page and from the game on the Exchange's waiting stage. An innings arrives as
 * its swings and is counted on the server; nothing here is trusted from the browser but which balls it was bowled and
 * how each was swung at. Counted per person, or per caller for somebody not signed in, so a script cannot flood it.
 */

export interface PlayPosted {
  /** Signed in: the innings is on the person's account. Otherwise it is kept for this browser to claim. */
  readonly signedIn: boolean;
  /** The name the person stands on the tables under; null while they have none. */
  readonly name: string | null;
  /** A name to offer somebody who has none. */
  readonly suggestion: string;
  /** Null while the table is switched off. */
  readonly result: InningsResult | null;
}

export interface InningsInput {
  readonly ref: string;
  readonly day: string;
  readonly taps: readonly Tap[];
  /** The innings a friend's link asked them to beat. */
  readonly answers?: string | null | undefined;
  /** This browser's secret for an innings nobody is signed in for. */
  readonly claim?: string | null | undefined;
  /** The side it was batted for (ADR 0050). */
  readonly side?: string | null | undefined;
  /** The pass of a tab opened from Telegram's Play button (ADR 0051): the runs go on that chat's table in Telegram too. */
  readonly telegram?: string | null | undefined;
}

/**
 * After an innings that stands on its day: its runs, as counted here, on the Telegram table its pass names — once the
 * answer has gone to the batter, and never a failure of theirs. Counted per Telegram person, so a pass cannot flood it.
 */
function tellTelegram(token: unknown, result: InningsResult | null): void {
  if (typeof token !== 'string' || !result?.innings.counts || result.innings.runs < 1) return;
  const secret = telegramWebhookSecret();
  const bot = telegramFromEnv();
  if (!secret || !bot) return;
  const pass = readGamePass(secret, token, Math.floor(Date.now() / 1000));
  if (!pass) return;
  const runs = result.innings.runs;
  after(async () => {
    try {
      await hitRateLimit(getRuntime().appDb, { bucket: 'telegram_score', subject: String(pass.userId), limit: 60, windowSeconds: 600 });
      await reportGameScore({ bot, secret }, token, runs);
    } catch (e) {
      console.warn(`telegram game: a score was not set: ${e instanceof Error ? e.message : String(e)}`.slice(0, 200));
    }
  });
}

/** Posts an innings: on the signed-in person's account, or under this browser's secret for whoever plays without one. */
export async function postInningsAction(input: InningsInput): Promise<CommandResult<PlayPosted>> {
  const rt = getRuntime();
  try {
    const actor = await clientActorIfSignedIn();
    const post = { ref: input?.ref, day: input?.day, taps: input?.taps, answers: input?.answers ?? null, side: input?.side ?? null };
    if (!actor) {
      await hitRateLimit(rt.appDb, { bucket: 'play_post_ip', subject: await callerIpHash(), limit: 60, windowSeconds: 600 });
      const result = await postOpenInnings(rt.appDb, { ...post, claim: String(input?.claim ?? '') });
      tellTelegram(input?.telegram, result);
      return { ok: true, result: { signedIn: false, name: null, suggestion: '', result } };
    }
    await hitRateLimit(rt.appDb, { bucket: 'play_post_user', subject: actor.userId, limit: 120, windowSeconds: 600 });
    const out = await runWorkspaceCommand(({ actor: me }) => postInnings(me), post, { name: 'play.post', idempotencyKey: null, financial: false });
    if (!out.ok) return out;
    tellTelegram(input?.telegram, out.result);
    const who = await batterOf(rt.appDb, actor.userId);
    return { ok: true, result: { signedIn: true, name: who.name, suggestion: who.suggestion, result: out.result } };
  } catch (e) {
    return failure(e);
  }
}

/** After signing in: the innings this browser played without an account become the person's — each once. */
export async function claimInningsAction(input: { readonly claims: readonly { readonly ref: string; readonly claim: string }[] }): Promise<CommandResult<{ readonly claimed: number }>> {
  const rt = getRuntime();
  try {
    const actor = await clientActorIfSignedIn();
    if (!actor) return { ok: true, result: { claimed: 0 } };
    await hitRateLimit(rt.appDb, { bucket: 'play_claim', subject: actor.userId, limit: 30, windowSeconds: 600 });
    let claimed = 0;
    for (const c of (Array.isArray(input?.claims) ? input.claims : []).slice(0, 20)) {
      const out = await runWorkspaceCommand(({ actor: me }) => claimInnings(me), { ref: c?.ref, claim: c?.claim }, { name: 'play.claim', idempotencyKey: null, financial: false });
      if (out.ok && out.result) claimed += 1;
    }
    return { ok: true, result: { claimed } };
  } catch (e) {
    return failure(e);
  }
}

/** Why a name cannot be one, in the words the rule gives. */
const NAME_MESSAGES: ReadonlySet<string> = new Set(['INVALID_ARGUMENT']);

/** The name a person stands on the tables under: chosen once, changed when they like. */
export async function nameBatterAction(input: { readonly name: string }): Promise<CommandResult<NameBatterResult>> {
  const rt = getRuntime();
  try {
    const actor = await clientActorIfSignedIn();
    if (!actor) return { ok: false, code: 'UNAUTHENTICATED', message: 'Sign in to put your name on the table.' };
    await hitRateLimit(rt.appDb, { bucket: 'play_name', subject: actor.userId, limit: 10, windowSeconds: 600 });
    return await runWorkspaceCommand(({ actor: me }) => nameBatter(me), { name: String(input?.name ?? '') }, { name: 'play.name', idempotencyKey: null, financial: false, keepMessages: NAME_MESSAGES });
  } catch (e) {
    return failure(e);
  }
}

/** Why a prize cannot be asked for, in the words the rule gives: no wallet yet, the days to ask are over. */
const PRIZE_MESSAGES: ReadonlySet<string> = new Set(['INVALID_ARGUMENT', 'INVALID_TRANSITION', 'FORBIDDEN', 'NOT_FOUND']);

/** A prize day's winner asks for their prize, to their account's TRC20 wallet (ADR 0050). */
export async function claimPrizeAction(input: { readonly awardId: string }): Promise<CommandResult<{ readonly address: string }>> {
  const rt = getRuntime();
  try {
    const actor = await clientActorIfSignedIn();
    if (!actor) return { ok: false, code: 'UNAUTHENTICATED', message: 'Sign in to ask for your prize.' };
    await hitRateLimit(rt.appDb, { bucket: 'play_prize', subject: actor.userId, limit: 10, windowSeconds: 600 });
    return await runWorkspaceCommand(({ actor: me }) => claimPrize(me), { awardId: String(input?.awardId ?? '') }, { name: 'play.prize_claim', idempotencyKey: null, financial: false, keepMessages: PRIZE_MESSAGES });
  } catch (e) {
    return failure(e);
  }
}
