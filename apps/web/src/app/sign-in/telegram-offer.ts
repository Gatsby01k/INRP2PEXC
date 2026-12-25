import 'server-only';
import { cookies } from 'next/headers';
import { LAST_SIGN_IN_COOKIE } from '@inrp2p/identity/session-cookie';
import { telegramLoginConfigured } from '../../server/runtime.ts';
import type { TelegramOffer } from './EntranceSlip.tsx';

/**
 * Telegram at a door of the workspace (ADR 0026), when it is set up. It stands before the email for whoever came in with
 * it last on this device, and at a door whose people live in Telegram (`first`: the trader's, D-52) for whoever has come
 * in no way yet. `error` is what Telegram answered when it sent the person back to this very door (`?error=`), taken only
 * as a word the page may know.
 */
export async function telegramOffer(error: string | string[] | undefined, { first = false }: { first?: boolean } = {}): Promise<TelegramOffer | null> {
  if (!telegramLoginConfigured()) return null;
  const last = (await cookies()).get(LAST_SIGN_IN_COOKIE)?.value;
  const before = last === 'telegram';
  return { before, first: before || (first && last === undefined), ...(typeof error === 'string' && /^[a-z_]{1,64}$/.test(error) ? { error } : {}) };
}
