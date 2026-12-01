'use server';

import { revalidatePath } from 'next/cache';
import type { RobotAnswers, RobotOutreach } from '@inrp2p/db';
import { HANDBOOK, PERSONA, answerRobotCase, closeRobotCase, markBhaiPayoutPaid, setBhaiPolicy, setRobotPolicy } from '@inrp2p/robot';
import { telegramWebhookAdminFromEnv } from '@inrp2p/adapters';
import { appendAudit } from '@inrp2p/audit';
import { hitRateLimit } from '@inrp2p/commands';
import { operatorCommand } from '@inrp2p/identity';
import { type CommandResult, failure, runCommand } from '../command.ts';
import { can, operatorContext } from '../operator.ts';
import { mindFailure, robotMind } from '../robot.ts';
import { telegramWebhookUrl } from '../telegram-webhook.ts';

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

/** ADR 0039: a withdrawal of referral rewards sent to the person's wallet — its TRON transaction recorded (owner or finance, step-up). */
export async function markBhaiPayoutPaidAction(input: { payoutId: string; txHash: string }, key: string): Promise<CommandResult<{ id: string }>> {
  const out = await runCommand((ctx) => markBhaiPayoutPaid(ctx.actor), input, { name: 'bhai.paid', idempotencyKey: key, financial: false });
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
 * "Point Telegram here" (ADR 0041) — the owner, with step-up and a reason: the bot's updates are registered at this
 * deployment's own public host, with the secret it already holds. The address is never a person's to type: it is the
 * one the deployment serves, so the worst a press can do is register again what is already there. Audited.
 */
export async function pointTelegramWebhookAction(input: { reason: string }, key: string): Promise<CommandResult<{ url: string }>> {
  const out = await runCommand(
    (ctx) =>
      operatorCommand(ctx.actor, 'robot:configure', async (tx, p: { reason: string }) => {
        const reason = typeof p.reason === 'string' ? p.reason.trim() : '';
        const admin = telegramWebhookAdminFromEnv();
        if (!admin) throw new Error('this deployment has no Telegram bot token or webhook secret');
        const url = telegramWebhookUrl();
        const before = await admin.info().catch(() => null);
        await admin.point(url);
        await appendAudit(tx, { action: 'telegram.webhook_pointed', entityType: 'telegram_webhook', entityId: null, before: { url: before?.url ?? null, last_error: before?.lastError ?? null }, after: { url, reason: reason.slice(0, 300) } });
        return { url };
      }),
    input,
    { name: 'telegram_webhook.point', idempotencyKey: key, financial: false },
  );
  if (out.ok) revalidatePath('/robot-desk');
  return out;
}

