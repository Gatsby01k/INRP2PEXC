import { Money, Rate } from '@inrp2p/kernel';
import type { ClientDestinations, ExchangeView, HistoryRow, PortalTrade } from '@inrp2p/portal';
import { formatInr, formatIstDateTime, formatIstTime, formatRate, formatUsdtHeadline } from '@inrp2p/ui/format';
import { type RobotMood, strongestMood } from '../../(public)/_landing/robot/cues.ts';

/**
 * What the workspace's robot reports on each page, derived from what the server returned for it and nothing else.
 *
 * The robot is an execution assistant, not a conversation (PRODUCT: "not an AI assistant"): it says what state the
 * client's business with the desk is in, and what — if anything — is theirs to do next. So every function here is
 * pure over the page's own projection. A mood can only be one the backend is in, and every sentence is a fact of
 * record or a step the product actually takes. No rate, estimate or promise appears that the desk has not made.
 */
export interface AssistantState {
  /** The robot's held state (`cues.ts` `RobotMood`). */
  readonly mood: RobotMood;
  /** The chip beside the robot: a word or two. */
  readonly label: string;
  readonly title: string;
  readonly body: string;
}

const usdt = (amount: string) => formatUsdtHeadline(Money.parse(amount, 'USDT'));
const inr = (amount: string) => formatInr(Money.parse(amount, 'INR'));
const rate = (value: string) => formatRate(Rate.parse(value, 'CLIENT'));

/** Whether a quote the server still calls SENT has in fact run out — the expiry job may not have caught up yet. */
export function quoteLive(quote: { status: string; expiresAt: string | null }, now: number): boolean {
  return quote.status === 'SENT' && quote.expiresAt !== null && Date.parse(quote.expiresAt) > now;
}

/** The request's own amount, in the currency its fixed side is in. */
function requestAmount(request: { amount: string; currency: 'USDT' | 'INR' }): string {
  return request.currency === 'USDT' ? usdt(request.amount) : inr(request.amount);
}

export function exchangeAssistant(view: ExchangeView, opts: { canAccept: boolean; now: number }): AssistantState {
  const { request, quote } = view;
  const withDesk = request !== null && (request.status === 'OPEN' || request.status === 'QUOTED');
  if (withDesk && quote && quoteLive(quote, opts.now)) {
    const until = formatIstTime(new Date(quote.expiresAt!));
    return {
      mood: 'focused',
      label: 'Quote ready',
      title: `Firm quote ${quote.ref}`,
      body: opts.canAccept
        ? `${rate(quote.clientRate)} per USDT, held until ${until}. Accepting opens the trade at this rate.`
        : `Held until ${until}. Someone with acceptance rights on your account has to accept it.`,
    };
  }
  if (withDesk && quote) {
    return {
      mood: 'alert',
      label: 'Quote expired',
      title: `${quote.ref} is no longer held`,
      body: `Its price ran out before it was accepted. Request ${request.ref} goes back to the desk, which may send a new quote.`,
    };
  }
  // ADR 0033: the book leads the wait when it has something — the other client's yes, this client's own, a pause, a price.
  const peer = withDesk && request.waitingUntil ? request.peer : null;
  const meeting = peer?.meeting?.status === 'WAITING_MAKER' ? peer.meeting : null;
  if (meeting?.role === 'MAKER') {
    return { mood: 'focused', label: 'Your move', title: 'Another client took your price', body: `Start the deal by ${formatIstTime(new Date(meeting.yesUntil))}.` };
  }
  if (meeting) {
    return { mood: 'waiting', label: 'Asked to start', title: 'The other client starts next', body: `Your price is held until ${formatIstTime(new Date(meeting.yesUntil))}.` };
  }
  if (peer?.paused) {
    return { mood: 'alert', label: 'Paused', title: 'You missed another client', body: 'Say you are still looking to be a price for others again.' };
  }
  if (peer?.offer?.kind === 'READY') {
    return { mood: 'focused', label: 'Ready now', title: `Another client at ${rate(peer.offer.rate)}`, body: 'Say yes, and they start the deal.' };
  }
  if (withDesk && request.waitingUntil && request.waiting?.on === 'MARKET') {
    return {
      mood: 'waiting',
      label: 'Prices paused',
      title: 'Prices are paused for a moment',
      body: 'The market rate is updating. Your request stays on and is priced the moment it is back — you can close this page.',
    };
  }
  if (withDesk && request.waitingUntil) {
    return {
      mood: 'waiting',
      label: 'Finding a trader',
      title: `Finding a trader for ${requestAmount(request)}`,
      body: `We keep looking until ${formatIstDateTime(new Date(request.waitingUntil))}. When a trader prices it, the price is held for you for 10 minutes and we message you — you can close this page.`,
    };
  }
  if (withDesk) {
    return {
      mood: 'waiting',
      label: 'Desk pricing',
      title: `The desk is pricing ${request.ref}`,
      body: 'The firm quote appears here, and in Notifications, as soon as it is sent. Nothing is committed until you accept it.',
    };
  }
  const { banks, wallets } = view.destinations;
  if (banks.length === 0 && wallets.filter((w) => w.purpose !== 'SOURCE').length === 0) {
    return {
      mood: 'alert',
      label: 'Setup needed',
      title: 'Nowhere to pay you yet',
      body: 'A request needs somewhere to pay you: a bank account for INR, or a wallet for USDT. Add one here or under Bank and wallet.',
    };
  }
  if (request?.status === 'DECLINED' && request.noPrice) {
    return {
      mood: 'alert',
      label: 'No trader found',
      title: `No trader took ${requestAmount(request)}`,
      body: request.statusReason ?? 'Nothing was committed. Ask again whenever you like.',
    };
  }
  if (request?.status === 'DECLINED') {
    return {
      mood: 'alert',
      label: 'Declined',
      title: `The desk declined ${request.ref}`,
      body: `${request.statusReason ? `“${request.statusReason}”` : 'No reason was given.'} You can send a new request.`,
    };
  }
  return {
    mood: 'ready',
    label: 'Ready',
    title: 'Ready for your request',
    body: 'Choose a direction and an amount. The desk prices it and sends you a firm quote to accept or decline.',
  };
}

