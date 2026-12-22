import { notFound } from 'next/navigation';
import { isDomainError } from '@inrp2p/kernel';
import { type PortalTrade, portalTrade } from '@inrp2p/portal';
import { clientPage } from '../../../../server/client.ts';
import { recentDeals } from '../../../../server/live-deal.ts';
import { protectorForWeb } from '../../../../server/quotes.ts';
import { tradeAssistant } from '../../_assistant/model.ts';
import { DealPage } from '../../_deal/DealPage.tsx';
import { tradeFacts } from '../../_deal/facts.ts';

export const dynamic = 'force-dynamic';
/**
 * One trade, as its client sees it (UX_FLOWS F1 step 6): its slip under Bhai's window (DECISIONS D-47).
 *
 * The trade is found by the reference the client already has, and only within their own client — another
 * client's reference is "not found", never "forbidden", so this page tells nobody what else exists.
 */
export default async function TradePage({ params, searchParams }: { params: Promise<{ tradeRef: string }>; searchParams: Promise<{ opened?: string | string[] }> }) {
  const [{ tradeRef }, { opened }] = await Promise.all([params, searchParams]);
  const ctx = await clientPage();
  const ref = decodeURIComponent(tradeRef);
  const recent = recentDeals(ctx.db, ctx.access.clientId, ref);
  let view: PortalTrade;
  try {
    view = await portalTrade(ctx.db, ctx.access.clientId, ref, { protector: protectorForWeb() });
  } catch (e) {
    // The passbook was asked for beside it: whatever it comes to, it is this page's answer that counts.
    recent.catch(() => {});
    if (isDomainError(e) && e.code === 'NOT_FOUND') notFound();
    throw e;
  }

  return <DealPage facts={tradeFacts(view)} status={tradeAssistant(view)} canAct={ctx.access.canAcceptQuotes} recent={await recent} opened={opened === '1'} />;
}
