'use server';

import { revalidatePath } from 'next/cache';
import { hitRateLimit } from '@inrp2p/commands';
import type { RobotConsent } from '@inrp2p/db';
import { requestIdForRef } from '@inrp2p/portal';
import { withdrawRequest } from '@inrp2p/quotes';
import { type Act, type Beat, type SayResult, type SceneDeal, askPerson, converse, markRobotSeen, openConversation, openScene, sceneBrief, setRobotConsent, snoozeRobot } from '@inrp2p/robot';
import { callClientSupport } from '@inrp2p/settlement';
import { callOrderSupport } from '@inrp2p/traders';
import { type CommandResult, failure } from '../command.ts';
import { runClientCommand, runWorkspaceCommand, withClient, workspaceContext } from '../client.ts';
import { logMindError, robotDeskEmail, robotFocusOf, robotMind, robotSceneFor } from '../robot.ts';

/**
 * The person's side of Bhai (ADR 0034, ADR 0041): the conversation — what he says first, what he says to a line or to
 * their own words — the few things he does for them, their consent, "not now", and that they saw what he had to say.
 *
 * Each acts as the signed-in person only. What he does is one of the person's own commands, run here exactly as its
 * own button would run it: the command authorizes itself against their membership, and nothing in a beat is trusted —
 * a move names what to do, the server decides whether this person may.
 */

/** What the browser says the person is looking at. Checked here; a reference of someone else's is simply no deal. */
type Focus = { kind: 'trade' | 'order'; ref: string } | null;

const deps = () => ({ mind: robotMind(), deskEmail: robotDeskEmail(), onMindError: logMindError });

/** A person asks a few things a minute at most; a script asking hundreds is refused before anything is read. */
const gate = (db: Parameters<typeof hitRateLimit>[0], userId: string) => hitRateLimit(db, { bucket: 'robot_ask', subject: userId, limit: 30, windowSeconds: 300 });

/**
 * What Bhai says first, looking at where the person is — and the deal he chose to speak of (`subject`), which the
 * conversation then names with every next line so it stays on it. Read-only.
 */
export async function bhaiOpenAction(input: { focus: Focus }): Promise<CommandResult<{ beat: Beat; subject: Focus }>> {
  try {
    const ctx = await workspaceContext();
    const scene = await robotSceneFor(ctx.db, ctx.access, robotFocusOf(input.focus));
    const out = await openScene(ctx.db, { ...scene, channel: 'APP' });
    return { ok: true, result: { beat: out.beat, subject: subjectOf(out.deal) } };
  } catch (e) {
    return failure(e);
  }
}

const subjectOf = (deal: SceneDeal | null): Focus => (deal ? { kind: deal.as === 'TRADER' ? 'order' : 'trade', ref: deal.ref } : null);

/**
 * A line picked, or the person's own words — which may be the very first thing said (a question typed where he stands
 * on a page), so the answer names its `subject` as the opening does.
 */
export async function bhaiSayAction(input: { focus: Focus; pinned?: boolean; reply?: string | null; text?: string | null }): Promise<CommandResult<SayResult & { subject: Focus }>> {
  try {
    const ctx = await workspaceContext();
    const text = typeof input.text === 'string' ? input.text : '';
    const reply = typeof input.reply === 'string' ? input.reply : '';
    if (text.trim().length === 0 && reply.trim().length === 0) return { ok: false, code: 'INVALID_ARGUMENT', message: 'Say something.' };
    if (text.length > 1000) return { ok: false, code: 'INVALID_ARGUMENT', message: 'That is a long one — keep it under 1,000 characters.' };
    await gate(ctx.db, ctx.actor.userId);
    const scene = await robotSceneFor(ctx.db, ctx.access, robotFocusOf(input.focus), { pinned: input.pinned === true });
    const out = await converse(ctx.db, deps(), { ...scene, channel: 'APP', text, reply });
    return { ok: true, result: { ...out, subject: subjectOf(out.deal) } };
  } catch (e) {
    return failure(e, new Set(['INVALID_ARGUMENT']));
  }
}

const CONSENT: ReadonlySet<string> = new Set(['ALL', 'SERVICE', 'NONE']);
const SUPPORT_WORDING: ReadonlySet<string> = new Set(['CHAT_CLOSED', 'RATE_LIMITED', 'INVALID_ARGUMENT', 'NOT_FOUND']);

/**
 * One thing Bhai does for the person. The act comes from a beat the server composed, and is still only a request: its
 * shape is checked, the command behind it is the person's own, and the answer is what is true after it ran.
 */