/** Lifecycle states in which the client's own leg has not yet been confirmed. */
const AWAITING_CLIENT = new Set(['AWAITING_FIRST_LEG', 'FIRST_LEG_DETECTED']);
const OPEN = new Set(['AWAITING_FIRST_LEG', 'FIRST_LEG_DETECTED', 'FIRST_LEG_CONFIRMED', 'SETTLING', 'PARTIALLY_SETTLED']);

export const isOpenTrade = (status: string): boolean => OPEN.has(status);

export function tradeAssistant(view: PortalTrade): AssistantState {
  const { trade, settlement } = view;
  const sell = trade.direction === 'SELL_USDT';
  if (trade.status === 'CANCELLED') {
    return {
      mood: 'alert',
      label: 'Cancelled',
      title: `${trade.ref} was cancelled`,
      body: 'Nothing further moves on this trade. The reason is in your notifications.',
    };
  }
  // A P2P dispute holds the trade too, and says what it is waiting for (ADR 0020 §2.15).
  if (view.p2p?.dispute?.status === 'OPEN') return p2pAssistant(view)!;
  if (view.onHold) {
    return {
      mood: 'alert',
      label: 'On hold',
      title: 'Paused while the desk checks something',
      body: 'Nothing is lost. The trade moves on as soon as the check is done, and you will see it here.',
    };
  }
  if (trade.status === 'COMPLETED') {
    const paid = sell ? inr(trade.inr.amount) : usdt(trade.base.amount);
    return {
      mood: 'success',
      label: 'Completed',
      title: `${trade.ref} is settled`,
      body: `${paid} paid in full to ${view.destination}. ${view.receipt ? 'The settlement receipt is ready.' : 'The settlement receipt follows shortly.'}`,
    };
  }
  const p2p = p2pAssistant(view);
  if (p2p) return p2p;
  if (AWAITING_CLIENT.has(trade.status)) {
    const left = view.p2p?.toSend ?? null;
    if (sell && view.incoming && left === null) {
      return {
        mood: 'verifying',
        label: 'Verifying',
        title: 'Your USDT is on-chain',
        body: 'Waiting for the transfer to be final on TRON. Nothing more is needed from you.',
      };
    }
    return sell
      ? {
          mood: 'waiting',
          label: 'Awaiting USDT',
          title: view.incoming && left ? `Send the other ${usdt(left)}` : `Send ${usdt(trade.depositInstructions?.amount ?? trade.base.amount)}`,
          body: 'Exactly that amount, to this trade’s own deposit address on TRC20. The transfer is picked up on-chain.',
        }
      : {
          mood: 'waiting',
          label: 'Awaiting INR',
          title: `Waiting for your ${inr(trade.inr.amount)}`,
          body: 'The desk confirms your payment by its bank reference (UTR), then sends your USDT.',
        };
  }
  const confirming = settlement.payments.some((p) => p.status === 'PROCESSING' || p.status === 'SENT' || p.status === 'EVIDENCE_RECORDED');
  if (confirming) {
    return {
      mood: 'verifying',
      label: 'Confirming payout',
      title: sell ? 'A payment is on its way' : 'Your USDT is on its way',
      body: 'It shows here as completed, with its reference, as soon as it lands.',
    };
  }
  const remaining = settlement.remaining.currency === 'INR' ? inr(settlement.remaining.amount) : usdt(settlement.remaining.amount);
  return {
    mood: 'waiting',
    label: 'Paying out',
    title: `${remaining} still to come`,
    body: sell
      ? 'Your USDT is final on-chain. The desk pays the INR in one or more transfers, each shown here with its reference.'
      : 'The desk has your INR, and sends the USDT to your wallet.',
  };
}

