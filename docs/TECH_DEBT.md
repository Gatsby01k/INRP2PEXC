# INRP2P Exchange — Technical Debt Register

Non-blocking items accepted at phase review. Each entry names the phase that must close it. Items here never change financial or security semantics until they are fixed; the fix itself goes through normal review.

| ID | Area | Recorded | Must close before | Status |
|---|---|---|---|---|
| TD-01 | Auth schema: `auth_rate_limit.last_request` type warning | Phase 1 acceptance (2026-09-17) | Production deploy (launch checklist) | Closed (2026-10-05) |
| TD-02 | Auth: cross-surface operator → client OTP rejection surfaces as internal error | Phase 1 acceptance (2026-09-17) | Production client auth (client login enabled on `app.inrp2p.com`) | Closed (2026-10-05) |
| TD-03 | Encryption: production KMS-backed key-encryption key not implemented | Phase 2 implementation (2026-09-17) | First deployment holding real bank or contact data | Code ready (2026-10-05); the KMS key and account are an owner input — **not provisioned** |
| TD-04 | Notifications: no email provider bound — acceptance codes, client sign-in codes and notification emails | Phase 3 implementation (2026-09-17) | Any environment where a client signs in or accepts a quote through a shareable link | Code ready (2026-10-05, E1); staging inbox **NOT RUN**; production provider account, verified domain and key are owner inputs |
| TD-05 | Chain verification: no TRON provider bound; scanning not implemented | Phase 4 implementation (2026-09-18) | Any environment that settles real USDT | Closed in Phase 5 (2026-09-18) |
| TD-06 | Scanner: no tooling for a deliberate historical backfill behind the cursor | Phase 5 implementation (2026-09-18) | First production incident needing a historical rescan | Closed (2026-10-05, migration 0024) |
| TD-07 | Scanner: the TRON provider smoke gate has never been executed against real providers | Phase 5 implementation (2026-09-18) | Any environment that settles real USDT | Open — gate extended 2026-10-05 (window read, report file), **NOT RUN** |
| TD-08 | Visual regression covers the Storybook validation stories, not the built operator pages | Phase 6 implementation (2026-09-19) | Production deploy (launch checklist) | Closed in Phase 6 review (2026-09-19) |
| TD-09 | The page baselines have not been recorded in the canonical environment | Phase 6 review (2026-09-19) | The `visual-pages` CI job can pass | Closed in Phase 7 review (2026-09-19) — 20 baselines recorded, `visual` / `visual-pages` green on main |
| TD-10 | Outbox: the desk's own signals and the receipt trigger are acknowledged, not consumed | Phase 7 implementation (2026-09-19) | A desk push channel (desk signals) and Phase 8 (receipts) | Open |
| TD-11 | Client TOTP enrolment does not exist, so client-side destination management is desk-only | Phase 7 implementation (2026-09-19) | A client managing their own bank accounts or wallets, or granting quote-acceptance authority | Closed (2026-10-05) |
| TD-12 | Receipts are proved by hash, not stored: no object store, and PDF printing is opt-in | Phase 8 implementation (2026-09-20) | A deployment that must serve a receipt without re-rendering it, or print PDFs | Code ready (2026-10-05, E2, migration 0032); production bucket and retention period are owner inputs |
| TD-13 | New page baselines have not been recorded in the canonical environment | Phase 8 implementation (2026-09-20) | The `visual-pages` CI job can pass | **Closed on the PR branch (2026-10-09):** all 35 recorded natively by the canonical workflow (run 37984062022, `ede3374`); CI's compare-only `visual-pages` passes 35 of 35 at `15f8d5b` (run 37984995668). The emulated local recording (`dfc327c`) was wrong on every page and is gone |
| TD-14 | Reconciliation is a manual statement import; there is no recurring job | Phase 8 implementation (2026-09-20) | A bank feed or statement drop that arrives without an operator | Open |
| TD-15 | The public site cannot be edge-cached while its CSP nonce is per-request | Phase 9 implementation (2026-09-20) | The public site needs to be served from a CDN | Open |
| TD-16 | The backup/restore drill has never been run against real infrastructure | Phase 9 implementation (2026-09-20) | Production launch (launch checklist) | Open — point-in-time recovery drill built and **passed on the local reference stack** (2026-10-06, E4); never run on the chosen platform (D-06 open) |
| TD-17 | Audit seals are written but never exported off-site | Phase 9 implementation (2026-09-20) | Production launch (launch checklist) | Code ready (2026-10-06, E4, migration 0034; tested against MinIO under Object Lock); the production bucket and its retention are owner inputs |
| TD-18 | `CLIENT_BANK_CHANGED` is detected but cannot be resolved by moving the trade to a new destination | Audit (2026-09-25) | A client replacing a destination while one of its trades is open | Closed (2026-10-05, migration 0028) |
| TD-19 | `refund_excess` (partial refund of an overpayment) does not exist; the completion predicate does not net refunds | Audit (2026-09-25) | The desk needing to return part of an overpayment and still complete the trade | Closed (2026-10-05, migration 0028) |
| TD-20 | The OWNER-grant second approval is nominal: the requester names the approver | Audit (2026-09-25) | Any path that exposes `assignOperatorRole` (none does today) | Closed (2026-10-05, migration 0027) |
| TD-21 | A trader's Security Reserve cannot be applied to an obligation the trader leaves unsettled | Traders (2026-09-27) | Traders providing real money | USDT side closed (2026-10-05, migration 0029); INR side held only — conversion and recovery terms open (owner) |
| TD-22 | The trader programme's agreement, tax treatment and counterparty checks have not been reviewed | Traders (2026-09-27) | Traders providing real money | Open |
| TD-23 | The Traders screens have no page baselines, and the client shell changed around them | Traders (2026-09-27) | The `visual-pages` CI job can pass | **Closed on the PR branch (2026-10-09):** captures and fixture (`b23b226`), baselines recorded natively (`ede3374`), CI's compare passes on them (run 37984995668) |
| TD-24 | A trader cannot ask to change its registered bank account or wallet in the product | Traders (2026-09-27) | A trader replacing a destination without the desk's usual channel | Closed (2026-09-28) |
| TD-25 | INR has no physical balance reading: the desk's bank confirmation is the only evidence an INR payout is covered | Production hardening B2 (2026-10-05) | A bank balance or statement feed (TD-14) | Open |
| TD-26 | Funding coverage cannot follow a custody sweep (`funding.relocate` specified, not built): money is paid only from the address it arrived at | Production hardening B2 (2026-10-05) | A custody provider that sweeps deposit addresses on its own, or a desk that consolidates before paying out | Open |
| TD-27 | The release images are about 1.8 GB each: the production-dependency prune does not take effect | Production hardening E3 (2026-10-06) | Image pull time or registry cost matters (a first deployment does not need it) | Open |
| TD-28 | A deposit at the shared reserve address that no trader can be credited with automatically has no desk resolution in the product | D-17 (2026-10-10) | The first such deposit (a trader sending from an unregistered wallet, or two traders with one wallet on file) | Open — the money is safe in suspense with a case |
| TD-29 | The public site still says the desk onboards clients, although clients now open their own accounts | D-17 (2026-10-10) | Before the self sign-up is announced | Closed (2026-10-12) — "Open an account" leads to the workspace gateway everywhere the question comes up |
| TD-42 | A reserve withdrawal still needs a person to send it from custody, record it and confirm it | ADR 0024 (2026-10-30) | Traders withdrawing often enough for the desk to notice | Open — the owner decides whether the reserve moves to signer-held GasFree accounts (TD-41) |
| TD-44 | A client's receipt does not show the network it paid as its own line (ADR 0028) | ADR 0028 (2026-11-09) | A client asking why its rupees are more than its USDT at the rate | Open — add the line to the receipt snapshot (a new snapshot version) and its PDF |
| TD-45 | A trader cannot register its own UPI ID: UPI is paid to the account's own UPI address, whose support in every UPI app is unverified | Launch audit (2026-11-10) | The first UPI payment a client's app refuses; a trader asking where to enter its UPI ID | Resolved — ADR 0029 (2026-11-10): registered UPI IDs, verified by a person; nothing pays to the account address |
| TD-46 | A client has no Telegram alerts for its deal — only the inbox and email | Launch audit (2026-11-10) | Clients missing their time to pay with the page closed | Closed (ADR 0033): `P2P_PAY_NOW` and `P2P_PAYMENT_SENT` go to the client's Telegram and Web Push |
| TD-47 | The deposit scanner reads every watched address one after another, each a provider round trip; the watched set grows with deals (a week of cooldown per deposit address) | Worker cost audit (2026-11-22) | `tron_scan` runs approaching a minute, or detection latency a person notices | Open — bounded parallel reads per address with the cursor still at the lowest proof; measure first (`apps/worker/test/worker-cost.bench.test.ts`) |
| TD-48 | Production's queue keeps ~4,100 permanently failed rows of past cron runs | Worker cost audit (2026-11-22) | Someone reading the queue, or the rows' storage | Open — owner's decision: classify with `scripts/worker-diagnostics.ts`, export, then remove the superseded ones (RUNBOOKS `queue-failed-rows`); nothing to replay |
| TD-49 | Bhai Pot's tables (migration 58) stay in the database after the feature was removed | Bhai Pot withdrawn (2026-11-30) | The next migration | Closed — migration 0061 drops them |
| TD-50 | A deal account used again reads a late transfer from an earlier client as the new deal's deposit: it raises a case by amount or, for a client with registered wallets, by sender, but is not refused by sender alone | ADR 0038 (2026-11-30) | The first such case; or the owner shortening the accounts' rest below a week | Open — refuse a deposit to a reused account from a wallet an earlier deal's client used there, before it is counted |
| TD-51 | A Bring a bhai withdrawal is sent by a person from the hot wallet and recorded by hand | ADR 0039 (2026-11-30) | Withdrawals waiting longer than a day | Open — send `bhai_payout` REQUESTED from the hot wallet in the worker, under a daily cap, recording the transaction itself |
| TD-52 | ~~A trader's escrow counts only from its registered wallet~~ (closed 2026-12-14, ADR 0054 §2.6: an order's escrow counts from any wallet but INRP2P's or another person's on file); a reserve still counts only from the registered wallet (FI-83, a shared address); and a desk cannot be opened before approval | ADR 0040 (2026-12-01) | A study of real applicants shows either is where they stop |
| TD-53 | Bhai does not know a trader's order is paused: `hold` is in the client's trade projection, not in the trader's | ADR 0041 (2026-12-01) | A trader asking Bhai why a paused order does not move | Open — add `onHold` to `traderOrderDetail`, then to `traderDealFacts` |
| TD-54 | Bhai hears Hindi in Latin letters (Hinglish) by rule; Devanagari only through the model | ADR 0041 (2026-12-01) | Questions typed in Devanagari reaching the desk with rules-only answers | Open — add Devanagari forms to the scripts' `hear` once real questions show which |

## TD-01 — Better Auth schema warning for `auth_rate_limit.last_request`

