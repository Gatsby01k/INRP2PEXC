'use server';

import { revalidatePath } from 'next/cache';
import type { RobotAnswers, RobotOutreach } from '@inrp2p/db';
import { HANDBOOK, PERSONA, answerRobotCase, awardPrizeDay, closeRobotCase, markBhaiPayoutPaid, payPrize, restoreBatter, setBhaiPolicy, setPlayPolicy, setRobotPolicy, strikeBatter, voidPrize } from '@inrp2p/robot';
import { telegramWebhookAdminFromEnv } from '@inrp2p/adapters';
import { appendAudit } from '@inrp2p/audit';
import { hitRateLimit } from '@inrp2p/commands';
import { operatorCommand } from '@inrp2p/identity';
import { type CommandResult, failure, runCommand } from '../command.ts';
import { can, operatorContext } from '../operator.ts';
import { mindFailure, robotMind } from '../robot.ts';
import { BOT_PROFILE, telegramWebhookUrl } from '../telegram-webhook.ts';

/**
 * The desk's side of the robot (ADR 0034): what it may do on its own (the owner, with step-up and a reason), and the
 * questions it passed to a person — answered, or closed with a reason.
 */
export async function setRobotPolicyAction(
  input: { expectedPolicyId: string; reason: string; outreach?: RobotOutreach; answers?: RobotAnswers; quietFrom?: number; quietTo?: number; aiDailyLimit?: number; playbooksOff?: string[] },
  key: string,
): Promise<CommandResult<{ id: string }>> {
  const out = await runCommand((ctx) => setRobotPolicy(ctx.actor), input, { name: 'robot_policy.set', idempotencyKey: key, financial: false });
  if (out.ok) revalidatePath('/robot-desk');
  return out;
}

export async function answerRobotCaseAction(input: { caseRef: string; answer: string }, key: string): Promise<CommandResult<{ ref: string }>> {
  const out = await runCommand((ctx) => answerRobotCase(ctx.actor), input, { name: 'robot.answer_case', idempotencyKey: key, financial: false });
  if (out.ok) revalidatePath('/robot-desk');
  return out;
}

export async function closeRobotCaseAction(input: { caseRef: string; reason: string }, key: string): Promise<CommandResult<{ ref: string }>> {
  const out = await runCommand((ctx) => closeRobotCase(ctx.actor), input, { name: 'robot.close_case', idempotencyKey: key, financial: false });
  if (out.ok) revalidatePath('/robot-desk');
  return out;
}

/** ADR 0039: the owner switches Bring a bhai and sets its terms (step-up, a reason). */
export async function setBhaiPolicyAction(
  input: { expectedPolicyId: string; reason: string; programme?: 'OFF' | 'ON'; shareBps?: number; months?: number; minPayout?: string },
  key: string,
): Promise<CommandResult<{ id: string }>> {
  const out = await runCommand((ctx) => setBhaiPolicy(ctx.actor), input, { name: 'bhai_policy.set', idempotencyKey: key, financial: false });
  if (out.ok) revalidatePath('/robot-desk');
  return out;
}

/** ADR 0048: the owner switches SuperCricket's day table (and with it the Orange Cap) on or off — step-up, a reason. */
export async function setPlayPolicyAction(input: { expectedPolicyId: string; board: 'OFF' | 'ON'; reason: string }, key: string): Promise<CommandResult<{ id: string }>> {
  const out = await runCommand((ctx) => setPlayPolicy(ctx.actor), input, { name: 'play_policy.set', idempotencyKey: key, financial: false });
  if (out.ok) revalidatePath('/robot-desk');
  return out;
}

/** ADR 0048: the desk takes a person off the game's tables (a name that should not stand, a score that is not a person's), with a reason. */
export async function strikeBatterAction(input: { userId: string; reason: string }, key: string): Promise<CommandResult<{ userId: string }>> {
  const out = await runCommand((ctx) => strikeBatter(ctx.actor), input, { name: 'play.strike', idempotencyKey: key, financial: false });
  if (out.ok) revalidatePath('/robot-desk');
  return out;
}

/** ADR 0048: and puts them back, with a reason. */
export async function restoreBatterAction(input: { userId: string; reason: string }, key: string): Promise<CommandResult<{ userId: string }>> {
  const out = await runCommand((ctx) => restoreBatter(ctx.actor), input, { name: 'play.restore', idempotencyKey: key, financial: false });
  if (out.ok) revalidatePath('/robot-desk');
  return out;
}

/** ADR 0039: a withdrawal of referral rewards sent to the person's wallet — its TRON transaction recorded (owner or finance, step-up). */
export async function markBhaiPayoutPaidAction(input: { payoutId: string; txHash: string }, key: string): Promise<CommandResult<{ id: string }>> {
  const out = await runCommand((ctx) => markBhaiPayoutPaid(ctx.actor), input, { name: 'bhai.paid', idempotencyKey: key, financial: false });
  if (out.ok) revalidatePath('/robot-desk');
  return out;
}

/** ADR 0050: the owner closes a prize day once it is over in India — its top places become awards (step-up). */
export async function awardPrizeDayAction(input: { day: string }, key: string): Promise<CommandResult<{ day: string; awards: number; usdt: string }>> {
  const out = await runCommand((ctx) => awardPrizeDay(ctx.actor), input, { name: 'play.award', idempotencyKey: key, financial: false });
  if (out.ok) revalidatePath('/robot-desk');
  return out;
}