/**
 * A P2P deal (ADR 0019): the robot says whose move it is — the seller's escrow, the buyer's payment, the seller's
 * confirmation — and that the USDT is locked meanwhile. A seller's own deposit reads like any other.
 */
function p2pAssistant(view: PortalTrade): AssistantState | null {
  const deal = view.p2p;
  if (!deal) return null;
  const sell = view.trade.direction === 'SELL_USDT';
  const amount = inr(deal.inr);
  const coins = usdt(view.trade.base.amount);
  if (deal.dispute?.status === 'OPEN') {
    return sell
      ? { mood: 'verifying', label: 'With INRP2P', title: 'INRP2P is checking the payment', body: `You said ${amount} has not arrived. Your USDT stays locked in escrow until it decides.` }
      : { mood: 'alert', label: 'With INRP2P', title: 'The seller says your payment has not arrived', body: 'INRP2P is checking it. Add your bank’s details on the trade.' };
  }
  switch (deal.step) {
    case 'ESCROW':
      return sell ? null : { mood: 'waiting', label: 'Escrow', title: `Securing your ${coins}`, body: 'The seller is putting it in INRP2P’s escrow. You pay only once it is locked for you.' };
    case 'PAY':
      return sell
        ? { mood: 'waiting', label: 'Buyer paying', title: `${amount} is on its way to you`, body: 'Your USDT is locked in escrow. You confirm the money once it is in your account.' }
        : { mood: 'waiting', label: 'Your move', title: `Pay ${amount} to the seller`, body: `Your ${coins} is locked in escrow. Pay from your own account, then enter the reference.` };
    case 'CONFIRM':
      return sell
        ? { mood: 'waiting', label: 'Your move', title: `Check your bank for ${amount}`, body: 'The buyer says they paid. Confirm once you see it — that releases the escrow.' }
        : { mood: 'verifying', label: 'Seller checking', title: 'The seller is confirming your payment', body: `Your ${coins} is released the moment they confirm it.` };
    case 'RELEASE':
      return { mood: 'verifying', label: 'Releasing', title: sell ? 'Releasing the escrow' : `Your ${coins} is on its way`, body: sell ? 'You confirmed the INR. Nothing more to do.' : 'Payment confirmed. The USDT is going to your wallet.' };
    case 'REFUND':
      return { mood: 'waiting', label: 'Refund', title: `Your ${coins} is going back to you`, body: 'The buyer did not pay. It returns to the wallet you sent it from — nothing to do.' };
    default:
      return null;
  }
}

/** What a deal that waits on its client waits for: a buyer's rupees, a seller's USDT, or a seller's word that they came. */
const waitsFor = (r: HistoryRow): string => (r.direction === 'BUY_USDT' ? 'your INR' : PAYING.has(r.status) ? 'you to find the INR in your bank' : 'your USDT');