**Observed.** Better Auth 1.7.5 declares `rateLimit.lastRequest` as `number`; migration 0006 stores `auth_rate_limit.last_request` as PostgreSQL `bigint` (epoch milliseconds do not fit `integer`). Better Auth's schema comparison logs a type-mismatch warning. The migration planner integration test still reports nothing to create or add, and the Phase 1 auth integration tests pass.

**Risk.** Log noise that can hide a real schema drift warning; node-postgres returns `bigint` as a string by default, so the library relies on implicit coercion for this field.

**Resolution (to do).** Keep `bigint` in the database (the value is epoch ms). Either register a Kysely/pg type parser for this column so the adapter returns a number, or map the field via Better Auth's schema `fieldName`/type options, then assert in the Better Auth schema integration test that the planner emits **no warnings** for `auth_rate_limit`. No change to rate-limit windows, limits or keys.

**Closed (2026-10-05).** Reproduced on Better Auth 1.7.5 by listening to the planner's logger: "Field last_request in
table auth_rate_limit has a different type in the database. Expected number but got int8". Better Auth itself
declares the field `number` with `bigint: true` (it creates `bigint`, and its rate limiter converts a bigint read back
to a number), so the column is exactly what it requires; the warning came from its planner comparing the introspected
type name `int8` against a list that holds `bigint` but not `int8`. Fixed where it is wrong: a pnpm patch
(`patches/better-auth@1.7.5.patch`, declared in `pnpm-workspace.yaml`) adds the PostgreSQL type names (`int8`, `int2`,
`float4`, `float8`) to the planner's number list — nothing at runtime changes, and no warning is silenced. The auth
pool parses int8 as a number. `packages/identity/test/auth.int.test.ts` asserts the planner hears **nothing** at warn
level for either surface and that `last_request` round-trips as epoch milliseconds; re-check (and drop) the patch on
every Better Auth upgrade.

## TD-02 — Cross-surface operator → client OTP rejection causes an internal Better Auth null-session error

**Observed.** An operator identity attempting client email-OTP sign-in is correctly denied: no client session is created and the request fails. The denial is implemented in `packages/identity/src/auth/config.ts` `sessionCreateGuard` (`databaseHooks.session.create.before` returns `false` when `auth_user.kind` ≠ surface). Better Auth then proceeds with a null session and fails internally instead of returning an expected client error. The current test (`packages/identity/test/auth.int.test.ts` "an operator email cannot sign in through client OTP") only asserts status ≥ 400 and that no client session exists.

**Invariant that already holds and must be kept.** No session is ever created for a cross-surface attempt (application guard + database trigger `IX020` rejecting a session whose surface does not match the user kind); operator and client surfaces stay isolated (`SECURITY.md`, `ARCHITECTURE.md §7`).

**Resolution (to do, before production client auth).** Keep the session guard and the `IX020` trigger as defence in depth, and add a surface check before session creation (a `before` hook on `/sign-in/email-otp` and `/email-otp/send-verification-otp` resolving the user kind) that returns a controlled 4xx (`403` with a generic, non-enumerating error body — same response shape as an invalid code) without creating a session. Tests to add: operator email → client OTP verify returns the controlled 4xx; no `auth_session` row is inserted; no `Set-Cookie`; a `session.failed` audit event recorded once; response body and timing do not reveal that the address belongs to an operator.

**Closed (2026-10-05).** Reproduced: an operator address on the client `sign-in/email-otp` got HTTP 500 with no body,
and the client surface had first emailed that operator an OTP. A client-surface before hook now resolves the address
on `/email-otp/send-verification-otp`, `/sign-in/email-otp`, `/email-otp/verify-email` and
`/email-otp/check-verification-otp`: an address that is not an active client's (operator, disabled) gets no code and no
session, and exactly the response an unknown address (`{success:true}`) or a wrong code (the plugin's own
`INVALID_OTP`, 400) gets; each refusal is audited once (`session.failed`, `NOT_A_CLIENT_ADDRESS` — under `error`, since
the audit redactor masks any key named `code`, which had also erased the reason from every earlier `session.failed`).
The session guard and IX020 remain. Test: `auth.int.test.ts` (same status and body as the baselines, no OTP sent, no
cookie, no `auth_session`, two audit rows).

## TD-03 — Production key-encryption key (KMS) adapter

**Observed.** Bank account numbers (client and exchange INR accounts) and contact phone numbers are envelope-encrypted by `packages/adapters` `createFieldProtector` (fresh AES-256-GCM data key per value, wrapped by a `KeyEncryptionKey`, AAD bound to the field and owner). The only `KeyEncryptionKey` implementation is `LocalKeyEncryptionKey`, which holds the 32-byte KEK in process memory. It is intended for development and tests.

**Risk.** Using the local KEK in a real deployment would put key material in application configuration, contrary to ARCHITECTURE §8 (data key wrapped by cloud KMS).

**Resolution (to do, before any deployment with real data).** Implement a KMS-backed `KeyEncryptionKey` for the chosen hosting provider (wrap/unwrap via KMS API, key id recorded in each sealed value), load the HMAC lookup key from the secret manager, and add a startup check that refuses `LocalKeyEncryptionKey` when `NODE_ENV=production`. Rotation keeps previous KEKs readable through `previous` (already supported and tested).

