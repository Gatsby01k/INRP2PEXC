'use server';

import { type SpinResult, playSpin } from '@inrp2p/robot';
import type { CommandResult } from '../command.ts';
import { runWorkspaceCommand } from '../client.ts';

/**
 * Pull Bhai's antenna (ADR 0037): one spin — the deal named, if its spin is ready, else the client's oldest unplayed deal,
 * else today's. The server draws the reels; the page only shows them turning to that result. Nothing here moves money.
 */
export async function playSpinAction(input: { tradeRef?: string }, key: string): Promise<CommandResult<SpinResult>> {
  return runWorkspaceCommand((ctx) => playSpin(ctx.actor), input.tradeRef ? { tradeRef: input.tradeRef } : {}, {
    name: 'spin.play',
    idempotencyKey: key,
    financial: false,
    keepMessages: new Set(['NOT_DUE', 'FORBIDDEN']),
  });
}