/** `waiting`: the open trades that wait on this client now, by the word of each trade itself (`clientMoves`). */
export function historyAssistant(rows: readonly HistoryRow[], counts: { readonly all: number; readonly open: number; readonly completed: number }, waiting: readonly string[]): AssistantState {
  // Every state the open trades are in is a candidate, and the strongest is reported (`MOOD_PRIORITY`): a trade the
  // desk holds, then a transfer being verified, then a trade waiting for the client, then one the other side has.
  const held = rows.filter((r) => r.onHold && isOpenTrade(r.status));
  const moving = rows.filter((r) => !r.onHold && isOpenTrade(r.status));
  const yours = moving.filter((r) => waiting.includes(r.ref));
  const rest = moving.filter((r) => !waiting.includes(r.ref));
  const seen = rest.filter((r) => r.status === 'FIRST_LEG_DETECTED');
  const theirs = rest.filter((r) => r.status !== 'FIRST_LEG_DETECTED');
  const candidates: AssistantState[] = [];
  if (held.length > 0) {
    candidates.push({
      mood: 'alert',
      label: 'On hold',
      title: held.length === 1 ? `${held[0]!.ref} is paused` : `${held.length} trades are paused`,
      body: 'The desk is checking. Nothing is lost.',
    });
  }
  if (seen.length > 0) {
    candidates.push({
      mood: 'verifying',
      label: 'Verifying',
      title: seen.length === 1 ? `USDT for ${seen[0]!.ref} is on-chain` : `${seen.length} transfers are on-chain`,
      body: 'Waiting for them to be final on TRON.',
    });
  }
  if (yours.length > 0) {
    const first = yours.at(-1)!;
    candidates.push({
      mood: 'waiting',
      label: 'Your move',
      title: yours.length === 1 ? `${first.ref} is waiting for ${waitsFor(first)}` : `${yours.length} trades are waiting for you`,
      body: 'Open it: it says exactly what to do, and by when.',
    });
  }
  if (theirs.length > 0) {
    candidates.push({
      mood: 'waiting',
      label: 'In progress',
      title: theirs.length === 1 ? `${theirs[0]!.ref} is with the other side` : `${theirs.length} trades are with the other side`,
      body: 'Nothing for you to do yet. You are told the moment there is.',
    });
  }
  const strongest = strongestMood(candidates);
  if (strongest) return strongest;
  if (counts.all === 0) {
    return { mood: 'ready', label: 'No trades yet', title: 'Nothing here yet', body: 'A trade appears here the moment a quote is accepted.' };
  }
  return {
    mood: 'ready',
    label: 'All settled',
    title: 'Nothing in progress',
    body: `${counts.completed === 1 ? 'One trade' : `${counts.completed} trades`} settled. A receipt is issued for each one.`,
  };
}

/** Lifecycle states in which the client's leg is in and the desk is paying out. */
const PAYING = new Set(['FIRST_LEG_CONFIRMED', 'SETTLING', 'PARTIALLY_SETTLED']);

/** The sounds the workspace makes (`sound.ts`), each for one kind of meaningful event and nothing else. */
export type SoundCue = 'quote' | 'success' | 'alert';

/**
 * Whether a change of state, seen live on the same page, is worth a sound: a firm quote arriving, something
 * settling, something coming to need the client. A page's first state is not an event — it is what the client
 * came to look at — so nothing sounds on arrival, on navigation or on reload; and waiting, verifying and
 * returning to rest never sound at all.
 */
export function soundForTransition(previous: AssistantState | null, next: AssistantState): SoundCue | null {
  if (previous === null || previous.mood === next.mood) return null;
  switch (next.mood) {
    case 'focused':
      return 'quote';
    case 'success':
      return 'success';
    case 'alert':
      return 'alert';
    default:
      return null;
  }
}

export interface Readiness {
  readonly sell: boolean;
  readonly buy: boolean;
}

/** Which directions this client can ask for: each needs an active destination of its own kind (`request.create`). */
export function readiness(destinations: ClientDestinations): Readiness {
  return {
    sell: destinations.banks.some((b) => b.status === 'ACTIVE'),
    buy: destinations.wallets.some((w) => w.status === 'ACTIVE' && w.purpose !== 'SOURCE'),
  };
}

/** "20 Sep 2026, 22:35 IST" for a timestamp of record. */
export const at = (iso: string): string => formatIstDateTime(new Date(iso));
