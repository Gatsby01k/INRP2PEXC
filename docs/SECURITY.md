# INRP2P Exchange — Security

Status: Phase 0, revision 3 (`DECISIONS.md` Revision 3).

## 1. Threat model (V1 priorities)

| # | Threat | Impact | Primary controls |
|---|---|---|---|
| S1 | Operator account takeover | Wrong payouts, margin/route leak, fake confirmations | Mandatory TOTP MFA, step-up for money actions, separate desk host, session revocation, anomaly alerts, two-person rules |
| S2 | Leaked quote link | Unwanted commitment by a third party | View-only token — no unauthenticated state change (accept or reject); acceptance/rejection only after OTP to a verified email of an authorized client user (D-01, D-15); funds only to pre-saved client destinations; rate limits |
| S3 | Double submission / retries | Double trade, double payout | Idempotency keys, unique constraints, state-guarded commands |
| S4 | Insider manipulation of history | Hidden margin/theft | Append-only ledger + audit, sealed audit hash chain, adjustments two-person, no direct DB access for app users |
| S5 | Client-side data exposure of internals | Route rate / provider / margin leak | Separate client projection types, serializer allow-lists, tests asserting forbidden keys absent |
| S6 | Fake blockchain evidence | Payout against unpaid trade | Only scanner/adapter facts confirm USDT; operator tx-hash submission triggers verification, never confirms by itself; dual provider above threshold |
| S7 | Fake UTR | Trade marked paid when not | UTR uniqueness; a payment counts only when the one who received it confirms it against its own bank, with the sender's name as the bank shows it; a dispute goes to a person with the bank's evidence (`p2p-escrow`) |
| S8 | Destination swap | Payout to attacker account | Destinations immutable per quote/trade; changes = archive + new, step-up, `CLIENT_BANK_CHANGED` exception, notify all client admins. An open trade pays a new destination only through a recorded change (reason + how the client confirmed it) approved by a second operator with step-up, to an ACTIVE destination of the same client; never while a payout to the old one is unresolved; the client is notified (IX092, D1) |
| S9 | Sensitive data in logs/backups | Bank data leak | Envelope encryption, redaction, restricted reveal permission |
| S10 | Misattributed USDT deposit | Payout against another client's funds | Unique per-trade deposit address from CustodyAdapter; no amount/sender heuristics; unassigned-address funds to suspense (D-02) |
| S11 | Regulatory misrepresentation | Legal exposure | No regulatory claims in product or public copy until counsel confirms (D-07); Phase 9 copy review |
| S12 | Abuse of public endpoints | Enumeration, credential stuffing | Rate limits, uniform errors, CAPTCHA-less throttling with backoff |
| S13 | Direct route payout double-counted or misapplied | Client shown as paid twice / route obligation wrong | One movement row per UTR/tx, one journal per movement, dimension-unique allocations, atomic direct confirm (FI-27, FI-28, FI-61) |
| S14 | Route identity exposed to client via direct payout | Provider leak | Client projections show amount, status, masked UTR only — never payer entity; receipts show UTR, not remitter name |

## 2. Authentication

### 2.0 Framework boundary
- Standard authentication uses **Better Auth** (no proprietary auth/session framework): users, sessions, credential login, email verification, client **email-OTP** login, client **Log In with Telegram** (Telegram's OpenID Connect through Better Auth's `genericOAuth`, ADR 0026), operator **TOTP** two-factor.
- Two Better Auth configurations share the database: *operator* (`desk.inrp2p.com`) and *client* (`app.inrp2p.com`), with distinct cookie names and hosts so an operator session never exists in a client browser context.
- INRP2P owns everything around it: RBAC roles/permissions, command-level authorization, step-up freshness, audit of auth events, rate limits on financial endpoints, and the quote-bound **acceptance challenge** (§2.3), which is a domain primitive and does not use Better Auth's OTP.
- Phase 1 verifies that the pinned Better Auth version satisfies every requirement below; any gap is closed with Better Auth hooks/plugins or reported — not by replacing the framework with custom session code.
- **Where the session is checked (ADR 0021).** The edge proxy reads no database: on a session-gated path it turns away a request with no session cookie for that surface (sign-in, or `401`), and refuses every session-gated path on the public host. That is a filter, not the control. Every page, route handler and server action reads the session itself, next to the database — Better Auth's session read, then the guard's one statement for surface, account status, expiry, idleness, MFA and step-up freshness, roles and grants — once per request; every command authorizes again inside its own transaction.

### 2.1 Operators (`desk.inrp2p.com`)
- Credential login + mandatory TOTP two-factor for **every** operator role (including READ_ONLY). Breached-password check via plugin or equivalent hook.
- **Passkeys (ADR 0044).** An operator may add devices — Face ID, Touch ID, Windows Hello, a phone's screen lock, a security key — as WebAuthn passkeys: attestation `none`, **user verification required** in every ceremony, ES256 or RS256, discoverable, bound to the desk's host and origin exactly, a single-use five-minute challenge bound to the session or (to sign in) to a signed cookie of the browser that asked, and the signature counter enforced. Adding or removing one needs a live desk session confirmed in the last 10 minutes; at most ten per operator; only an active operator holds one, and its key never changes (IX151). A passkey alone opens a desk session (`sign_in_method` PASSKEY: the device held and the face, finger or PIN that unlocked it), and its signature is a fresh step-up. The authenticator stays mandatory and is the way back in; a passkey never resets a factor. Removing a passkey ends every other session a passkey opened, and once an operator has none, a passkey's confirmations stop counting.
- Session cookies: `Secure`, `HttpOnly`, `SameSite=Strict`, host-only; idle timeout 30 min, absolute 12 h; server-side revocation. Activity is recorded at most once a minute, so a session ends at most a minute before 30 minutes of inactivity — never after.
- **Step-up**: TOTP — or a passkey signature (ADR 0044) — verified within the last 10 minutes (INRP2P `step_up_verification`) for: confirming incoming INR, confirming payouts (including direct route payouts), changing UTR, cancelling trades, approving adjustments, route settlement confirm, changing capacity, changing roles, revealing full bank details, sending negative-margin quotes.
- Optional IP allowlist for the desk host.

