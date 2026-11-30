'use server';

import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { claimBhai, requestBhaiPayout } from '@inrp2p/robot';
import type { CommandResult } from '../command.ts';
import { runWorkspaceCommand } from '../client.ts';
import { BHAI_COOKIE, readBhaiCookie } from '../surface.ts';

/**
 * Bring a bhai (ADR 0039): the account this person just opened claims the invite link they arrived through. The command
 * decides whether it counts; either way the link is forgotten, so it is asked once.
 */
export async function claimBhaiAction(): Promise<{ readonly joined: boolean }> {
  const jar = await cookies();
  const link = readBhaiCookie(jar.get(BHAI_COOKIE)?.value);
  if (!link) {
    jar.delete(BHAI_COOKIE);
    return { joined: false };
  }
  const out = await runWorkspaceCommand((ctx) => claimBhai(ctx.actor), link, { name: 'bhai.claim', idempotencyKey: `bhai-claim:${link.code}:${link.arrivedAt}`, financial: false });
  // An account not open yet keeps the link for when it is; anything else is settled.
  if (!out.ok || out.result.joined || out.result.why !== 'no account yet') jar.delete(BHAI_COOKIE);
  return { joined: out.ok && out.result.joined };
}

/** Withdraws everything earned and not yet withdrawn, to the account's own wallet. */
export async function requestBhaiPayoutAction(key: string): Promise<CommandResult<{ readonly id: string; readonly amount: string; readonly address: string }>> {
  const out = await runWorkspaceCommand((ctx) => requestBhaiPayout(ctx.actor), {}, {
    name: 'bhai.payout', idempotencyKey: key, financial: false, keepMessages: new Set(['INVALID_ARGUMENT', 'INVALID_TRANSITION']),
  });
  if (out.ok) revalidatePath('/invite');
  return out;
}
