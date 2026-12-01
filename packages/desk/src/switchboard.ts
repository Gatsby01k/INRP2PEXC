import { sql } from 'kysely';
import type { Executor } from '@inrp2p/db';

/**
 * How the exchange is set right now: every switch a person can throw, in one place. Each lives on its own page with
 * its own guarded control, its reason and its audit event — this only reads where they stand, so Today can say it in
 * one line and nobody has to visit five pages to learn whether clients are being priced.
 */
export interface DeskSwitchboard {
  /** ADR 0025: clients get a firm price at once. */
  readonly autoQuote: boolean;
  /** ADR 0025: a request no firm offer prices is put to traders. */
  readonly rfq: boolean;
  /** ADR 0033: two waiting clients meet without a trader. */
  readonly peerMatching: boolean;
  /** ADR 0034: whether the robot writes to people outside the app. */
  readonly outreach: 'OFF' | 'DRY_RUN' | 'ON';
  /** ADR 0039: the invitation programme. */
  readonly bringABhai: boolean;
  /** RUNBOOKS `pause-new-business`. */
  readonly newBusinessPaused: boolean;
  /** ADR 0022: what new deals pay their network with. */
  readonly network: 'BURN' | 'GASFREE';
  /** Whether the signer signs anything new. */
  readonly signer: boolean;
  /** ADR 0024: applications reviewed by rule. */
  readonly autoReview: boolean;
}

/**
 * One statement: the newest row of each policy, read together. A policy nobody has ever set reads as its safe side —
 * off, open, not signing — which is also what the code that enforces it does with no row.
 */
export async function deskSwitchboard(ex: Executor): Promise<DeskSwitchboard> {
  const r = await sql<{
    auto_quote: boolean | null; rfq: boolean | null; peer: boolean | null; outreach: string | null; bhai: string | null;
    new_business: string | null; resource_mode: string | null; signer: boolean | null; auto_review: boolean | null;
  }>`
    select p.auto_quote, p.rfq,
           (select enabled from peer_policy order by set_at desc, id desc limit 1) as peer,
           (select outreach::text from robot_policy order by set_at desc, id desc limit 1) as outreach,
           (select programme::text from bhai_policy order by set_at desc, id desc limit 1) as bhai,
           (select new_business::text from trading_control order by set_at desc, id desc limit 1) as new_business,
           n.resource_mode::text as resource_mode, n.auto_send_enabled as signer,
           (select auto_review from trader_program where id = 1) as auto_review
      from (select 1) one
      left join lateral (select auto_quote, rfq from pricing_policy order by set_at desc, id desc limit 1) p on true
      left join lateral (select resource_mode, auto_send_enabled from network_fee_policy order by set_at desc, id desc limit 1) n on true`.execute(ex);
  const row = r.rows[0]!;
  return {
    autoQuote: row.auto_quote === true,
    rfq: row.rfq === true,
    peerMatching: row.peer === true,
    outreach: row.outreach === 'ON' ? 'ON' : row.outreach === 'DRY_RUN' ? 'DRY_RUN' : 'OFF',
    bringABhai: row.bhai === 'ON',
    newBusinessPaused: row.new_business === 'PAUSED',
    network: row.resource_mode === 'GASFREE' ? 'GASFREE' : 'BURN',
    signer: row.signer === true,
    autoReview: row.auto_review === true,
  };
}