**Code ready (2026-10-05); production gate still BLOCKED on the owner.** `AwsKmsKeyEncryptionKey`
(`packages/adapters/src/aws-kms.ts`): `Encrypt`/`Decrypt` on one symmetric KMS key over the HTTPS API with SigV4 (the
signer matches AWS's published examples), the encryption context `{app: inrp2p, purpose: field-data-key}` bound to
every wrapped data key, the key ARN required (no aliases) and checked on every answer, credentials from the
environment / task role / instance role, bounded retries for throttling and server errors, immediate refusal for
access-denied or invalid-ciphertext, and no plaintext fallback. `fieldProtectionFromEnv` (web and worker): rotation
through `INRP2P_KEK_PREVIOUS`; with `INRP2P_ENV=production` the process refuses a locally held key (current or
previous), a missing configuration, or the repository's own test keys. Tests: `packages/adapters/test/aws-kms.unit.test.ts`.
**Still needed (owner):** the cloud account, a KMS key in it, the application roles with the minimal policy in RUNBOOKS
`field-encryption-keys`, and a run against it on staging. Hosting is not chosen (DECISIONS); if it is not AWS, the
provider needs its own adapter behind the same port.

## TD-04 — No email provider for acceptance codes

**Observed.** Acceptance codes are generated, sealed and queued for delivery by `packages/quotes` (`acceptance_otp.deliver` outbox event → `acceptanceCodeHandler` → `NotificationAdapter`). The only adapters that exist are `UnconfiguredNotificationAdapter`, which throws on every send, and the test fake. The worker wires the unconfigured adapter, so a queued code fails delivery and stays visible as a failed outbox delivery; it is never logged and its sealed copy is erased when the challenge closes.

**Risk.** Link acceptance cannot complete in any environment until a provider is bound. This is deliberate for Phase 3 (a silent or logging adapter would put codes in logs, contrary to SECURITY §2.3), but it is a launch blocker for the client link flow.

**Resolution (to do, before link acceptance is enabled anywhere).** Implement a `NotificationAdapter` for the chosen transactional-email provider (template carrying only code, quote reference and expiry; no amounts, bank or wallet details), load its credentials from the secret manager, record the provider message id on `otp_delivery` (already supported), and add an integration test that a provider failure leaves the challenge PENDING and the outbox delivery retryable without regenerating the code. The same wiring needs the KMS-backed key from TD-03, since the worker must open the sealed code to send it.

**Widened at Phase 7 (2026-09-19).** The same missing provider now blocks three things rather than one, and all
three fail the same way — loudly, never into a log:

* **Acceptance codes**, as above.
* **Client sign-in.** The client product authenticates with a code to a known address (SECURITY §2.2). With no
  provider the sender throws, so nobody can sign in to the client app in a deployed environment. The only
  alternative is `INRP2P_CLIENT_OTP_SINK_FILE`, a test-only file sink that the runtime **refuses outright when
  `INRP2P_ENV=production`** and that is off unless a path is named; the end-to-end and page-visual runs use it so
  they can sign in through the real form rather than forge a session row.
* **Client notification emails.** `clientNotificationEmailHandler` carries the in-app inbox's own words to the
  client's verified addresses. It is registered **only** when a provider exists (`isNotificationProviderConfigured`),
  because a handler that throws on every send fails its event, and an unconfigured deployment would retry and
  eventually fail every client event it emits — taking the working in-app channel down with it. The worker says so
  at startup: *client notifications: in-app only — no email provider is configured (TD-04)*.

**Resolution (unchanged in shape, wider in scope).** One `NotificationAdapter` implementation closes all three:
`sendAcceptanceCode`, `sendClientNotification`, and the client sign-in sender in
`apps/web/src/server/client-otp.ts`. Until it exists, the in-app inbox is the client's only channel and the file
sink is the only way to sign a client in outside production.

**Code ready (2026-10-05, production task E1).** `ResendNotificationAdapter` / `ResendEmailClient`
(`packages/adapters/src/resend.ts`), chosen from the environment (`notificationAdapterFromEnv`: `RESEND_API_KEY`,
`RESEND_FROM`; production refuses a non-HTTPS endpoint) and used by the worker for acceptance codes and client
notifications and by the web app for sign-in codes. Each send carries an `Idempotency-Key` from its delivery row
(`otp-delivery/{id}`, `client-notification-email/{id}`), a per-attempt timeout and a few backed-off retries; success is a
provider message id and nothing else (an answer without one is `PROVIDER_AMBIGUOUS`, retried); a refusal is permanent;
errors carry a code, never the message, the code inside it, the address or the key. An acceptance code is sent under
the lock of its delivery row, so closing its challenge either waits for a send under way or erases it first — a
superseded, closed or expired code is never sent — and a failed send leaves it sealed. Client emails have one
delivery row per recipient (migration 0031): SENT only with the provider id, FAILED on refusal or after eight
attempts, otherwise PENDING and retried by the outbox; `email_sent_at` only when every recipient has it. Health:
`acceptance_codes_undelivered`, `email_deliveries_failing` → RUNBOOKS `email-delivery`. Tests:
`packages/adapters/test/resend.unit.test.ts` (against a local server behaving like the provider: headers, one email per
key across a timeout, retries bounded, ambiguous answer, refusals not retried, no secret in errors),
`packages/quotes/test/delivery.int.test.ts`, `packages/notifications/test/email.int.test.ts`.

**Not done here.** An inbox check against the real provider in staging (gate 2, **NOT RUN** — no staging or provider
account exists in this workspace); the production Resend account, its verified sending domain (SPF, DKIM, DMARC) and
the API key in the secret manager (gate 3, owner inputs).

## TD-05 — No TRON provider behind the chain verifier

**Observed.** Phase 4 confirms a USDT movement only through the `ChainVerifier` port (FI-24: solidified block, `SUCCESS` receipt, configured contract, expected destination, recorded amount, and — at or above the D-05 threshold — at least two providers). The only implementations are `UnconfiguredChainVerifier`, which throws on every lookup, and the in-memory `FakeChainVerifier` used by tests. Block scanning, cursors, reorg handling and automatic detection are Phase 5.

**Risk.** Until a provider is bound, no USDT first leg and no USDT payout can be confirmed in a deployed environment; INR settlement works. This is deliberate — an operator's word must never confirm an on-chain transfer — but it is a launch blocker for anything involving real USDT.

**Resolution (to do, Phase 5).** Implement `ChainVerifier` over two independent TRON providers (full node + an indexer), with the USDT contract and the dual-provider threshold from configuration, plus the scanner and its cursor. Keep the port boundary: the confirmation rules stay in `packages/settlement`, so Phase 5 changes where the facts come from, not what is required of them.

**Closed (Phase 5, 2026-09-18).** `packages/adapters` now carries `TronHttpProvider` (TronGrid-compatible) and `DualProviderChainVerifier`, which returns the providers that reported identical facts in `TransferReceipt.agreedBy` together with their distinct independence groups in `agreedGroups`; `packages/settlement` measures the D-05 quorum on the **groups**, so agreement is a property of the answer rather than of the configuration, and two adapters onto one operator can never form a quorum. `packages/scanner` adds the cursor, detection, confirmation and orphan jobs, wired into the worker by `chainMonitoringFromEnv`, whose state (DISABLED / READY / DEGRADED / UNCONFIGURED) the worker reports rather than no-opping silently. What remains is deployment configuration (the endpoints, keys and contract address are environment values, and the launch checklist still carries "TRON dual provider configured; scanner lag alert tested") plus TD-07 below.

## TD-06 — No tooling for a deliberate historical backfill

**Observed (narrowed at the Phase 5 review).** Ordinary recovery is no longer debt: a run reads a bounded window starting at the cursor minus the rescan overlap and advances the cursor only across what it processed, so a worker that was offline for any length of time walks the entire gap window by window (`packages/scanner/test/scanner.int.test.ts`, "catches up across a gap far wider than the overlap"). What is still missing is reaching **behind** the cursor on purpose: a historical import, or a watched address that was added after funds arrived at it. Today the only route is `crypto.submit_tx_for_verification`, one transaction at a time.

**Risk.** Operational only: nothing is lost (the chain keeps the history and `(network, tx_hash, log_index)` makes re-detection idempotent), but importing an old range is manual.

**Resolution (to do).** A `chain.backfill` system command taking an explicit block range and address set, running the same detection step, audited, and refusing ranges above the solidified head. The cursor stays monotonic; a backfill never rewinds it.

**Closed (2026-10-05, production hardening A3, migration 0024).** `chain.backfill_request` (`chain:backfill`, ⧗,
OWNER/FINANCE) records a backfill: an explicit block range (at or below the solidified head the scanner last
recorded, at most 2,000,000 blocks) and up to 200 addresses, each of which must be one of the exchange's own deposit
addresses or treasury wallets, with a reason. The `tron_backfill` job reads one bounded slice a minute through the
scanner's own `readAddress` + `detect` path (attribution by address, one idempotent step per chain event) and moves
the backfill's own `next_block` only as far as every address was proved read; the database refuses a backwards move
(IX081) and a second running backfill. The main cursor is never touched. Requests, progress and completion are
audited; the USDT screen lists backfills. Tests: `packages/scanner/test/hardening.int.test.ts` (a deposit far below
the cursor is found and attributed, the cursor does not move, a second pass records nothing twice; RBAC, step-up,
live-edge, stranger-address, range and one-at-a-time refusals; cancel). Runbook: `chain-backfill`.

## TD-07 — The provider smoke gate has never been executed

**Observed.** `TronHttpProvider` is tested against recorded TronGrid-shaped JSON (`packages/adapters/test/tron.unit.test.ts`), and the scanner is tested end to end against `FakeTronProvider` over a fake chain. The Phase 5 review added the real gate — `scripts/tron-smoke.ts`, run by `pnpm smoke:tron` or the manual `tron-smoke` GitHub workflow — which checks connectivity, canonical parsing, identical facts across two providers, the finality line and the real `DualProviderChainVerifier` decision for one known transaction with expected sender, destination and amount.

**Status: NOT RUN.** The gate has never been executed against real providers. The development environment that built Phase 5 has no chain access and no provider credentials, and the workflow is deliberately outside CI (it needs secrets and a live network). Running it requires a person with testnet or mainnet endpoints from two different operators.

**Risk.** A provider whose payloads differ from the fixtures fails loudly (every field is parsed and validated — an unreadable answer raises rather than becoming a missing fact), so the failure mode is "the scanner stops", not "money is misread". Still, that failure would first appear in a deployed environment.

**Resolution (to do, before real USDT).** Configure the `tron-smoke` workflow's environment with two genuinely independent endpoints (the gate refuses two providers declaring the same independence group), a reference transaction and its expected facts, run it, and record the result here. **Phase 5 is not fully closed until this gate has passed against real configured providers.**

**Updated 2026-10-05 (production hardening A1–A3).** The fixtures the gate was designed against were not the
documented wire formats: a receipt log's `address` is 20-byte hex without the `41` prefix, and the account TRC20
history carries no block number and no log index. The adapter now parses the documented shapes (and the gate itself
was the first place they would have failed in a deployed environment). The gate also exercises the scanner's real
path — the destination's history around the transaction's block, every page and receipt, the right log index — and
writes a secret-free JSON report (`INRP2P_SMOKE_REPORT_FILE`: environment, time, expected facts, finality, agreement
groups, every check). A dry run against two in-memory TronGrid-compatible nodes passes and a facts mismatch fails it
(`scripts/test/tron-smoke.unit.test.ts`); that proves the gate, not the providers. **Status stays NOT RUN** until a
person with two real independent endpoints runs it (docs/PRODUCTION_HARDENING.md A3).

## TD-08 — Visual regression compares stories, not the pages an operator sees

**Observed.** The operator validation baselines (`validation-operator-desk--*`) were recorded in Phase 1.5 from Storybook stories: hand-built compositions of the design system that stand in for the desk, the clients list, rates, INR accounts, USDT treasury, P&L, quote creation, partial settlement and an exception trade. Phase 6 built the real pages, which assemble the same components from `packages/desk` read models. Nothing compares a screenshot of `/`, `/orders`, `/rates`, `/inr`, `/usdt` or `/clients` as rendered by the built app against a baseline. The end-to-end run asserts behaviour and figures, not layout, and a visual regression in a page — a panel overflowing, a column collapsing at 1440px, a number wrapping mid-figure — would pass every gate.

**Risk.** Presentation only: no financial or security semantics depend on it. The failure mode is a desk that looks wrong or becomes hard to read after an unrelated change, found by an operator rather than by CI.

**Resolution (to do).** Capture the operator pages from the end-to-end run's own seeded world, in the canonical Playwright environment, and compare them the way the component baselines are compared — same image, same platform, same fonts, metadata recorded in `ENVIRONMENT.json`, update only through the deliberate baseline workflow (`docs/VISUAL_BASELINES.md`). The seeded world is already deterministic except for time and identifiers, so the capture needs a frozen clock and stable references before the pixels are stable enough to compare. Keep the Storybook baselines: they cover states the seeded world does not reach.

**Closed (Phase 6 review, 2026-09-19).** `apps/web/visual` captures eleven states of the built product — desk
with strip and grouped queue, trade context panel, payout panel with the payer selector on a direct route,
blocking exception, Orders, Rates with route positions, INR, USDT with the deposit pool and scanner state,
Clients, the command bar and the step-up dialog. The fixture world freezes the business clock for the whole
database, so references and business timestamps are identical on every run and on any day; the few columns that
follow the wall clock by design are pinned, and the one remaining wall-clock string is rewritten before capture.
Every other pixel is compared. The canonical environment and its guard now live once in `@inrp2p/visual`, shared
with the component suite; CI job `visual-pages` is compare-only, and recording happens only through the manual
**Visual baselines (canonical update)** workflow (job `record-pages`). Recording those baselines for the first
time was TD-09, closed at the Phase 7 review.

The suite paid for itself before it had a baseline: it found three layout defects (the strip stretched down the
whole workspace, its wrapped second line separated by a hole, the queue sliding under an open panel) and two
glyphs rendered by a system font (`◗` in the sidebar, `⧗` on step-up actions), all fixed in the same change.

## TD-09 — The page baselines had never been recorded

**Observed (at the time).** `apps/web/visual` was complete: the fixture world, the determinism, the captures,
the compare-only CI job (`visual-pages`) and the recording job in the manual baseline workflow (`record-pages`).
`apps/web/visual/__screenshots__` held no PNG and no `ENVIRONMENT.json`, so the guard refused the comparison
with "No canonical baselines" and the `visual-pages` job failed.

The environment that built this could not record them: pulling
`mcr.microsoft.com/playwright:v1.56.1-noble` is refused by the organization's egress policy (`mcr.microsoft.com`,
`registry-1.docker.io` and `ghcr.io` all answer `connect_rejected` on CONNECT), and baselines recorded anywhere
else are not comparable — which is exactly what `docs/VISUAL_BASELINES.md §1` exists to prevent. The suite was
instead proved with the self-check path (§2): eleven captures, reproduced pixel-for-pixel against a freshly
re-seeded database.

**Risk.** CI was red on `visual-pages` until the baselines existed. That was the intended failure mode — the
alternative, a job that records what it finds, is how a wrong baseline becomes the reference — but it did mean
the pages were not yet protected from visual regression.

**The component baselines needed the same run.** That change added one story (`Operator/StepUpMark`, for the drawn
step-up marker), so `packages/ui`'s baseline count no longer matched its `ENVIRONMENT.json` and the `visual` job
failed too until it was re-recorded. One dispatch covered both: `record` and `record-pages` run together.

**First attempt (2026-09-19): `record` passed, `record-pages` failed before any capture.** The desk started and
reported ready, and the harness could not reach it: `did not become ready at http://localhost:3220/sign-in`. The
harness bound and browsed the *name* `localhost`, which a container resolves — to `::1`, to `127.0.0.1`, or to
both in an order that need not agree between the server's `listen` and the client's `connect`. Fixed in the
harness only: one literal IPv4 loopback address for the bind, the desk's own `DESK_HOST`, the origin its auth
trusts and the address each suite browses, plus a readiness check that now reports the last status or transport
error, the attempts, the elapsed time and the server's own output instead of one opaque line. No product, domain
or UI semantics changed, and no origin or host check was loosened — they were made to agree
(`apps/web/test/harness.unit.test.ts`).

**Second attempt (run `35434518680`): the desk started, all eleven screenshots were written, and the compare
step that follows found none of them.** The reporter built its expected set from `test.info().annotations` in
`onBegin`, which runs *before* any test — so the set was empty, every freshly recorded baseline was deleted as
stale, and metadata was written claiming zero baselines. The expected set is now a static manifest
(`apps/web/visual/captures.ts`, the eleven canonical names) shared by the suite and the reporter, an incomplete
set is refused instead of blessed, and `apps/web/test/visual-manifest.unit.test.ts` holds both halves: the
manifest and the suite agree in both directions, and a successful update keeps the eleven, drops only what the
manifest no longer names, counts eleven in `ENVIRONMENT.json` and leaves a set the next compare run accepts.

