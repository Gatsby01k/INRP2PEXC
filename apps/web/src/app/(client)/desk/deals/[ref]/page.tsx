import { notFound, redirect } from 'next/navigation';
import { isDomainError } from '@inrp2p/kernel';
import { type DeskDeal, type TraderOrderDetail, deskDeal, deskWorkspace, traderOrderDetail } from '@inrp2p/traders';
import { memberPage } from '../../../../../server/client.ts';
import { protectorForWeb } from '../../../../../server/quotes.ts';
import { traderOrderAssistant } from '../../../_assistant/traders.ts';
import { DealPage } from '../../../_deal/DealPage.tsx';
import { peerFacts } from '../../../_deal/facts.ts';
import { DeskTerms } from '../../_ui/DeskTerms.tsx';

export const dynamic = 'force-dynamic';

/**
 * One deal of the desk, under the same window as every deal (DECISIONS D-47): the slip with the desk's next step — the
 * escrow, the rupees, the confirmation — and beside it what was agreed with this client, in the desk's own figures.
 * Another desk's deal is "not found".
 */
export default async function DeskDealPage({ params }: { params: Promise<{ ref: string }> }) {
  const ref = decodeURIComponent((await params).ref);
  const ctx = await memberPage();
  const ws = await deskWorkspace(ctx.db, ctx.actor.userId);
  if (!ws.desk) redirect('/desk');
  let deal: DeskDeal;
  let detail: TraderOrderDetail;
  try {
    [deal, detail] = await Promise.all([deskDeal(ctx.db, ctx.actor.userId, ref), traderOrderDetail(ctx.db, ctx.actor.userId, ref, protectorForWeb())]);
  } catch (e) {
    if (isDomainError(e) && e.code === 'NOT_FOUND') notFound();
    throw e;
  }
  const facts = peerFacts(detail, '/desk/deals');
  // A desk's deal is opened by its client taking the price, so there is always one; what never opened is the trader's own page.
  if (!facts) redirect(`/traders/orders/${encodeURIComponent(ref)}`);
  return <DealPage facts={facts} title={deal.clientName} status={traderOrderAssistant(detail)} canAct={ctx.member.canAcceptQuotes} left={<DeskTerms deal={deal} />} />;
}
