import { redirect } from 'next/navigation';
import { clientDestinations } from '@inrp2p/portal';
import { traderHome, traderProgram } from '@inrp2p/traders';
import { memberPage } from '../../../../server/client.ts';
import { PageHead } from '../../_workspace/PageHead.tsx';
import { SettlementScreen } from './SettlementScreen.tsx';

export const dynamic = 'force-dynamic';

/**
 * Where a trader is paid (TD-24): the account and the wallet its orders settle through, its UPI IDs, and the form that
 * replaces a detail. While an application is under review a new detail replaces the one it named; once approved it waits
 * beside the registered one — through the programme's hold, with every member told — which keeps settling every order
 * until the change takes effect (ADR 0024).
 */
export default async function SettlementPage() {
  const ctx = await memberPage();
  const [home, program, destinations] = await Promise.all([traderHome(ctx.db, ctx.actor.userId), traderProgram(ctx.db), clientDestinations(ctx.db, ctx.member.clientId)]);
  if (!home.canApply || (home.state !== 'UNDER_REVIEW' && home.state !== 'APPROVED' && home.state !== 'PAUSED')) redirect('/traders');
  // The registered details among the client's own, to print them as Bank and wallet does.
  const label = home.application?.bank.label ?? null;
  const address = home.registered?.walletAddress ?? null;
  return (
    <>
      <PageHead back={{ href: '/traders', label: 'Traders' }} title="Settlement details" />
      <SettlementScreen
        working={home.state !== 'UNDER_REVIEW'}
        bank={(label && destinations.banks.find((b) => label.includes(b.last4) && label.includes(b.bankName))) || null}
        wallet={(address && destinations.wallets.find((w) => w.address === address)) || null}
        labels={{ bank: label, wallet: home.application?.wallet.label ?? null }}
        openOrders={home.openOrders}
        holdHours={program.settlementChangeHoldHours}
        upi={{
          upiIds: destinations.upiIds,
          isAdmin: ctx.member.role === 'CLIENT_ADMIN',
          holderName: destinations.banks.find((b) => b.status === 'ACTIVE')?.holderName ?? ctx.member.clientName,
          clientName: ctx.member.clientName,
        }}
      />
    </>
  );
}