**Phase 7 widened the same run, and did not change its shape.** The page suite now covers **twenty** states, not
eleven: the nine new ones are the client product's own screens (Exchange with a firm quote counting down, a trade
awaiting the client's USDT, a trade paying out, a settled trade, History, Accounts, Notifications) and the public
quote link on a phone, before and at the code step. They are captured in the same canonical environment, from the
same fixture world, under a session the product itself issued. The self-check path proved all twenty reproduce
pixel-for-pixel against a freshly re-seeded database, which left one dispatch between the suite and a baseline.

**Closed (Phase 7 review, 2026-09-19).** Canonical baseline workflow run
[`35448728745`](https://github.com/Gatsby01k/INRP2PEXC/actions/runs/35448728745) passed both jobs — `record` for
the components and `record-pages` for the pages — and its reviewed baselines were merged into `main`.
`apps/web/visual/__screenshots__` now holds **20** PNGs and an `ENVIRONMENT.json` recorded in the canonical
environment (`mcr.microsoft.com/playwright:v1.56.1-noble`, linux/x64, Playwright 1.56.1, Chromium
141.0.7390.37, `gitSha b07a738`, `baselines: 20`), and `packages/ui/visual/__screenshots__` was re-recorded in
the same dispatch.

Ordinary CI on the resulting `main` (`66cc214`), run
[`35449053191`](https://github.com/Gatsby01k/INRP2PEXC/actions/runs/35449053191), is green on every job,
including compare-only `visual` and `visual-pages`. Nothing in the code changed to close this: the third
dispatch recorded what the second one had already proved reproducible.

Both products' pages are now protected from visual regression by the same gate as the components. This item
stays closed; the next change that alters what a page looks like goes through the same one-run update path
(`docs/VISUAL_BASELINES.md §5`).

## TD-10 — The desk's own signals and the receipt trigger are acknowledged, not consumed

**Observed.** The outbox dispatcher refuses to mark an event dispatched when no handler claims it — "an event
nobody handles is a wiring bug" — which is how this was found: `desk.new_request`, `desk.request_needs_action`,
`desk.quote_rejected`, `desk.acceptance_failed`, `desk.exception_opened`, `desk.leg_failed`,
`desk.payout_actionable`, `desk.adjustment_requested`, `desk.route_settlement_failed`,
`capacity.over_committed` and `receipt.generate` had no handler at all, so every one of them retried ten times
and failed for good. Nothing was lost — the desk's queue, the INR screen and the exception list are all derived
from the rows themselves, and receipts have not been built — but a permanently failing outbox is a bad place to
look for a real problem.

`packages/notifications/src/signals.ts` now names each type with what it is waiting for, and acknowledges exactly
those. A type that is **not** on the list still fails loudly, which is the behaviour worth keeping.

**Risk.** None to money or to the desk's work today; the signals carry no information the screens do not already
read from the rows. The debt is that two real features are named but not built.

**Resolution (to do).** A desk push channel (the `desk.*` signals and `capacity.over_committed` become something
an operator is actually told, rather than something they find by looking) and Phase 8's receipts
(`receipt.generate`). Each one removes its types from the acknowledged list as it starts consuming them.

**Half closed in Phase 8 (2026-09-20).** `receipt.generate` now has a real handler: `receiptHandler` from
`@inrp2p/reporting` takes the snapshot, issues the receipt and records its hashes, and the worker runs it. It has
left `ACKNOWLEDGED_SIGNALS`, so a failure to issue a receipt is now a failing outbox delivery that retries —
which is what it should always have been. The `desk.*` signals and `capacity.over_committed` are still
acknowledged and still waiting for a push channel; this item stays open for them.

## TD-11 — Client TOTP enrolment is not built, so sensitive client-admin actions cannot be performed by a client

**Observed.** SECURITY §2.2 specifies optional TOTP per client user, **required** for a `CLIENT_ADMIN` adding or
archiving a bank account or wallet (D-08) and for granting or revoking `can_accept_quotes`. The domain enforces
it: `authorizeClientAdmin` raises `MFA_ENROLLMENT_REQUIRED` without an enrolled authenticator and
`STEP_UP_REQUIRED` without a fresh verification. What does not exist is the enrolment: `clientAuthOptions`
carries the email-OTP plugin and no `twoFactor` plugin, so a client user has no way to enrol an authenticator and
no endpoint to verify one against. There is therefore no code a client could type that would satisfy the rule.

**Consequence, and what Phase 7 did about it.** The client Destinations screen (`/destinations`; Accounts until
2026-09-27, and `/accounts` still redirects there) shows destinations and says plainly that changes are made with
the desk; there are no add/archive controls and **no client server actions** for them.
An action that every call would refuse is not a smaller gap than no action — it is the same gap with an attack
surface. Destinations are managed today by operators through `client_bank:add` and `client_wallet:manage` (both
⧗), which is what every fixture and every test already does, and which D-08 allows.

**Risk.** Product completeness only. No rule is weakened: the commands still refuse, and the desk path is fully
audited. What a client cannot do is act on their own destinations without the desk.

**Resolution (to do).** Add the `twoFactor` plugin to the client Better Auth configuration with its own issuer
and enrolment flow (an Account screen: enrol, verify, recovery), keep `skipVerificationOnEnable: false`, decide
deliberately whether client users may use trusted devices (operators may not), then bring back the client
destination actions and the `can_accept_quotes` grant behind the existing step-up dialog. The RBAC and command
side needs no change — it has been waiting for this since Phase 2.

**Closed (2026-10-05).** Client Better Auth carries `twoFactor` (`allowPasswordless`, `skipVerificationOnEnable:
false`, account lockout, no trusted devices). A before hook allows setting one up only within ten minutes of signing
in, refuses `two-factor/disable` and `get-totp-uri` on the client surface, and new recovery codes without a fresh
step-up; an after hook records each verified code (or recovery code) as the session's step-up — on the rotated session
when enrolment replaces it. The Destinations screen sets up the authenticator (key and recovery codes, then the first
code) and gives a `CLIENT_ADMIN` adding/archiving bank accounts and wallets and the `can_accept_quotes` toggle, through
the existing step-up dialog; the domain commands were already guarded. A lost authenticator: `client_user.reset_mfa`
(OWNER/SUPPORT ⧗, reason; ends the user's sessions) — RUNBOOKS `client-authenticator-lost`. The desk sign-in now walks an
operator without an authenticator (e.g. the bootstrapped first OWNER) through setting one up with the password just
typed; there was no enrolment screen for operators either. Tests: `auth.int.test.ts` (enrol, rotation, refusals,
stale session), `clients.int.test.ts` (reset).

## TD-12 — Receipts are proved by hash, not stored

**Observed.** The `receipt` table holds the canonical snapshot and the sha256 of every artifact rendered from
it — JSON, CSV, HTML — but not the artifacts themselves. `json_key`, `csv_key` and `pdf_key` exist and are
null, because V1 has no object store to put a key in. Serving a receipt regenerates it from the snapshot and
checks the result against the recorded hash; a mismatch is refused rather than served.

Separately, PDF rendering is a port with one implementation (`ChromiumPdfRenderer`) that is **off unless
`INRP2P_PDF_RENDERER=chromium` names it**, because printing needs a browser binary that a deployment has to
install and supervise. Without it the route answers 503 and names the three formats that do work.

**Risk.** Low, and deliberately shaped that way. The snapshot is immutable, the renderers are pure, and the hash
is what proves the document — so "regenerate and verify" is a stronger guarantee than "fetch what we stored",
not a weaker one. What is missing is the ability to hand someone a URL that does not re-render, and the ability
to print a PDF in a deployment that has no browser.

**Resolution (to do).** When object storage exists: write each artifact once at issue time, record its key in the
column already reserved for it, serve from storage, and keep the regenerate-and-compare path as the check that
what was stored is still what was issued. Bind a PDF renderer in the deployments that need one (a browser in the
worker image, or a rendering service behind the same port), and keep the unconfigured renderer as the default so
an environment without one refuses loudly.

**Code ready (2026-10-05, production task E2).** `S3ObjectStore` (`packages/adapters/src/object-store.ts`, the S3 API
with Signature V4: AWS S3 or a compatible store, chosen by configuration) writes once (`If-None-Match: *`; an existing
object must be the same bytes), sends `Content-MD5` and `x-amz-checksum-sha256`, and writes under Object Lock in
COMPLIANCE mode when a retention is set. With `INRP2P_RECEIPTS_BUCKET` the receipt handler stores every artifact at issue
(`receipts/{trade}/v{version}/{sha256}.{ext}`, content-addressed) and records it in `receipt_object` (migration 0032,
IX097: JSON/CSV/HTML must be the issued bytes; a PDF records the hash of its own bytes and the HTML hash it was printed
from, because a printer stamps metadata), and an hourly job stores receipts issued before. The download route — which
already scoped a client to its own receipts and refused unverifiable documents — serves the recorded **version** of the
stored object after re-hashing it; any difference is refused. The worker refuses to start with a receipts bucket that
is not versioned. Tests against a local MinIO: `packages/adapters/test/object-store.int.test.ts`,
`packages/reporting/test/receipt-storage.int.test.ts` (written once, redelivery writes nothing, a forged newer version is
not served, a locked version cannot be deleted, a store returning other bytes is refused, backfill, IX097).

**Owner inputs.** The production bucket (private, versioned, created with Object Lock), the workload role allowed to
write it, and the retention period (`INRP2P_RECEIPT_RETENTION_DAYS`) — record-keeping obligations decide it, not code.
Whether production serves stored PDFs at all is also a choice: printing needs a browser in the worker image.

## TD-13 — The Phase 8 page baselines have not been recorded

**Observed (Phase 8).** Phase 8 added two captures to the page manifest — `operator-pnl` and
`operator-statement` — and changed one page that already had a baseline: the INR screen now carries the
statement reconciliation panel.

**Closed for Phase 8 (2026-09-20).** The canonical update workflow
[`35495412975`](https://github.com/Gatsby01k/INRP2PEXC/actions/runs/35495412975) recorded the pages at
`36700c4`, and its reviewed baselines are merged: `apps/web/visual/__screenshots__` holds **22** PNGs and an
`ENVIRONMENT.json` recorded in the canonical environment (`mcr.microsoft.com/playwright:v1.56.1-noble`,
linux/x64, Playwright 1.56.1, Chromium 141.0.7390.37).

**Reopened for Phase 9 (2026-09-20).** Phase 9 adds two more captures for the public site,
`public-home-mobile` and `public-usdt-to-inr-mobile`, so the manifest now expects 24 and the committed set
holds 22. Compare-only CI reports two missing baselines until the same one-run update path is taken again. The
self-check reproduces all 24 in the development environment, which is what it is for, but it is not a baseline
(`docs/VISUAL_BASELINES.md §5`).

A related defect was fixed rather than recorded: `istToday` in `@inrp2p/inr-accounts` read `statement_timestamp()`
while the rest of the system read `inrp2p_now()`, so the INR screen printed the *wall-clock* IST day. In a
deployed database the two are identical, but in the pinned-clock fixture the page printed whatever day the
baseline happened to be recorded on — which would have made `operator-inr` fail every day after it was recorded.
Both now read the business clock.

**Risk.** CI's `visual-pages` job cannot pass until the baselines are recorded. No product risk.

**Resolution (to do, at Phase 8 review).** Dispatch the canonical update workflow, review the recorded images,
merge them, and confirm ordinary CI is green on the resulting `main` — the same one-run path that closed TD-09.

**Closed (2026-10-09, PR #1).** The canonical update workflow
([37984062022](https://github.com/Gatsby01k/INRP2PEXC/actions/runs/37984062022)) recorded all 35 pages at `f0b4d82`;
reviewed and taken in `ede3374`. CI's compare-only `visual-pages` passes 35 of 35 at `15f8d5b`
([37984995668](https://github.com/Gatsby01k/INRP2PEXC/actions/runs/37984995668)). It closes on `main` when the PR
merges and `main`'s own CI is green.

## TD-14 — Reconciliation has no recurring job

**Observed.** The plan line for Phase 8 reads "reconciliation job + manual bank statement import". The manual
import exists and is the control that matters (SECURITY §5 S7); the ledger-side reconciliation query
(`routeObligationMismatches`, FI-64) exists and is asserted by the properties suite. What does not exist is
anything that runs on a timer.

**Why it was not built.** A recurring job needs something new to read. With no bank API, the only input is a
file a person uploads, and a scheduler re-reading the files already imported would report the same answer on a
timer — activity, not information. The import is already idempotent (unique on the file's hash per account; a
case that is open is found rather than opened again), so it is ready to be driven by a job the moment there is a
feed to drive it.

**Risk.** Reconciliation happens when an operator does it, not on a schedule. A fake UTR is therefore caught at
the next import rather than within a fixed window. The audit trail records exactly when each import happened, so
the gap is visible rather than assumed.

**Resolution (to do).** Either a bank feed (an adapter that fetches statements on a schedule and hands them to
the same command) or a watched drop location, plus a Graphile Worker cron entry that runs the ledger-side
reconciliation and opens a case for anything `routeObligationMismatches` returns rather than leaving it to a
test.

## TD-15 — The public site cannot be edge-cached while its nonce is per-request

**Observed.** Every public page is `force-dynamic`, because it reads the request's CSP nonce to put on the one
inline script it serves (its structured data). A nonce is only a control if it is unpredictable and used once,
so a cached page carries a nonce that no longer matches the `Content-Security-Policy` header the viewer
received — and the browser correctly refuses the script.

**Risk.** Cost and latency, not correctness. Six small server-rendered pages are cheap, and the pages measure in
the mid-nineties on Lighthouse's throttled mobile profile as they are. It becomes a real constraint the day the
site is expected to absorb a campaign's worth of traffic from one region.

**Resolution (to do).** Serve the public pages with a **hash-based** policy instead: the structured data for a
given page is deterministic, so its sha256 can be computed at build time and named in `script-src`, leaving the
page cacheable and the nonce for the surfaces that actually need one. The desk and the client app keep the
per-request nonce — they are never cached and their scripts are not static.

## TD-16 — The backup and restore drill has never been executed

**Observed.** `scripts/backup-drill.ts` dumps, restores into a fresh database and verifies the restore — the
same migration, a ledger that nets to zero, an audit chain that recomputes, completed trades that are still
fully settled, and matching counts. The checks it runs are separated into `scripts/restore-checks.ts` and are
tested against databases corrupted in each of those ways.

What has not happened is the drill itself, against real infrastructure. It could not be run in the development
environment: the container's `pg_dump` is version 16 against a server at 18, which `pg_dump` refuses outright,
and the embedded PostgreSQL distribution here ships `initdb`, `pg_ctl` and `postgres` and no client tools. The
script takes `PG_BIN` for exactly this reason.

**Risk.** The one that matters. Every property of a backup — that it is taken, that it completes, that it can be
restored, that the restore is usable, how long it takes — is unverified until a drill runs. A backup nobody has
restored is a hope.

**Resolution (to do, before launch).** Run it against staging with client tools of the server's major version,
record the wall-clock time and the dump size, and repeat it on a schedule and after any change to the database's
shape or hosting (`docs/RUNBOOKS.md § backup-restore-drill`). Point-in-time recovery needs its own drill beyond
this one: this proves a dump restores, not that the WAL archive can roll forward to a chosen moment.

**Update (2026-10-06, production task E4).** The point-in-time drill exists and has run — on the local reference stack
only. `scripts/pitr-drill.ts` runs PostgreSQL 18.6 with continuous WAL archiving and the reference roles, migrates as
the non-superuser migrator, takes a base backup, writes before and after a target, recovers a separate server to that
target and checks it: nothing after the target and everything before it, the schema version, sign-in data, the queued
job, the chain cursor, the ledger and every journal balanced, the audit chain, grants, the production database checks
through the application and worker logins, that outgoing payments are held before any worker runs and the worker's
first heartbeat raises the restore fence, and — with the audit seals exported to a local Object Lock bucket before and
after the target — that the archive still proves the recovered trail, names the range only the lost timeline exported,
and keeps exporting. With `--image` and a production env file it starts the web image against the recovered database
and waits for production readiness. Its last run passed on 2026-10-09 at `56961d5` (base backup 0.6 s, recovery 1.2 s,
checks 0.2 s, web ready 2 s, on a small database) and each run is recorded in `backup_verification`, which
`restore_drill_age_days` watches; the dump drill now records its runs there too. Running it found three real defects:
the queue install failed under a non-superuser migrator, i.e. on every managed platform (`88b988a`); the archive's first
design required seal numbers to be contiguous, but the recovered copy's next seal was number 35 after 3 — a sequence
resumes ahead after a recovery or a crash — so every export after the first crash would have been refused; and the
archive could not continue past a restore at all (both fixed in `56961d5`). Starting the release images found a fourth:
the worker image could not start, because production imports were declared only as devDependencies (`f2bb7e1`). What
remains open is the reason this entry exists: no drill has run on the platform production will use, at production size,
with its retention configured; hosting (D-06) is still the owner's choice, and RPO ≤ 5 min / RTO ≤ 2 h are proposals
awaiting that decision.

## TD-17 — Audit seals are written but never exported

**Observed.** The audit trail is sealed hourly into a hash chain and `verifyAuditSeals` recomputes the whole
chain on demand (SECURITY §8); the health check `audit_seal_age_seconds` alarms when sealing stops. What SECURITY
§8 also requires — "seal hashes exported daily to an external write-once location" — does not exist. Every copy
of the chain currently lives in the same database as the events it attests.

**Risk.** The chain detects tampering, but an attacker with enough access to edit audit rows can re-seal them.
The export is what makes that impossible to hide: a hash written somewhere the database cannot reach is the
difference between "we would notice" and "we can prove".

**Resolution (to do, before launch).** A daily job that appends the latest seal hashes to write-once external
storage (object lock, or an append-only log service), plus a verification step that compares the exported chain
against the database's own and alarms on divergence. The data is tiny — a few hashes a day — so the work is
entirely in the destination and its credentials, not in the producing.

**Update (2026-10-06, production task E4) — code ready.** Migration 0034 records each export (`audit_seal_export`:
contiguous ranges only, matching the seals, IX099). The worker's daily `audit_seal_export` job writes every seal not yet
exported as one range to an S3 bucket under Object Lock in compliance mode, with the retention the configuration
requires in production, and refuses a bucket without versioning and Object Lock. `verifyAuditArchive` then checks the
archive's own chain, the seals here against it, and the audit events re-hashed against the archived seals — so events
rewritten and re-sealed until the database agrees with itself are still found — and reports ranges not archived in
time; each check is recorded and `audit_archive_failures` alarms on any finding. A range written but not recorded (a
crash in between) is adopted once, only if it describes the seals here. Tested against MinIO under Object Lock
(`test/integration/audit-archive.int.test.ts`). Open: the production bucket, its write role and the retention period
(owner, with legal input).

## TD-18 — A changed destination is detected but cannot be followed

**Observed.** Archiving a client's bank account or wallet now opens a blocking `CLIENT_BANK_CHANGED` case on every
open trade that captured it (SECURITY S8, `settlement/destinations.ts`), so the desk learns of it at once instead of
at payout time. The resolutions DOMAIN_MODEL §3 names are `confirm_new_destination` and `keep_original`, and neither
can succeed: a trade's destination is frozen in the insert-only `trade_economics`, payout legs refuse an archived
destination (`DESTINATION_CHANGED`), and an archived destination stays archived. Today the only way out for such a
trade is `refund_and_cancel`.

**Risk.** A trade whose client legitimately changed bank mid-trade cannot be paid; it can only be unwound. That is
safe — money never follows a destination swap silently, which is the S8 attack — but it is a dead end for an
honest client.

**Resolution (to do, needs a security decision).** A step-up, two-person `trade.change_destination` command that
records an append-only destination change for the trade (the new destination must be ACTIVE and belong to the same
client), notifies every client admin, resolves the case as `confirm_new_destination`, and is what `createPayoutLeg`
reads instead of the frozen id. Legs already PENDING on the old destination are cancelled and re-created, never
edited.

**Closed (2026-10-05, migration 0028; production task D1).** `trade.request_destination_change` (OWNER, SETTLEMENT,
FINANCE, SUPPORT ⧗; reason and how the client confirmed it) and `trade.approve_destination_change` /
`reject_destination_change` (OWNER, FINANCE ⧗, never the requester; `cancel_destination_change` by the requester).
`trade_destination_change` is append-only; `trade_economics` is untouched; `inrp2p_trade_payout_destination` is the
destination in force and the only one a payout leg may be inserted to (IX092, which also re-checks same client,
ACTIVE, receiving wallet, and nothing PENDING/PROCESSING at approval). Approval refuses while a payout is PROCESSING
(`PAYOUT_IN_FLIGHT`), cancels PENDING payout legs on the record (capacity and earmarks released), resolves the case as
`confirm_new_destination` — which the plain resolve command no longer accepts — and notifies the client
(`TRADE_DESTINATION_CHANGED`, every user of the client including its administrators; email delivery is TD-04).
Tests: `packages/settlement/test/destination-change.int.test.ts`, `packages/desk/test/desk.int.test.ts` ("where a
trade pays").

## TD-19 — Overpayments can be adjusted to, not partly refunded

**Observed.** DOMAIN_MODEL §3 lists `refund_excess` for `USDT_OVERPAYMENT`. No command implements it: a refund leg
always returns everything received (`createRefundLeg`), and completion (FI-21, trigger `inrp2p_guard_trade_completion`)
compares the client legs received with the receivable without netting refunds, so a partly refunded trade could
never complete. The desk's working paths are `adjust_trade_to_received` (re-price to what arrived, two-person) or a
full `refund_and_cancel`.

**Resolution (to do).** A `refund_excess` command limited to `received − receivable`, a refund leg of that amount,
and a completion predicate — in the command and in the trigger (new migration) — that compares received minus
refunded excess with the receivable.

**Closed (2026-10-05, migration 0028; production task D2).** `trade.refund_excess` (`settlement:create_payout`)
plans a refund leg of kind `EXCESS` — at most received − receivable less excess already planned, in flight or
returned; never on top of an unwind — to a destination named at planning (a client's ACTIVE SOURCE/BOTH wallet for
USDT, an ACTIVE bank account for INR), from where the client's money is (earmarked, FI-74; B2 checked for USDT).
`refund_leg.confirm` (⧗✱) pays only to that destination and posts the ordinary refund journal once; the first-leg
journal is not rewritten. Completion — `advanceTrade`, `payout_leg.confirm` and the trigger restated in 0028 —
compares received less excess *confirmed* back with the receivable; IX093 caps excess refunds at commit. Unwind legs
(`UNWIND`, or no kind for legs before 0028) keep the pay-out-or-refund exclusivity; an excess does not block the
payout. Tests: `packages/settlement/test/excess-refund.int.test.ts`.

## TD-20 — Granting OWNER names a second approver instead of obtaining one

**Observed.** SECURITY §3 requires another OWNER's approval (✱) to grant OWNER once more than one OWNER exists.
`assignOperatorRole` (`packages/identity/src/rbac/assign-role.ts`) enforces this by checking that the payload's
`approverUserId` is some other active OWNER — but that OWNER never acts: they do not sign in, step up, or even learn
of it. Nothing in the web app, the worker or `scripts/` calls the command today, so the gap is latent.

**Resolution (to do, before any operator-administration surface ships).** Split the grant into a request (OWNER A,
⧗) and an approval (OWNER B, ⧗, in B's own session), the same shape as `adjustment.request` / `adjustment.approve`,
with the approver taken from the approving session and never from a payload.

**Closed (2026-10-05, migration 0027).** `identity.request_owner` (OWNER A, ⧗) and `identity.approve_owner` (another
active OWNER, ⧗, in their own session; the approver is the session's operator and the grant happens in the approving
transaction), with decline and withdrawal; `approverUserId` is refused. Single-OWNER mode is explicit and audited; nobody
grants themselves a role. The database refuses the application role an OWNER row outside these rules, the first OWNER,
and any removal of an OWNER (IX091); the first OWNER and the recovery of a lost sole OWNER are the protected procedure
`scripts/operator-admin.ts` (RUNBOOKS `operator-access`). Tests: `packages/identity/test/rbac.int.test.ts`,
`test/integration/operator-admin.int.test.ts`.

## TD-21 — The Security Reserve cannot be applied to an unsettled obligation

**Observed.** `docs/TRADERS.md` §8: the reserve is credited, locked while the trader is engaged, and withdrawn —
all through the ledger — but no command uses it. If a trader accepts an order, the client funds the trade and the
trader never delivers, the client is still served (on a `TO_EXCHANGE` route INRP2P pays the client from its own
accounts), and the route obligation stays open with the trader's side unpaid. Recovering that from the reserve has
no path today; the desk can only pause the trader and keep its reserve locked.

**Resolution (to do).** A two-person `trader_reserve.apply` (request ⧗, approve ⧗ in another session) that
allocates reserve USDT against the obligation's route side — a route settlement from the reserve, Dr
`LIAB:TRADER_RESERVE` / Cr the route receivable, keyed once — with the trader notified and the reason audited.
An INR shortfall on a Buy USDT order needs the rate the desk applies to be recorded on the same approval.

**Since D-16 (2026-10-04).** The "Observed" paragraph above predates counterparty-funded execution: INRP2P no longer
pays the client from its own accounts, so an undelivered order now leaves the client waiting for liquidity, not
served, until the trader delivers, the trade is unwound, or the reserve is applied.

**USDT side closed (2026-10-05, migration 0029; production task D3).** `trader_reserve.request_application`
(`trader_reserve:apply`, OWNER/FINANCE ⧗; reason) and `approve_application` (`trader_reserve:approve`, ⧗✱, never the
requester) apply a trader's reserve to the USDT one of **its own** started Sell USDT orders still owes, once the client
side is funded; never more than the order owes or the reserve holds free. Approval holds the amount (no longer
withdrawable) and issues the order's delivery address if the trader never asked for it. Custody — the existing external
mechanism; nothing here sends — moves the USDT from the trader's reserve address or a treasury wallet to that address;
the desk records the hash (`record_application_sent`, read back from the chain) or the scanner recognises it, and chain
finality confirms it as the order's delivery: one route settlement, one journal (`TRADER_RESERVE_APPLIED`: Dr
`LIAB:TRADER_RESERVE` / Cr `ASSET:ROUTE_RECEIVABLE`, plus the custody move between two treasury wallets when they
differ). The client is then paid from it like from any delivery, and the trader is paid its INR as agreed. The trader is
notified at approval and sees it in its reserve history. Database: IX094 (own order, USDT, owed, free reserve — at
request and approval), IX095 (a delivery naming an application only when approved, exact amount, to the order's own
address, from the trader's reserve address or a treasury wallet; and — newly stated for D-16 — no other route delivery
may be paid from an exchange address). Tests: `test/integration/trader-reserve-application.int.test.ts`,
`packages/ledger/test/movement.unit.test.ts`.

**INR side: held, not converted (same migration).** Against an INR shortfall (a trader's Buy USDT order) the same two
people can only **hold** part of the reserve — `kind = HOLD`, an amount of USDT named by the requester, never more than
the reserve holds free. A hold moves nothing and posts nothing; the INR debt stays open on the obligation; the held
amount is out of `available` until it is released (`trader_reserve.end_application`, with the reason) or the order
completes or is cancelled (the sweep ends it). The database refuses a hold on a USDT order, an application on an INR
order, and any delivery naming a hold (IX094, IX095). The trader is told (`TRADER_RESERVE_ISSUE`, `RESERVE_HELD`).

**Still open — owner decisions, refused rather than guessed.** (1) Converting a held reserve into an INR recovery: it
needs the owner's valuation terms (a fixed confirmed rate and its multi-currency entries) or a real conversion with its
evidence — never a bare `Dr USDT / Cr INR`, and a rate alone never makes a bank payment happen. No command exists for
it; until it does, the exits are waiting, or unwinding the client trade (the client's own funds go back through the
refund path; the platform advances nothing). (2) Any use of a reserve beyond the trader's own undelivered side —
penalties, costs, forfeiture. (3) Whether an order delivered from the reserve still earns the reward frozen when it
started (today it does: completion accrues it as for any order). (4) TD-22 (the programme agreement) still blocks real
money: whether a trader has agreed to this use of its reserve is for that agreement to say.

## TD-22 — The trader programme has not been reviewed for agreement, tax and counterparty checks

**Observed.** A trader applies with a confirmation that it understands the Security Reserve; it does not accept a
versioned programme agreement, and nothing records one. Tax withholding and reporting on rewards, and on USDT bought
from or sold to traders, has not been reviewed. A trader is an onboarded client, so its identity checks are the
client onboarding's; whether a liquidity provider needs more has not been decided. The product shows no compliance
status for traders and invents none.

**Resolution (to do).** Legal review of the programme; a versioned agreement accepted at application (stored with
the profile and audited); any withholding the review requires, posted through the ledger with the reward.

## TD-23 — The Traders screens have no page baselines

**Observed.** The client screens `/traders`, `/traders/apply`, `/traders/orders`, `/traders/orders/[ref]` and
`/traders/reserve`, and the desk pages `/trader-desk` and `/trader-desk/[id]`, were checked in a browser against a
seeded database (desktop, 1024 px and phone widths) but have no recorded baselines. The shared client shell changed
with them: a fourth section in the navigation, the sound and notification controls shown as icons below 1200 px,
and tighter section tabs on phones — so the existing client baselines need re-recording.

**Resolution (to do).** Add the trader states to the visual fixture world (`apps/web/visual/world.ts`) and record
the baselines in the canonical environment.

**Update (2026-10-09, production task F).** The fixture world has a liquidity-only trader (applied, approved, its
reserve funded on chain from its registered wallet, a buy block live) and an order the desk routed to it, waiting on
the trader's INR; the suite signs the trader in through the product's own form. Eight captures join the manifest:
the trader's home, orders, the order, Security Reserve and settlement details; the application as a client of the
exchange sees it; the desk's trader list and one trader (`b23b226`). All 35 page baselines — every existing one had
gone stale on `main` — were recorded in the canonical image through the local Docker path (emulated on the Apple
Silicon host) and compare clean there (`dfc327c`). Recording them found and fixed three fixture problems: the owner
confirming payouts C1 refuses, a statement that no longer reconciled since D-16, and System health reading the wall
clock for business-clock times. It closes when CI's compare-only `visual-pages` job passes on the pushed branch
(**NOT RUN**).

**Closed (2026-10-09, PR #1).** CI refused the emulated recording — and the canonical workflow
([37984062022](https://github.com/Gatsby01k/INRP2PEXC/actions/runs/37984062022)) showed it wrong on all 35 pages,
not only the three CI's compare named before stopping each spec file. The 35 recorded natively there were reviewed and
taken (`ede3374`); `visual-pages` passes 35 of 35 at `15f8d5b`
([37984995668](https://github.com/Gatsby01k/INRP2PEXC/actions/runs/37984995668)), the eight Traders captures among them.

## TD-24 — A trader cannot ask to change its registered settlement details in the product

**Observed.** A trader's registered bank account and wallet are set at application and changed only by the desk
(`trader.set_settlement_details`, `traders:configure` ⧗). The trader's screen says to ask on the usual channel.

**Resolution (to do, low).** A change request from the trader, reviewed on the desk page, reusing the same command.

**Closed (2026-09-28, migration 0023).** An approved trader's administrator submits a new bank account and/or TRC20
wallet (`trader.propose_settlement_change`, with the ownership confirmation). It is registered PENDING_REVIEW and
named on the profile (`proposed_bank_account_id`, `proposed_wallet_id`); the registered pair keeps settling every
order. The desk approves or rejects it on the trader's page (`trader.review_settlement_change`, `traders:configure`
⧗): approval verifies it, registers it and moves the trader's routes, and is refused while an order is accepted or
in progress (`TRADER_ORDERS_OPEN`) — as is the desk's own `trader.set_settlement_details`. A rejection keeps the
registered details and shows the trader the note. The previous destination stays on the client's file unchanged.

## TD-25 — INR has no physical balance reading

**Observed.** B2 (ADR 0016 §2.6) makes every USDT outflow wait for a fresh reading of what its source address holds
on chain. INR has no equivalent: there is no bank API, so whether the counterparty's INR is in the account is
established when FINANCE confirms the credit against the bank (`route_settlement.confirm`, ⧗) — the economic gate
(funding allocations, FI-72…76) then holds that money for this trade alone, but nothing re-reads the account
before an INR payout leaves it.

**Risk.** An INR credit reversed by the bank after confirmation, or money moved out of the account outside the
platform, is not seen until the next statement import (TD-14) — the payout goes out against money that is no
longer there, and the shortfall is the platform's.

**Resolution (to do).** A bank balance or statement feed per settlement account, recorded like the custody readings,
and the same physical gate on INR payouts.

## TD-26 — Funding coverage cannot follow a custody sweep

**Observed.** Under D-16 a trade's money is paid out from the address it arrived at (pass-through). If the custody
provider sweeps a deposit address into the hot wallet, the money is physically at the hot wallet while its
earmark still names the deposit address: the payout is refused (`CUSTODY_BALANCE_INSUFFICIENT`, B2) and cannot be
redirected, because the hot wallet's balance is not that trade's coverage. ADR 0016 §5.4 specifies
`funding.relocate` (⧗) citing a confirmed custody transfer; it is not built.

**Risk.** Fails closed — no one is paid with another trade's money — but a provider that sweeps automatically stops
every pass-through payout until the sweep is reversed.

**Resolution (to do).** Either disable automatic sweeps for addresses holding earmarked funds (a custody
configuration item on the launch checklist), or build `funding.relocate` as specified.

## TD-27 — The release images are about 1.8 GB each

**Observed (production hardening E3, 2026-10-06).** `deploy/Dockerfile` builds web, worker and migrate from one
`runtime-base` that copies the whole build stage and then runs `pnpm install --frozen-lockfile --prod`; the resulting
images are about 1.8 GB each, about the size of the full development install, so the prune evidently leaves the
development dependencies in place (pnpm keeps the hard-linked store and the `node_modules/.pnpm` tree the build stage
created). Starting, readiness and shutdown are unaffected — the images were started and probed in production mode
(E4) — and the dependency check added in `f2bb7e1` guarantees that what production imports is declared, so a correct
prune would not remove anything needed. Built in CI on linux/amd64 (PR #1, `images` job), `docker images` reports
1.2 GB for each of the three — smaller than on the arm64 development host, the same order.

**Risk.** Pull time on every deploy and scale-out, registry storage, and a larger attack surface than the processes
need (development tools present in the image, though never on the path of a request).

**Resolution (to do).** Build `runtime-base` from a clean `pnpm deploy --prod` (or `pnpm --filter … deploy`) of the web
and worker packages instead of pruning a copy of the build stage; then repeat the E4 image checks (production
refusal, start, probes, SIGTERM) on the smaller images.

## TD-28 — An unattributable reserve deposit has no desk resolution in the product

**Observed (D-17, 2026-10-10).** A transfer into the shared Security Reserve address that is not from the registered
wallet of exactly one trader — sent from another wallet, from a wallet registered only after the transfer, or from one
two traders have on file — is recorded as money of unknown origin, parked in suspense on confirmation, and opens a
`USDT_UNEXPECTED_SENDER` case (`RESERVE_SENDER_NOT_REGISTERED` / `_AMBIGUOUS`). That is deliberate: nothing on chain
says whose it is, and crediting it on someone's word is exactly what the attribution rule exists to prevent (FI-83).
What is missing is the next step: there is no command that credits such a deposit to a trader, or returns it.

**Risk.** Money waits in suspense, visible to the desk, until handled outside the product; the trader sees nothing on
its reserve. No double credit and no wrong credit is possible meanwhile (IX102).

**Resolution (to do).** A two-person desk command that, with recorded evidence of ownership (a signed message from the
sending wallet, or a return of a stated amount from it), moves the suspense credit to the trader's reserve — or a
return to the sending wallet — posted once, audited, and refused for an address registered by another trader.

## TD-29 — The public site's onboarding wording contradicts self sign-up

**Observed (D-17, 2026-10-10).** Clients now open their own accounts with the workspace email code. The public site
still says otherwise: `ONBOARDING.unlinked` ("New clients are onboarded by the desk first"), `ONBOARDING.requirement`
on the guide pages ("The desk sets that up; there is no form here that can"), the home page's closing section ("Before
a first trade, the desk sets up your client record…") and its "Request onboarding" link. The workspace gateway itself
was changed; the home page is frozen by the owner (2026-09-26), so its words were left as they are.

**Resolution (to do, owner).** New wording for those strings in `apps/web/src/content/site.ts` and the closing section,
then the public page baselines re-recorded through the canonical workflow.

**Closed (2026-10-12, owner's request).** `ONBOARDING` is now "New to the desk? Open an account", linking to the workspace
gateway (`/sign-in` on the app host) from the hero's quote module, the closing section, the footer and the guide pages;
`requirement` and the closing's new-client text describe self sign-up. The desk's address, when configured, stays as a
contact beside it. Public page baselines need the canonical re-record.

## TD-30 — The TRX price is published by a person

**Observed (ADR 0017, 2026-10-13).** Quotes value the network fee at the TRX price the desk publishes on the Network page
(`network.publish_trx_rate`); a change of more than ten times needs saying so. There is no market feed, so a price is
only as fresh as the last time someone set it: after 72 hours (`max_trx_rate_age`) no quote is sent at all, and between
updates a falling TRX price makes the fee a little dearer for the client, a rising one costs the platform part of the
10 % price buffer.

**Resolution (to do).** A price read from two independent sources by the worker, published when they agree, with the
desk's manual price kept as the fallback.

## TD-31 — TRX left at a deal address after its last transfer is not swept back

**Closed (ADR 0020 block 10, 2026-10-19).** Autopay reclaims it (`TRX_RECLAIM`) from an address idle for an hour holding at
least the policy's minimum, and each funder's unburned share comes back as a `RECLAIM` of its budget (`creditReclaimInTx`,
`splitReclaim`). Tests: `fee-sweep.int.test.ts`, `reclaim.unit.test.ts`.

**Observed (ADR 0017, 2026-10-13).** A top-up sends a deal address what its transfer may burn at most (the chain's own
energy estimate +10 %, plus a 0.4 TRX bandwidth buffer). What the transfer did not burn stays at the address — about
1–2 TRX per trade at today's prices — and the books count the whole top-up as spent by the trade's funder (so a trader
is paid back for it). Nothing is lost: the address is the exchange's and the seed opens it; a later transfer from the
same address (a SELL's return) uses it first.

**Resolution (to do).** A sweep job: when a deal address's trade is closed and it holds TRX, send it back to the budget
wallet (a plain TRX transfer, paid by the address's free daily bandwidth) and credit the funder of the trade that left
it (a new `RECLAIM` entry kind).

## TD-32 — Network fees are burned, not paid with rented or staked energy

**Closed (ADR 0022, migration 0041, 2026-10-25).** On GasFree nothing is burned: a deal address is a GasFree account and
each transfer's network is paid in USDT out of it, carried by the deal; nobody holds or prepays TRX. `prepareUsdt` branches
to `prepareGasFree`; the TRX top-up stays for deals priced in TRX (`BURN`). Tests: `gasfree.int.test.ts`,
`gasfree.unit.test.ts`.

**Observed (ADR 0017, 2026-10-13).** Every transfer burns TRX for its energy at the chain's price (100 sun per unit
today): ≈ 6.5 TRX to a wallet that holds USDT, ≈ 13 TRX to one that never did, plus 1.1 TRX to activate each new deal
address. Staking TRX for energy, or renting energy from a market, costs less per transfer.

**Resolution (to do, owner).** Decide whether to stake a part of the platform budget (energy delegated to deal
addresses before each transfer) or to use a rental market; the signer's fuelling step (`prepareUsdt`) is where either
would replace the top-up.

## TD-33 — A client's registered bank account is not verified with the bank

**Observed (ADR 0018, 2026-10-16).** The sender of a client's rupees is compared with the holder name of the account the
desk registered for the client. Nothing yet asks the bank who holds that account, so a holder name typed wrongly — or a
client who registers someone else's account in their own name — is believed.

**Resolution (to do).** Verify every new destination with the bank before it becomes ACTIVE ("penny drop": ₹1 sent, the
bank returns the beneficiary name — Cashfree, Razorpay, Setu or Decentro), matched against the client's KYC name with
`matchNames`; the bank's name becomes the account's holder name.

## TD-34 — A credit is identified by its reference, not by the bank

**Observed (ADR 0018, 2026-10-16).** A client's payment is matched to its trade by the UTR the client (or the desk)
files, and its sender is read from a statement export or a person's eyes. A stranger's rupees are returned by a bank
transfer the desk makes and records in the case, outside the platform's legs.

**Resolution (to do, partner).** A virtual account or a UPI ID per trade from a banking partner (collect API with a
remitter callback): the bank names the trade and the remitter, the sender check runs on the bank's own data, the
confirmation needs no person, and a stranger's rupees are refunded through the partner's API. Needs a partner that
serves the business.


## TD-35 — A P2P sell whose trader never pays is refunded by hand

**Closed (ADR 0020 block 9, 2026-10-19).** A SELL its trader did not pay in time — or that INRP2P decides not paid —
unwinds (`p2p_unwind`, IX129): autopay refunds the client's USDT from the deal address to the registered wallet it came
from (`planP2pRefundInTx`, a signer send paid by the trader's deposit, a second person over the threshold), and
`runUnwindClosing` cancels the trade once it is final. The payee of any P2P payment can say it did not arrive at once
(`p2p_dispute`, IX128); INRP2P decides it paid or not paid (`decideP2pPayment`). Tests: `p2p.int.test.ts` (“the time
limits…”, “a seller whose rupees did not arrive…”). Evidence files on a dispute remain for later.

**Observed (ADR 0019, 2026-10-17).** When a trader does not pay a client whose USDT is in escrow, the desk gets
`P2P_PAYMENT_OVERDUE` after 30 minutes and refunds the client through *Refund and cancel* (second approver). A client who
did not receive the rupees has no "not received" button: it waits, and the desk is told after 30 minutes.

**Resolution (to do).** An automatic unwind for a SELL like the BUY's (`ESCROW_RETURN` to the client's source wallet,
approved by a second person over the threshold), and a dispute button on both sides that opens the case at once with
the payer's evidence attached.

## TD-36 — P2P margin stays at each deal address

**Closed (ADR 0020 block 10, 2026-10-19).** Completed trades' earnings at a free deal address are swept in one transfer to
the platform's revenue wallet (`FEE_SWEEP`, `planFeeSweepInTx`), earmarked per trade within its margin (IX130), with a
journal between the two treasury accounts. Tests: `fee-sweep.int.test.ts`.

**Observed (ADR 0019, 2026-10-17).** A P2P trade's margin is the USDT left at its deal address after the payout (≈ the
margin less nothing — the network fee is TRX). It is in the books (`GROSS_MARGIN(USDT)`) and the seed opens it, but it is
spread over one address per deal.

**Resolution (to do).** The sweep of TD-31, extended to USDT: a closed deal's address sends what it holds to the hot
wallet, with a movement journal between treasury accounts.

## TD-37 — The counterparty's account number is shown without a per-view audit

**Observed (ADR 0019, 2026-10-17).** On a P2P deal, the side that pays sees the other side's full account number while it
is to pay. The page opens it from its seal on each load; the audit records the payment and its sender check, not each
view.

**Resolution (to do).** A reveal step (a button that opens it, audited once per deal and viewer), and a masked number
until then.

## TD-38 — A desk deal does not yet apply the trader's full standing

**Closed (ADR 0020 block 2, 2026-10-18).** The standing read moved to `@inrp2p/trader-core` (which may now read the
ledger for the reserve figures); `quoteDeskDealInTx` refuses a desk with any `switchOnIssues` and applies INRP2P's
single-order and capacity ceilings on the trader. Tests: `desks.int.test.ts` (“a desk deals only in a trader's full
standing”).

**Observed (ADR 0020 block 1, 2026-10-17).** `quoteDeskDealInTx` refuses a desk that is not live, a trader that is not
approved, a blocked client, a deal past the desk's limits or capacity, and a desk whose network deposit cannot cover the
deal. It does not yet check what the INRP2P desk's routing checks through `standingIssues`: the Security Reserve set and
funded, and the registered bank account and wallet active. Those reads live in `@inrp2p/traders`, which quote commands
may not depend on.

**Resolution (block 2).** Move the standing read (`readStanding` / `standingIssues`) into `@inrp2p/trader-core` and apply
it to desk deals, minus the two switches that belong to the INRP2P desk's routing (`OFFLINE`, `ASSIGNMENTS_DISABLED`).

## TD-41 — Trader reserve addresses still need TRX to send

**Observed (ADR 0022, 2026-10-25).** On GasFree, deal addresses pay their own network in USDT; a trader's Security Reserve
address is still a plain HD address, so returning or applying a reserve burns TRX from the platform's budget. It is rare
(a trader leaving, or a reserve applied), but it is the one transfer that still needs TRX.

**Resolution (to do).** Issue new reserve addresses as GasFree accounts too, and let the return carry its own network.

## TD-42 — A reserve withdrawal still needs a person

**Observed (ADR 0024, 2026-10-30).** Onboarding, approval, limits and changes of settlement details now run by rule; a
reserve withdrawal does not. The trader asks for it within `available` (which, since ADR 0024, also keeps the reserve its
open deals stand on); a person sends the USDT from custody, records the hash and confirms it on finality — three steps,
because the shared reserve address is a watched wallet whose key the application does not hold.

**Resolution (to do, owner).** Hold new reserves at GasFree accounts of the HD signer (TD-41) and let the signer send a
withdrawal within `available` to the registered wallet like an escrow return, its network paid in USDT out of it, with a
second person above the approval threshold. It moves the reserve from a watched wallet into the signer's custody, which is
the owner's decision; the same signer would then return an unattributable deposit (TD-28) to its sender.

## TD-43 — Automatic prices: what is not built yet

**Observed (ADR 0025, 2026-11-02).**
- A price request reaches traders by inbox and email only; Telegram alerts are order-based and do not carry it yet.
- A trader's rails decide whether it is priced on, but the deal's pay window (ADR 0023) still offers the buyer every rail.
- Acceptance is learned per direction and size band only; time of day and the client are not strata.

**Resolution (to do).** A Telegram moment for `trader.rfq_opened`; limit `escrow_payment.choose_method` to the trader's rails;
more strata once there is evidence enough to fill them.

## TD-44 — The receipt has no network line

**Observed (ADR 0028, 2026-11-09).** On INRP2P's own deal the client pays the deal's network as its own line: the quote,
the Exchange screen and the trade carry it (`client_network_base_minor`). The receipt (`inrp2p.receipt.v1`) shows the
frozen USDT, rupees and rate — all correct — but not the network, so its rupees are more than its USDT at the rate by an
amount it does not name.

**Resolution (to do).** A receipt snapshot v2 with `networkFee` (from the trade's `client_network_base_minor`) and its line
in the PDF; v1 receipts stay as issued.

## TD-45 — UPI is paid to the account's own address; a trader's UPI ID is not registered

**Observed (launch audit, 2026-11-10).** A UPI payment of a deal goes to `<account>@<ifsc>.ifsc.npci` — NPCI's
account-and-IFSC address — so that it lands in exactly the registered, verified account (ADR 0023). The code and the
`upi://pay` link carry that address. Two things follow. Whether every UPI app a client uses accepts that address in a
scanned code or an app link has not been tested with real apps: a client whose app refuses it is left with a fifteen-minute
window and a method that does not work (it can switch to IMPS, at the cost of time). And a trader who works by its own UPI
ID (`name@bank`), as on every P2P board, has nowhere to enter one.

**Resolution (to do, owner).** Before launch: one rupee by the deal's code from GPay, PhonePe and Paytm to a test account,
on Android and iOS. If any refuses it, either take UPI off new sides by default, or add a UPI ID to the settlement details
— submitted with the bank account, reviewed with it, changed only through the settlement-change hold (ADR 0024), with the
payer told to check the name its app shows against the account holder. The second weakens "lands in the registered
account" to "lands where the reviewed UPI ID points"; that is the owner's decision.

**Resolved (ADR 0029, migration 0050, 2026-11-10).** UPI IDs are destinations of their own, registered by the client or
trader, verified by a person against the client's own names, and the only UPI addresses a deal is paid to. Still for the
owner before launch: one rupee by a deal's code to a verified UPI ID from GPay, PhonePe and Paytm on Android and iOS.

## TD-46 — A client's deal alerts stop at the inbox and email

**Observed (launch audit, 2026-11-10).** Since migration 0049 a client is told when its time to pay starts and when its
trader says it paid, in the inbox and by email. A trader also gets Telegram alerts for its steps; a client that linked
Telegram to sign in gets none. Fifteen minutes is short for email.

**Resolution (to do).** Send the client's `P2P_PAY_NOW`, `P2P_PAYMENT_SENT` and the final call through the Telegram channel
to the chats its people linked, deduplicated like the trader's.

**Closed (ADR 0033, 2026-11-27).** The inbox notes `P2P_PAY_NOW` and `P2P_PAYMENT_SENT` are copied to the client's linked
Telegram chats (`telegramInboxHandler`) and to the browsers its people turned notifications on in (`pushInboxHandler`).


## TD-47 — The deposit scanner reads its addresses one after another

**Observed (worker cost audit, 2026-11-22).** `tron_scan` reads the incoming transfers of every watched address in turn —
each assigned deposit address, each one cooling down for a week after its deal, and each treasury wallet — one provider
round trip (or more) apiece, then moves its cursor to the lowest block every address was proved read through. At today's
volume that is a handful of addresses; at a few hundred deals a week it is hundreds of sequential calls a minute, and
detection waits for the slowest.

**Resolution (to do, when the measurement says so).** Read addresses with bounded parallelism (the provider's rate limit
decides the bound), keep the cursor at the lowest proof across all of them and the per-run detection budget as it is.
The worker cost bench (`apps/worker/test/worker-cost.bench.test.ts`) measures a run before and after.

## TD-48 — Permanently failed rows of past cron runs in the queue

**Observed (worker cost audit, 2026-11-22).** Production's `graphile_worker` table holds ~4,100 rows whose attempts are
spent, some naming tables or columns that no longer exist. graphile-worker leaves one such row each time a keyed job
fails its attempts and the next run of that key is added (`add_jobs` moves the key to the new job). They are not pending
work and do not slow job fetching (the fetch index holds available jobs only); graphile's lock reset reads them every few
minutes, a sub-millisecond cost. The worker now stops itself when the schema moves under it (`schema-watch.ts`), which was
one way they piled up a dozen a minute.

**Resolution (owner).** `scripts/worker-diagnostics.ts` classifies them (read only). Rows classified
`SUPERSEDED_PERIODIC_RUN` or `SUPERSEDED_BY_SWEEP` can be exported and removed with graphile-worker's own cleanup
(RUNBOOKS `queue-failed-rows`); `REVIEW` rows are read first. Nothing is replayed.

## TD-49 — Bhai Pot's tables left in the database

**Observed (2026-11-30).** Bhai Pot (ADR 0037) shipped with migration 58 and was removed from the code before it was ever
switched on. Dropping its tables would have needed a release of its own (migrate, then the web and the worker), so the
removal came without a migration: `spin_policy` holds its seed row (OFF), `spin` and `spin_pot_entry` are empty, and nothing reads
them.

**Resolution.** Closed: migration 0061 (Bring a bhai) drops `spin_pot_entry`, `spin` and `spin_policy`.

## TD-50 — A late transfer to a deal account another deal now uses

**Observed (ADR 0038, 2026-11-30).** A GasFree deal account serves deals one after another. USDT sent to it after its deal
is over is a case while the account rests or waits (it has no open assignment). Once another deal uses the account, the
address is that deal's only attribution (FI-26), so a late transfer from the earlier deal's client is read as the new
deal's deposit. A wrong amount, an amount on top of the deposit, or — when the new client registered the wallets it sends
from — another sender raises a case, and the USDT stays in the escrow either way; but nothing refuses it by sender alone.
What keeps it rare is the rest between deals (a week by default).

**Resolution.** On a reused account, keep a transfer from a wallet that funded an earlier deal there (and is not one of
the present client's) out of the deal's funding: record it, open the case, count nothing. Do this before the rest is
shortened below a week.

## TD-51 — Bring a bhai withdrawals are sent by hand

**Observed (ADR 0039, 2026-11-30).** A withdrawal is a `bhai_payout` row `REQUESTED`; the desk's Bring a bhai section
lists it with the person's wallet, and owner or finance send it from the hot wallet and record the transaction.

**Resolution.** Send `REQUESTED` withdrawals from the hot wallet in the worker, the same signer and checks as an escrow
release, under a daily cap the owner sets, recording the transaction itself.

## TD-52 — Two more steps between a trader and a first deal

**Status:** open (ADR 0040, 2026-12-01). Found by the activation study, not built.

1. **USDT only from the registered wallet.** A trader's escrow (and its reserve) is counted only when it comes from its
   registered wallet; from any other address it is parked and a case opens (`recordTraderDelivery`, FI-83). Indian P2P
   merchants keep working USDT at an exchange, whose withdrawals come from the exchange's own hot wallet — so every sale
   here is two transfers and needs TRX in a personal wallet. Accepting any sender at a deal's own address (it is the
   deal's alone, and what goes back goes to the registered wallet) would remove the step; it changes who may fund a deal
   and is the owner's decision.

   **Closed for the escrow (2026-12-14, ADR 0054 §2.6, FI-124)** — the owner's "Да, начинай" on the Bazaar plan, whose
   sellers keep their USDT at Binance. An order's delivery counts from any wallet except an address of INRP2P's (IX095)
   or a wallet another person has on file (someone else's money reaching an address used before, ADR 0038): those stay
   a case (`DELIVERY_FROM_EXCHANGE_ADDRESS`, `DELIVERY_FROM_ANOTHER_PARTY`). What goes back still goes to the registered
   wallet only. The reserve's shared address is unchanged: there the sender is the only thing that says whose it is.
2. **The desk opens only after approval.** `desk.open` asks for an approved trader. With review by rule and no reserve
   to start the wait is a minute, so it is not the barrier it was; claiming the page's address on the application itself
   would still let a broker see its exchange before anything else.

## TD-53 — A trader's paused order is not known to Bhai

**Observed (ADR 0041, 2026-12-01).** `portalTrade` says a client's trade is on hold; `traderOrderDetail` does not, so
`traderDealFacts` passes `hold: false` and a trader on a paused order hears the step's ordinary line.

**Resolution.** Add the trade's `hold` to the trader's order projection and map it; the dialogue's hold script is already
the same for both seats.

## TD-54 — Devanagari is heard only by the model

**Observed (ADR 0041, 2026-12-01).** The scripts' `hear` patterns are English and Hindi in Latin letters. A sentence in
Devanagari matches none; with answers on `RULES` it goes to a person.

**Resolution.** Read `robot_exchange` for what people actually type once there are deals, and add those forms.
