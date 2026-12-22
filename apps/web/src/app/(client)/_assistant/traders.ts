import { Money } from '@inrp2p/kernel';
import type { OrderSummary, TraderHome, TraderOrderDetail } from '@inrp2p/traders';
import { formatInr, formatUsdtHeadline } from '@inrp2p/ui/format';
import { toSendUsdt } from '../traders/_ui/format.ts';
import { startTermsOf } from '../traders/_ui/levels.ts';
import type { AssistantState } from './model.ts';

/**
 * What the robot reports on the Traders screens — derived from the trader's own projection and nothing else, like
 * the rest of the workspace (`model.ts`). The moods are the ones the robot already has:
 *
 * - `ready` — online and waiting for orders (or offline, standing by);
 * - `focused` — a new order is offered and the trader can take it;
 * - `waiting` — the other side, or INRP2P, has the next move;
 * - `verifying` — a payment is being checked (bank or chain);
 * - `success` — an order completed;
 * - `alert` — the trader has to act, or something stops orders.
 *
 * One short sentence each, and never a promise the backend has not made.
 */
const usdt = (amount: string) => formatUsdtHeadline(Money.parse(amount, 'USDT'));
const inr = (amount: string) => formatInr(Money.parse(amount, 'INR'));
const owed = (o: Pick<OrderSummary, 'side' | 'youOwe'>) => (o.youOwe ? (o.side === 'BUY_USDT' ? inr(o.youOwe) : usdt(o.youOwe)) : null);

/** One started or held order, in the robot's words: whose move it is, and what it is. */
/** A P2P order (ADR 0019): the escrow, the buyer's rupees, the seller's confirmation. */
function p2pOrderState(o: OrderSummary): AssistantState | null {
  const sells = o.side === 'SELL_USDT';
  // INRP2P has the deal: a payment disputed, or the seller's USDT going back (ADR 0020 §2.15).
  if (o.p2pStep === 'REFUND') return { mood: 'waiting', label: 'With INRP2P', title: `${o.ref}: the seller’s USDT is going back`, body: 'The time to pay ran out, or the payment did not arrive. Do not pay now.' };
  if (o.stage === 'REVIEW' && o.p2pStep !== 'CONFIRM') return { mood: 'verifying', label: 'With INRP2P', title: `${o.ref}: paused for a check`, body: 'Nothing is lost. INRP2P writes to you in the deal’s chat.' };
  if (o.stage === 'REVIEW') return { mood: 'verifying', label: 'With INRP2P', title: `${o.ref}: INRP2P is checking the payment`, body: sells ? 'Your USDT stays locked in escrow until it decides.' : 'Add your bank’s details on the order. The USDT stays locked meanwhile.' };
  switch (o.p2pStep) {
    case 'ESCROW':
      if (o.stage === 'CHECKING_YOURS') return { mood: 'verifying', label: 'Verifying', title: `${o.ref}: your USDT is on-chain`, body: 'Waiting for it to be final on TRON. Then the buyer pays you.' };
      return sells
        ? { mood: 'alert', label: 'Your move', title: `Put ${toSendUsdt(o.youOwe ?? o.usdt)} in escrow for ${o.ref}`, body: 'The buyer pays you only once it is locked. If they don’t pay in time, it comes back to you.' }
        : { mood: 'waiting', label: 'Waiting', title: `${o.ref}: the seller’s USDT is coming`, body: 'You pay only once it is locked in escrow for you.' };
    case 'PAY':
      return sells
        ? { mood: 'waiting', label: 'Buyer paying', title: `${o.ref}: the buyer is paying you`, body: `${inr(o.inr)} straight to your bank account. Confirm it once you see it.` }
        : { mood: 'alert', label: 'Your move', title: `Pay ${inr(o.inr)} for ${o.ref}`, body: 'The seller’s USDT is locked in escrow. Their account is on the order.' };
    case 'CONFIRM':
      return sells
        ? { mood: 'alert', label: 'Your move', title: `Did ${inr(o.inr)} arrive for ${o.ref}?`, body: 'The buyer says they paid. Check your bank app, then confirm — that releases the escrow.' }
        : { mood: 'verifying', label: 'Seller checking', title: `${o.ref}: the seller is confirming`, body: 'Your USDT is released the moment they confirm your payment.' };
    case 'RELEASE':
    case 'DONE':
      return { mood: 'verifying', label: 'Releasing', title: `${o.ref}: releasing the escrow`, body: sells ? 'You confirmed the INR. Nothing more to do.' : 'Your USDT is on its way to your wallet.' };
    default:
      return null;
  }
}