### 2.2 Clients (`app.inrp2p.com`)
- Passwordless **email-OTP login** (Better Auth); successful login marks the email verified. Or **Log In with Telegram** (ADR 0026): Telegram's OIDC Authorization Code flow with PKCE, its ID token verified against Telegram's keys, issuer and audience; it is never matched by address. A Telegram nobody holds opens a new CLIENT identity when the workspace door asks for it (`requestSignUp`, amended 2026-11-22), with a placeholder address `telegram-<id>@telegram.invalid` that is never verified and never sent to, until the person adds their email; otherwise it signs in the account it opened or was linked to. Both open the same user. The session records how it was opened (`auth_session.sign_in_method`).
- **Confirmation by another factor (ADR 0026).** A client's sensitive change needs a step-up within 10 minutes by a factor **other than the one the session was opened with**: a code to the email (`/step-up/*`), a code from the bot to the linked Telegram, or the authenticator (always independent). Codes: 6 digits, HMAC at rest, 5 minutes, 5 tries, single use, one per session, 5 sends per 10 minutes. A step-up by a factor the person no longer has counts for nothing. Decided in one place, `requireConfirmation` (packages/identity `factors.ts`), inside the command's transaction.
- Session cookies: `Secure`, `HttpOnly`, `SameSite=Lax`, host-only; idle 7 days, absolute 30 days (ADR 0026: a session moves no money anywhere new on its own).
- Only client users with `can_accept_quotes` may accept or reject quotes. The flag is granted or revoked by a `CLIENT_ADMIN` of that client or by an operator with `client_user:grant_accept_quotes` (⧗); every change is audited (`client_user.accept_permission_changed`).
- Granting or revoking quote-acceptance authority is a **sensitive client-admin action**: the `CLIENT_ADMIN` needs a fresh step-up by a factor other than their sign-in (ADR 0026). A client admin who signed in by email and has no other factor connects Telegram or sets up an authenticator first; there is no path confirmed by the sign-in factor alone. The operator-side `client_user:grant_accept_quotes` step-up is unchanged.
- Adding or archiving client destinations (bank accounts, wallets) by a `CLIENT_ADMIN` likewise requires that step-up (D-08, ADR 0026). So do a trader's USDT reserve withdrawal, its TRX network withdrawal and its new settlement details (an application still under review: a recent sign-in or code). Operators act on behalf through `client_bank:add` (bank accounts) and `client_wallet:manage` (wallets), both ⧗.
- **First destination by a recent sign-in (D-20, ADR 0020).** A client's **first** bank account, and its **first** wallet, may instead be confirmed by the session itself when it was opened, or confirmed by any factor, within the last ten minutes (the same freshness the authenticator's enrolment asks for) — so a client who came through a desk's page or link sets up where it is paid without installing an app first. "First" means the client has no ACTIVE or PENDING_REVIEW destination of that kind; the client row is locked while that is judged, so two cannot both be first. A session older than ten minutes is answered `STEP_UP_REQUIRED` (with the factors that would do): a code, then the same request. Every further destination, and every archive, needs a step-up by another factor than the sign-in — what **replaces** where a client is paid is never confirmed by the factor that opened the session. The audit records how each was confirmed (`confirmed_by`: `TOTP`, `EMAIL`, `TELEGRAM`, `EMAIL_SIGN_IN`, `TELEGRAM_SIGN_IN`, `OPERATOR`).
- **Where a trader is paid (ADR 0024).** New settlement details for an approved trader (`trader.propose_settlement_change`) need the step-up above (ADR 0026), and then wait out the programme's hold (24 hours by default) before they can take effect: every member is told at once in the inbox and by email (`TRADER_SETTLEMENT_CHANGE`), and any administrator can stop the change without a code (`trader.cancel_settlement_change`). A stolen session alone can neither propose a change nor hide one.
- **Applications reviewed by rule (ADR 0024).** When the desk switches `auto_review` on, a trader is verified and approved by the system (`reviewed_by = SYSTEM`, audited `via: AUTO_REVIEW`) only on facts of record: the wallet proven by USDT sent from it and credited to the trader (IX102), the bank account's holder matching the applicant and on no other client's file, never rejected, and the reserve funded. An applicant the desk rejected is always a person's decision; IX138 refuses an approval without verified details and a reserve whoever writes it.
- **Team (ADR 0020 §2.11).** A `CLIENT_ADMIN` invites a person by email as an administrator or an operator; both get `can_accept_quotes`. The invitation carries no secret — only someone signed in with that email (an email code, the only way in) accepts it, within seven days — and inviting, changing a role or removing someone are sensitive client-admin actions: a step-up by another factor, as for granting quote acceptance. Withdrawing an invitation needs none. An administrator never changes or removes themselves, and team changes lock the client row, so a client always keeps an administrator. Removing a person disables their client user, ends every session of theirs and withdraws the invitations they made. Every join, role change and removal is told to the whole team in the inbox and by email. One person, one account: an email with its own account cannot join another (`client_user.user_id` unique). The database checks who invites and who accepts (IX127).
- **Client authenticator (TD-11).** A client user sets up TOTP on Account & security or the Destinations screen (Better Auth `twoFactor`, `allowPasswordless`, `skipVerificationOnEnable: false`): with Telegram linked, after a step-up by the factor they did not sign in with; with the email alone, within ten minutes of a sign-in or code (ADR 0026); never over an existing one, and it is enrolled only once a code from it is accepted. One-time recovery codes are shown once. The client surface offers no way to **remove** an authenticator or show its secret again, no new recovery codes without a fresh step-up with the current authenticator, and no trusted devices — so a stolen session cannot swap the authenticator for its own. A verified code (or recovery code) is that session's step-up. A lost authenticator is removed by the desk after confirming the person out of band (`client_user.reset_mfa`, OWNER/SUPPORT ⧗, with a reason; it ends every session of that user) — never by a public bypass. TOTP is a step-up factor for clients, not a sign-in factor: a client signs in with the email code or Telegram.
- **Client Telegram (ADR 0026).** Linked only from inside a signed-in session (`/link-social`), through Telegram's own consent screen; linking, replacing or disconnecting it is a change of factor — with a second factor present, a step-up by the other factor (so the inbox alone cannot swap it); with the email alone, a sign-in or code within ten minutes. One Telegram per person and one person per Telegram; only an active client with a verified email, or the account that Telegram itself opened (its placeholder names that Telegram, migration 0054); no provider token kept (IX136, IX137). While Telegram is an account's only way in it cannot be disconnected (`ADD_EMAIL_FIRST`). Adding the email to such an account (`/account-email/*`) is a change of factor; its code goes to the address whoever holds it (no enumeration); a still-empty Telegram account joins an earlier email account only when that account has no Telegram or authenticator of its own. A lost Telegram is disconnected by the desk (`client_user.reset_mfa`, `factor: TELEGRAM`, OWNER/SUPPORT ⧗, with a reason), which ends every session of that user and stops its alerts. Audited: `session.login_telegram`, `user.telegram_linked`, `user.telegram_unlinked`, `session.step_up_code_sent`, `session.step_up` (with the factor).
- **Self sign-up (D-17, 2026-10-10).** The workspace sign-in creates a bare client sign-in identity — no client, no role, no permission — for an address that has none, before sending the code (`startClientAccessAction`, rate-limited per caller and per address; the same answer for known and unknown addresses). Signed in with no account, a person reaches `/open-account` and Traders only; `client.open_account` creates their client with the Exchange open and makes them its `CLIENT_ADMIN` with `can_accept_quotes`, once per person (`client_user.user_id` unique, an advisory lock per user). No operator reviews the client first: what protects money afterwards is unchanged — TOTP step-up for destinations, a person on the desk prices every request, payouts only to the client's own ACTIVE destinations. KYC/AML is not performed (D-07, counsel).
- **Cross-surface addresses (TD-02).** On the client surface an address that is not an active client's — an operator's, or a disabled one — gets no code and no session, and exactly the answer an unknown address or a wrong code gets; each such refusal is audited once (`session.failed`, `NOT_A_CLIENT_ADDRESS`). The session guard and the database trigger (IX020) stay behind it.

