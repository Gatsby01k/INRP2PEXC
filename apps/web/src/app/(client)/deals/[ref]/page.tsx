import { notFound, redirect } from 'next/navigation';
import { isDomainError } from '@inrp2p/kernel';
import { type TraderOrderDetail, traderOrderDetail } from '@inrp2p/traders';
import { memberPage } from '../../../../server/client.ts';
import { recentDeals } from '../../../../server/live-deal.ts';
import { protectorForWeb } from '../../../../server/quotes.ts';
import { traderOrderAssistant } from '../../_assistant/traders.ts';
import { DealPage } from '../../_deal/DealPage.tsx';
import { peerFacts } from '../../_deal/facts.ts';

export const dynamic = 'force-dynamic';
/**
 * ADR 0033: a client's deal as the other side of a meeting — another client took its price, and it is the route of that
 * one deal through its personal side. The slip is the same one a client's own trade has (DECISIONS D-47). A meeting that
 * has not opened, or never did, is on the client's own slip still, so this leads there. Someone else's reference is
 * "not found", never "forbidden".
 */
export default async function PeerDealPage({ params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  const ctx = await memberPage();
  let detail: TraderOrderDetail;
  try {
    detail = await traderOrderDetail(ctx.db, ctx.actor.userId, decodeURIComponent(ref), protectorForWeb());
  } catch (e) {
    if (isDomainError(e) && e.code === 'NOT_FOUND') notFound();
    throw e;
  }
  if (!detail.personal) notFound();
  const facts = peerFacts(detail);
  if (!facts) redirect('/exchange');
  const recent = await recentDeals(ctx.db, ctx.member.clientId, facts.ref);
  return <DealPage facts={facts} status={traderOrderAssistant(detail)} canAct={ctx.member.canAcceptQuotes} recent={recent} />;
}
