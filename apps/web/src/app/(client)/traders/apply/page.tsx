import { redirect } from 'next/navigation';
import { traderApplicationOptions, traderHome } from '@inrp2p/traders';
import { rememberTraderAcquisition } from '../../../../server/acquisition-app.ts';
import { workspacePage } from '../../../../server/client.ts';
import { ApplyFlow } from './ApplyFlow.tsx';

export const dynamic = 'force-dynamic';

/**
 * The trader application: three short steps, then the review. Open to a person who verified their email
 * through "Open your exchange" (their application creates their client) and to an administrator of an existing client.
 */
export default async function ApplyPage() {
  const ctx = await workspacePage();
  const home = await traderHome(ctx.db, ctx.actor.userId);
  if (home.state !== 'NONE' && home.state !== 'REJECTED') redirect('/traders');
  const options = await traderApplicationOptions(ctx.db, ctx.actor.userId);
  if (!options.canApply) redirect('/traders');
  // The side the visitor chose on `inrp2p.com/traders` is where the application starts; they can change it.
  const segment = home.state === 'NONE' ? ((await rememberTraderAcquisition(ctx.actor.userId))?.segment ?? null) : null;
  const provides = segment === 'usdt' ? 'USDT' : segment === 'inr' ? 'INR' : segment === 'otc' ? 'BOTH' : null;
  return <ApplyFlow options={options} initialProvides={provides} />;
}