export async function bhaiActAction(input: { focus: Focus; pinned?: boolean; act: Act; said?: string | null }, key: string): Promise<CommandResult<{ beat: Beat; done: string }>> {
  const act = input.act;
  if (!act || typeof act !== 'object' || typeof act.type !== 'string') return { ok: false, code: 'INVALID_ARGUMENT', message: 'That did not go through. Try again.' };
  const focus = robotFocusOf(input.focus);
  let done: string;
  try {
    const ctx = await workspaceContext();
    await gate(ctx.db, ctx.actor.userId);
    switch (act.type) {
      case 'CALL_PERSON': {
        const deal = robotFocusOf({ kind: act.as === 'TRADER' ? 'order' : 'trade', ref: act.deal });
        if (!deal) return { ok: false, code: 'INVALID_ARGUMENT', message: 'That deal is not here any more.' };
        const note = typeof act.note === 'string' && act.note.trim() ? act.note.trim().slice(0, 300) : null;
        // The deal's chat — which the other side reads — gets the situation in one plain line. What the person told Bhai in
        // their own words, and what he knows of the deal, go to the desk's case alone.
        const brief = await sceneBrief(ctx.db, { ...(await robotSceneFor(ctx.db, ctx.access, deal)), channel: 'APP', said: typeof input.said === 'string' ? input.said : null });
        const out = deal.kind === 'trade'
          ? await runClientCommand((c) => callClientSupport(c.actor, { brief }), { tradeRef: deal.ref, note }, { name: 'deal_chat.call_support', idempotencyKey: key, financial: false, keepMessages: SUPPORT_WORDING })
          : await runWorkspaceCommand((c) => callOrderSupport(c.actor, { brief }), { ref: deal.ref, note }, { name: 'trader_order.call_support', idempotencyKey: key, financial: false, keepMessages: SUPPORT_WORDING });
        if (!out.ok) return out;
        for (const at of deal.kind === 'trade' ? ['/trades'] : ['/traders/orders', '/deals']) revalidatePath(`${at}/${encodeURIComponent(deal.ref)}`);
        done = out.result.called ? 'A person from INRP2P is on the way to this deal’s chat.' : 'A person from INRP2P already has this deal.';
        break;
      }
      case 'ASK_PERSON': {
        const scene = await robotSceneFor(ctx.db, ctx.access, focus, { pinned: input.pinned === true });
        const own = typeof input.said === 'string' && input.said.trim() ? input.said : typeof act.note === 'string' ? act.note : null;
        const out = await askPerson(ctx.db, { ...scene, channel: 'APP', note: own });
        return { ok: true, result: { beat: out.beat, done: out.beat.lines.join(' ') } };
      }
      case 'STOP_LOOKING': {
        const id = await withClient(async (c) => requestIdForRef(c.db, c.access.clientId, String(act.request)));
        if (!id.ok) return id;
        const out = await runClientCommand((c) => withdrawRequest(c.actor), { requestId: id.result }, { name: 'request.withdraw', idempotencyKey: key });
        if (!out.ok) return out;
        revalidatePath('/exchange', 'layout');
        done = 'Stopped. Ask again whenever you like.';
        break;
      }
      case 'CONSENT': {
        if (!CONSENT.has(act.outreach)) return { ok: false, code: 'INVALID_ARGUMENT', message: 'That did not go through. Try again.' };
        const out = await runWorkspaceCommand((c) => setRobotConsent(c.actor), { outreach: act.outreach as RobotConsent }, { name: 'robot.consent', idempotencyKey: key, financial: false });
        if (!out.ok) return out;
        done = act.outreach === 'NONE' ? 'Done. Nothing from me outside the app.' : act.outreach === 'ALL' ? 'Done. I’ll tell you everything worth knowing.' : 'Done. Only about what you started.';
        break;
      }
      case 'SNOOZE': {
        const out = await runWorkspaceCommand((c) => snoozeRobot(c.actor), { playbook: String(act.playbook), days: 7 }, { name: 'robot.snooze', idempotencyKey: key, financial: false });
        if (!out.ok) return out;
        done = 'Left for a week.';
        break;
      }
      default:
        return { ok: false, code: 'INVALID_ARGUMENT', message: 'That did not go through. Try again.' };
    }
    // What is true now, read again: the door shows the person on the way, the request is gone, the step rests.
    const scene = await robotSceneFor(ctx.db, ctx.access, focus, { pinned: input.pinned === true });
    return { ok: true, result: { beat: await openConversation(ctx.db, { ...scene, channel: 'APP' }), done } };
  } catch (e) {
    return failure(e, new Set(['INVALID_ARGUMENT']));
  }
}

export async function markRobotSeenAction(input: { key: string }): Promise<CommandResult<null>> {
  try {
    const ctx = await workspaceContext();
    await markRobotSeen(ctx.db, ctx.actor.userId, input.key);
    return { ok: true, result: null };
  } catch (e) {
    return failure(e);
  }
}
