import { redirect } from 'next/navigation';
import { bhaiState } from '@inrp2p/robot';
import { workspacePage } from '../../../server/client.ts';
import { publicOrigin } from '../../../server/site.ts';
import { PageHead } from '../_workspace/PageHead.tsx';
import { InviteScreen } from './InviteScreen.tsx';

export const dynamic = 'force-dynamic';

/**
 * Bring a bhai (ADR 0039): this person's own invite link, ready to send on WhatsApp or Telegram; the people who opened an
 * account through it and what each one's deals earned; and what can be withdrawn to their wallet.
 */
export default async function InvitePage() {
  const ctx = await workspacePage();
  if (ctx.access.kind !== 'MEMBER') redirect('/open-account');
  const [state, origin] = await Promise.all([bhaiState(ctx.db, ctx.actor.userId), publicOrigin()]);
  if (!state) redirect('/open-account');
  const pct = state.shareBps % 100 === 0 ? `${state.shareBps / 100}%` : `${(state.shareBps / 100).toFixed(1)}%`;
  return (
    <>
      <PageHead title="Bring a bhai" lede={state.enabled ? `Your friends trade on INRP2P; ${pct} of our fee on their deals is yours, in USDT.` : 'Opens soon.'} />
      <InviteScreen state={state} link={state.code ? `${origin}/b/${state.code}` : null} pct={pct} />
    </>
  );
}