### 2.3a Desk pages and deal links (ADR 0020 §2.10)
- `inrp2p.com/<handle>` is a desk's public storefront: indexed while the desk is live; it shows only what the desk publishes and its record from the books — never its clients, volumes, own USDT or INRP2P's fee. Its ticket computes in the browser and holds nothing.
- `/d/{token}` is a desk's deal link: the same token rules as the quote link (128-bit, base62, hash-only, `no-referrer`, `noindex`), view-only, 30 opens a minute per address hash, unknown = not found. Taking it needs a signed-in client in the client app; the first taker is the only one who ever can (IX126).
- Both are served on the public host only; a handle can never shadow a site, app or desk path (kernel `RESERVED_DESK_HANDLES`, the same list in the database).
- On the client host, `/desks/<handle>` and `/d/{token}` need a client session like every client page. Sent to sign in, a person comes back to where they were going: it is kept in `?next=` (by the proxy when there is no session cookie, by the page from the proxy's `x-inrp2p-return` when the session turns out to be over), and sign-in and account opening follow it only when it is a path on the same host (one leading slash, never `//` or a backslash, no control characters, not `/sign-in` or `/api`, at most 512 characters — `safeReturnPath`), so it can never send anyone elsewhere. Of the Exchange's own address only the deal on it is kept (D-52): direction, amount, its currency and the person's own price, each by its form, written out anew (`keptExchangePath`) — nothing else a link carries comes back. It fills in a form; sending it stays the person's tap.

### 2.3b Telegram alerts (ADR 0020 §2.14)
- A chat is linked by a one-time code the signed-in person asks for: 128-bit, base64url, SHA-256 stored, valid 15 minutes, single use; a new code replaces a waiting one. Only the bot's webhook completes a link (`SYSTEM` actor).
- The webhook is served on the public host only and refuses any request without `X-Telegram-Bot-Api-Secret-Token` equal to `TELEGRAM_WEBHOOK_SECRET` (constant-time compare, ≥ 24 characters); it acts on private chats only, at most 20 updates a minute per chat, and always acknowledges so Telegram does not retry.
- Messages are plain text (no markup parsed), name a desk's own client only to that desk's people, and carry no account numbers or addresses. The only codes the bot sends are a person's own confirmation codes (ADR 0026), to the private chat of the Telegram that person linked through Log In with Telegram — never to an alerts chat linked by a `/start` code, and never as a button to press: a code is typed into the workspace that asked for it. An alerts chat itself never signs anyone in. Linking Telegram to sign in turns the person's alerts on in that chat; disconnecting it stops them.
- **A price's alert (ADR 0056)** is the one thing the bot keeps for a chat with no account: `/start r…`, a payload from the site that names a side, a price, an amount and a language, and is trusted with nothing else. A chat has three open at most and asks 30 times an hour at most. Its number is in `rate_alert` only while the alert is open and is erased as it ends; it is in no audit event, outbox event or stored command result, and `inrp2p_readonly` cannot read the column. The alert is never linked to an account. Each is one message, never sent at night in India unless it was asked for in that night; one that Telegram never answered for goes once more, an hour later, and the table refuses a third.

### 2.3b1 GitHub's pulse to the desk (ADR 0045)
- `POST desk.inrp2p.com/api/ops/pulse` is open without a session, like the desk's sign-in and its manifest, and only on
  the desk host (404 elsewhere). It needs a GitHub Actions OIDC token minted for the desk's origin, verified against GitHub's
  published keys (RS256): GitHub's issuer, that audience, at most 15 minutes old, this repository and its owner by
  numeric id, `refs/heads/main`, a GitHub-hosted runner, and `desk-pulse.yml` or `release.yml` of main as both the
  workflow and the job's workflow (not a reusable call from elsewhere). Forks, pull requests, other branches and
  workflows, self-hosted runners: 401.
- The body is at most 64 KiB and is checked field by field: links only into this repository on GitHub, control
  characters stripped, text cut, lists capped, no time more than five minutes ahead. One row keeps the newest reading.
- It carries only what the public repository already shows (commit and pull-request titles, run links, check results).
  The desk holds no GitHub token and never calls GitHub; a merge or an Approve is always GitHub's own page.

### 2.3b2 The robot (ADR 0034)
- `@inrp2p/robot` cannot import settlement, onchain, treasury, trades, ledger or the traders' commands (lint boundary): it
  reads rows and writes only its own tables, the inbox and its own audit events. It never decides a dispute, a payment, a
  review or a refund, and refuses a secret offered in chat ("never share a code, a password, a key").
- Outside the app it writes only with the person's consent (`robot_preference`; service by default, opportunities only
  when asked for, nothing at all on request), at most once a day, never at night, and never while they are in the app.
  Every email carries a stop link: a 192-bit token per email, only its SHA-256 stored, good for that one person's robot
  messages and nothing else; the page asks before it acts and is rate-limited per caller.
