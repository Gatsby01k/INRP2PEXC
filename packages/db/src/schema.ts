import type { ColumnType, Generated } from 'kysely';

type Timestamp = ColumnType<Date, Date | string | undefined, never>;
type Json = unknown;

export interface CurrencyTable {
  code: string;
  minor_unit_exponent: number;
}

export interface IdempotencyKeyTable {
  scope: string;
  key: string;
  request_hash: string;
  actor_id: string | null;
  status: 'PENDING' | 'COMPLETED';
  response: Json | null;
  created_at: Generated<Date>;
  completed_at: Date | null;
}

export interface AuditEventTable {
  seq: Generated<bigint>;
  id: Generated<string>;
  at: Generated<Date>;
  actor_type: 'USER' | 'SYSTEM' | 'CLIENT_LINK';
  actor_id: string | null;
  surface: 'OPERATOR' | 'CLIENT' | 'PUBLIC' | 'SYSTEM';
  action: string;
  entity_type: string;
  entity_id: string | null;
  before: Json | null;
  after: Json | null;
  correlation_id: string;
  idempotency_key: string | null;
  session_id: string | null;
  ip_hash: string | null;
}

export interface AuditSealTable {
  id: Generated<bigint>;
  from_seq: bigint;
  to_seq: bigint;
  event_count: bigint;
  prev_seal_hash: string | null;
  seal_hash: string;
  sealed_at: Generated<Date>;
}

/** One contiguous range of audit seals written to write-once storage (migration 0034, TD-17). */
export interface AuditSealExportTable {
  id: Generated<string>;
  first_seal_id: bigint;
  last_seal_id: bigint;
  from_seq: bigint;
  to_seq: bigint;
  seal_count: number;
  last_seal_hash: string;
  bucket: string;
  object_key: string;
  version_id: string | null;
  sha256: string;
  retain_until: Date;
  exported_at: Generated<Date>;
}

/** Each comparison of the seal archive with the database (migration 0034). */
export interface AuditArchiveVerificationTable {
  id: Generated<string>;
  ran_at: Generated<Date>;
  ok: boolean;
  archived_seals: number;
  findings: Generated<unknown>;
  superseded: Generated<unknown>;
}

/** Each restore drill and what it proved (migration 0034, TD-16). */
export interface BackupVerificationTable {
  id: Generated<string>;
  kind: 'DUMP_RESTORE' | 'POINT_IN_TIME';
  ran_at: Generated<Date>;
  ok: boolean;
  recovered_to: Date | null;
  restore_seconds: number | null;
  environment: string;
  findings: Generated<unknown>;
  recorded_by: string;
}

/** Outgoing payments held after the database changed underneath (migration 0034). */
export interface RestoreFenceTable {
  id: Generated<string>;
  ref: Generated<string>;
  status: Generated<'RAISED' | 'LIFTED'>;
  reason: string;
  raised_by: string;
  raised_at: Generated<Date>;
  identity_before: unknown;
  identity_after: unknown;
  known_until: Date | null;
  lift_id: string | null;
  lifted_by: string | null;
  lifted_at: Date | null;
}

/** A reconciliation recorded by one person and approved, or declined, by another (migration 0034). */
export interface RestoreFenceLiftTable {
  id: Generated<string>;
  fence_id: string;
  status: Generated<'REQUESTED' | 'APPROVED' | 'DECLINED'>;
  reconciliation: string;
  requested_by: string;
  requested_at: Generated<Date>;
  decided_by: string | null;
  decided_at: Date | null;
  decision_note: string | null;
}

export type LedgerAccountType = 'ASSET' | 'LIAB' | 'REVENUE' | 'EXPENSE' | 'SUSPENSE';

export interface LedgerAccountTable {
  id: Generated<string>;
  code: string;
  type: LedgerAccountType;
  currency: string;
  created_at: Generated<Date>;
}

export interface LedgerJournalTable {
  id: Generated<string>;
  posting_key: string;
  event_type: string;
  trade_id: string | null;
  correlation_id: string;
  idempotency_key: string;
  posted_by: string;
  posted_at: Generated<Date>;
  reverses_journal_id: string | null;
  created_txid: Generated<string>;
}

export interface LedgerEntryTable {
  id: Generated<bigint>;
  journal_id: string;
  account_id: string;
  currency: string;
  direction: 'DR' | 'CR';
  amount_minor: bigint;
  trade_id: string | null;
  route_obligation_id: string | null;
}

export interface LedgerAccountBalanceView {
  account_id: string;
  code: string;
  type: LedgerAccountType;
  currency: string;
  dr_minus_cr_minor: bigint;
}

export interface LedgerGlobalImbalanceView {
  currency: string;
  dr_minus_cr_minor: bigint;
}

export interface OutboxEventTable {
  id: Generated<string>;
  type: string;
  aggregate_type: string | null;
  aggregate_id: string | null;
  payload: Json;
  correlation_id: string;
  created_at: Generated<Date>;
  dispatched_at: Date | null;
  failed_at: Date | null;
  attempts: Generated<number>;
  last_error: string | null;
}

export interface OutboxDeliveryTable {
  event_id: string;
  handler: string;
  delivered_at: Generated<Date>;
}

export interface AuthUserTable {
  id: Generated<string>;
  name: string;
  email: string;
  email_verified: boolean;
  image: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
  two_factor_enabled: boolean | null;
  kind: 'OPERATOR' | 'CLIENT';
  status: Generated<'ACTIVE' | 'DISABLED'>;
}

export interface AuthSessionTable {
  id: Generated<string>;
  expires_at: Date;
  token: string;
  created_at: Timestamp;
  updated_at: Timestamp;
  ip_address: string | null;
  user_agent: string | null;
  user_id: string;
  surface: 'OPERATOR' | 'CLIENT';
  /**
   * Migration 0043: how the session was opened. Null on a session opened before it (EMAIL on the client, PASSWORD on the
   * desk). Migration 0064: PASSKEY on the desk — Face ID, Touch ID or another passkey.
   */
  sign_in_method: 'EMAIL' | 'TELEGRAM' | 'PASSWORD' | 'PASSKEY' | null;
}