/** ADR 0050: the owner or finance record a prize sent from the owner's own wallet, with its TRON transaction (step-up). */
export async function payPrizeAction(input: { awardId: string; txHash: string }, key: string): Promise<CommandResult<{ id: string }>> {
  const out = await runCommand((ctx) => payPrize(ctx.actor), input, { name: 'play.prize_paid', idempotencyKey: key, financial: false });
  if (out.ok) revalidatePath('/robot-desk');
  return out;
}

/** ADR 0050: the owner does not pay a prize, with a reason (step-up). */
export async function voidPrizeAction(input: { awardId: string; reason: string }, key: string): Promise<CommandResult<{ id: string }>> {
  const out = await runCommand((ctx) => voidPrize(ctx.actor), input, { name: 'play.prize_void', idempotencyKey: key, financial: false });
  if (out.ok) revalidatePath('/robot-desk');
  return out;
}

/** What the desk's check of the model found: it answered — which model, how fast, and what it heard — or why it did not. */
export type MindCheck =
  | { readonly ok: true; readonly model: string; readonly ms: number; readonly heard: string | null }
  | { readonly ok: false; readonly model: string | null; readonly code: string; readonly detail: string };

/** The line the check asks the model to recognise, in the words a buyer types — and the two it may name. */
const CHECK = {
  question: 'bhai maine paise bhej diye, ab kya karu',
  lines: [{ id: 'paid', say: 'I’ve paid — what now?' }, { id: 'time', say: 'I can’t pay in time' }],
} as const;

/**
 * "Check the model" (ADR 0041): one real call from this deployment, with a made-up line and nobody's data, so whoever
 * switched answers to a model can see in a second whether it answers — and, when it does not, the API's own reason
 * (a refused key, no credit, an unknown model) instead of every question quietly going to a person.
 */
export async function checkRobotMindAction(): Promise<CommandResult<MindCheck>> {
  try {
    const ctx = await operatorContext();
    if (!can(ctx, 'robot:configure')) return { ok: false, code: 'FORBIDDEN', message: 'Your role does not allow this action.' };
    await hitRateLimit(ctx.db, { bucket: 'robot_mind_check', subject: ctx.actor.userId, limit: 6, windowSeconds: 300 });
    const mind = robotMind();
    if (!mind) return { ok: true, result: { ok: false, model: null, code: 'NOT_CONFIGURED', detail: 'ANTHROPIC_API_KEY is not set on this deployment.' } };
    const started = Date.now();
    try {
      // The very request a person's question makes — his persona, his handbook — so a check that passes is a
      // conversation that will.
      const out = await mind.answer({
        persona: PERSONA,
        handbook: HANDBOOK,
        facts: 'This is a check of the connection by INRP2P’s own desk, not a person’s question.',
        question: CHECK.question,
        lines: CHECK.lines,
      });
      return { ok: true, result: { ok: true, model: mind.model, ms: Date.now() - started, heard: CHECK.lines.find((l) => l.id === out.pick)?.say ?? null } };
    } catch (e) {
      return { ok: true, result: { ok: false, model: mind.model, ...mindFailure(e) } };
    }
  } catch (e) {
    return failure(e);
  }
}

/**
 * "Set up the bot" (ADR 0041, ADR 0042) — the owner, with step-up and a reason: the bot's updates — messages and presses
 * of its buttons — are registered at this deployment's own public host, with the secret it already holds, and the bot is
 * presented as `BOT_PROFILE` says: its name, the words before Start, its profile line and its menu. The address is never
 * a person's to type: it is the one the deployment serves, so the worst a press can do is set again what is already
 * there. Audited, with what Telegram had before.
 */
export async function pointTelegramWebhookAction(input: { reason: string }, key: string): Promise<CommandResult<{ url: string; refused: string | null }>> {
  const out = await runCommand(
    (ctx) =>
      operatorCommand(ctx.actor, 'robot:configure', async (tx, p: { reason: string }) => {
        const reason = typeof p.reason === 'string' ? p.reason.trim() : '';
        const admin = telegramWebhookAdminFromEnv();
        if (!admin) throw new Error('this deployment has no Telegram bot token or webhook secret');
        const url = telegramWebhookUrl();
        const before = await admin.info().catch(() => null);
        await admin.point(url);
        await appendAudit(tx, { action: 'telegram.webhook_pointed', entityType: 'telegram_webhook', entityId: null, before: { url: before?.url ?? null, last_error: before?.lastError ?? null, presses: before?.pressesReach ?? null }, after: { url, reason: reason.slice(0, 300) } });
        // The webhook first: a bot Telegram can reach answers even if part of its profile is refused for now (a name
        // changes only a few times a day). What was refused is kept and shown; a second press sets it.
        let refused: string | null = null;
        try {
          await admin.applyProfile(BOT_PROFILE);
        } catch (e) {
          refused = (e instanceof Error ? e.message : String(e)).slice(0, 300);
        }
        await appendAudit(tx, { action: 'telegram.bot_set_up', entityType: 'telegram_webhook', entityId: null, after: { name: BOT_PROFILE.name, commands: BOT_PROFILE.commands.map((c) => c.command), refused } });
        return { url, refused };
      }),
    input,
    { name: 'telegram_webhook.point', idempotencyKey: key, financial: false },
  );
  if (out.ok) revalidatePath('/robot-desk');
  return out;
}

