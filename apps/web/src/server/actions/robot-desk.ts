'use server';

import { revalidatePath } from 'next/cache';
import type { RobotAnswers, RobotOutreach } from '@inrp2p/db';
import { addToSpinPot, answerRobotCase, closeRobotCase, markSpinPaid, setRobotPolicy, setSpinPolicy } from '@inrp2p/robot';
import { type CommandResult, runCommand } from '../command.ts';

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

/** ADR 0037: Bhai Pot — on or off, the pot's share of each deal's take and the prizes (the owner, step-up, a reason). */
export async function setSpinPolicyAction(
  input: { expectedPolicyId: string; reason: string; spins?: 'OFF' | 'ON'; potShareBps?: number; prizeSix?: string; prizeRupees?: string },
  key: string,
): Promise<CommandResult<{ id: string }>> {
  const out = await runCommand((ctx) => setSpinPolicy(ctx.actor), input, { name: 'spin_policy.set', idempotencyKey: key, financial: false });
  if (out.ok) revalidatePath('/robot-desk');
  return out;
}

/** ADR 0037: money a person puts into the Bhai Pot (owner or finance, step-up, a reason). */
export async function addToSpinPotAction(input: { amount: string; reason: string }, key: string): Promise<CommandResult<{ id: string }>> {
  const out = await runCommand((ctx) => addToSpinPot(ctx.actor), input, { name: 'spin_pot.add', idempotencyKey: key, financial: false });
  if (out.ok) revalidatePath('/robot-desk');
  return out;
}

/** ADR 0037: a won prize sent to the client's wallet — its TRON transaction recorded (owner or finance, step-up). */
export async function markSpinPaidAction(input: { spinId: string; txHash: string }, key: string): Promise<CommandResult<{ id: string }>> {
  const out = await runCommand((ctx) => markSpinPaid(ctx.actor), input, { name: 'spin.paid', idempotencyKey: key, financial: false });
  if (out.ok) revalidatePath('/robot-desk');
  return out;
}