function orderState(o: OrderSummary): AssistantState | null {
  if (o.p2pStep && o.status === 'IN_PROGRESS') return p2pOrderState(o);
  switch (o.stage) {
    case 'OFFER':
      return { mood: 'focused', label: 'New order', title: `New order ${o.ref}`, body: 'A new order matches your available capacity.' };
    case 'YOUR_TURN':
      return {
        mood: 'alert',
        label: 'Your move',
        title: `Send ${owed(o) ?? (o.side === 'BUY_USDT' ? 'your INR' : 'your USDT')} for ${o.ref}`,
        body: o.side === 'BUY_USDT' ? 'The other side is funded. INRP2P’s account details are on the order.' : 'The other side is funded. The order’s own address is on the order.',
      };
    case 'REVIEW':
      return { mood: 'alert', label: 'Needs review', title: `${o.ref} needs the desk`, body: 'A transfer reached this order from a wallet that is not yours. The desk is reviewing it.' };
    case 'CHECKING_YOURS':
      return {
        mood: 'verifying',
        label: 'Verifying',
        title: `Checking your ${o.side === 'BUY_USDT' ? 'payment' : 'USDT'}`,
        body: o.side === 'BUY_USDT' ? 'Payment confirmation is still pending.' : 'Your USDT is on-chain and becoming final.',
      };
    case 'CHECKING_INRP2P':
      return { mood: 'verifying', label: 'Verifying', title: `INRP2P’s payment for ${o.ref}`, body: `Your ${o.side === 'BUY_USDT' ? 'USDT' : 'INR'} is being confirmed.` };
    case 'INRP2P_SENDING':
      return { mood: 'waiting', label: 'In progress', title: `Your side of ${o.ref} is confirmed`, body: `INRP2P is sending your ${o.side === 'BUY_USDT' ? 'USDT' : 'INR'}.` };
    case 'AWAITING_FUNDING':
      return { mood: 'waiting', label: 'Waiting', title: `${o.ref} is waiting for the other side`, body: 'You will be told the moment it is your turn to send.' };
    case 'HELD':
      return { mood: 'waiting', label: 'Held', title: `${o.ref} is held for you`, body: 'Your capacity is held while the trade is confirmed.' };
    default:
      return null;
  }
}

/** Which order state speaks first when several are open: an offer (it expires), then the trader's turn, then checks. */
const STAGE_ORDER: Readonly<Record<string, number>> = { OFFER: 0, YOUR_TURN: 1, REVIEW: 2, CHECKING_YOURS: 3, CHECKING_INRP2P: 4, INRP2P_SENDING: 5, AWAITING_FUNDING: 6, HELD: 7 };