- A model sees only a handbook of the product and the asking person's facts in words — never an account number, an
  address, a key, another client or a trader. Its answer is discarded if it carries any figure it was not given, and it
  is capped per day; questions and answers are deleted after 90 days.
- A Telegram chat nobody linked gets the product's rules only: nothing about any account, and no case is opened for it.

### 2.3c P2P disputes (ADR 0020 §2.15)
- Only the payee of a P2P payment opens its dispute, only the payer answers it, each as a member of its own client (a
  trader's with the right to commit). One dispute per payment, enforced by the database (IX128); a decided one never changes.
- What each side writes reaches INRP2P only: the other side's projection carries the dispute's state, never its words,
  so a note cannot move a desk's client — or a programme client — off the platform.
- INRP2P decides with `exception:resolve` and the outcome's own permission (confirming the payment, or cancelling the
  trade); *paid* runs the same sender check as the payee's confirmation and never accepts a stranger. The case closes only
  through the decision.
- An unwound SELL's refund goes only to the registered wallet the client's USDT came from, by the signer, over the
  approval threshold with a second person; the database refuses a trader's payment on an unwound deal (IX129).

### 2.3d INRP2P's earnings off the deal addresses (ADR 0020 §2.16)
- A sweep goes only to the one active `REVENUE` wallet and only from a deal address no trade uses; the database checks
  both (IX106) and that every USDT it moves is a completed trade's own margin, earmarked (IX130, IX086). Registering the
  revenue wallet is `treasury:manage_wallets` with step-up; it is watch-only — no key ever enters the system.
- A TRX reclaim goes only from a deal address no trade uses to the budget wallet; the platform's sends never draw on a
  trader's TRX (IX109).

### 2.3 Quote link (`/q/{token}`) and acceptance challenge
- Token: 128 bits CSPRNG, base62, only SHA-256 hash stored; constant-time lookup by hash; `Referrer-Policy: no-referrer`; `noindex`; no third-party scripts.
- **The token is view-only. No quote state can be changed by an unauthenticated viewer.** Opening the page records link telemetry (`open_count`, first open) but never mutates the quote.
- The link page's unauthenticated **"Decline"** is a local UI dismissal only; the quote stays SENT until authenticated rejection, desk cancellation, supersession or expiry.
- Accepting or formally rejecting requires an `acceptance_challenge` (`DECISIONS.md D-01`, `D-15`):
  - Viewer picks a masked recipient among the client's authorized users with verified email; the page never reveals full addresses or the code.
  - OTP: 6 digits CSPRNG, stored as salted hash, valid 5 min and never beyond the quote's `expires_at`, 5 verify attempts, 3 sends per quote per 10 min, single use, bound to `(quote_id, client_user_id)`; a new send supersedes the previous challenge.
  - `quote.accept_via_link` / `quote.reject_via_link` verify the code and change the quote in one transaction against DB time; the challenge is consumed atomically. OTP delivery never extends quote validity.
  - Shareable-link quotes: default validity 180 s, minimum 120 s (in-app quotes may be shorter).
  - An existing client session does not bypass the link OTP; authenticated users can act inside the app instead.
  - OTP emails contain only the code, quote reference and expiry — no amounts, bank or wallet details.
- Token dies with the quote's terminal state; revocable by dealer.
- Why an opaque DB token and not a signed link: revocable, carries no data, cannot outlive a cancelled quote.

