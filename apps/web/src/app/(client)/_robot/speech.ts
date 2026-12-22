import { Money } from '@inrp2p/kernel';
import { formatUsdtHeadline } from '@inrp2p/ui/format';

/**
 * What Bhai says on a stage, in his own voice (ADR 0034 addendum "the robot at the client's side"): on the trader's pages
 * and the ones without a slip. At the window he speaks the window's words instead, in three languages
 * (`content/window/exchange.ts`, `content/window/deal.ts`).
 *
 * Pure over the page's own projection, like `_assistant/model.ts`: every figure is one the server returned, every
 * promise is something the product does by itself. One line of dialogue at a time: the first sentence is what matters
 * — short enough to read at a glance — and a second, quieter one says why. Never about money he does not hold or a
 * decision that is not his (a dispute, a release). He guards the moments the Indian P2P market loses money: a
 * screenshot instead of a bank credit, a payment from someone else's account, a deal moved to WhatsApp, a request to
 * cancel after paying, the last minutes of a step.
 */

export type SpeechTone = 'calm' | 'guard' | 'alert' | 'happy';

export interface Speech {
  /** Changes when what he says changes, so the bubble can arrive again — and only then. */
  readonly key: string;
  readonly tone: SpeechTone;
  /** The line, then at most one quieter one. */
  readonly lines: readonly string[];
  /** One move the line offers ("Same again"), a link within the workspace. */
  readonly action?: { readonly label: string; readonly href: string };
}

const usdt = (amount: string) => formatUsdtHeadline(Money.parse(amount, 'USDT'));
const say = (key: string, tone: SpeechTone, ...lines: string[]): Speech => ({ key, tone, lines });

/** How close to the end of a step Bhai says so, calmly, once. */
const LAST_MINUTES_MS = 5 * 60_000;

// ── A trader's order ───────────────────────────────────────────────────────────────────────────────────────────

/**
 * What Bhai says on a trader's order (the same deal, from the trader's side): the trader sells USDT into the escrow and
 * confirms the buyer's rupees, or pays a seller whose USDT is already locked. The same guard at the same moments.
 */
export function orderSpeech(
  order: {
    readonly ref: string;
    readonly sells: boolean;
    readonly usdt: string;
    /** Selling, with the escrow's address issued: the exact USDT still to send. */
    readonly toSend: string | null;
    readonly addressShown: boolean;
    readonly deal: {
      readonly step: string;
      readonly dueBy: string | null;
      readonly receiptLate: boolean;
      readonly dispute: { readonly status: string } | null;
      readonly payWindow: { readonly final: boolean } | null;
      readonly escrowReturn: { readonly status: string } | null;
    };
  },
  now: number,
): Speech | null {
  const { deal, sells } = order;
  const amount = usdt(order.usdt);
  const mine = (sells && (deal.step === 'ESCROW' || deal.step === 'CONFIRM')) || (!sells && deal.step === 'PAY');
  const lastMinutes = mine && deal.dueBy !== null && Date.parse(deal.dueBy) - now <= LAST_MINUTES_MS && Date.parse(deal.dueBy) > now;
  const line = (key: string, tone: SpeechTone, ...lines: string[]) => say(`${order.ref}:${key}`, tone, ...lines);

  if (deal.dispute?.status === 'OPEN') {
    return sells ? line('dispute', 'calm', 'INRP2P is checking with the banks.', 'Your USDT stays locked meanwhile.') : line('dispute', 'calm', 'INRP2P is checking your payment.', 'The USDT stays locked for you.');
  }
  switch (deal.step) {
    case 'ESCROW':
      if (!sells) return line('escrow-buy', 'guard', 'Don’t pay yet.', 'The seller is locking the USDT first.');
      if (!order.addressShown) return line('escrow-open', 'calm', 'Open this order’s escrow address.', 'The buyer pays only after your USDT is locked.');
      if (lastMinutes) return line('escrow-last', 'calm', 'A few minutes left to send.', `Exactly ${usdt(order.toSend ?? order.usdt)}.`);
      return line('escrow-sell', 'calm', `Watching TRON for your ${usdt(order.toSend ?? order.usdt)}.`, 'No button to press — I see it land.');
    case 'PAY':
      if (sells) {
        return deal.payWindow?.final
          ? line('pay-sell-final', 'calm', 'Their time’s almost up.', 'No payment, and your USDT comes back.')
          : line('pay-sell', 'guard', 'Your USDT is locked while they pay.', 'Release nothing till the rupees land.');
      }
      if (lastMinutes || deal.payWindow?.final) return line('pay-buy-last', 'calm', 'A few minutes left to pay.', 'Paid already? Say so now.');
      return line('pay-buy', 'calm', 'USDT locked. Safe to pay now.', 'From your own account only.');
    case 'CONFIRM':
      if (sells) {
        if (lastMinutes) return line('confirm-last', 'calm', 'A few minutes left.', 'Not in your bank? Tap “It hasn’t arrived”.');
        return line('confirm-sell', 'guard', 'Check your bank app, not a screenshot.', 'Screenshots and SMS can be faked.');
      }
      return deal.receiptLate
        ? line('confirm-buy-late', 'calm', 'Slower than usual.', 'INRP2P is following it up.')
        : line('confirm-buy', 'calm', 'The seller is checking your payment.', `${amount} comes to your wallet when they confirm.`);
    case 'RELEASE':
      return sells ? line('release', 'happy', 'Done on your side.', 'Releasing to the buyer.') : line('release', 'happy', 'Payment confirmed.', `${amount} on its way to your wallet.`);
    case 'DONE':
      return line('done', 'happy', 'All settled. Pleasure doing business.');
    case 'REFUND':
      return line('refund', 'calm', 'The seller’s USDT is going back.', 'Don’t pay now — it would not count.');
    case 'CANCELLED':
      if (!sells) return line('cancelled', 'guard', 'Deal closed. Don’t pay for it.', 'Paid already? Tell me — I get a person.');
      return deal.escrowReturn ? line('cancelled', 'calm', 'Deal closed.', deal.escrowReturn.status === 'SENT' ? 'Your USDT is back in your wallet.' : 'Your USDT is coming back.') : line('cancelled', 'calm', 'Deal closed.', 'Nothing of yours is held.');
    default:
      return null;
  }
}

