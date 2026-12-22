import { notFound, redirect } from 'next/navigation';
import { isDomainError } from '@inrp2p/kernel';
import { dayOf } from '@inrp2p/robot/super-over';
import { type TraderOrderDetail, traderOrderDetail, traderOrders } from '@inrp2p/traders';
import { FRAME_WORDS } from '../../../../../content/window/frame.ts';
import { ORDER_WORDS } from '../../../../../content/window/orders.ts';
import { say } from '../../../../../i18n/lang.ts';
import { currentLang } from '../../../../../i18n/server.ts';
import { memberPage } from '../../../../../server/client.ts';
import { protectorForWeb } from '../../../../../server/quotes.ts';
import { traderOrderAssistant } from '../../../_assistant/traders.ts';
import { DealPage } from '../../../_deal/DealPage.tsx';
import { peerFacts } from '../../../_deal/facts.ts';
import { matchOn } from '../../../_play/match.ts';
import { WindowLang } from '../../../../../components/window/words.tsx';
import { PageHead } from '../../../_workspace/PageHead.tsx';
import { OtherOrders } from '../../_ui/OtherOrders.tsx';
import { whyOver } from '../../_ui/closed.ts';
import { usdt } from '../../_ui/format.ts';
import { OrderScreen } from './OrderScreen.tsx';

export const dynamic = 'force-dynamic';

/**
 * One order, as its trader sees it: once its deal is open, the same slip its client has (`_deal/`, DECISIONS D-47).
 * Another trader's reference is "not found", never "forbidden".
 */
export default async function TraderOrderPage({ params }: { params: Promise<{ ref: string }> }) {
  const [{ ref }, ctx, lang] = await Promise.all([params, memberPage(), currentLang()]);
  const open = traderOrders(ctx.db, ctx.actor.userId, 'active', 12);
  let detail: TraderOrderDetail;
  try {
    detail = await traderOrderDetail(ctx.db, ctx.actor.userId, decodeURIComponent(ref), protectorForWeb());
  } catch (e) {
    // The other orders were asked for beside it: whatever they come to, it is this page's answer that counts.
    open.catch(() => {});
    if (isDomainError(e) && e.code === 'NOT_FOUND') notFound();
    throw e;
  }
  const o = detail.order;
  const others = (await open).rows;
  // A client's own side of a meeting is not an order: it is on the client's own slip.
  if (detail.personal) redirect(`/deals/${encodeURIComponent(o.ref)}`);
  const canAct = ctx.member.canAcceptQuotes;
  const words = ORDER_WORDS[lang];
  const beside = others.some((x) => x.ref !== o.ref) ? <OtherOrders orders={others} current={o.ref} words={{ others: words.others, step: words.step }} /> : undefined;
  const facts = peerFacts(detail, '/traders/orders');
  if (facts) return <DealPage facts={facts} status={traderOrderAssistant(detail)} canAct={canAct} left={beside} />;
  return (
    <>
      <PageHead title={say(words.page[o.side === 'BUY_USDT' ? 'buy' : 'sell'], { usdt: usdt(o.usdt).replace(' USDT', '') })} />
      <WindowLang lang={lang} frame={FRAME_WORDS[lang]} inKit={matchOn(dayOf(Date.parse(detail.now))) !== null}>
        <OrderScreen detail={detail} canAct={canAct} words={words} why={whyOver(o, words.over)} left={beside} />
      </WindowLang>
    </>
  );
}