/** Better Auth's linked identities. INRP2P reads only the Telegram ones (migration 0043); operators' passwords stay Better Auth's. */
export interface AuthAccountTable {
  id: Generated<string>;
  account_id: string;
  provider_id: string;
  user_id: string;
  telegram_username: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface OperatorUserRoleTable {
  user_id: string;
  role_code: string;
  granted_by: string | null;
  granted_at: Generated<Date>;
}

export interface OperatorPermissionGrantTable {
  user_id: string;
  permission_code: string;
  granted_by: string;
  granted_at: Generated<Date>;
}

export interface StepUpVerificationTable {
  id: Generated<string>;
  user_id: string;
  session_id: string;
  method: 'TOTP' | 'EMAIL' | 'TELEGRAM' | 'PASSKEY';
  verified_at: Generated<Date>;
  ip_hash: string | null;
}

/**
 * Migration 0064 (ADR 0044): an operator's passkey — the public half of a key pair their device keeps (Face ID, Touch ID,
 * Windows Hello, a phone or a security key). Only an active operator holds one (IX151); its key is never changed.
 */
export interface AuthPasskeyTable {
  id: Generated<string>;
  user_id: string;
  /** The credential's id as the browser gives it (base64url). */
  credential_id: string;
  /** The public key as a JWK (EC P-256 or RSA). */
  public_key: ColumnType<Record<string, string>, string, never>;
  /** COSE algorithm: -7 (ES256) or -257 (RS256). */
  algorithm: number;
  sign_count: ColumnType<bigint, bigint | number | undefined, bigint | number>;
  transports: Generated<string[]>;
  backed_up: Generated<boolean>;
  name: string;
  created_at: Generated<Date>;
  last_used_at: Date | null;
}

/**
 * Migration 0065 (ADR 0045): what GitHub last said about the repository, as a workflow of it on main sent it with GitHub's
 * signed OIDC token. One row (`id` 1): the newest reading.
 */
export interface GithubPulseTable {
  id: Generated<number>;
  snapshot: ColumnType<unknown, string, string>;
  generated_at: Date;
  received_at: Generated<Date>;
  workflow: string;
  run_id: ColumnType<bigint, bigint | number, bigint | number>;
}

/**
 * Migration 0052: one row for every sign-in, kept after its session ends — who, how, the address Better Auth resolved,
 * where the edge placed that address (country, subdivision, city) and the device's user agent. Never updated.
 */
export interface SignInTable {
  id: Generated<string>;
  user_id: string;
  session_id: string;
  surface: 'CLIENT' | 'OPERATOR';
  method: 'EMAIL' | 'TELEGRAM' | 'PASSWORD' | 'PASSKEY' | null;
  ip: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  user_agent: string | null;
  at: Generated<Date>;
}

/**
 * Migration 0053: where traders come from. A visitor is a random id the acquisition page's own cookie carries, with the
 * first touch it arrived with; its events carry the touch it had at that moment; a link ties it to the sign-in identity
 * the person signed in with on the trader path. Nothing here identifies a person or describes their money.
 */
export type AcquisitionSegment = 'USDT' | 'INR' | 'OTC';
export type AcquisitionEventKind = 'VIEW' | 'SEGMENT' | 'ESTIMATE' | 'CTA' | 'CONTACT' | 'SIGN_IN' | 'FAQ' | 'ENTRY' | 'NAME' | 'LEAD';
/** Where it happened (0069 added the rest of the public site, and the partner page). */
export type AcquisitionEventPage = 'TRADERS' | 'BECOME_A_TRADER' | 'SITE' | 'PARTNERS';
export type AcquisitionClickKind = 'GOOGLE' | 'META' | 'LINKEDIN' | 'MICROSOFT' | 'TIKTOK' | 'X';

export interface AcquisitionVisitorTable {
  id: string;
  source: string | null;
  medium: string | null;
  campaign: string | null;
  content: string | null;
  term: string | null;
  ref: string | null;
  click_kind: AcquisitionClickKind | null;
  click_id: string | null;
  referrer_host: string | null;
  segment: AcquisitionSegment | null;
  country: string | null;
  device: 'MOBILE' | 'TABLET' | 'DESKTOP' | null;
  first_at: Date;
  created_at: Generated<Date>;
}

export interface AcquisitionEventTable {
  id: Generated<string>;
  visitor_id: string;
  kind: AcquisitionEventKind;
  page: AcquisitionEventPage;
  segment: AcquisitionSegment | null;
  placement: string | null;
  source: string | null;
  medium: string | null;
  campaign: string | null;
  content: string | null;
  term: string | null;
  ref: string | null;
  referrer_host: string | null;
  at: Generated<Date>;
}

export interface AcquisitionLinkTable {
  visitor_id: string;
  user_id: string;
  at: Generated<Date>;
}

export interface SessionActivityTable {
  session_id: string;
  last_activity_at: Date;
}


// ---- Phase 2 reference data (migrations 0008–0011) ----

/** TRASHED (migration 0066, ADR 0046): in the desk's trash — off every list, refused like a suspended client, restorable. */
export type ClientStatus = 'ACTIVE' | 'SUSPENDED' | 'TRASHED';
export type DirectionValue = 'SELL_USDT' | 'BUY_USDT';

export interface ClientTable {
  id: Generated<string>;
  ref: Generated<string>;
  legal_name: string;
  display_name: string;
  type: 'COMPANY' | 'INDIVIDUAL';
  status: Generated<ClientStatus>;
  /** Exchange, History and quotes (migration 0023). Off for a client that exists only because it applied to be a trader. */
  exchange_access: Generated<boolean>;
  /** Migration 0065 (ADR 0045): an account made to try the exchange; left out of the Pult's real-business figures. */
  test_account: Generated<boolean>;
  /** Migration 0066 (ADR 0046): set together, and only while the client is TRASHED. */
  trashed_at: Date | null;
  trashed_by: string | null;
  trash_reason: string | null;
  status_before_trash: 'ACTIVE' | 'SUSPENDED' | null;
  typical_direction: DirectionValue | null;
  typical_size_usdt_minor: bigint | null;
  pricing_notes: string | null;
  kyc_status: Generated<'NOT_STARTED' | 'PENDING' | 'VERIFIED' | 'REJECTED' | 'EXPIRED'>;
  screening_status: Generated<'NOT_SCREENED' | 'CLEAR' | 'POTENTIAL_MATCH' | 'CONFIRMED_MATCH'>;
  compliance_notes: string | null;
  created_by: string;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

export interface ClientContactTable {
  id: Generated<string>;
  client_id: string;
  name: string;
  email: string | null;
  phone_enc: string | null;
  phone_last4: string | null;
  whatsapp_enc: string | null;
  whatsapp_last4: string | null;
  telegram_handle: string | null;
  is_primary: Generated<boolean>;
  notes: string | null;
  status: Generated<'ACTIVE' | 'ARCHIVED'>;
  created_by: string;
  created_at: Generated<Date>;
  archived_by: string | null;
  archived_at: Date | null;
}

export type ClientUserRole = 'CLIENT_ADMIN' | 'CLIENT_TRADER';

export interface ClientUserTable {
  id: Generated<string>;
  client_id: string;
  user_id: string;
  role: ClientUserRole;
  can_accept_quotes: Generated<boolean>;
  status: Generated<'ACTIVE' | 'DISABLED'>;
  created_by: string;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export type Rail = 'IMPS' | 'NEFT' | 'RTGS' | 'UPI';

/**
 * A destination's review state (migration 0023). ACTIVE is "verified": the only state anything settles through. A
 * destination the client submitted itself starts PENDING_REVIEW until an operator verifies or rejects it.
 */
export type DestinationStatus = 'PENDING_REVIEW' | 'ACTIVE' | 'REJECTED' | 'ARCHIVED';

export interface BankAccountTable {
  id: Generated<string>;
  client_id: string;
  holder_name: string;
  bank_name: string;
  ifsc: string;
  account_number_enc: string;
  account_last4: string;
  account_hmac: string;
  rail_preferences: Rail[];
  status: Generated<DestinationStatus>;
  verified_at: Date | null;
  created_by: string;
  created_at: Generated<Date>;
  archived_by: string | null;
  archived_at: Date | null;
  archive_reason: string | null;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  review_note: string | null;
}

/**
 * Migration 0050 (ADR 0029): a UPI ID a client or trader registered as a payment destination of its own, apart from any
 * bank account. Paid to, or declared as the payer's, only while ACTIVE. Since 0051 (ADR 0030) it is ACTIVE when added: the
 * payer checks the name its app shows, and a payer's report pauses it (PENDING_REVIEW) for a person to decide.
 */
export interface UpiIdTable {
  id: Generated<string>;
  client_id: string;
  vpa: string;
  holder_name: string;
  label: string | null;
  per_payment_limit_minor: Generated<bigint>;
  daily_limit_minor: bigint | null;
  status: Generated<DestinationStatus>;
  verified_name: string | null;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  review_note: string | null;
  created_by: string;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  archived_by: string | null;
  archived_at: Date | null;
  archive_reason: string | null;
  /** Migration 0051: a deal paid to it was confirmed by its owner, the payer having checked the name — or the desk looked it up. */
  name_confirmed_at: Date | null;
  name_confirmed_trade_id: string | null;
  /** Migration 0051: what a payer's app showed instead of the owner's name, on which deal, and who said so. */
  reported_name: string | null;
  reported_at: Date | null;
  reported_by: string | null;
  reported_trade_id: string | null;
}

export interface CryptoWalletTable {
  id: Generated<string>;
  client_id: string;
  network: 'TRON';
  address: string;
  label: string;
  purpose: 'SOURCE' | 'DESTINATION' | 'BOTH';
  status: Generated<DestinationStatus>;
  created_by: string;
  created_at: Generated<Date>;
  archived_by: string | null;
  archived_at: Date | null;
  archive_reason: string | null;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  review_note: string | null;
}

export type InrAccountStatus = 'ACTIVE' | 'PAUSED' | 'UNAVAILABLE';

export type ReservationStatus = 'ACTIVE' | 'CONSUMED' | 'RELEASED';
export type ReservationReleaseReason = 'TRADE_CANCELLED' | 'LEG_CANCELLED' | 'LEG_FAILED' | 'TRADE_COMPLETED' | 'ROUTE_SETTLEMENT_FAILED' | 'DAY_ROLLOVER' | 'OPERATOR' | 'TRADER_PAYOUT_FAILED';

export type RouteStatus = 'ACTIVE' | 'PAUSED' | 'RETIRED';
export type SettlementModel = 'PER_TRADE' | 'PREFUNDED' | 'NET_SETTLED';
export type ExecutionMode = 'DIRECT_TO_CLIENT' | 'TO_EXCHANGE' | 'P2P';

export interface LiquidityRouteTable {
  id: Generated<string>;
  name: string;
  direction: DirectionValue | 'BOTH';
  asset: Generated<'USDT'>;
  network: Generated<'TRON'>;
  status: Generated<RouteStatus>;
  settlement_model: Generated<SettlementModel>;
  execution_mode: ExecutionMode;
  registered_payout_identity: string | null;
  registered_route_address: string | null;
  available_base_minor: Generated<bigint>;
  notes: string | null;
  /** Set on a trader's own route (migration 0022): its rate is the trader's, never the desk's. */
  trader_id: Generated<string | null>;
  created_by: string;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

export interface RateSnapshotTable {
  id: Generated<string>;
  kind: 'REFERENCE' | 'ROUTE';
  route_id: string | null;
  direction: DirectionValue;
  rate_micro: bigint;
  source: string;
  effective_at: Generated<Date>;
  supersedes_id: string | null;
  created_by: string;
  created_at: Generated<Date>;
}

export interface TreasuryWalletTable {
  id: Generated<string>;
  network: 'TRON';
  address: string;
  label: string;
  role: 'HOT' | 'COLD' | 'DEPOSIT_POOL' | 'TRADER_RESERVE' | 'NETWORK_BUDGET' | 'REVENUE';
  status: Generated<'ACTIVE' | 'PAUSED' | 'RETIRED'>;
  /** `HD_SIGNER`: the exchange's own signer holds its key (the network budget wallet, migration 0037). */
  custody: Generated<'EXTERNAL' | 'HD_SIGNER'>;
  observed_balance_minor: Generated<bigint>;
  observed_at: Date | null;
  created_by: string;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface CustodyProviderConfigTable {
  id: Generated<string>;
  provider: string;
  network: 'TRON';
  deposit_address_capability: 'DERIVED' | 'POOL' | 'UNSUPPORTED';
  consolidation_notes: string | null;
  verified_by: string;
  verified_at: Generated<Date>;
  notes: string | null;
}

export type DepositAddressStatus = 'AVAILABLE' | 'ASSIGNED' | 'COOLDOWN' | 'RETIRED';

export interface DepositAddressTable {
  id: Generated<string>;
  treasury_wallet_id: string;
  network: 'TRON';
  address: string;
  source: 'DERIVED' | 'POOL';
  provider: string;
  custody_reference: string;
  /** ADR 0022: the HD key that owns this address when it is a GasFree account; null for a plain HD address. */
  owner_address: Generated<string | null>;
  /** ADR 0038: the GasFree controller the account was issued on; only an account that names one may be used again. */
  gasfree_controller: Generated<string | null>;
  status: DepositAddressStatus;
  cooldown_until: Date | null;
  created_by: string;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

/** What a deposit address is assigned to: a trade (D-02), a trader's reserve, or a trader's delivery on one obligation. */
export type DepositReleaseReason = 'TRADE_COMPLETED' | 'TRADE_CANCELLED' | 'OBLIGATION_SETTLED' | 'OBLIGATION_CANCELLED' | 'TRADER_CLOSED';

export interface DepositAssignmentTable {
  id: Generated<string>;
  deposit_address_id: string;
  trade_id: string | null;
  trader_id: Generated<string | null>;
  route_obligation_id: Generated<string | null>;
  expected_amount_minor: bigint;
  assigned_at: Generated<Date>;
  released_at: Date | null;
  release_reason: DepositReleaseReason | null;
  created_by: string;
}

// ---- Phase 3 requests, quotes, trades (migrations 0012–0014) ----

export interface RateLimitCounterTable {
  bucket: string;
  window_start: Date;
  hits: number;
}

/** Migration 0056 (ADR 0033): MATCHED — its client was the other side (the maker) of a meeting that started. */
export type RequestStatus = 'OPEN' | 'QUOTED' | 'ACCEPTED' | 'DECLINED' | 'WITHDRAWN' | 'EXPIRED' | 'MATCHED';
export type FixedSideValue = 'BASE' | 'QUOTE';

/** Migration 0047: why automatic pricing could not price a request honestly, and closed it. */
export type NoPriceReasonValue = 'NO_MARKET' | 'NETWORK_UNKNOWN' | 'NO_OFFER' | 'NOT_COMPETITIVE' | 'NO_BID' | 'OUTSIDE_LIMIT';

export interface TradeRequestTable {
  id: Generated<string>;
  ref: Generated<string>;
  client_id: string;
  direction: DirectionValue;
  fixed_side: FixedSideValue;
  requested_base_minor: bigint | null;
  requested_quote_minor: bigint | null;
  target_rate_micro: bigint | null;
  bank_account_id: string | null;
  crypto_wallet_id: string | null;
  source_wallet_id: string | null;
  /** Desks (migration 0040): the desk this request was placed with, by one of its clients; null for the INRP2P desk. */
  desk_id: string | null;
  /** Desks (migration 0040): the deal link this request was made from; null otherwise. */
  desk_deal_link_id: string | null;
  network: Generated<'TRON'>;
  channel: 'CLIENT_APP' | 'OPERATOR' | 'LINK';
  status: Generated<RequestStatus>;
  status_reason: string | null;
  /**
   * Migration 0047 (ADR 0028): why nothing priced it — on a request the system declined unpriced, or (migration 0055, ADR
   * 0032) on one that waited for a trader; never set on a request a person declined.
   */
  no_price_reason: Generated<NoPriceReasonValue | null>;
  /** Migration 0055 (ADR 0032): when nothing priced it and the exchange started looking for a trader. */
  waiting_since: Generated<Date | null>;
  /** Migration 0055: until when the exchange keeps looking; null when it does not — never waited, priced, or closed. */
  waiting_until: Generated<Date | null>;
  /** Migration 0056 (ADR 0033): the wait's length the client chose (1, 24, 72, 168 hours); null — the default day. */
  wait_hours: Generated<number | null>;
  /** Migration 0056: a maker that stayed silent — not a peer offer until its client says it is still looking. */
  peer_paused_at: Generated<Date | null>;
  /** Migration 0056: how many prices held for this wait lapsed unanswered. */
  held_lapses: Generated<number>;
  /** Migration 0056: when the client was last told of another client's price near its own, and which. */
  peer_told_at: Generated<Date | null>;
  peer_told_rate_micro: Generated<bigint | null>;
  /** Migration 0059 (ADR 0033, amended): the request this one continues — what a meeting did not take of it. */
  continues_request_id: Generated<string | null>;
  /** Migration 0070 (ADR 0054): a seat in Bazaar — the decider whose yes it is, and when (the queue's order). */
  bazaar_seat_by: Generated<string | null>;
  bazaar_seat_at: Generated<Date | null>;
  assigned_dealer_id: string | null;
  created_by: string;
  created_at: Generated<Date>;
  last_activity_at: Generated<Date>;
  closed_at: Date | null;
  version: Generated<number>;
}

export type QuoteStatus = 'DRAFT' | 'SENT' | 'ACCEPTED' | 'EXPIRED' | 'REJECTED' | 'CANCELLED';
export type QuoteCancelReason = 'SUPERSEDED' | 'DECLINED_BY_DESK' | 'WITHDRAWN' | 'OPERATOR' | 'DISCARDED';

export interface QuoteTable {
  id: Generated<string>;
  ref: Generated<string>;
  trade_request_id: string;
  client_id: string;
  direction: DirectionValue;
  fixed_side: FixedSideValue;
  base_minor: bigint;
  quote_inr_minor: bigint;
  client_rate_micro: bigint;
  route_rate_micro: bigint;
  route_rate_snapshot_id: string;
  route_id: string;
  route_value_inr_minor: bigint;
  gross_margin_inr_minor: bigint;
  network: 'TRON';
  bank_account_id: string | null;
  crypto_wallet_id: string | null;
  /** P2P (ADR 0019): the trader's USDT and the exchange's USDT margin; null through the exchange. */
  route_base_minor: bigint | null;
  gross_margin_base_minor: bigint | null;
  /** Desks (migration 0040): the platform's fee on a desk's deal — the policy's bps and the USDT they come to; null otherwise. */
  platform_fee_bps: number | null;
  platform_fee_base_minor: bigint | null;
  /** ADR 0022: the USDT of the deal's network allowance its escrow carries (part of the gross USDT margin); null when priced in TRX. */
  network_fee_base_minor: Generated<bigint | null>;
  /** ADR 0028: the network the client pays as a line of its own — the whole allowance on INRP2P's own deal; null otherwise. */
  client_network_base_minor: Generated<bigint | null>;
  valid_for_seconds: number;
  sent_at: Date | null;
  expires_at: Date | null;
  status: Generated<QuoteStatus>;
  cancel_reason: QuoteCancelReason | null;
  is_counter: boolean;
  negative_margin_reason: string | null;
  created_by: string;
  created_at: Generated<Date>;
  sent_by: string | null;
  accepted_by_user_id: string | null;
  /** Migration 0056 (ADR 0033): STANDING — a meeting's taker said yes before its maker started. */
  accepted_via: 'APP' | 'LINK' | 'STANDING' | null;
  acceptance_challenge_id: string | null;
  accepted_at: Date | null;
  rejected_by_user_id: string | null;
  rejected_via: 'APP' | 'LINK' | null;
  rejected_at: Date | null;
  closed_at: Date | null;
}

export interface QuoteLinkTable {
  id: Generated<string>;
  quote_id: string;
  token_hash: string;
  created_by: string;
  created_at: Generated<Date>;
  first_opened_at: Date | null;
  open_count: Generated<number>;
  revoked_at: Date | null;
  revoked_by: string | null;
}

export type ChallengeStatus = 'PENDING' | 'CONSUMED' | 'FAILED' | 'EXPIRED' | 'SUPERSEDED';

export interface AcceptanceChallengeTable {
  id: Generated<string>;
  quote_id: string;
  quote_link_id: string;
  client_user_id: string;
  channel: Generated<'EMAIL'>;
  destination_masked: string;
  code_hash: string;
  code_salt: string;
  expires_at: Date;
  attempts: Generated<number>;
  max_attempts: Generated<number>;
  status: Generated<ChallengeStatus>;
  consumed_for: 'ACCEPT' | 'REJECT' | null;
  sent_at: Generated<Date>;
  consumed_at: Date | null;
  closed_at: Date | null;
  ip_hash: string | null;
}

export interface OtpDeliveryTable {
  id: Generated<string>;
  challenge_id: string;
  code_sealed: string | null;
  created_at: Generated<Date>;
  delivered_at: Date | null;
  provider_message_id: string | null;
  erased_reason: 'DELIVERED' | 'CHALLENGE_CLOSED' | null;
}

export type TradeLifecycleState = 'AWAITING_FIRST_LEG' | 'FIRST_LEG_DETECTED' | 'FIRST_LEG_CONFIRMED' | 'SETTLING' | 'PARTIALLY_SETTLED' | 'COMPLETED' | 'CANCELLED';

export interface TradeTable {
  id: Generated<string>;
  ref: Generated<string>;
  quote_id: string;
  trade_request_id: string;
  client_id: string;
  direction: DirectionValue;
  lifecycle_state: TradeLifecycleState;
  hold: Generated<boolean>;
  opened_at: Generated<Date>;
  completed_at: Date | null;
  cancelled_at: Date | null;
  created_by: string;
  version: Generated<number>;
}

export interface TradeTransitionTable {
  id: Generated<bigint>;
  trade_id: string;
  from_state: string | null;
  to_state: string;
  command: string;
  actor: string;
  correlation_id: string;
  at: Generated<Date>;
}

export interface TradeEconomicsTable {
  trade_id: string;
  direction: DirectionValue;
  fixed_side: FixedSideValue;
  base_minor: bigint;
  quote_inr_minor: bigint;
  client_rate_micro: bigint;
  route_rate_micro: bigint;
  route_value_inr_minor: bigint;
  gross_margin_inr_minor: bigint;
  route_id: string;
  route_rate_snapshot_id: string;
  route_execution_mode: ExecutionMode;
  /** P2P (ADR 0019): the trader's USDT and the exchange's USDT margin; null through the exchange. */
  route_base_minor: bigint | null;
  gross_margin_base_minor: bigint | null;
  /** Desks (migration 0040): the platform's fee on a desk's deal, frozen from its quote; null otherwise. */
  platform_fee_bps: number | null;
  platform_fee_base_minor: bigint | null;
  /** ADR 0022: the network allowance the escrow carries, frozen from its quote. */
  network_fee_base_minor: Generated<bigint | null>;
  /** ADR 0028: the network the client paid as its own line, frozen from its quote. */
  client_network_base_minor: Generated<bigint | null>;
  fees_json: Generated<Json>;
  network: 'TRON';
  bank_account_id: string | null;
  crypto_wallet_id: string | null;
  frozen_at: Generated<Date>;
}

export interface RouteObligationTable {
  id: Generated<string>;
  ref: Generated<string>;
  route_id: string;
  trade_id: string | null;
  direction: DirectionValue;
  exchange_delivers_asset: 'USDT' | 'INR';
  exchange_delivers_minor: bigint;
  route_delivers_asset: 'USDT' | 'INR';
  route_delivers_minor: bigint;
  settlement_model: 'PER_TRADE';
  execution_mode: ExecutionMode;
  status: Generated<'OPEN' | 'PARTIALLY_SETTLED' | 'SETTLED' | 'CANCELLED'>;
  opened_at: Generated<Date>;
  settled_at: Date | null;
  cancelled_at: Date | null;
  created_by: string;
}

export type ExceptionType =
  | 'USDT_WRONG_AMOUNT' | 'USDT_OVERPAYMENT' | 'USDT_UNEXPECTED_SENDER' | 'WRONG_NETWORK' | 'TX_NOT_FINAL'
  | 'ROUTE_DIRECT_PAYOUT_MISMATCH' | 'FUNDS_AFTER_TRADE_CLOSED' | 'UNALLOCATED_DEPOSIT' | 'DEPOSIT_POOL_LOW'
  | 'ROUTE_SETTLEMENT_MISMATCH' | 'ROUTE_OBLIGATION_OVERDUE' | 'DUPLICATE_TX_HASH' | 'DUPLICATE_UTR'
  | 'PARTIAL_INR_PAYOUT' | 'INR_PAYOUT_DELAYED' | 'BANK_TRANSFER_FAILED' | 'CLIENT_BANK_CHANGED'
  | 'ROUTE_CAPACITY_CHANGED' | 'TRADE_CANCELLATION' | 'OPERATOR_MISTAKE' | 'RECONCILIATION_MISMATCH'
  | 'CHAIN_SEND_UNRESOLVED' | 'NETWORK_BUDGET_SHORT' | 'INR_UNEXPECTED_SENDER' | 'P2P_PAYMENT_OVERDUE' | 'P2P_RECEIPT_OVERDUE'
  | 'P2P_DISPUTE' | 'GASFREE_UNAVAILABLE' | 'P2P_SUPPORT';

export type ExceptionSubjectType = 'TRADE' | 'SETTLEMENT_LEG' | 'FIAT_TRANSFER' | 'CRYPTO_TRANSFER' | 'DEPOSIT_ADDRESS' | 'ROUTE_OBLIGATION' | 'ROUTE_SETTLEMENT' | 'INR_ACCOUNT' | 'CLIENT' | 'CHAIN_SEND';
export type ExceptionStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'VOID';

export interface ExceptionCaseTable {
  id: Generated<string>;
  ref: Generated<string>;
  trade_id: string | null;
  type: ExceptionType;
  severity: 'BLOCKING' | 'WARNING';
  status: Generated<ExceptionStatus>;
  subject_type: ExceptionSubjectType;
  subject_id: string;
  detected_by: 'SYSTEM' | 'OPERATOR';
  details: Generated<Json>;
  opened_by: string;
  opened_at: Generated<Date>;
  taken_by: string | null;
  taken_at: Date | null;
  resolution_command: string | null;
  resolution_notes: string | null;
  financial_adjustment_id: string | null;
  resolved_by: string | null;
  resolved_at: Date | null;
}

export type LegSide = 'CLIENT_TO_EXCHANGE' | 'EXCHANGE_TO_CLIENT' | 'REFUND_TO_CLIENT';
export type LegStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
export type LegPayer = 'CLIENT' | 'EXCHANGE_ACCOUNT' | 'ROUTE';
export type AssetCode = 'INR' | 'USDT';

export interface SettlementLegTable {
  id: Generated<string>;
  trade_id: string;
  seq: number;
  ref: Generated<string>;
  side: LegSide;
  asset: AssetCode;
  amount_minor: bigint;
  status: Generated<LegStatus>;
  payer: LegPayer;
  route_id: string | null;
  treasury_wallet_id: string | null;
  destination_bank_account_id: string | null;
  destination_wallet_id: string | null;
  /** A pass-through USDT outflow's sending deposit address (migration 0025, D-16). */
  source_deposit_address_id: Generated<string | null>;
  /** Who marked a payout sent and who confirmed it (migration 0027, C1). NULL for legs sent before it. */
  sent_by: Generated<string | null>;
  confirmed_by: Generated<string | null>;
  /** A refund leg's kind (migration 0028, D2): UNWIND before a cancellation, EXCESS for an overpayment. NULL = UNWIND (legacy). */
  refund_kind: Generated<'UNWIND' | 'EXCESS' | null>;
  notes: string | null;
  created_by: string;
  created_at: Generated<Date>;
  sent_at: Date | null;
  confirmed_at: Date | null;
  failed_at: Date | null;
  cancelled_at: Date | null;
  failure_reason: string | null;
  /** ADR 0022: a USDT refund out of a GasFree account — what its transfer leaves for the network, borne by the client. */
  network_fee_minor: Generated<bigint | null>;
}

/** A changed payout destination of an open trade (migration 0028, D1). Append-only; the latest APPROVED is in force. */
export interface TradeDestinationChangeTable {
  id: Generated<string>;
  ref: Generated<string>;
  trade_id: string;
  exception_case_id: string | null;
  from_bank_account_id: string | null;
  from_wallet_id: string | null;
  to_bank_account_id: string | null;
  to_wallet_id: string | null;
  reason: string;
  evidence: string;
  status: Generated<'REQUESTED' | 'APPROVED' | 'REJECTED' | 'CANCELLED'>;
  requested_by: string;
  requested_at: Generated<Date>;
  decided_by: string | null;
  decided_at: Date | null;
  decision_note: string | null;
}

/** The payout second-person threshold (migration 0027, C1). Append-only; the latest row is in force. */
export interface PayoutApprovalPolicyTable {
  id: Generated<string>;
  enabled: boolean;
  threshold_inr_minor: bigint;
  reason: string;
  set_by: string;
  set_at: Generated<Date>;
}

/** A request to grant OWNER, approved by another OWNER in their own session (migration 0027, C2 / TD-20). */
export interface OperatorRoleRequestTable {
  id: Generated<string>;
  ref: Generated<string>;
  target_user_id: string;
  role_code: 'OWNER';
  reason: string;
  status: Generated<'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'EXPIRED'>;
  requested_by: string;
  requested_session_id: string;
  requested_at: Generated<Date>;
  expires_at: Date;
  decided_by: string | null;
  decided_session_id: string | null;
  decided_at: Date | null;
  decision_note: string | null;
  approved_xact: string | null;
}

/** What the chain says an exchange address holds, when and how sure (migration 0026). Append-only. */
export interface CustodyBalanceObservationTable {
  id: Generated<string>;
  network: 'TRON';
  address: string;
  token_contract: string;
  quality: 'AGREED' | 'SINGLE_SOURCE' | 'DISAGREED' | 'ERROR';
  balance_minor: bigint | null;
  solidified_block: bigint | null;
  trx_sun: bigint | null;
  providers: string;
  independent_sources: number;
  detail: string | null;
  observed_by: string;
  observed_at: Generated<Date>;
}

/** Whose money a trade runs on (migration 0025, DECISIONS.md D-16). */
export type FundingModel = 'COUNTERPARTY_FUNDED' | 'LEGACY_EXCHANGE_FUNDED';

export interface TradeFundingTable {
  trade_id: string;
  model: FundingModel;
  created_at: Generated<Date>;
}

export type FundingSourceKind = 'CLIENT_FUNDS' | 'COUNTERPARTY_FUNDS';
export type FundingUseKind = 'CLIENT_PAYOUT' | 'REFUND' | 'ROUTE_PAYMENT' | 'ESCROW_RETURN' | 'FEE_SWEEP' | 'NETWORK_FEE';
export type FundingAllocationStatus = 'ACTIVE' | 'CONSUMED' | 'RELEASED';

/** A confirmed incoming movement of a trade and where it is (view, migration 0025). */
export interface FundingSourceView {
  kind: FundingSourceKind;
  source_id: string;
  trade_id: string;
  asset: AssetCode;
  amount_minor: bigint;
  /** `INR:{payee}` or `TRON:{address}`. */
  location: string;
  confirmed_at: Date | null;
}

/** Part of one funding source earmarked for one outgoing use of the same trade (migration 0025). */
export interface FundingAllocationTable {
  id: Generated<string>;
  trade_id: string;
  source_kind: FundingSourceKind;
  source_leg_id: string | null;
  source_route_settlement_id: string | null;
  use_kind: FundingUseKind;
  use_leg_id: string | null;
  use_route_settlement_id: string | null;
  /** A route payment the signer will make, earmarked when it is planned (migration 0037). */
  use_chain_send_id: Generated<string | null>;
  asset: AssetCode;
  amount_minor: bigint;
  location: string;
  status: Generated<FundingAllocationStatus>;
  created_by: string;
  created_at: Generated<Date>;
  closed_by: string | null;
  closed_at: Date | null;
  close_reason: string | null;
}

export type FiatRail = 'IMPS' | 'NEFT' | 'RTGS' | 'UPI';
export type MovementStatus = 'RECORDED' | 'CONFIRMED' | 'FAILED';
export type FiatPayerType = 'CLIENT' | 'EXCHANGE_ACCOUNT' | 'ROUTE';
export type FiatPayeeType = 'CLIENT_BANK' | 'EXCHANGE_ACCOUNT' | 'ROUTE' | 'TRADER';

export interface FiatTransferTable {
  id: Generated<string>;
  rail: FiatRail;
  utr: string;
  amount_minor: bigint;
  payer_type: FiatPayerType;
  payer_id: string;
  payee_type: FiatPayeeType;
  payee_id: string;
  destination_masked: string;
  value_date: string | null;
  status: Generated<MovementStatus>;
  recorded_by: string;
  recorded_at: Generated<Date>;
  confirmed_at: Date | null;
  failed_at: Date | null;
  failure_reason: string | null;
  /** ADR 0018: the payer's registered account the rupees are declared to come from (IX118), and who filed it. */
  payer_bank_account_id: string | null;
  /** Migration 0050: the payer's own verified UPI ID the payment was declared from, instead of a bank account (IX145). */
  payer_upi_id: Generated<string | null>;
  filed_by: Generated<FiatFiledBy>;
}

export type FiatFiledBy = 'DESK' | 'CLIENT' | 'TRADER';

export type SenderVerdict = 'MATCH' | 'PARTIAL' | 'MISMATCH' | 'UNKNOWN' | 'ACCEPTED';

/** Who the sender of a credit was seen to be, and the verdict against the declared account (migration 0038). */
export interface FiatSenderCheckTable {
  id: Generated<string>;
  fiat_transfer_id: string;
  via: 'DESK' | 'PAYEE';
  seen_name: string | null;
  seen_account: string | null;
  expected_bank_account_id: string | null;
  verdict: SenderVerdict;
  detail: Generated<Json>;
  reason: string | null;
  checked_by: string;
  checked_at: Generated<Date>;
}

export type CryptoPayerType = 'CLIENT' | 'EXCHANGE_TREASURY' | 'ROUTE' | 'TRADER' | 'UNKNOWN';
export type CryptoPayeeType = 'CLIENT_WALLET' | 'EXCHANGE_TREASURY' | 'ROUTE' | 'TRADER' | 'UNKNOWN';
export type CryptoTransferState = 'DETECTED' | 'CONFIRMED' | 'FAILED' | 'ORPHANED';

export interface CryptoTransferTable {
  id: Generated<string>;
  network: 'TRON';
  tx_hash: string;
  log_index: number;
  token_contract: string;
  from_address: string;
  to_address: string;
  amount_minor: bigint;
  payer_type: CryptoPayerType;
  payer_id: string | null;
  payee_type: CryptoPayeeType;
  payee_id: string | null;
  block_number: bigint | null;
  block_time: Date | null;
  receipt_status: 'SUCCESS' | 'FAILED' | null;
  solidified_block: bigint | null;
  state: Generated<CryptoTransferState>;
  verified_by: string | null;
  source: 'SCANNER' | 'OPERATOR_SUBMITTED' | 'CLIENT_SUBMITTED' | 'CUSTODY_SIGNER';
  detected_at: Generated<Date>;
  confirmed_at: Date | null;
  failed_at: Date | null;
  created_by: string;
}

export type RouteSettlementFlow = 'FROM_ROUTE_TO_EXCHANGE' | 'TO_ROUTE' | 'DIRECT_TO_CLIENT' | 'DIRECT_FROM_CLIENT';

export interface RouteSettlementTable {
  id: Generated<string>;
  ref: Generated<string>;
  route_id: string;
  route_obligation_id: string;
  obligation_side: ObligationSide;
  flow: RouteSettlementFlow;
  asset: AssetCode;
  amount_minor: bigint;
  transfer_kind: TransferKind;
  fiat_transfer_id: string | null;
  crypto_transfer_id: string | null;
  status: Generated<MovementStatus>;
  created_by: string;
  recorded_at: Generated<Date>;
  confirmed_at: Date | null;
  failed_at: Date | null;
  failure_reason: string | null;
  /** Set when the exchange's signer made this payment (migration 0037). */
  chain_send_id: Generated<string | null>;
}

export type TransferKind = 'FIAT' | 'CRYPTO';
export type AllocationDimension = 'CLIENT' | 'ROUTE';

export interface TransferAllocationTable {
  id: Generated<string>;
  transfer_kind: TransferKind;
  fiat_transfer_id: string | null;
  crypto_transfer_id: string | null;
  dimension: AllocationDimension;
  settlement_leg_id: string | null;
  exception_case_id: string | null;
  route_settlement_id: string | null;
  amount_minor: bigint;
  allocated_by: string;
  created_at: Generated<Date>;
  voided_at: Date | null;
  voided_by: string | null;
  void_reason: string | null;
}

export type ObligationSide = 'ROUTE_DELIVERS' | 'EXCHANGE_DELIVERS';

export interface RouteSettlementAllocationTable {
  id: Generated<string>;
  route_settlement_id: string;
  route_obligation_id: string;
  side: ObligationSide;
  amount_minor: bigint;
  allocated_by: string;
  created_at: Generated<Date>;
}

export type AdjustmentType = 'AMOUNT_CORRECTION' | 'RATE_CORRECTION' | 'FEE' | 'WRITE_OFF' | 'REFUND';

export interface FinancialAdjustmentTable {
  id: Generated<string>;
  ref: Generated<string>;
  trade_id: string;
  type: AdjustmentType;
  delta_base_minor: Generated<bigint>;
  delta_quote_inr_minor: Generated<bigint>;
  delta_route_inr_minor: Generated<bigint>;
  delta_margin_inr_minor: Generated<bigint>;
  reason: string;
  evidence_note: string | null;
  exception_case_id: string | null;
  status: Generated<'REQUESTED' | 'POSTED' | 'REJECTED'>;
  requested_by: string;
  requested_at: Generated<Date>;
  approved_by: string | null;
  approved_at: Date | null;
  rejected_by: string | null;
  rejected_at: Date | null;
  reject_reason: string | null;
  ledger_journal_id: string | null;
}

/** Scanner progress per (network, scanner) — Phase 5, migration 0016. */
export interface ChainCursorTable {
  id: Generated<string>;
  network: 'TRON';
  scanner: string;
  last_scanned_block: bigint;
  last_solidified_block: Generated<bigint>;
  last_run_at: Date | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  /** What the last run read and could prove (migration 0024). */
  last_window_from: Generated<bigint | null>;
  last_window_to: Generated<bigint | null>;
  last_complete: Generated<boolean | null>;
  last_incomplete_reason: Generated<string | null>;
  last_served_by: Generated<string | null>;
}

/** Each configured chain provider's last answer (migration 0024). Not financial. */
export interface ChainProviderStatusTable {
  network: 'TRON';
  provider: string;
  independence_group: string;
  last_ok_at: Date | null;
  last_error_at: Date | null;
  last_error: string | null;
  consecutive_failures: Generated<number>;
  last_head: bigint | null;
  last_solidified: bigint | null;
  updated_at: Generated<Date>;
}

export type ChainBackfillStatus = 'RUNNING' | 'COMPLETED' | 'CANCELLED' | 'FAILED';

/** An audited historical read behind the cursor (TD-06, migration 0024). */
export interface ChainBackfillTable {
  id: Generated<string>;
  ref: Generated<string>;
  network: 'TRON';
  from_block: bigint;
  to_block: bigint;
  addresses: string[];
  reason: string;
  status: Generated<ChainBackfillStatus>;
  next_block: bigint;
  runs: Generated<number>;
  detected: Generated<number>;
  already_known: Generated<number>;
  last_error: string | null;
  last_run_at: Date | null;
  requested_by: string;
  requested_at: Generated<Date>;
  closed_by: string | null;
  closed_at: Date | null;
  close_reason: string | null;
}

/** Client-facing in-app notifications (migration 0017). Written by the outbox handler, read by the client product. */
export type NotificationKind =
  | 'QUOTE_SENT'
  | 'QUOTE_EXPIRED'
  | 'REQUEST_DECLINED'
  | 'TRADE_OPENED'
  | 'PAYOUT_CONFIRMED'
  | 'TRADE_COMPLETED'
  | 'TRADE_CANCELLED'
  | 'DESTINATION_ADDED'
  | 'DESTINATION_ARCHIVED'
  | 'TRADE_DESTINATION_CHANGED'
  | 'TRADER_APPROVED'
  | 'TRADER_REJECTED'
  | 'TRADER_PAUSED'
  | 'TRADER_RESUMED'
  | 'TRADER_ORDER_NEW'
  | 'TRADER_ORDER_ACCEPTED'
  | 'TRADER_ACTION_REQUIRED'
  | 'TRADER_PAYMENT_CONFIRMED'
  | 'TRADER_ORDER_COMPLETED'
  | 'TRADER_ORDER_CLOSED'
  | 'TRADER_RESERVE_ISSUE'
  | 'PAYMENT_RETURNED'
  | 'TEAM_CHANGED'
  | 'P2P_DISPUTE_OPENED'
  | 'P2P_DISPUTE_DECIDED'
  | 'P2P_REFUND'
  | 'DESK_NOTICE'
  | 'DEAL_MESSAGE'
  | 'P2P_PAY_FINAL'
  | 'P2P_RECEIPT_LATE'
  | 'TRADER_SETTLEMENT_CHANGE'
  | 'TRADER_PRICE_REQUEST'
  // Migration 0049: a deal's hand-offs — pay now, the buyer says it paid — and a trader's side out of capacity.
  | 'P2P_PAY_NOW'
  | 'P2P_PAYMENT_SENT'
  | 'TRADER_SIDE_EMPTY'
  // Migration 0050: a UPI ID the desk did not verify.
  | 'DESTINATION_REJECTED'
  // Migration 0051: a UPI ID paused because a payer's app showed another name.
  | 'DESTINATION_PAUSED'
  // Migration 0055 (ADR 0032): a waiting client's price is found and held; its wait ended without one; clients wait for a trader.
  | 'WAITING_PRICE_READY'
  | 'WAITING_ENDED'
  | 'TRADER_CLIENTS_WAITING'
  // Migration 0056 (ADR 0033): a meeting to start, one waiting for the other side, one ended; a price near yours; a held
  // price lapsed while the search goes on; a meeting's deal started for its maker.
  | 'PEER_MATCH_OFFERED'
  | 'PEER_MATCH_WAITING'
  | 'PEER_MATCH_ENDED'
  | 'PEER_NEARBY'
  | 'WAITING_RESUMED'
  | 'PEER_DEAL_STARTED'
  // Migration 0059 (ADR 0033, amended): what a meeting did not take of a request keeps looking.
  | 'REQUEST_CONTINUES'
  // Migration 0070 (ADR 0054): Bazaar — an invitation to the next session, a session about to open, a seat kept.
  | 'BAZAAR_INVITE'
  | 'BAZAAR_SOON'
  | 'BAZAAR_CARRIED'
  // Migration 0057 (ADR 0034): a note from the robot; the desk's answer to a question the robot passed on.
  | 'ROBOT_NOTE'
  | 'ROBOT_REPLY';

export interface ClientNotificationTable {
  id: Generated<string>;
  client_id: string;
  /** Null addresses the whole client; a user id narrows the notification to one person. */
  user_id: string | null;
  kind: NotificationKind;
  title: string;
  body: string;
  subject_ref: string | null;
  href: string | null;
  outbox_event_id: string;
  read_at: Date | null;
  /** Set once every recipient's email has been accepted by the provider; null until then, or when none was sent (TD-04). */
  email_sent_at: Date | null;
  created_at: Generated<Date>;
}

/** Whether new business is open; append-only, the latest row in force (migration 0033). */
export interface TradingControlTable {
  id: Generated<string>;
  new_business: 'OPEN' | 'PAUSED';
  reason: string;
  set_by: string;
  set_at: Generated<Date>;
}

/** The worker's heartbeat and a non-secret summary of what it runs (migration 0033). */
export interface WorkerHeartbeatTable {
  worker_id: string;
  started_at: Date;
  beat_at: Date;
  release: string | null;
  config: Generated<unknown>;
  /** The cluster and timeline the database was on at this beat (migration 0034, the restore fence). */
  db_identity: Generated<unknown>;
}

/** A receipt artifact written once to private object storage (migration 0032, TD-12). */
export interface ReceiptObjectTable {
  receipt_id: string;
  format: 'json' | 'csv' | 'html' | 'pdf';
  bucket: string;
  object_key: string;
  version_id: string | null;
  /** Of the stored bytes: what a reader verifies. */
  sha256: string;
  /** The issued artifact it is: the recorded json/csv/html hash; for a PDF, the HTML it was printed from. */
  source_sha256: string;
  byte_size: bigint;
  retain_until: Date | null;
  stored_at: Generated<Date>;
}

/** One client notification email to one recipient (migration 0031): its id is the provider idempotency key. */
export interface ClientNotificationEmailTable {
  id: Generated<string>;
  notification_id: string;
  user_id: string;
  address: string;
  status: Generated<'PENDING' | 'SENT' | 'FAILED'>;
  attempts: Generated<number>;
  provider_message_id: string | null;
  last_error: string | null;
  created_at: Generated<Date>;
  sent_at: Date | null;
  failed_at: Date | null;
}

/**
 * A settlement receipt: the immutable snapshot plus the hashes of the artifacts it produces. Every column is
 * immutable; a correction is a new `version`, never an edit (DOMAIN_MODEL §2.8).
 */
export interface ReceiptTable {
  id: Generated<string>;
  trade_id: string;
  version: Generated<number>;
  snapshot_json: Json;
  /** sha256 over the canonical JSON bytes of the snapshot itself. */
  sha256: string;
  json_sha256: string;
  csv_sha256: string;
  html_sha256: string;
  /** Object-store keys. V1 has no object store: artifacts are regenerated from the snapshot and hash-checked. */
  json_key: string | null;
  csv_key: string | null;
  pdf_key: string | null;
  generated_at: Generated<Date>;
  generated_by: string;
}

export type StatementLineOutcome = 'MATCHED' | 'MISMATCHED' | 'UNRECORDED' | 'AMBIGUOUS';

// ---- Traders (migration 0022) ----

/** Migration 0056 (ADR 0033): PERSONAL — a client acting as the route of a meeting; never part of the trader programme. */
export type TraderStatus = 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'PAUSED' | 'PERSONAL';
/** What an applicant says about their P2P experience (migration 0023). */
export type P2pExperience = 'BINANCE' | 'BYBIT' | 'OTHER' | 'NONE';
/** A trader's side, in the trader's own words: Buy USDT (it has INR) or Sell USDT (it has USDT). */
export type TraderSide = 'BUY_USDT' | 'SELL_USDT';
export type TraderOrderStatus = 'OFFERED' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'WITHDRAWN' | 'RELEASED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface TraderProgramTable {
  id: Generated<number>;
  default_required_reserve_minor: bigint | null;
  offer_ttl_seconds: Generated<number>;
  hold_ttl_seconds: Generated<number>;
  auto_assign: Generated<boolean>;
  /** Migration 0042: how long each step of a P2P deal may take, by rail (`P2pTiming`). */
  p2p_timing: Generated<Json>;
  /** Migration 0044: applications reviewed by rule, whatever a rule cannot settle left for a person. */
  auto_review: Generated<boolean>;
  /** Migration 0044: how far a trader's free reserve stretches at each level (`RiskPolicy`); null switches it off. */
  risk_policy: Generated<Json | null>;
  /** Migration 0044: how long a trader's change of bank account or wallet waits before it takes effect. */
  settlement_change_hold_hours: Generated<number>;
  updated_by: string;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

export interface TraderProfileTable {
  id: Generated<string>;
  ref: Generated<string>;
  client_id: string;
  status: Generated<TraderStatus>;
  offers_buy: boolean;
  offers_sell: boolean;
  typical_inr_minor: bigint | null;
  typical_usdt_minor: bigint | null;
  bank_account_id: string;
  wallet_id: string;
  required_reserve_minor: bigint | null;
  max_order_inr_minor: bigint | null;
  max_order_usdt_minor: bigint | null;
  max_capacity_inr_minor: bigint | null;
  max_capacity_usdt_minor: bigint | null;
  available: Generated<boolean>;
  assignments_enabled: Generated<boolean>;
  control_note: string | null;
  applied_by: string;
  applied_at: Generated<Date>;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  review_note: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  version: Generated<number>;
  // The application's own details, and a proposed replacement destination (migration 0023).
  p2p_experience: P2pExperience | null;
  profile_link: string | null;
  telegram_handle: string | null;
  phone_enc: string | null;
  phone_last4: string | null;
  daily_capacity_inr_minor: bigint | null;
  daily_capacity_usdt_minor: bigint | null;
  ownership_confirmed_at: Date | null;
  proposed_bank_account_id: Generated<string | null>;
  proposed_wallet_id: Generated<string | null>;
  // Migration 0044: when it was first approved, what the programme's rules could not settle, and a proposal's clock.
  approved_at: Generated<Date | null>;
  auto_review_flags: Generated<AutoReviewFlag[]>;
  auto_reviewed_at: Generated<Date | null>;
  proposal_effective_at: Generated<Date | null>;
  proposed_by: Generated<string | null>;
}

/** Migration 0044: why the programme's rules left an application or a change for a person. */
export type AutoReviewFlag =
  | 'BANK_NAME_MISMATCH'
  | 'BANK_ON_FILE_ELSEWHERE'
  | 'BANK_REJECTED_BEFORE'
  | 'WALLET_NOT_PROVEN'
  | 'WALLET_ON_FILE_ELSEWHERE'
  | 'WALLET_REJECTED_BEFORE'
  | 'RESERVE_SHORT'
  | 'NO_DEFAULT_RESERVE'
  | 'REJECTED_BEFORE'
  | 'ORDERS_OPEN';

/** Migration 0047: a trader's rate is its own number, or set against the market (ADR 0028). */
export type RateBasis = 'FIXED' | 'MARKET';

export interface TraderBlockTable {
  id: Generated<string>;
  trader_id: string;
  side: TraderSide;
  route_id: string;
  capacity_minor: Generated<bigint>;
  reserved_minor: Generated<bigint>;
  rate_micro: bigint | null;
  min_order_minor: bigint | null;
  max_order_minor: bigint | null;
  status: Generated<'ACTIVE' | 'PAUSED'>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  version: Generated<number>;
  /** Migration 0045: until when INRP2P may fill orders at this side's rate without asking (a firm offer), and whose commitment it is. */
  instant_until: Date | null;
  instant_set_by: string | null;
  /** Migration 0045: the INR rails this side pays or is paid by. */
  rails: Generated<InrRailValue[]>;
  /**
   * Migration 0047 (ADR 0028): whether the rate is the trader's own number or set against the market — the confirmed
   * reference of the deals the side fills, moved by `market_offset_bps`, held at `rate_limit_micro` (a side selling USDT
   * never sells below it, one buying never buys above it). A market rate's firm offer may last until it is turned off.
   */
  rate_basis: Generated<RateBasis>;
  market_offset_bps: number | null;
  rate_limit_micro: bigint | null;
  instant_open_ended: Generated<boolean>;
}

export interface TraderOrderTable {
  id: Generated<string>;
  ref: Generated<string>;
  trader_id: string;
  block_id: string;
  route_id: string;
  trade_request_id: string;
  side: TraderSide;
  base_minor: bigint;
  inr_minor: bigint;
  rate_micro: bigint;
  capacity_minor: bigint;
  planned_client_rate_micro: bigint | null;
  /** Migration 0047 (ADR 0028): the market reference and the terms an order at a market rate was derived from (IX143). */
  rate_reference_snapshot_id: Generated<string | null>;
  rate_offset_bps: Generated<number | null>;
  rate_limit_micro: Generated<bigint | null>;
  status: Generated<TraderOrderStatus>;
  offered_by: string;
  offered_at: Generated<Date>;
  offer_expires_at: Date;
  accepted_at: Date | null;
  accepted_by: string | null;
  hold_until: Date | null;
  route_rate_snapshot_id: string | null;
  trade_id: string | null;
  route_obligation_id: string | null;
  quote_id: string | null;
  started_at: Date | null;
  delivered_at: Date | null;
  completed_at: Date | null;
  closed_at: Date | null;
  closed_by: string | null;
  close_reason: string | null;
  version: Generated<number>;
}

export interface TraderReserveWithdrawalTable {
  id: Generated<string>;
  ref: Generated<string>;
  trader_id: string;
  amount_minor: bigint;
  status: Generated<'REQUESTED' | 'SENT' | 'COMPLETED' | 'REJECTED' | 'CANCELLED'>;
  destination_address: string;
  requested_by: string;
  requested_at: Generated<Date>;
  treasury_wallet_id: string | null;
  crypto_transfer_id: string | null;
  sent_recorded_by: string | null;
  sent_at: Date | null;
  completed_at: Date | null;
  closed_at: Date | null;
  closed_by: string | null;
  close_reason: string | null;
}

export type TraderReserveApplicationStatus = 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

/** A trader's Security Reserve applied to USDT one of its orders did not deliver (migration 0029, TD-21). */
export interface TraderReserveApplicationTable {
  id: Generated<string>;
  ref: Generated<string>;
  trader_id: string;
  trader_order_id: string;
  route_obligation_id: string;
  amount_minor: bigint;
  reason: string;
  status: Generated<TraderReserveApplicationStatus>;
  requested_by: string;
  requested_at: Generated<Date>;
  decided_by: string | null;
  decided_at: Date | null;
  decision_note: string | null;
  closed_at: Date | null;
  closed_by: string | null;
  close_reason: string | null;
}

// ---- USDT TRC20 rails (migration 0037, ADR 0017) ----

export interface CustodyHdAccountTable {
  provider: string;
  network: 'TRON';
  account_xpub: string;
  deposit_path_prefix: string;
  fee_wallet_path: string;
  fee_wallet_address: string;
  recorded_by: string;
  recorded_at: Generated<Date>;
}

export interface NetworkFeePolicyTable {
  id: Generated<string>;
  quote_energy: number;
  reserve_energy: number;
  bandwidth_buffer_sun: bigint;
  topup_bytes: number;
  topup_buffer_bps: number;
  price_buffer_bps: number;
  refund_sends_sell: number;
  min_net_margin_inr_minor: bigint;
  max_snapshot_age_seconds: number;
  max_trx_rate_age_seconds: number;
  auto_send_enabled: boolean;
  /** Block 10: sweeping INRP2P's earnings off deal addresses, from what an address must hold to be worth it; reclaiming TRX. */
  fee_sweep_enabled: Generated<boolean>;
  fee_sweep_min_usdt_minor: Generated<bigint>;
  trx_reclaim_min_sun: Generated<bigint>;
  /** ADR 0022: what new P2P deals are priced and issued on — TRX deposits, or GasFree accounts paying in USDT. */
  resource_mode: Generated<NetworkResourceMode>;
  gasfree_fee_max_age_seconds: Generated<number>;
  /** ADR 0038: what a new deal priced in USDT carries — `SWEPT` (activation, payout, sweep) or `POOLED` (its own path). */
  usdt_path: Generated<UsdtPathMode>;
  pool_cooldown_seconds: Generated<number>;
  reason: string;
  set_by: string;
  set_at: Generated<Date>;
}

export type NetworkResourceMode = 'BURN' | 'GASFREE';
export type UsdtPathMode = 'SWEPT' | 'POOLED';
/** `SWEPT`: activation + payout + sweep; `FRESH`: activation + payout; `WARM`: payout, from an account already activated. */
export type UsdtPath = 'SWEPT' | 'FRESH' | 'WARM';
export type NetworkUnit = 'TRX' | 'USDT';

export interface NetworkFeeSnapshotTable {
  id: Generated<string>;
  network: Generated<'TRON'>;
  energy_price_sun: bigint;
  bandwidth_price_sun: bigint;
  create_account_fee_sun: bigint;
  create_new_account_fee_sun: bigint;
  free_net_limit: number;
  providers: string;
  observed_by: string;
  observed_at: Generated<Date>;
}

export interface NetworkTrxRateTable {
  id: Generated<string>;
  usdt_per_trx_micro: bigint;
  source: string;
  published_by: string;
  effective_at: Generated<Date>;
}

export interface QuoteNetworkFeeTable {
  quote_id: string;
  funder_trader_id: string | null;
  snapshot_id: string | null;
  trx_rate_id: string | null;
  usdt_per_trx_micro: bigint | null;
  energy_price_sun: bigint | null;
  sends_priced: number;
  fee_sun: bigint;
  fee_inr_minor: bigint;
  /** The trader order the quote prices and the reward it counted (IX113): the order starts with exactly these. */
  trader_order_id: string | null;
  net_margin_inr_minor: bigint;
  reserve_sends: number;
  reserve_sun: bigint | null;
  min_net_margin_inr_minor: bigint;
  /** P2P (ADR 0019): the fee, the net margin and the minimum, in USDT; null through the exchange. */
  fee_usdt_minor: bigint | null;
  net_margin_usdt_minor: bigint | null;
  min_net_margin_usdt_minor: bigint | null;
  /** ADR 0022: terms in USDT — GasFree's fees as read, per transfer and per activation (the allowance is `fee_usdt_minor`). */
  unit: Generated<NetworkUnit>;
  gasfree_fee_reading_id: string | null;
  transfer_fee_usdt_minor: bigint | null;
  activate_fee_usdt_minor: bigint | null;
  /** ADR 0038: the path the allowance was priced on; null on USDT terms is `SWEPT` (every quote before migration 59). */
  usdt_path: Generated<UsdtPath | null>;
  created_at: Generated<Date>;
}

export type NetworkBudgetEntryKind = 'DEPOSIT' | 'WITHDRAWAL' | 'SPENT' | 'ADJUSTMENT' | 'RECLAIM';

export interface NetworkBudgetEntryTable {
  id: Generated<string>;
  /** The funder: a trader's network deposit, or the platform's budget (null). */
  trader_id: string | null;
  kind: NetworkBudgetEntryKind;
  amount_sun: bigint;
  trade_id: string | null;
  chain_send_attempt_id: string | null;
  withdrawal_id: string | null;
  tx_hash: string | null;
  from_address: string | null;
  posting_key: string;
  note: string | null;
  created_by: string;
  created_at: Generated<Date>;
}

export interface NetworkBudgetHoldTable {
  id: Generated<string>;
  trade_id: string;
  trader_id: string | null;
  /** TRX holds (ADR 0017): the worst case of the trade's top-ups. Null on a USDT hold. */
  amount_sun: bigint | null;
  sends: number;
  per_send_sun: bigint | null;
  snapshot_id: string | null;
  status: Generated<'ACTIVE' | 'CLOSED'>;
  created_at: Generated<Date>;
  closed_at: Date | null;
  close_reason: string | null;
  spent_sun: bigint | null;
  /** ADR 0022: a USDT hold — the allowance the escrow carries; on closing, what its transfers' network took and what was left. */
  unit: Generated<NetworkUnit>;
  deal_funded_usdt_minor: bigint | null;
  spent_usdt_minor: bigint | null;
  unused_usdt_minor: bigint | null;
}

export type NetworkWithdrawalStatus = 'REQUESTED' | 'APPROVED' | 'COMPLETED' | 'REJECTED' | 'CANCELLED';

export interface NetworkDepositWithdrawalTable {
  id: Generated<string>;
  ref: Generated<string>;
  trader_id: string;
  amount_sun: bigint;
  fee_estimate_sun: bigint;
  to_address: string;
  status: Generated<NetworkWithdrawalStatus>;
  requested_by: string;
  requested_at: Generated<Date>;
  decided_by: string | null;
  decided_at: Date | null;
  closed_at: Date | null;
  close_reason: string | null;
}

export type ChainSendPurpose = 'CLIENT_PAYOUT' | 'REFUND' | 'ROUTE_PAYMENT' | 'ESCROW_RETURN' | 'TOPUP' | 'DEPOSIT_WITHDRAWAL' | 'FEE_SWEEP' | 'TRX_RECLAIM';
export type ChainSendStatus = 'AWAITING_APPROVAL' | 'PLANNED' | 'AWAITING_RESOURCES' | 'BLOCKED' | 'SENDING' | 'CONFIRMED' | 'CANCELLED';
export type ChainSendBearer = 'CLIENT' | 'TRADER' | 'PLATFORM';

export interface ChainSendTable {
  id: Generated<string>;
  ref: Generated<string>;
  network: Generated<'TRON'>;
  asset: 'USDT' | 'TRX';
  purpose: ChainSendPurpose;
  trade_id: string | null;
  settlement_leg_id: string | null;
  route_obligation_id: string | null;
  parent_send_id: string | null;
  withdrawal_id: string | null;
  from_address: string;
  from_path: string;
  to_address: string;
  amount_minor: bigint;
  fee_estimate_sun: Generated<bigint>;
  /** A USDT send's fixed TRX cap (IX114/IX115); null for a TRX send and for one from a GasFree account. */
  network_cap_sun: bigint | null;
  /** ADR 0022: a send from a GasFree account — the most its network may cost, its permits' `maxFee` (IX131). */
  fee_cap_usdt_minor: Generated<bigint | null>;
  funder_trader_id: string | null;
  bearer: ChainSendBearer;
  status: ChainSendStatus;
  needs_approval: boolean;
  requested_by: string;
  approved_by: string | null;
  approved_at: Date | null;
  blocked_reason: string | null;
  last_error: string | null;
  last_error_at: Date | null;
  failed_attempts: Generated<number>;
  crypto_transfer_id: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  closed_at: Date | null;
  close_reason: string | null;
}

export type ChainSendAttemptStatus = 'SIGNED' | 'BROADCAST' | 'CONFIRMED' | 'FAILED' | 'EXPIRED';

/** ADR 0022: one reading of GasFree's fees for USDT, from the controller on chain (micro-USDT). */
export interface GasFreeFeeReadingTable {
  id: Generated<string>;
  controller: string;
  token: string;
  transfer_fee_minor: bigint;
  activate_fee_minor: bigint;
  observed_at: Generated<Date>;
  observed_by: string;
}

export type GasFreePermitStatus = 'SIGNED' | 'SUBMITTED' | 'CONFIRMED' | 'EXPIRED';

/** ADR 0022: one permit the exchange signed for a send from a GasFree account — committed before GasFree sees it. */
export interface GasFreePermitTable {
  id: Generated<string>;
  send_id: string;
  seq: number;
  owner_address: string;
  gasfree_address: string;
  token: string;
  service_provider: string;
  receiver: string;
  value_minor: bigint;
  max_fee_minor: bigint;
  nonce: bigint;
  deadline: Date;
  digest_hex: string;
  signature_hex: string;
  status: Generated<GasFreePermitStatus>;
  trace_id: string | null;
  txid: string | null;
  activate_fee_minor: bigint | null;
  fee_minor: bigint | null;
  last_answer: string | null;
  submitted_at: Date | null;
  signed_at: Generated<Date>;
  decided_at: Date | null;
  decided_by: string | null;
}

export interface ChainSendAttemptTable {
  id: Generated<string>;
  send_id: string;
  seq: number;
  txid: string;
  raw_data_hex: string;
  signature_hex: string;
  ref_block_num: bigint;
  expiration: Date;
  fee_limit_sun: bigint | null;
  status: Generated<ChainSendAttemptStatus>;
  broadcasts: Generated<number>;
  last_broadcast_at: Date | null;
  last_broadcast_result: string | null;
  block_number: bigint | null;
  block_time: Date | null;
  fee_sun: bigint | null;
  energy_used: bigint | null;
  energy_fee_sun: bigint | null;
  net_fee_sun: bigint | null;
  result: string | null;
  signed_at: Generated<Date>;
  decided_at: Date | null;
  decided_by: string | null;
}

/** Desks (migration 0040, docs/adr/0020-desks.md): a trader's own exchange. */
export type DeskStatus = 'DRAFT' | 'LIVE' | 'PAUSED' | 'SUSPENDED';
export type DeskClientSource = 'PAGE' | 'LINK' | 'INVITE';
export type DeskClientStatus = 'ACTIVE' | 'BLOCKED';

export interface FeePolicyTable {
  id: Generated<string>;
  own_deal_bps: number;
  network_deal_bps: number;
  reason: string;
  set_by: string;
  approved_by: string | null;
  set_at: Generated<Date>;
}

/** A change of the platform's fee, proposed by one person and decided by another (migration 0040, block 11). */
export interface FeePolicyProposalTable {
  id: Generated<string>;
  own_deal_bps: number;
  network_deal_bps: number;
  reason: string;
  proposed_by: string;
  proposed_at: Generated<Date>;
  status: Generated<'PROPOSED' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN'>;
  decided_by: string | null;
  decided_at: Date | null;
  decision_note: string | null;
  fee_policy_id: string | null;
}

export interface DeskTable {
  id: Generated<string>;
  trader_id: string;
  handle: string;
  display_name: string;
  about: string | null;
  status: Generated<DeskStatus>;
  /** Block 11: INRP2P suspended the desk (status SUSPENDED), hid its page, or renamed it. */
  suspension_reason: string | null;
  suspended_at: Date | null;
  page_hidden_reason: string | null;
  page_hidden_at: Date | null;
  handle_moderated_at: Date | null;
  /** 0069: given by the database the first time the desk is live, and kept for good. Never written by a statement. */
  desk_no: Generated<number | null>;
  created_by: string;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

export interface DeskPriceTable {
  id: Generated<string>;
  desk_id: string;
  direction: DirectionValue;
  /** Migration 0048: `OWN` — this number until `valid_until`; `SIDE` — whatever the desk's side on Traders is at now. */
  basis: Generated<'OWN' | 'SIDE'>;
  rate_micro: bigint | null;
  min_base_minor: bigint;
  max_base_minor: bigint;
  live: boolean;
  valid_until: Date | null;
  set_by: string;
  set_at: Generated<Date>;
}

export interface DeskClientTable {
  id: Generated<string>;
  desk_id: string;
  client_id: string;
  source: DeskClientSource;
  status: Generated<DeskClientStatus>;
  max_deal_base_minor: bigint | null;
  note: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  version: Generated<number>;
}

export type DeskDealLinkStatus = 'OPEN' | 'CLAIMED' | 'REVOKED';

export interface DeskDealLinkTable {
  id: Generated<string>;
  ref: Generated<string>;
  desk_id: string;
  token_hash: string;
  direction: DirectionValue;
  fixed_side: FixedSideValue;
  amount_minor: bigint;
  rate_micro: bigint;
  note: string | null;
  expires_at: Date;
  status: Generated<DeskDealLinkStatus>;
  claimed_client_id: string | null;
  claimed_at: Date | null;
  created_by: string;
  created_at: Generated<Date>;
  revoked_by: string | null;
  revoked_at: Date | null;
  revoke_reason: string | null;
  version: Generated<number>;
}

/** A team role as the client sees it (migration 0040): ADMIN = CLIENT_ADMIN, OPERATOR = CLIENT_TRADER; both can bind it. */
export type TeamRole = 'ADMIN' | 'OPERATOR';
export type ClientInviteStatus = 'PENDING' | 'ACCEPTED' | 'REVOKED';

/** An invitation to a client's team by email (migration 0040, IX127). */
export interface ClientInviteTable {
  id: Generated<string>;
  client_id: string;
  /** Lower-case; only a person signed in with this email accepts it. */
  email: string;
  role: TeamRole;
  invited_by: string;
  expires_at: Date;
  status: Generated<ClientInviteStatus>;
  accepted_client_user_id: string | null;
  accepted_at: Date | null;
  revoked_by: string | null;
  revoked_at: Date | null;
  revoke_reason: string | null;
  email_sent_at: Date | null;
  email_message_id: string | null;
  created_at: Generated<Date>;
}

export type TelegramLinkStatus = 'PENDING' | 'ACTIVE' | 'REVOKED';

/** A person's Telegram chat, linked by a one-time code they send the bot (migration 0040). */
export interface TelegramLinkTable {
  id: Generated<string>;
  client_user_id: string;
  code_hash: string | null;
  code_expires_at: Date | null;
  status: Generated<TelegramLinkStatus>;
  /** Telegram's id of the chat (int8). */
  chat_id: bigint | null;
  username: string | null;
  created_at: Generated<Date>;
  linked_at: Date | null;
  revoked_at: Date | null;
  revoke_reason: string | null;
}

/** One alert to one chat, sent once (migration 0040). */
export interface TelegramDeliveryTable {
  id: string;
  telegram_link_id: string;
  dedupe_key: string;
  body: string;
  button_url: string | null;
  status: Generated<'PENDING' | 'SENT' | 'FAILED'>;
  attempts: Generated<number>;
  provider_message_id: string | null;
  last_error: string | null;
  created_at: Generated<Date>;
  sent_at: Date | null;
  failed_at: Date | null;
}

export type RateAlertStatus = 'WAITING' | 'REACHED' | 'SENT' | 'FAILED' | 'STOPPED' | 'EXPIRED';

/** "Tell me at ₹104": one message to a Telegram chat when India's market reaches a price (migration 0071, ADR 0056). */
export interface RateAlertTable {
  id: Generated<string>;
  /** Telegram's id of the chat (int8): there while the alert is open, erased when it ends. */
  chat_id: bigint | null;
  direction: DirectionValue;
  price_micro: bigint;
  lang: 'en' | 'hi' | 'hg';
  amount_minor: bigint | null;
  currency: 'USDT' | 'INR' | null;
  status: Generated<RateAlertStatus>;
  created_at: Generated<Date>;
  expires_at: Date;
  sent_at: Date | null;
  provider_message_id: string | null;
  last_error: string | null;
  /** Messages that went, or may have gone: written down before each goes. Never more than two. */
  tries: Generated<number>;
  tried_at: Date | null;
}

/** The payee of a P2P payment says it did not arrive; INRP2P decides (migration 0040, IX128). */
export interface P2pDisputeTable {
  id: Generated<string>;
  ref: Generated<string>;
  trade_id: string;
  settlement_leg_id: string;
  exception_case_id: string;
  payee: 'CLIENT' | 'TRADER';
  reason: 'NO_CREDIT' | 'WRONG_AMOUNT' | 'OTHER';
  payee_note: string | null;
  opened_by: string;
  payer_note: string | null;
  payer_noted_by: string | null;
  payer_noted_at: Date | null;
  status: Generated<'OPEN' | 'PAID' | 'NOT_PAID'>;
  decided_via: 'INRP2P' | 'PAYEE' | null;
  decided_by: string | null;
  decided_at: Date | null;
  decision_notes: string | null;
  created_at: Generated<Date>;
}

/** A P2P SELL whose trader did not pay: the client's USDT goes back (migration 0040, IX129). */
export interface P2pUnwindTable {
  trade_id: string;
  reason: 'PAY_WINDOW_MISSED' | 'NOT_PAID';
  p2p_dispute_id: string | null;
  refund_leg_id: string | null;
  waiting_reason: string | null;
  decided_by: string;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

/** Migration 0042: one P2P deal's time to pay, from the escrow being final and the payee's account being shown. */
export interface P2pPayWindowTable {
  trade_id: string;
  opened_at: Date;
  method: 'IMPS' | 'NEFT' | 'RTGS' | 'UPI';
  chosen_by: string | null;
  timing: Json;
  due_at: Date;
  final_until: Date;
  changes: Generated<number>;
  warned_at: Date | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  /** Migration 0050: the payee's verified UPI ID the buyer is shown, fixed when the window opens (IX146); null — no UPI on this deal. */
  payee_upi_id: Generated<string | null>;
  /** Migration 0051 (ADR 0030): the payer said its UPI app showed the name it was told to check. */
  payee_name_confirmed_at: Generated<Date | null>;
}

/** Migration 0042: a file attached in a P2P deal's chat — kept private, served only to the deal's people. */
export interface DealFileTable {
  id: Generated<string>;
  trade_id: string;
  name: string;
  content_type: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
  byte_size: number;
  sha256: string;
  body: Buffer;
  uploaded_by: string;
  created_at: Generated<Date>;
}

export type DealMessageAuthor = 'CLIENT' | 'TRADER' | 'INRP2P';
export type DealMessageKind = 'TEXT' | 'RECEIPT' | 'SUPPORT_CALLED' | 'SUPPORT_JOINED';

/** Migration 0042: one message of a P2P deal's chat. Append-only. */
export interface DealMessageTable {
  id: Generated<string>;
  trade_id: string;
  author: DealMessageAuthor;
  author_user_id: string;
  kind: Generated<DealMessageKind>;
  body: string | null;
  file_id: string | null;
  settlement_leg_id: string | null;
  created_at: Generated<Date>;
}

export type InrRailValue = 'UPI' | 'IMPS' | 'NEFT' | 'RTGS';

/** Migration 0045 (ADR 0025): whether the INRP2P exchange prices automatically, and the guard-rails of the choice. Append-only. */
export interface PricingPolicyTable {
  id: Generated<string>;
  auto_quote: boolean;
  rfq: boolean;
  reference_max_age_seconds: number;
  max_premium_bps: number;
  bin_bps: number;
  learning_days: number;
  rfq_window_seconds: number;
  rfq_max_traders: number;
  reason: string;
  set_by: string;
  set_at: Generated<Date>;
}

/** Migration 0045: the decision behind one automatic quote — written once with it (IX139). */
export interface AutoQuoteTable {
  quote_id: string;
  trade_request_id: string;
  trader_order_id: string;
  policy_id: string;
  source: 'INSTANT' | 'RFQ';
  rfq_id: string | null;
  direction: DirectionValue;
  size_band: number;
  reference_snapshot_id: string;
  reference_rate_micro: bigint;
  position_bps: number;
  cap_rate_micro: bigint;
  offers: number;
  completion_ppm: number;
  acceptance_ppm: number;
  net_margin_usdt_minor: bigint;
  min_net_margin_usdt_minor: bigint;
  created_at: Generated<Date>;
  /** Migration 0055 (ADR 0032): found for a waiting client — held 600 seconds, and not learnt from. */
  held: Generated<boolean>;
}

export type RfqStatus = 'OPEN' | 'AWARDED' | 'NO_PRICE' | 'CANCELLED';

/** Migration 0045: a price request to several traders for one request of the INRP2P exchange (IX140). */
export interface RfqTable {
  id: Generated<string>;
  ref: Generated<string>;
  trade_request_id: string;
  policy_id: string;
  direction: DirectionValue;
  status: Generated<RfqStatus>;
  opened_at: Generated<Date>;
  closes_at: Date;
  closed_at: Date | null;
  close_note: string | null;
}

export interface RfqInviteTable {
  rfq_id: string;
  trader_id: string;
  block_id: string;
  invited_at: Generated<Date>;
}

/** Migration 0045: one trader's firm rate for a price request (IX141). */
export interface RfqBidTable {
  id: Generated<string>;
  rfq_id: string;
  trader_id: string;
  rate_micro: bigint;
  placed_by: string;
  placed_at: Generated<Date>;
  status: Generated<'LIVE' | 'REPLACED' | 'WON' | 'LOST'>;
}

/** Migration 0056 (ADR 0033): whether waiting clients meet each other, INRP2P's fee on a meeting and its smallest deal. */
export interface PeerPolicyTable {
  id: Generated<string>;
  enabled: boolean;
  fee_bps: number;
  min_deal_usdt_minor: bigint;
  set_by: string;
  set_at: Generated<Date>;
  /** Migration 0070 (ADR 0054): whether Bazaar runs — sessions at 13:00 and 22:00 IST. Needs `enabled`. */
  bazaar: Generated<boolean>;
}

/** Migration 0070 (ADR 0054): one Bazaar session — when its notes went out, when it closed, and what it dealt. */
export interface BazaarSessionTable {
  opens_at: Date;
  invited_at: Date | null;
  reminded_at: Date | null;
  closed_at: Date | null;
  seats: number | null;
  deals: number | null;
  usdt_minor: bigint | null;
  created_at: Generated<Date>;
}

export type PeerMatchStatus = 'WAITING_MAKER' | 'STARTED' | 'ENDED';
export type PeerMatchEndReason = 'MAKER_DECLINED' | 'MAKER_SILENT' | 'TAKER_WITHDREW' | 'MAKER_WITHDREW' | 'BETTER_PRICE' | 'TERMS_CHANGED' | 'TAKER_SILENT' | 'CLOSED';

/** Migration 0056 (ADR 0033): one meeting of two waiting requests (IX148). */
export interface PeerMatchTable {
  id: Generated<string>;
  ref: Generated<string>;
  policy_id: string;
  taker_request_id: string;
  maker_request_id: string;
  taker_client_id: string;
  maker_client_id: string;
  maker_trader_id: string;
  direction: DirectionValue;
  fixed_side: FixedSideValue;
  amount_minor: bigint;
  taker_rate_micro: bigint;
  maker_rate_micro: bigint;
  reference_mid_micro: bigint | null;
  fee_bps: number;
  base_minor: bigint;
  inr_minor: bigint;
  route_base_minor: bigint;
  network_allowance_minor: bigint;
  /** ADR 0038: the path the meeting's network was priced on when its taker said yes; its start keeps it. Null before migration 59. */
  usdt_path: Generated<UsdtPath | null>;
  /** Migration 0063: a meeting in the middle — each client's rate is half way to the other's, bounded by both yeses, not by their own prices. */
  halfway: Generated<boolean>;
  /** Migration 0070 (ADR 0054): the session a Bazaar meeting was made in — both its yeses are seats. */
  bazaar_at: Generated<Date | null>;
  status: Generated<PeerMatchStatus>;
  taker_yes_by: string;
  taker_yes_at: Generated<Date>;
  taker_yes_until: Date;
  maker_yes_by: string | null;
  maker_yes_at: Date | null;
  order_id: string | null;
  quote_id: string | null;
  trade_id: string | null;
  end_reason: PeerMatchEndReason | null;
  ended_at: Date | null;
  created_at: Generated<Date>;
}

/** Migration 0056: a maker that stayed silent, or a peer deal undone for its client's missed step. */
export interface PeerStrikeTable {
  id: Generated<string>;
  client_id: string;
  kind: 'MAKER_SILENT' | 'DEAL_FAILED';
  peer_match_id: string;
  trade_id: string | null;
  created_at: Generated<Date>;
}

/** Migration 0056: a browser's Web Push subscription of one client user. */
export interface PushSubscriptionTable {
  id: Generated<string>;
  client_user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  user_agent: string | null;
  status: Generated<'ACTIVE' | 'REVOKED'>;
  failures: Generated<number>;
  last_sent_at: Date | null;
  created_at: Generated<Date>;
  revoked_at: Date | null;
  revoke_reason: string | null;
}

/** Migration 0056: one push to one subscription, its id derived from what it is about. */
export interface PushDeliveryTable {
  id: string;
  push_subscription_id: string;
  dedupe_key: string;
  title: string;
  body: string;
  url: string | null;
  status: Generated<'PENDING' | 'SENT' | 'FAILED'>;
  attempts: Generated<number>;
  last_error: string | null;
  created_at: Generated<Date>;
  sent_at: Date | null;
}

// ---- Migration 0057 (ADR 0034): the robot runs the front line ----

export type RobotOutreach = 'OFF' | 'DRY_RUN' | 'ON';
export type RobotAnswers = 'RULES' | 'AI';
/** A person's consent to the robot's messages outside the app. */
export type RobotConsent = 'ALL' | 'SERVICE' | 'NONE';
export type RobotChannel = 'TELEGRAM' | 'PUSH' | 'EMAIL';

/** What the robot may do on its own; append-only, the latest row in force. */
export interface RobotPolicyTable {
  id: Generated<string>;
  outreach: RobotOutreach;
  answers: RobotAnswers;
  quiet_from: number;
  quiet_to: number;
  ai_daily_limit: number;
  playbooks_off: Generated<string[]>;
  reason: string | null;
  set_by: string;
  set_at: Generated<Date>;
}

/** One person's consent and what they snoozed or saw. */
export interface RobotPreferenceTable {
  user_id: string;
  outreach: Generated<RobotConsent>;
  snoozed: Generated<Json>;
  seen_key: string | null;
  seen_at: Date | null;
  set_via: 'APP' | 'TELEGRAM' | 'EMAIL' | null;
  updated_at: Generated<Date>;
}

/** A message the robot decided to send (or would have, in a dry run), and what came of it. */
export interface RobotTouchTable {
  id: Generated<string>;
  user_id: string;
  client_id: string | null;
  playbook: string;
  subject: string;
  attempt: number;
  mode: 'LIVE' | 'DRY_RUN';
  channel: RobotChannel | null;
  title: string;
  body: string;
  href: string | null;
  quiet_token_hash: string | null;
  delivery: Generated<'NONE' | 'PENDING' | 'SENT' | 'FAILED'>;
  delivery_attempts: Generated<number>;
  delivery_ref: string | null;
  delivery_error: string | null;
  created_at: Generated<Date>;
  delivered_at: Date | null;
  acted_at: Date | null;
}

/** A question the robot passed to a person at INRP2P. */
export interface RobotCaseTable {
  id: Generated<string>;
  ref: Generated<string>;
  user_id: string | null;
  client_id: string | null;
  channel: 'APP' | 'TELEGRAM';
  telegram_chat_id: bigint | null;
  question: string;
  context: Generated<Json>;
  status: Generated<'OPEN' | 'ANSWERED' | 'CLOSED'>;
  answer: string | null;
  answered_by: string | null;
  answered_at: Date | null;
  closed_at: Date | null;
  reply_sent_at: Date | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

/** One question and the robot's answer (kept 90 days). */
export interface RobotExchangeTable {
  id: Generated<string>;
  user_id: string | null;
  channel: 'APP' | 'TELEGRAM';
  intent: string;
  source: 'RULE' | 'AI' | 'CASE';
  question: string;
  answer: string;
  case_id: string | null;
  created_at: Generated<Date>;
}

/**
 * Migration 0061: Bring a bhai (ADR 0039) — a person's invite link, who opened an account through it, and a share of
 * INRP2P's own fee on each deal those people complete, paid to the one who invited them in USDT.
 */
export interface BhaiPolicyTable {
  id: Generated<string>;
  programme: 'OFF' | 'ON';
  share_bps: number;
  months: number;
  min_payout_minor: bigint;
  reason: string | null;
  set_by: string;
  set_at: Generated<Date>;
}

export interface BhaiCodeTable {
  user_id: string;
  code: string;
  created_at: Generated<Date>;
}

export interface BhaiReferralTable {
  id: Generated<string>;
  referrer_user_id: string;
  referrer_client_id: string;
  invitee_user_id: string;
  invitee_client_id: string;
  code: string;
  joined_at: Generated<Date>;
  ends_at: Date;
}

export interface BhaiRewardTable {
  id: Generated<string>;
  referral_id: string;
  trade_id: string;
  referrer_user_id: string;
  amount_minor: bigint;
  share_bps: number;
  created_at: Generated<Date>;
}

export interface BhaiPayoutTable {
  id: Generated<string>;
  referrer_user_id: string;
  client_id: string;
  amount_minor: bigint;
  wallet_id: string;
  address: string;
  status: Generated<'REQUESTED' | 'PAID'>;
  tx_hash: string | null;
  requested_at: Generated<Date>;
  paid_by: string | null;
  paid_at: Date | null;
}

/** SuperCricket (migration 0067, ADR 0048): whether a day's table and its cap are kept. Append-only; the latest row is in force. */
export interface PlayPolicyTable {
  id: Generated<string>;
  board: 'OFF' | 'ON';
  reason: string | null;
  set_by: string;
  set_at: Generated<Date>;
}

/** The name a person stands on a table under, and whether the desk took them off it. */
export interface PlayBatterTable {
  user_id: string;
  name: string;
  named_at: Generated<Date>;
  struck_at: Date | null;
  struck_by: string | null;
  strike_reason: string | null;
  /** India's day, `YYYY-MM-DD`, on which this person was last told their cap was taken — and how many times that day. */
  told_on: string | null;
  told: Generated<number>;
}

/** An innings as its swings; the runs beside them are counted by the server. */
export interface PlayInningsTable {
  id: Generated<string>;
  ref: string;
  code: string;
  /** Whose balls: India's day, `YYYY-MM-DD`. */
  day: string;
  played_on: string;
  user_id: string | null;
  claim_hash: string | null;
  runs: number;
  overs: number;
  balls: number;
  sixes: number;
  fours: number;
  perfects: number;
  top_mult: number;
  all_out: boolean;
  taps: (number | null)[];
  too_true: Generated<boolean>;
  answers: string | null;
  created_at: Generated<Date>;
  /** The side it was batted for (migration 0068, ADR 0050): a kit's name; null before the sides were kept. */
  side: string | null;
}

export interface PlayBestTable {
  day: string;
  user_id: string;
  innings_id: string;
  runs: number;
  at: Date;
}

export interface PlayDayTable {
  day: string;
  cap_user_id: string | null;
  cap_innings_id: string | null;
  cap_runs: number | null;
  cap_since: Date | null;
  /** When, and by whom, a prize day was closed: its places fixed as awards (migration 0068). */
  awards_at: Date | null;
  awards_by: string | null;
}

/** A place on a prize day and what it is paid (migration 0068, ADR 0050): fixed when the day is closed. */
export interface PlayAwardTable {
  id: Generated<string>;
  /** India's day, `YYYY-MM-DD`. */
  day: string;
  place: number;
  user_id: string;
  innings_id: string;
  runs: number;
  name: string;
  amount_minor: bigint;
  awarded_by: string;
  awarded_at: Generated<Date>;
  status: Generated<'AWARDED' | 'CLAIMED' | 'PAID' | 'VOID'>;
  client_id: string | null;
  wallet_id: string | null;
  address: string | null;
  claimed_at: Date | null;
  tx_hash: string | null;
  paid_by: string | null;
  paid_at: Date | null;
  voided_by: string | null;
  voided_at: Date | null;
  void_reason: string | null;
}

export interface Database {
  currency: CurrencyTable;
  custody_hd_account: CustodyHdAccountTable;
  network_fee_policy: NetworkFeePolicyTable;
  network_fee_snapshot: NetworkFeeSnapshotTable;
  network_trx_rate: NetworkTrxRateTable;
  quote_network_fee: QuoteNetworkFeeTable;
  network_budget_entry: NetworkBudgetEntryTable;
  network_budget_hold: NetworkBudgetHoldTable;
  network_deposit_withdrawal: NetworkDepositWithdrawalTable;
  chain_send: ChainSendTable;
  chain_send_attempt: ChainSendAttemptTable;
  gasfree_fee_reading: GasFreeFeeReadingTable;
  gasfree_permit: GasFreePermitTable;
  idempotency_key: IdempotencyKeyTable;
  audit_event: AuditEventTable;
  audit_seal: AuditSealTable;
  audit_seal_export: AuditSealExportTable;
  audit_archive_verification: AuditArchiveVerificationTable;
  backup_verification: BackupVerificationTable;
  restore_fence: RestoreFenceTable;
  restore_fence_lift: RestoreFenceLiftTable;
  ledger_account: LedgerAccountTable;
  ledger_journal: LedgerJournalTable;
  ledger_entry: LedgerEntryTable;
  ledger_account_balance: LedgerAccountBalanceView;
  ledger_global_imbalance: LedgerGlobalImbalanceView;
  outbox_event: OutboxEventTable;
  outbox_delivery: OutboxDeliveryTable;
  auth_user: AuthUserTable;
  auth_session: AuthSessionTable;
  auth_account: AuthAccountTable;
  operator_user_role: OperatorUserRoleTable;
  operator_permission_grant: OperatorPermissionGrantTable;
  step_up_verification: StepUpVerificationTable;
  auth_passkey: AuthPasskeyTable;
  github_pulse: GithubPulseTable;
  sign_in: SignInTable;
  acquisition_visitor: AcquisitionVisitorTable;
  acquisition_event: AcquisitionEventTable;
  acquisition_link: AcquisitionLinkTable;
  session_activity: SessionActivityTable;
  client: ClientTable;
  client_contact: ClientContactTable;
  client_user: ClientUserTable;
  bank_account: BankAccountTable;
  upi_id: UpiIdTable;
  crypto_wallet: CryptoWalletTable;
  liquidity_route: LiquidityRouteTable;
  rate_snapshot: RateSnapshotTable;
  treasury_wallet: TreasuryWalletTable;
  custody_provider_config: CustodyProviderConfigTable;
  deposit_address: DepositAddressTable;
  deposit_assignment: DepositAssignmentTable;
  rate_limit_counter: RateLimitCounterTable;
  trade_request: TradeRequestTable;
  quote: QuoteTable;
  quote_link: QuoteLinkTable;
  acceptance_challenge: AcceptanceChallengeTable;
  otp_delivery: OtpDeliveryTable;
  trade: TradeTable;
  trade_transition: TradeTransitionTable;
  trade_economics: TradeEconomicsTable;
  route_obligation: RouteObligationTable;
  exception_case: ExceptionCaseTable;
  settlement_leg: SettlementLegTable;
  trade_funding: TradeFundingTable;
  funding_source: FundingSourceView;
  funding_allocation: FundingAllocationTable;
  custody_balance_observation: CustodyBalanceObservationTable;
  payout_approval_policy: PayoutApprovalPolicyTable;
  trade_destination_change: TradeDestinationChangeTable;
  operator_role_request: OperatorRoleRequestTable;
  fiat_transfer: FiatTransferTable;
  fiat_sender_check: FiatSenderCheckTable;
  crypto_transfer: CryptoTransferTable;
  route_settlement: RouteSettlementTable;
  transfer_allocation: TransferAllocationTable;
  route_settlement_allocation: RouteSettlementAllocationTable;
  financial_adjustment: FinancialAdjustmentTable;
  chain_cursor: ChainCursorTable;
  chain_provider_status: ChainProviderStatusTable;
  chain_backfill: ChainBackfillTable;
  client_notification: ClientNotificationTable;
  client_notification_email: ClientNotificationEmailTable;
  receipt_object: ReceiptObjectTable;
  trading_control: TradingControlTable;
  worker_heartbeat: WorkerHeartbeatTable;
  receipt: ReceiptTable;
  trader_program: TraderProgramTable;
  trader_profile: TraderProfileTable;
  trader_block: TraderBlockTable;
  trader_order: TraderOrderTable;
  trader_reserve_withdrawal: TraderReserveWithdrawalTable;
  trader_reserve_application: TraderReserveApplicationTable;
  fee_policy: FeePolicyTable;
  fee_policy_proposal: FeePolicyProposalTable;
  desk: DeskTable;
  desk_price: DeskPriceTable;
  desk_client: DeskClientTable;
  desk_deal_link: DeskDealLinkTable;
  client_invite: ClientInviteTable;
  telegram_link: TelegramLinkTable;
  telegram_delivery: TelegramDeliveryTable;
  rate_alert: RateAlertTable;
  p2p_dispute: P2pDisputeTable;
  p2p_unwind: P2pUnwindTable;
  p2p_pay_window: P2pPayWindowTable;
  deal_file: DealFileTable;
  deal_message: DealMessageTable;
  pricing_policy: PricingPolicyTable;
  auto_quote: AutoQuoteTable;
  rfq: RfqTable;
  rfq_invite: RfqInviteTable;
  rfq_bid: RfqBidTable;
  peer_policy: PeerPolicyTable;
  peer_match: PeerMatchTable;
  bazaar_session: BazaarSessionTable;
  peer_strike: PeerStrikeTable;
  push_subscription: PushSubscriptionTable;
  robot_policy: RobotPolicyTable;
  robot_preference: RobotPreferenceTable;
  robot_touch: RobotTouchTable;
  robot_case: RobotCaseTable;
  robot_exchange: RobotExchangeTable;
  push_delivery: PushDeliveryTable;
  bhai_policy: BhaiPolicyTable;
  bhai_code: BhaiCodeTable;
  bhai_referral: BhaiReferralTable;
  bhai_reward: BhaiRewardTable;
  bhai_payout: BhaiPayoutTable;
  play_policy: PlayPolicyTable;
  play_batter: PlayBatterTable;
  play_innings: PlayInningsTable;
  play_best: PlayBestTable;
  play_day: PlayDayTable;
  play_award: PlayAwardTable;
}