export function traderHomeAssistant(home: TraderHome): AssistantState {
  switch (home.state) {
    case 'NONE':
      // ADR 0040: where the programme asks for no reserve to start, the way in is three steps and no deposit.
      if (startTermsOf(home.levels, home.programmeReserve).noReserve) {
        return { mood: 'ready', label: 'Traders', title: 'Three steps to your first order', body: 'Apply, set your prices, go online. No deposit to start — each step is on this screen.' };
      }
      return { mood: 'ready', label: 'Traders', title: 'Four steps to your first order', body: 'Apply, send your Security Reserve, set your prices, go online — each one on this screen.' };
    case 'UNDER_REVIEW': {
      const a = home.application;
      const refused = a ? ([['bank account', a.bank], ['wallet', a.wallet]] as const).find(([, d]) => d.state === 'REJECTED') : undefined;
      if (refused) {
        return { mood: 'alert', label: 'Under review', title: `The desk could not verify your ${refused[0]}`, body: `${refused[1].note ? `${refused[1].note}. ` : ''}Submit new details to continue.` };
      }
      // ADR 0040: nothing to send and nobody to wait for — the programme's rules are reading the application now.
      if (home.review?.waitingOn === 'RULES') {
        return { mood: 'verifying', label: 'Checking', title: 'Checking your details', body: 'A minute. No deposit is needed: you are approved as soon as your bank account and wallet check out.' };
      }
      // ADR 0024: the reserve from the trader's own wallet is the last step — the programme approves the moment it lands.
      if (home.review?.automatic && home.review.waitingOn === 'RESERVE') {
        const left = home.review.reserveToSend && /[1-9]/.test(home.review.reserveToSend) ? toSendUsdt(home.review.reserveToSend) : null;
        return { mood: 'focused', label: 'Last step', title: left ? `Send ${left} to your Security Reserve` : 'Send your Security Reserve', body: 'From your registered wallet. You are approved the moment it lands — it also proves the wallet is yours.' };
      }
      // A person reviews it; the reserve is still the trader's move meanwhile, so it can go online the minute it is approved.
      const toSend = home.review?.reserveToSend && /[1-9]/.test(home.review.reserveToSend) ? toSendUsdt(home.review.reserveToSend) : null;
      if (toSend) {
        return { mood: 'focused', label: 'Under review', title: `Next: send ${toSend} to your Security Reserve`, body: 'From your registered wallet, while INRP2P reviews your application — so you can go online the minute you are approved.' };
      }
      return { mood: 'waiting', label: 'Under review', title: 'Your application is under review', body: 'INRP2P checks your bank account and wallet. You will be told here and in Notifications.' };
    }
    case 'REJECTED':
      return { mood: 'alert', label: 'Not approved', title: 'Your application was not approved', body: home.application?.reviewNote ?? 'You can apply again.' };
    case 'PAUSED':
      return { mood: 'alert', label: 'Paused', title: 'Your trader account is paused', body: `No new orders are assigned. Orders in progress continue.${home.controlNote ? ` Reason: ${home.controlNote}` : ''}` };
    default:
      break;
  }
  const open = [...home.offers, ...home.active].map((o) => ({ o, s: orderState(o) })).filter((x): x is { o: OrderSummary; s: AssistantState } => x.s !== null);
  open.sort((a, b) => (STAGE_ORDER[a.o.stage] ?? 9) - (STAGE_ORDER[b.o.stage] ?? 9));
  const first = open[0];
  if (first && (first.o.stage === 'OFFER' || first.o.stage === 'YOUR_TURN' || first.o.stage === 'REVIEW')) return first.s;

  if (home.issues.includes('RESERVE_SHORT') && home.reserve) {
    return { mood: 'alert', label: 'Reserve', title: 'Top up your Security Reserve', body: `${toSendUsdt(home.reserve.shortfall)} more is needed before new orders can be assigned.` };
  }
  if (home.issues.includes('DESTINATIONS_INACTIVE')) {
    return { mood: 'alert', label: 'Settlement details', title: 'Your registered details changed', body: 'Your registered bank account or wallet is no longer active. Submit new details for the desk to review.' };
  }

  if (home.issues.includes('ASSIGNMENTS_DISABLED')) {
    return { mood: 'alert', label: 'On hold', title: 'New orders are paused by INRP2P', body: home.controlNote ?? 'Orders in progress continue.' };
  }
  if (first) return first.s;
  if (home.recentlyCompleted) {
    const r = home.recentlyCompleted;
    return { mood: 'success', label: 'Completed', title: `${r.ref} completed`, body: 'Order completed. Nothing is held for it any more.' };
  }
  // Approved and not yet started: the next step is the prices, then online.
  if (!home.available && home.blocks.length > 0 && home.blocks.every((b) => b.status !== 'ACTIVE')) {
    return { mood: 'focused', label: 'Approved', title: 'You are approved', body: 'Set your prices — a minute for both sides — and go online.' };
  }
  if (!home.available) return { mood: 'ready', label: 'Offline', title: 'You’re offline', body: 'No new orders are assigned. Switch on when you are ready.' };
  if (!home.blocks.some((b) => b.status === 'ACTIVE')) {
    return { mood: 'ready', label: 'Online', title: 'You’re online', body: 'Make a side active, with a rate and an order size, to receive orders.' };
  }
  return { mood: 'ready', label: 'Online', title: 'You’re online', body: 'New matching orders can be assigned to you.' };
}

const STATUS_WORDS: Readonly<Record<string, string>> = {
  OFFERED: 'New order',
  ACCEPTED: 'Held',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  DECLINED: 'Declined',
  EXPIRED: 'Expired',
  WITHDRAWN: 'Withdrawn',
  RELEASED: 'Released',
  CANCELLED: 'Cancelled',
};

export function traderOrderAssistant(detail: TraderOrderDetail): AssistantState {
  const o = detail.order;
  const live = orderState(o);
  if (live) return live;
  if (o.status === 'COMPLETED') {
    return { mood: 'success', label: 'Completed', title: `${o.ref} completed`, body: 'Order completed. Nothing is held for it any more.' };
  }
  return { mood: 'ready', label: STATUS_WORDS[o.status] ?? 'Closed', title: `${o.ref} is closed`, body: o.closeNote ?? 'Nothing is held for it any more.' };
}

/** `rows` are the trader's open orders (whichever tab is on screen); `counts` cover both tabs. */
export function traderOrdersAssistant(rows: readonly OrderSummary[], counts: { active: number; completed: number }): AssistantState {
  const open = rows.map((o) => ({ o, s: orderState(o) })).filter((x): x is { o: OrderSummary; s: AssistantState } => x.s !== null);
  open.sort((a, b) => (STAGE_ORDER[a.o.stage] ?? 9) - (STAGE_ORDER[b.o.stage] ?? 9));
  if (open[0]) return open[0].s;
  if (counts.active > 0) return { mood: 'waiting', label: 'In progress', title: counts.active === 1 ? 'One order in progress' : `${counts.active} orders in progress`, body: 'Nothing is needed from you right now.' };
  if (counts.completed === 0) return { mood: 'ready', label: 'No orders yet', title: 'Nothing here yet', body: 'An order appears here the moment INRP2P offers you one.' };
  return { mood: 'ready', label: 'All settled', title: 'Nothing in progress', body: `${counts.completed === 1 ? 'One order' : `${counts.completed} orders`} finished.` };
}
