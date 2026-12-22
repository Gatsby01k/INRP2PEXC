import type { InrRail } from '@inrp2p/kernel';
import type { P2pDisputeReason } from '@inrp2p/settlement';
import type { ActionResult } from '../../../components/useCommand.tsx';
import {
  answerDisputeAction, choosePayMethodAction, claimPaymentAction, confirmReceiptAction, openDisputeAction, postDealMessageAction, reportPayeeNameAction,
} from '../../../server/actions/client.ts';
import {
  answerOrderDisputeAction, chooseOrderMethodAction, confirmOrderPaymentReceivedAction, disputeOrderPaymentAction, orderDeliveryAddressAction,
  postOrderMessageAction, reportOrderPayeeNameAction, submitOrderPaymentAction,
} from '../../../server/actions/traders.ts';
import type { DealFacts, PayFrom } from './facts.ts';

/** What the buyer says when they paid. `named`: a UPI ID was paid, and the app showed the seller's name (ADR 0030). */
export interface Claim {
  readonly rail: InrRail;
  readonly utr: string;
  readonly from: Pick<PayFrom, 'kind' | 'id'> | null;
  readonly named: boolean | null;
}

/**
 * Everything a person can do on a deal's slip. Two kinds of deal answer to different commands on the server — a client's
 * own trade, and the same deal from the side that fills it (ADR 0019, 0033) — and the slip knows neither: it is given these.
 *
 * Each takes the press's own key, so a second tap can never do a thing twice.
 */
export interface DealActs {
  readonly choose: (method: InrRail, key: string) => Promise<ActionResult<unknown>>;
  readonly claim: (claim: Claim, key: string) => Promise<ActionResult<{ paymentRef: string }>>;
  /** The UPI app shows someone else: what it shows. The deal goes on to the seller's bank account. */
  readonly report: (shownName: string, key: string) => Promise<ActionResult<{ method: string }>>;
  readonly confirm: (input: { paymentRef: string; senderName: string }, key: string) => Promise<ActionResult<{ verdict: string; confirmed: boolean }>>;
  readonly dispute: (input: { reason: P2pDisputeReason; note: string | null }, key: string) => Promise<ActionResult<unknown>>;
  readonly answer: (note: string, key: string) => Promise<ActionResult<unknown>>;
  /** A message, a picture, a receipt. The form gets the deal's own name here. */
  readonly post: (form: FormData) => Promise<ActionResult<{ id: string }>>;
  /** Asks for the deal's address where it is only written on demand; null where the slip has it from the start. */
  readonly address: ((key: string) => Promise<ActionResult<unknown>>) | null;
}

export function dealActs({ kind, ref, deal }: Pick<DealFacts, 'kind' | 'ref' | 'deal'>): DealActs {
  if (kind !== 'trade') {
    return {
      choose: (method, key) => chooseOrderMethodAction({ ref, method }, key),
      claim: async ({ rail, utr, from, named }, key) => {
        const out = await submitOrderPaymentAction({ ref, rail, utr, payeeNameConfirmed: named, ...(from?.kind === 'UPI' ? { fromUpiId: from.id } : {}) }, key);
        return out.ok ? { ok: true, result: { paymentRef: out.result.settlementRef } } : out;
      },
      report: (shownName, key) => reportOrderPayeeNameAction({ ref, shownName }, key),
      confirm: ({ senderName }, key) => confirmOrderPaymentReceivedAction({ ref, senderName }, key),
      dispute: ({ reason, note }, key) => disputeOrderPaymentAction({ ref, reason, note }, key),
      answer: (note, key) => answerOrderDisputeAction({ ref, note }, key),
      post: (form) => {
        form.set('ref', ref);
        return postOrderMessageAction(form);
      },
      address: (key) => orderDeliveryAddressAction({ ref }, key),
    };
  }
  return {
    choose: (method, key) => choosePayMethodAction({ tradeRef: ref, method }, key),
    claim: async ({ rail, utr, from, named }, key) => {
      const out = await claimPaymentAction(
        { tradeRef: ref, rail, utr, amount: deal.inr, payeeNameConfirmed: named, ...(from?.kind === 'UPI' ? { fromUpiId: from.id } : { fromBankAccountId: from?.id ?? '' }) },
        key,
      );
      return out.ok ? { ok: true, result: { paymentRef: out.result.legRef } } : out;
    },
    report: (shownName, key) => reportPayeeNameAction({ tradeRef: ref, shownName }, key),
    confirm: ({ paymentRef, senderName }, key) => confirmReceiptAction({ tradeRef: ref, legRef: paymentRef, senderName }, key),
    dispute: ({ reason, note }, key) => openDisputeAction({ tradeRef: ref, reason, note }, key),
    answer: (note, key) => answerDisputeAction({ tradeRef: ref, note }, key),
    post: (form) => {
      form.set('tradeRef', ref);
      return postDealMessageAction(form);
    },
    address: null,
  };
}