// ── Guardian moments ───────────────────────────────────────────────────────────────────────────────────────────

/** What in a chat message takes a deal out of the escrow's reach, or undoes it after a payment. */
export type ChatRisk = 'contact' | 'cancel';

/** An Indian mobile number (with or without +91/0 and separators), never part of a longer run of digits. */
const PHONE = /(?<!\d)(?:\+?91[\s-]?|0)?[6-9](?:[\s-]?\d){9}(?!\d)/;
const APPS = /\b(?:whats\s*app|whatsapp|wa\.me|telegram|tele\s*gram|t\.me|signal|insta(?:gram)?|snap(?:chat)?|imo|call\s+me|dm\s+me|message\s+me\s+on)\b/i;
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.]{2,}/;
const HANDLE = /(?:^|\s)@[a-z0-9_]{4,32}\b/i;
const CANCEL = /\b(?:cancel|cancell?ed|cancelling|cancel\s+karo|cancel\s+kar\s+do|cancel\s+kardo|raddh?)\b/i;

/**
 * Whether a chat message moves the deal off the platform (a phone number, an app, an email, a handle) or asks to cancel
 * it. A heuristic, said as a warning beside the message, never a block: the words are the people's, the escrow is ours.
 */
export function chatRisk(text: string): ChatRisk | null {
  if (PHONE.test(text) || APPS.test(text) || EMAIL.test(text) || HANDLE.test(text)) return 'contact';
  if (CANCEL.test(text)) return 'cancel';
  return null;
}

/** Bhai's warning for a risk in the chat — about the other side's message, or the person's own draft. */
export function chatRiskSpeech(risk: ChatRisk, from: 'them' | 'you', other: 'buyer' | 'seller'): Speech {
  if (risk === 'contact') {
    return from === 'you'
      ? say('chat:contact:you', 'guard', 'Keep it in this chat.', 'Off INRP2P there’s no escrow to protect you.')
      : say('chat:contact:them', 'guard', `The ${other} wants to go off INRP2P.`, 'Keep it here — off-platform is where scams start.');
  }
  return from === 'you'
    ? say('chat:cancel:you', 'guard', 'Paid already? Don’t cancel.', 'Tap Support — the escrow stays locked meanwhile.')
    : say('chat:cancel:them', 'guard', `The ${other} wants to cancel.`, 'If money moved, don’t — tap Support.');
}

// ── The screens without a stage ────────────────────────────────────────────────────────────────────────────────

/** Bank & wallets: what the client can do with what it has added, and the one thing to add next. */
export function destinationsSpeech(input: { readonly canSell: boolean; readonly canBuy: boolean; readonly isAdmin: boolean }): Speech {
  const { canSell, canBuy, isAdmin } = input;
  if (canSell && canBuy) return { ...say('dest:both', 'happy', 'All set.', 'Sales pay into your bank, buys land in your wallet.'), action: { label: 'Get a price', href: '/exchange' } };
  if (!isAdmin) {
    return canSell || canBuy
      ? say('dest:one:viewer', 'calm', `You can ${canSell ? 'sell' : 'buy'} now.`, 'An administrator adds the rest.')
      : say('dest:none:viewer', 'calm', 'An administrator of your account adds these.', 'Then ask me for a price.');
  }
  if (canSell) return say('dest:sell', 'calm', 'You can sell now.', 'Add a TRC20 wallet to buy too.');
  if (canBuy) return say('dest:buy', 'calm', 'You can buy now.', 'Add a bank account to sell too.');
  return say('dest:none', 'calm', 'Add a bank to sell, or a TRC20 wallet to buy.', 'Buyers pay straight into your bank.');
}

/** Account: where Bhai reaches the person outside the app. `telegram` is null where Telegram is not offered. */
export function accountSpeech(input: { readonly telegram: boolean | null }): Speech | null {
  if (input.telegram === null) return null;
  return input.telegram
    ? say('account:telegram', 'calm', 'I ping you on Telegram when something needs you.', 'Ask me there any time, too.')
    : say('account:no-telegram', 'calm', 'Connect Telegram.', 'I’ll ping you the moment a price or a payment needs you.');
}

/** Opening an account: what happens the moment it exists. */
export const OPEN_ACCOUNT: Speech = say('open-account', 'happy', 'Name it, and you’re in.', 'I’ll be there for your first price.');
