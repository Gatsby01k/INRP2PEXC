import type { OrderSummary } from '@inrp2p/traders';
import type { OrderSteps } from '../../../../content/window/orders.ts';
import { say } from '../../../../i18n/lang.ts';
import { inr, toSendUsdt } from './format.ts';

/** What the trader has to do next on an order, or that it has nothing to do, in the words of the page it stands on. */
export function nextStepText(o: OrderSummary, x: OrderSteps): string {
  const buy = o.side === 'BUY_USDT';
  const side = buy ? 'buy' : 'sell';
  switch (o.stage) {
    case 'OFFER':
      return x.offer;
    case 'HELD':
      return x.held;
    case 'AWAITING_FUNDING':
      // A P2P deal says who is doing what: the buyer paying the trader's rupees, or the seller filling the escrow.
      if (!buy && o.p2pStep === 'PAY') return say(x.paying, { inr: inr(o.inr) });
      if (buy && o.p2pStep === 'ESCROW') return x.locking;
      return x.waiting;
    case 'YOUR_TURN':
      if (!buy && o.p2pStep === 'CONFIRM') return say(x.look, { inr: inr(o.inr) });
      return o.youOwe ? say(x.send, { sum: buy ? inr(o.youOwe) : toSendUsdt(o.youOwe) }) : x.sendOwn[side];
    case 'CHECKING_YOURS':
      return buy && o.p2pStep === 'CONFIRM' ? say(x.confirming, { inr: inr(o.inr) }) : x.checking[side];
    case 'REVIEW':
      return o.p2pStep === 'REFUND' ? x.refund : x.review;
    case 'INRP2P_SENDING':
      return buy && o.p2pStep === 'RELEASE' ? x.releasing : x.sending[side];
    case 'CHECKING_INRP2P':
      return x.last;
    case 'COMPLETED':
      return x.done;
    default:
      return x.closed;
  }
}
