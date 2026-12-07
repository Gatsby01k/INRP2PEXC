/**
 * A partner's request, read as the founder will read it (ADR 0052): how much it is worth answering first. Pure — the
 * partner page's ticket runs it in the browser to tag the message it writes out, the desk's Acquisition view names the
 * same tiers, and a test holds the rule still. It scores what the request says, never who sent it.
 *
 * - **A** — an institution-sized counterparty: answer the same day, with a proposal for a first deal.
 * - **B** — a working desk or provider: answer within the week, send to the trader page if they would rather self-serve.
 * - **C** — small, or not what INRP2P does (a person's account behind a payment business): the trader page is the answer.
 */
export type PartnerTier = 'A' | 'B' | 'C';

export interface PartnerRequestFacts {
  readonly kind: 'otc' | 'lp' | 'psp';
  readonly side: 'usdt' | 'inr' | 'both';
  /** USDT a month, as the partner estimates it. */
  readonly monthlyUsdt: number;
  readonly rails: readonly ('imps' | 'neft' | 'rtgs' | 'upi')[];
  readonly account: 'company' | 'person' | null;
}

/** What the bands start at, in USDT a month. Below the first a request scores nothing for its size. */
export const PARTNER_VOLUME_BANDS = [50_000, 250_000, 1_000_000] as const;

export function partnerScore(f: PartnerRequestFacts): number {
  const size = PARTNER_VOLUME_BANDS.filter((from) => f.monthlyUsdt >= from).length;
  const company = f.account === 'company' ? 1 : 0;
  // Bank transfers a business makes: the rails large tickets actually move on.
  const wires = f.rails.includes('rtgs') || f.rails.includes('neft') ? 1 : 0;
  const twoSided = f.side === 'both' ? 1 : 0;
  return size + company + wires + twoSided;
}

export function partnerTier(f: PartnerRequestFacts): PartnerTier {
  // A payment business settles from a company's account or not at all: a person's account behind one is not a partner.
  if (f.kind === 'psp' && f.account !== 'company') return 'C';
  const score = partnerScore(f);
  return score >= 4 ? 'A' : score >= 2 ? 'B' : 'C';
}

/** The tag the request carries, so a message read on a phone sorts itself: `P-OTC-A`. */
export const partnerRef = (f: PartnerRequestFacts): string => `P-${f.kind.toUpperCase()}-${partnerTier(f)}`;

/** A typed amount as a whole number of USDT: digits only, and nothing beyond what a month of any desk could be. */
export function monthlyUsdtOf(typed: string): number {
  const digits = typed.replace(/[^\d]/g, '').slice(0, 10);
  return digits ? Number.parseInt(digits, 10) : 0;
}
