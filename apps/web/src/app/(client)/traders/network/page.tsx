import { redirect } from 'next/navigation';
import { traderHome, traderNetworkHome } from '@inrp2p/traders';
import { memberPage } from '../../../../server/client.ts';
import { PageHead } from '../../_workspace/PageHead.tsx';
import { NetworkScreen } from './NetworkScreen.tsx';
import { BoltIcon } from '../../_workspace/icons.tsx';

export const dynamic = 'force-dynamic';

/** The network deposit: the TRX that pays TRON for the USDT sent on this trader's orders, and how it was spent. */
export default async function NetworkDepositPage() {
  const ctx = await memberPage();
  const network = await traderNetworkHome(ctx.db, ctx.actor.userId);
  if (!network) redirect('/traders');
  const home = await traderHome(ctx.db, ctx.actor.userId);
  return (
    <>
      <PageHead
        icon={<BoltIcon />}
        back={{ href: '/traders', label: 'Traders' }}
        title="Network deposit"
        lede={network.mode === 'GASFREE'
          ? 'No TRX needed: each deal now pays its own network in USDT, through GasFree, out of the deal itself. TRX left here from before stays yours to take back.'
          : 'TRX that pays TRON for the USDT sent on your orders. Kept apart from your Security Reserve; what client prices cover comes back to you in INR.'}
      />
      <NetworkScreen network={network} canAct={home.canAct} />
    </>
  );
}