## 3. RBAC permission matrix

Legend: ✔ allowed · ⧗ allowed with step-up MFA · ✱ requires second approver (different user) · — denied.

| Permission | OWNER | DEALER | SETTLEMENT_OP | FINANCE | SUPPORT | READ_ONLY |
|---|---|---|---|---|---|---|
| `desk:view` | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| `economics:view` (route rate, margin) | ✔ | ✔ | — | ✔ | — | — (grantable) |
| `pricing:configure` | ⧗ | — | — | — | — | — |
| `request:create` / `request:decline` | ✔ | ✔ | — | — | create only | — |
| `request:withdraw` (withdraw a request on behalf of the client) | ✔ | ✔ | — | — | — | — |
| `quote:create` / `quote:send` / `quote:cancel` | ✔ | ✔ | — | — | — | — |
| `quote:send_negative_margin` | ⧗ | — | — | — | — | — |
| `quote_link:create` / `revoke` | ✔ | ✔ | — | — | — | — |
| `settlement:create_payout` | ✔ | — | ✔ | — | — | — |
| `settlement:record_incoming` (record a client's incoming INR reference, T2) | ✔ | — | ✔ | — | — | — |
| `settlement:confirm_payout` / `confirm_incoming` | ⧗ | — | ⧗ | — | — | — |
| `crypto:submit_tx_for_verification` | ✔ | — | ✔ | ✔ | — | — |
| `trade:cancel` | ⧗ | ⧗ | — | — | — | — |
| `trade:request_destination_change` (an open trade pays to another verified destination of its client, TD-18; changes nothing until approved) | ⧗ | — | ⧗ | ⧗ | ⧗ | — |
| `trade:approve_destination_change` (approve or decline it — never the requester) | ⧗✱ | — | — | ⧗✱ | — | — |
| `exception:open` | ✔ | ✔ | ✔ | ✔ | ✔ | — |
| `exception:resolve` (non-financial) | ✔ | ✔ | ✔ | ✔ | — | — |
| `adjustment:request` | ✔ | ✔ | ✔ | ✔ | — | — |
| `adjustment:approve` | ⧗✱ | — | — | ⧗✱ | — | — |
| `refund:approve` | ⧗✱ | — | — | ⧗✱ | — | — |
| `treasury:manage_wallets` | ⧗ | — | — | ⧗ | — | — |
| `client:manage` / contacts | ✔ | ✔ | — | — | ✔ | — |
| `client:trash` (move an account to the desk's trash or back, ADR 0046: it goes offline as a trader and its desk is suspended, its people are signed out) | ⧗ | ⧗ | — | — | — | — |
| `client_bank:add` (operator on behalf) | ⧗ | — | — | — | ⧗ | — |
| `client_wallet:manage` (add or archive client wallets, operator on behalf) | ⧗ | — | — | — | ⧗ | — |
| `client_user:grant_accept_quotes` | ⧗ | — | — | — | ⧗ | — |
| `client_user:reset_mfa` (remove a client user's authenticator after verifying the person out of band; ends their sessions, TD-11) | ⧗ | — | — | — | ⧗ | — |
| `route_settlement:record` | ✔ | — | — | ✔ | — | — |
| `route_settlement:confirm` (confirms the movement and allocates the obligation side it was recorded against) | ⧗ | — | — | ⧗ | — | — |
| `route_positions:view` | ✔ | ✔ | — | ✔ | — | — |
| `custody:configure` (adapter, deposit pool) | ⧗ | — | — | ⧗ | — | — |
| `chain:backfill` (read a historical block range again for named exchange addresses, TD-06) | ⧗ | — | — | ⧗ | — | — |
| `custody:refresh_balance` (read what an exchange address holds now, from the configured providers, B2) | ✔ | — | ✔ | ✔ | — | — |
| `bank_account:reveal` | ⧗ | — | ⧗ | ⧗ | — | — |
| `ledger:view` / `pnl:view` / `export` | ✔ | pnl only | — | ✔ | — | — |
| `traders:view` (traders, their rates, capacity, orders and reserve) | ✔ | ✔ | — | ✔ | — | — |
| `traders:assign` (route a request to a trader; release an accepted order) | ✔ | ✔ | — | — | — | — |
| `traders:pause` (pause or resume a trader; disable or enable new assignments) | ⧗ | ⧗ | — | ⧗ | — | — |
| `traders:configure` (approve or reject; limits, Security Reserve, reward, settlement details, programme settings) | ⧗ | — | — | ⧗ | — | — |
| `trader_payout:record` (record a reserve withdrawal or reward payout sent) | ✔ | — | — | ✔ | — | — |
| `trader_payout:confirm` (confirm or reject it — posts the movement) | ⧗ | — | — | ⧗ | — | — |
| `trader_reserve:apply` (ask to apply a trader's Security Reserve to USDT one of its orders did not deliver, TD-21; withdraw the request) | ⧗ | — | — | ⧗ | — | — |
| `trader_reserve:approve` (approve or decline it — never the requester; end an approved one before its USDT moves) | ⧗✱ | — | — | ⧗✱ | — | — |
| `desks:view` (every desk, its deals, clients' counts, fees and disputes, ADR 0020) | ✔ | ✔ | — | ✔ | — | — |
| `desks:moderate` (suspend or resume a desk; hide or show its page; rename it — with the reason, which its trader sees) | ⧗ | ⧗ | — | — | — | — |
| `fees:propose` (propose a change of the platform's fee; withdraw one's own proposal) | ⧗ | — | — | ⧗ | — | — |
| `fees:approve` (approve or reject a proposed fee — never the proposer) | ⧗✱ | — | — | ⧗✱ | — | — |
| `network:view` (the TRX network budget, every funder's deposit, sends and their attempts, ADR 0017) | ✔ | ✔ | ✔ | ✔ | — | — |
| `network:manage` (publish the TRX price; record a TRX deposit or a platform top-up by its hash) | ⧗ | — | — | ⧗ | — | — |
| `chain_send:approve` (approve a send the signer will sign — above the payout threshold, never the person who asked) | ⧗✱ | — | ⧗✱ | ⧗✱ | — | — |
| `chain_send:cancel` (cancel a send no transaction of which can still land; its payout or payment ends with it) | ⧗ | — | ⧗ | ⧗ | — | — |
| `network_withdrawal:decide` (approve or reject a trader's withdrawal of its TRX network deposit) | ⧗ | — | — | ⧗ | — | — |
| `receipt:view` | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| `audit:view` | ✔ | — | — | ✔ | — | — |
| `users:manage` / `roles:assign` | ⧗ | — | — | — | — | — |
| `settings:payout_approval` (the payout second-person threshold, §4; on, off or moved, with a reason) | ⧗ | — | — | — | — | — |
| `settings:network_fees` (the network fee policy: energy priced and held, buffers, the minimum net margin, the signer's switch; with a reason) | ⧗ | — | — | — | — | — |
| `settings:new_business` (pause or resume new requests, quotes, acceptances and trader offers; started trades continue) | ⧗ | — | — | ⧗ | — | — |
| `operations:restore_fence` (hold outgoing payments by hand after records were lost, or record the reconciliation that asks to release them) | ⧗ | — | — | ⧗ | — | — |
| `operations:approve_restore_fence_lift` (approve or decline releasing outgoing payments after a restore — never the person who reconciled) | ⧗✱ | — | — | ⧗✱ | — | — |
| `robot:view` (the robot's view of the exchange: who is stuck where, demand nobody served, what it sent and what came of it, ADR 0034) | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| `robot:answer` (answer or close a question the robot passed to a person; the answer reaches its asker) | ✔ | ✔ | — | — | ✔ | — |
| `robot:configure` (whether the robot reaches people outside the app, answers with a model, its quiet hours and playbooks; with a reason) | ⧗ | — | — | — | — | — |
| `referral:pay` (Bring a bhai, ADR 0039: recording a withdrawal of referral rewards as sent, with its TRON transaction) | ⧗ | — | — | ⧗ | — | — |

Rules:
- Authorization is checked inside the command (server), never inferred from the UI.
- Query-level redaction: users without `economics:view` receive DTOs where route rate / margin fields do not exist (not nulled — absent).
- OWNER role assignment requires another OWNER's approval (✱) once more than one OWNER exists: one OWNER requests it (`identity.request_owner`), another OWNER approves it in their own session (`identity.approve_owner`) and the grant is made in that transaction; a name in a payload approves nothing. With exactly one active OWNER, that OWNER grants it alone (single-OWNER mode, audited as such). Nobody grants themselves a role. The first OWNER — and the recovery of a lost sole OWNER — exist only through the protected procedure `scripts/operator-admin.ts`, run with the infrastructure database credential; the database refuses the application role any other way to an OWNER row, and any removal of one (IX091). See RUNBOOKS `operator-access`.
- Every operator command re-checks, in its own transaction, that the account is ACTIVE and the session it came from is still open (`assertLiveOperator`): disabling an account or revoking a session stops the next command, not just the next page.
- An idempotent replay (the same key, the same request) returns its stored result only after the command's authorization passes again for the caller now; the request identity includes the caller and the surface, so another person's — or another surface's — use of a key is refused (`IDEMPOTENCY_KEY_REUSED`).
- `created_by ≠ approved_by` enforced by DB CHECK on `financial_adjustment`.
- Route obligations and route settlements reveal route economics, so every `route_*` permission is limited to roles that already hold `economics:view` (OWNER, FINANCE; DEALER read-only positions). Exception: confirming a direct (`payer = ROUTE`) payout leg needs only `settlement:confirm_payout`; the route allocation is computed by the system and its amounts are not shown to users without `economics:view`.

## 4. Separation of duties (V1 defaults)

| Action | Rule |
|---|---|
| Financial adjustment | requester ≠ approver |
| Refund of confirmed client funds | requester ≠ approver |
| Payout confirmation | above a threshold (default ₹2,500,000 per leg; a USDT leg valued at its trade's frozen client rate) the user who marked a leg sent cannot confirm it, and the system never does. The sender and confirmer are recorded from the verified actor (`settlement_leg.sent_by` / `confirmed_by`); a leg sent before they were recorded falls back to its creator. Enforced in the command and by the database (IX090). The threshold is `settings:payout_approval` (OWNER ⧗, with a reason, append-only history) |
| Capacity increase | audited; above threshold requires approver |
| Signer's USDT transfer (ADR 0017) | a client payout above the payout threshold is sent only after a second person approves it on the Network page (`chain_send:approve`), and that person — never the requester — counts as the confirmation's second person; a refund is sent only by its approver (`refund:approve`), who is not its creator; a withdrawal of a trader's TRX by `network_withdrawal:decide` |

A single-person desk can run V1 by disabling thresholds explicitly in Settings (audited action, OWNER only).

## 5. Data protection

- Encryption at rest: managed Postgres storage encryption + application envelope encryption for account numbers and client contact phone numbers; TOTP secrets are stored encrypted as Better Auth's two-factor plugin manages them (verified in Phase 1).
- **Key-encryption key (TD-03).** Each sealed value has its own AES-256-GCM data key, bound to its field and owner as AAD; the data key is wrapped by an **AWS KMS** symmetric key (`INRP2P_KEK_PROVIDER=aws-kms`, `INRP2P_KMS_KEY_ARN`) under the fixed encryption context `{app: inrp2p, purpose: field-data-key}`, so the application never holds the KEK and KMS will not unwrap a data key under any other context. Calls are signed (SigV4) with the workload's role credentials; a KMS that cannot be reached fails the operation — never a plaintext fallback. Every sealed value names its key id, so a new KMS key is introduced with the old one listed in `INRP2P_KEK_PREVIOUS` and old values stay readable. With `INRP2P_ENV=production` the process refuses to start on a locally held KEK (current or previous), a missing configuration, or one of the repository's own test keys. Provisioning, the minimal IAM policy and rotation: RUNBOOKS `field-encryption-keys`.
- Keyed HMAC (separate key, from the secret manager) for bank account dedup and UTR lookup.
- Masking helpers are the only way to render account numbers (`•••• 8219`) and UTRs (`••••7118`); raw values never enter logs, audit `before/after`, notifications or receipts beyond last 4 (receipts show full UTR — see D-09).
- Attachments in private object storage, served via short-lived signed URLs after permission check; SHA-256 recorded.
- Backups encrypted; restore drills in launch checklist.
- **One seed, only in the worker (ADR 0017).** The exchange's HD wallet seed exists as 24 words on paper (two copies, RUNBOOKS `custody-seed`) and, in the system, only as `INRP2P_CUSTODY_SEED_SEALED` in the worker's secret: envelope-sealed under a KMS key of its own that only the worker's role may use, only to Decrypt, only under `{app: inrp2p, purpose: custody-seed}`. The worker opens it once into memory and signs only the two transaction shapes the exchange sends, from a deal address or the budget wallet, after checking the derived key is the transaction's own sender. The web app holds the account's extended public key only and is forbidden by lint to import the signer; a production web app with a seed refuses to start. No other private key or seed exists anywhere — enforced by review and the secret scanner (hex-64 / mnemonic patterns; the BIP-39 test vector is the one allowed fixture).

## 6. Database hardening

- Roles: `inrp2p_app` (the web), `inrp2p_worker` (a member of `inrp2p_app`, plus the job queue's schema), `inrp2p_readonly` (reports, `SELECT` only), and the migration owner. None can log in, create objects in `public`, truncate, or reference a table; logins are separate roles that are members of these. DML is limited per table: insert-only on `ledger_*`, `audit_event`, `trade_economics`, `*_transition`; elsewhere updates only on named columns; rows deleted from eleven tables only, none of them financial. `test/integration/security-gate-db.int.test.ts` pins all of it.
- Triggers reject UPDATE/DELETE on append-only tables for every role, the owner included.
- Status columns change only through the transitions their state machine allows: column grants plus `inrp2p_guard_status_transition` triggers, defense in depth behind the TS state machine. Two functions run with their owner's rights (`inrp2p_enqueue_outbox_dispatch`, `inrp2p_schema_version`); no default privileges give a later table to anyone.
- No human production DB write access; break-glass procedure: OWNER + FINANCE, time-boxed credentials, full session logging.

## 7. Web / API

- CSRF: `SameSite` cookies (`Strict` on the desk, `Lax` on the client app) + Origin verification on every mutation: Next.js's own Origin/Host check on server actions, Better Auth's trusted origins on its endpoints; no route changes state on `GET`. There is no per-form token: nothing mutates outside those two.
- CSP: strict (`default-src 'self'`, nonces for scripts, no inline eval), `frame-ancestors 'none'`, HSTS preload.
- `Permissions-Policy`: every capability the product does not use is denied on every host. Passkeys are the one exception, on the desk host only (`publickey-credentials-get=(self)`, `publickey-credentials-create=(self)`, ADR 0044); the client app and the public site deny them.
- Rate limits (Postgres/edge token bucket): login 5/15min per account+IP, OTP verify 5 attempts per code (a client's step-up and add-email codes are taken before a guess is compared, so guesses sent at once count one by one), client sign-in codes 5 sends and 10 sign-ins per address per 10 min on top of the per-caller limits, client step-up and add-email codes 5 sends per session per 10 min (add-email also per address), quote link open 30/min per IP, quote-link OTP send 3 per quote per 10 min and 10/hour per IP, OTP verify 5 attempts per challenge, quote accept/reject 5/min per token, financial mutations 60/min per user. Public lookups that read the database answer at most so many times before they say "wait" (429): a desk name, 120 per address and 3,000 in all per 10 min; a landing page's visit events are kept 60 per address per 10 min. A route answers a caller's own mistake (signed in without the Exchange, an id it cannot read, too many tries) as a 4xx with the code alone, never as a 500.
- Idempotency-Key header required on all financial mutation endpoints; UI generates a key per intent (not per click).
- Uniform error messages on auth and link lookup (no token/email enumeration).
- Dependency scanning, lockfile pinning, SBOM in CI.

### 7a. Sign-in endpoints

Each surface answers only the Better Auth endpoints the product calls (`SERVED_AUTH_PATHS` in `packages/identity/src/auth/config.ts`): 14 on the desk, 17 on the client app. Every other endpoint Better Auth or a plugin defines — password reset, deleting the account, changing the email, reading an OAuth token — is answered 404 before Better Auth reads the request, so an upgrade that changes a default or brings an endpoint cannot open one. `packages/identity/test/security-gate-auth.int.test.ts` asks every endpoint, signed out and signed in.

### 7b. Addresses the server posts to

The server posts only to addresses it was built with, with one exception: a browser's push subscription names the address its notifications go to, and the person subscribing chooses it. So a subscription must name a browser's push service — Google's (`fcm.googleapis.com`, `android.googleapis.com`), Mozilla's (`*.push.services.mozilla.com`), Apple's (`*.push.apple.com`) or Microsoft's (`*.notify.windows.com`) — over https, on the default port, with no user in it (`isPushServiceEndpoint` in `packages/adapters/src/web-push.ts`). It is checked when the subscription is made; again before each send, where one stored before the rule is revoked without a request; and by the sender itself, which also follows no redirect. A browser whose push service is not listed cannot turn notifications on until its maker's service is added by name.

## 8. Audit coverage (must emit)

`rate.changed` · `quote.created/sent/accepted/rejected/expired/cancelled` · `quote_link.created/opened/revoked` · `acceptance_otp.sent/verified/failed/superseded` · `client_user.accept_permission_changed` · `deposit_address.assigned/released/retired` · `custody.capability_changed` · `route_obligation.created/partially_settled/settled/cancelled` · `route_settlement.recorded/confirmed/allocated/failed` (DIRECT_TO_CLIENT with actor SYSTEM and the leg's correlation id) · `leg.payer_reclassified` · `quote_link.local_decline` is **not** audited (no server call) · `routes.settlement_model_changed` · `capacity.reserved/consumed/released/changed` · `settlement_account.selected` · `usdt.detected/confirmed/failed` · `utr.entered/changed` · `leg.*` · `trade.*` transitions · `adjustment.requested/approved/rejected` · `exception.opened/resolved/voided` · `client_bank.added/archived` · `client_wallet.added/archived` · `user.role_granted/revoked` · `user.mfa_enrolled/reset` · `user.passkey_added/removed` · `session.login/login_passkey/logout/step_up/failed` · `bank_account.revealed` · `settings.threshold_changed` · `export.generated` (kind, period, row count and the sha256 of the bytes served) · `receipt.generated` (the snapshot's hashes, never the document) · `statement.imported` (the file's name and sha256, its period and what it reconciled — never its contents).

Stored: actor, time, action, entity, redacted before/after, correlation id, idempotency key, session id, hashed IP — never the address itself. Where a person signed in from (address, the edge's country/subdivision/city, user agent) is kept apart in `sign_in` (migration 0052): append-only for the application, never exported, shown only to `client:manage`, and removable by the database owner. Sealed hourly into `audit_seal` hash chain; seal hashes exported daily to an external write-once location (an S3 bucket under Object Lock in compliance mode, `audit_seal_export`, migration 0034), and the trail is verified against that archive every day — the seals here and the events re-hashed — so a database rewritten and re-sealed to agree with itself is still caught (FI-53). After a restore, outgoing payments are held until two people have reconciled (FI-54, RUNBOOKS `restore-fence`).

## 9. Compliance boundary (not legal advice — requires counsel before launch)

INRP2P Exchange operates in a regulated area. Before production launch, counsel must confirm at minimum: registration obligations for virtual-digital-asset service providers in India (FIU-IND under PMLA), KYC/AML/sanctions screening requirements for clients and settlement entities, tax obligations on VDA transfers (e.g. TDS), banking-partner terms for INR settlement accounts, and the treatment of direct payouts made by a liquidity route to client bank accounts (`DIRECT_TO_CLIENT`). Engineering Phase 1 is not blocked on these details (`DECISIONS.md D-07`), but production launch is. Until counsel confirms, the product, public site, SEO pages, receipts and notifications make **no regulatory claims** (registration, licence, "regulated", approvals or compliance status). The product must support (V1 hooks): client KYC status gating trading, record retention, suspicious-activity escalation, and export for regulators. The system must never provide features whose purpose is structuring payments below thresholds.

## 10. Security gate

The protections above are pinned by tests that fail the pull request that weakens one. They run in CI with the rest of the checks and tests; `pnpm test:security` runs every one in the table below and nothing else (the integration ones need `TEST_DATABASE_URL` or Docker).

| Test | What a change has to get past |
|---|---|
| `apps/web/test/security-gate.unit.test.ts` | Every server action, API route and desk or workspace page calls a session check; the six actions and 17 routes that work signed out are named, each with what protects it. The proxy sees every request but static files; the image optimizer fetches no other site. The two public routes that read the database for anyone, a desk name and a visit event, call the rate limit. |
| `packages/adapters/test/security-gate-push.unit.test.ts`, `test/integration/security-gate-push.int.test.ts` | Push goes to push services only (§7b): the addresses taken and refused, the sender posting nothing elsewhere and following no redirect, a subscription refused when made and one stored before dropped at its first send. |
| `packages/identity/test/security-gate-auth.int.test.ts` | Each surface answers only its listed sign-in endpoints (§7a), asked over HTTP signed out and signed in. |
| `test/integration/security-gate-db.int.test.ts` | What each database role may do (§6): hard rules, a committed snapshot of every right, column and guard trigger, and attacks tried as the web role. |
| `scripts/test/security-gate-sql.unit.test.ts` | SQL is built from text (`sql.raw`, an interpolated `query`) only in the four places listed, each with a constant: a value can never become SQL. |
| `apps/web/test/headers.unit.test.ts`, `apps/web/test/surface.unit.test.ts`, `apps/web/test/proxy.int.test.ts` | CSP and headers, which paths need a session on which host, operator MFA. |
| `scripts/check-versions.ts`, `scripts/secret-scan.ts` | Third-party CI actions pinned to a commit; no key or seed in the repository. |

When one fails, the change is wrong until shown otherwise. Do not widen a list or regenerate the snapshot to make it pass: make the new action, route or page check the session, or close the endpoint. Something that must work signed out, a new endpoint, or a new database right is the owner's decision, written down in the test with what protects it.
