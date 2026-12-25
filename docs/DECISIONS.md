# INRP2P Exchange — Decisions

Revision 3 — 2026-09-16. Founder review of revision 2 applied (direct route settlement, authenticated rejection, approved stack, link timing).
Status values: **Resolved** (founder decision) · **Default** (proposed, not objected to; may be changed without reopening Phase 0) · **Gate** (resolved in principle; a named external fact must be confirmed before a specific implementation step).

| ID | Topic | Status | Blocks |
|---|---|---|---|
| D-01 | Quote link acceptance authentication and link timing | Resolved (rev 3: timing) | — |
| D-02 | USDT deposit attribution | Resolved + **Gate** | Deposit-address implementation (Phase 2) until custody provider capability is confirmed |
| D-03 | Liquidity route settlement model | Resolved (rev 3: obligation recognized at acceptance) | — |
| D-04 | `EXCEPTION` as hold overlay | Resolved | — |
| D-05 | TRON confirmation providers and thresholds | Default | — |
| D-06 | Technology stack | **Resolved (rev 3)** | — |
| D-07 | Compliance scope | Resolved | Production launch (counsel), not engineering |
| D-08 | Client authentication method | Resolved (rev 3, via Better Auth) | — |
| D-09 | Full UTR on client receipts | Default | — |
| D-10 | Brand colour and accessible variants | Resolved | — |
| D-11 | INR number formatting | Resolved | — |
| D-12 | No payouts before client leg confirmed | Resolved (rev 3, applies to route-paid legs too) | — |
| D-13 | Trade `OPEN` state removed | Resolved | — |
| D-14 | Route execution modes and direct-to-client settlement | **Resolved (new, rev 3)** | — |
| D-15 | Quote rejection requires authentication | **Resolved (new, rev 3)** | — |
| D-16 | Counterparty-funded execution (trader liquidity, no platform advance) | **Resolved (owner, 2026-10-04)** | — |

---

## D-01 — Quote link acceptance — Resolved (timing revised in rev 3)
- Opening or viewing a quote link **never** authorizes acceptance or any other quote state change. The token grants read access to the client projection of one quote, nothing more (see D-15 for rejection).
- Final acceptance through a link requires identity verification by a **short-lived one-time code (OTP)** sent to a **verified contact of an authorized client user** of the quote's client.
- "Authorized client user" = a `client_user` with role `CLIENT_ADMIN` or `CLIENT_TRADER` and `can_accept_quotes = true`. "Verified contact" = that user's login email marked verified by Better Auth (V1 channel: email). Telegram/WhatsApp/SMS OTP delivery later through the same `NotificationAdapter` boundary.
- The link page shows recipients only in masked form (`a•••@acmepay.in`); the code is never displayed on the page.
- OTP: 6 digits, CSPRNG, stored as hash, valid 5 minutes and never beyond the quote's `expires_at`, max 5 verification attempts, max 3 sends per quote per 10 minutes, single use, bound to one quote and one client user. Requesting a new code supersedes the previous one.
- Verification and acceptance run as **one command** (`quote.accept_via_link`): the challenge is consumed and the quote accepted in the same transaction, judged against DB time. OTP delivery time never extends quote validity.
- The acceptance challenge is an **INRP2P domain primitive**, not Better Auth's OTP: it needs quote-specific TTL, attempt limits, actor binding, DB-time validation, idempotency and atomic consumption together with acceptance.
- No per-client "bearer link" opt-out exists.
- In-app acceptance requires an authenticated client session (Better Auth email-OTP login, D-08); the accepting user must hold `can_accept_quotes`.
- **Timing (rev 3):** quotes with a shareable link default to **180 seconds** validity with a **minimum of 120 seconds**. A link may be attached to an already-sent quote only while ≥ 120 seconds remain. In-app authenticated quotes may use shorter validity (minimum 30 seconds). OTP never extends expiry.
- Acceptance records `accepted_by_user_id`, `accepted_via` (`APP` | `LINK`) and `acceptance_challenge_id`.

## D-02 — USDT deposit attribution — Resolved, with Gate
- SELL_USDT trades are attributed **only** by a **unique deposit address per trade**, supplied through the `CustodyAdapter` (wallet adapter) by either address derivation or a provider-managed address pool.
- The adapter declares its capability: `capabilities() → { depositAddress: 'DERIVED' | 'POOL' | 'UNSUPPORTED' }`. The domain calls `allocateDepositAddress(network, tradeRef)` and never knows which mechanism is used.
- An address has at most one open assignment. After the trade reaches a terminal state the address enters `COOLDOWN` (default 7 days) before it can be reassigned (pool mode) or is retired (derived mode, default: never reused).
- There is **no** fallback attribution by shared address, amount matching, sender wallet, or operator guessing. Funds that arrive at an address with no open assignment are recorded to `SUSPENSE:UNALLOCATED` with an exception — that is recording, not attribution.
- If no address can be allocated at acceptance, acceptance fails cleanly (`DEPOSIT_ADDRESS_UNAVAILABLE`) and the desk is alerted.
- **Gate:** before the deposit-address module is implemented (Phase 2), the chosen custody/wallet provider must be confirmed to support derivation or pooling of TRC20 receive addresses, including how funds on those addresses are consolidated and what that requires (e.g. TRX for energy/bandwidth). If it does not, implementation stops and the exact limitation is reported to the founder. No alternative attribution logic is to be designed in its place.
- The application still stores no private keys.

## D-03 — Liquidity route settlement — Resolved (revised in rev 3)
- Route obligations are modelled **separately** from client settlement. A client trade completes when the client obligation is satisfied; it never waits for the route.
- `liquidity_route.settlement_model` ∈ `PER_TRADE` | `PREFUNDED` | `NET_SETTLED`. V1 implements **`PER_TRADE`** only; configuring another model is rejected by validation until that model is implemented. The schema and ledger accounts are designed so the other two can be added without changing trades, client settlement or existing obligations.
- `PER_TRADE`: each accepted trade creates one `route_obligation` (status OPEN) whose amounts and execution mode are frozen from the trade's route economics (SELL: exchange delivers `base` USDT, route delivers `route_value_inr`; BUY: exchange delivers `route_value_inr`, route delivers `base` USDT).
- Actual provider settlement is recorded as `route_settlement` records, each referencing one real movement (TRC20 transfer or INR transfer with UTR), and allocated to obligations through `route_settlement_allocation`. Allocation is many-to-many by design, so net/batch settlement later needs no new model. Execution modes are defined in D-14.
- Provider interaction sits behind a new `RouteAdapter` port. V1 implementation: `ManualRouteAdapter` (operator records, system verifies on-chain evidence where applicable).
- Ledger (rev 3): route receivable/payable are recognized **at acceptance** together with the client obligation, with the margin held in `LIAB:DEFERRED_MARGIN` and moved to `REVENUE:GROSS_MARGIN` at trade completion. This lets route movements (including direct payouts) reduce the route receivable before completion without negative balances. Prefunding (`ASSET:ROUTE_PREFUND:{r}`) is reserved for `PREFUNDED`, unused in V1.

## D-04 — Exception overlay — Resolved
Exceptions are `ExceptionCase` records plus a `hold` flag on the trade. The lifecycle state is preserved; several exceptions may be open at once; the UI shows "Exception" as the primary status while `hold = true`.

## D-05 — TRON confirmation — Default
Primary provider + independent second provider. CONFIRMED requires: solidified block, `SUCCESS` receipt, Transfer log from the configured USDT contract, destination = the expected destination (assigned deposit address for client deposits). Dual-provider agreement required at ≥ 10,000 USDT (configurable). Scanner lag alert > 2 minutes behind the solidified head.

## D-06 — Stack — Resolved (rev 3)
- Node.js 24 LTS · TypeScript 6 (`strict`) · latest patched stable Next.js 16.x with its paired React · PostgreSQL 18.6 · Kysely with explicit SQL migrations · Graphile Worker · pnpm workspaces · Vitest + Testcontainers · Playwright · Storybook.
- **Better Auth** for standard authentication: users, sessions, email verification, client email-OTP login, operator TOTP two-factor. No proprietary general auth/session framework. Better Auth schema is committed as explicit SQL migrations.
- INRP2P keeps: RBAC and every command-level authorization rule from Phase 0, step-up freshness, auth audit, and the quote-bound acceptance challenge (D-01).
- Hosting remains open (managed Postgres 18 with PITR, KMS, private object storage); not a Phase 1 blocker. Data-residency requirements, if any, go to counsel (D-07).

## D-07 — Compliance — Resolved
- Engineering Phase 1 is **not** blocked on legal implementation details.
- Compliance and audit hooks designed in Phase 0 are preserved: client `kyc_status` gating quote acceptance, screening result fields, document attachments, retention policy, append-only audit with sealing, regulator/export capability.
- The product, public site, SEO pages, receipts and notifications make **no regulatory claims** (registration, licence, compliance status, "regulated", "RBI/FIU approved" or similar) until confirmed by India counsel. This is enforced by a content checklist in Phase 9 and code review of all public copy.
- Production launch remains gated on counsel sign-off, including the treatment of direct route payouts to client bank accounts (D-14).

## D-08 — Client authentication — Resolved (rev 3)
Passwordless email-OTP login for client users through Better Auth (verifies the email, satisfying D-01's "verified contact"). Optional TOTP per client user; TOTP required for `CLIENT_ADMIN` when adding/archiving bank accounts or wallets. *Amended by D-20:* a client's first bank account and first wallet may be confirmed by a sign-in by email code in the last ten minutes.

## D-09 — UTR visibility — Default
Masked `••••7118` in UI rows; full UTR on the client's own receipt; full view for operators with permission.

## D-10 — Brand colour — Resolved
- `--brand-primary` = **`#F04E23`** (sampled from the supplied logo) for brand signal, arcs, active rails, focus rings, selection, large display elements.
- `--brand-action` = **`#C8401A`** (5.00:1 with white) for any orange surface that carries text (primary buttons) and for orange text; hover `#B83A16`.
- Readable muted text uses **`#6B6F77`** (≥ 4.5:1 on both `#FFFFFF` and `#F7F5F0`); `#91959D` is limited to disabled/decorative use. Secondary text `#656A73` already passes.
- The logo asset is used as supplied.

## D-11 — INR formatting — Resolved (rev 2, owner, 2026-12-22)
- Every surface displays INR in **lakhs and crores**, the way India writes it: the last three digits together, then in twos — `₹1,02,550`, `₹1,02,00,000.00`. This covers the client product, the operator desk, the site, receipts, notifications, the Telegram bot and what Bhai says. (Rev 1, 2026-09-16, had international three-digit grouping, `₹10,200,000`; the owner reversed it on 2026-12-22.)
- **USDT and TRX stay in thousands** (`100,000 USDT`, `1,250.5 TRX`): they are not rupees, and wallets and explorers write them so.
- An amount being typed is grouped as its currency is; commas are dropped before it is read, so either grouping can be typed or pasted.
- Storage and computation are locale-free: `BIGINT` minor units; JSON as plain decimal strings without grouping (`"10200000.00"`).
- The grouping is one function, `groupRupees` in `packages/kernel` (`groupDigits` in `packages/ui/format` for thousands), and does not depend on the runtime/browser locale (no `Intl` locale defaults).
- Compact forms (`₹1.02Cr`, `₹65L`, `₹64.5k` — crore, lakh, thousand; USDT `2.1M`, `100k`) are allowed only in summaries, never where the exact amount is the evidence (legs, receipts, quotes).
- Messages already stored keep the text they were written with; the inbox shows their rupees in lakhs.
- A receipt keeps the grouping it was issued with: its recorded hash is of those bytes. Receipts issued before 22 December 2026 are written in thousands again when opened (`RECEIPT_HTML_EDITIONS`), not in lakhs.
- CSV/JSON exports carry ungrouped decimals.

## D-12 — Credit — Resolved
No payout before the client's incoming leg is confirmed in V1 — this applies equally to exchange-paid and route-paid (`DIRECT_TO_CLIENT`) payout legs. Pre-funding trusted clients would be a separately designed feature.

## D-13 — Trade `OPEN` state — Resolved
Removed. Acceptance creates the trade directly in `AWAITING_FIRST_LEG`.

## D-14 — Route execution modes and direct-to-client settlement — Resolved (rev 3)
**Problem.** The primary real-world route is: client sends USDT → the liquidity route sends INR **directly to the client's bank account**. One real INR transfer (one UTR) then satisfies both the client payout obligation and part of the route's INR obligation to the exchange.

**Decision.**
- `liquidity_route.execution_mode` ∈ **`DIRECT_TO_CLIENT`** | **`TO_EXCHANGE`**, frozen per trade at acceptance (`trade_economics.route_execution_mode`, `route_obligation.execution_mode`). It is orthogonal to `settlement_model` (D-03). V1: `PER_TRADE` × both modes.
  - `DIRECT_TO_CLIENT`: the route delivers the client's payout asset straight to the client's saved destination (SELL: INR to bank; BUY: USDT to wallet). Exchange accounts may still top up (mixed payers).
  - `TO_EXCHANGE`: the route delivers to exchange INR accounts / treasury; the exchange pays the client.
- **One movement, one evidence row, one journal.** Every real transfer is a single `fiat_transfer` (unique UTR) or `crypto_transfer` (unique tx/log) and posts exactly one journal keyed by the movement. Legs and route settlements are links (`transfer_allocation`, dimensions CLIENT and ROUTE) and never post.
- A payout leg has `payer` `EXCHANGE_ACCOUNT` or `ROUTE`. Confirming a `ROUTE` leg is one atomic command: movement confirmed → leg COMPLETED (CLIENT dimension) → system-created `route_settlement` (flow `DIRECT_TO_CLIENT`) allocated to the trade's route obligation (ROUTE dimension) → journal **Dr CLIENT_PAYABLE / Cr ROUTE_RECEIVABLE** → trade completion if the client obligation is met. Any precondition failure rolls back all of it.
- The trade completes on client obligations alone; route residuals stay on the route obligation.
- Example: SELL 100,000 USDT, client ₹102.00, route ₹104.20. Route pays ₹10,200,000 directly to the client (one UTR). The trade is COMPLETED and ₹220,000 margin realized; the route obligation is PARTIALLY_SETTLED with ₹220,000 INR still receivable (and the 100,000 USDT exchange-side delivery open until sent). The residual is closed by a `FROM_ROUTE_TO_EXCHANGE` settlement or an approved financial adjustment.
- Direct payouts consume no exchange INR account capacity. Client-facing views and receipts never reveal the route or remitter identity.
- Out of V1: client pays the route directly.

## D-15 — Quote rejection requires authentication — Resolved (rev 3)
- An unauthenticated viewer of a quote link cannot change quote state.
- The link page's **"Decline"** without verification is a **local UI dismissal** only (no server mutation, no audit event). The quote stays SENT until authenticated rejection, desk cancellation, supersession or expiry.
- Formal rejection (`REJECTED`) requires either an authenticated client session of a user with `can_accept_quotes` (`quote.reject`) or a consumed OTP acceptance challenge on the link (`quote.reject_via_link`).

## D-16 — Counterparty-funded `PER_TRADE` execution — Resolved (owner, 2026-10-04)
Full record: `docs/adr/0016-counterparty-funded-execution.md`.
- Every client exchange is executed with the funds of the parties of that trade: the client's confirmed funds pay
  for what the client receives, and the counterparty (a trader, or a desk route) funds the counter-asset. The
  platform's own working USDT/INR is never advanced and may be zero.
- The funding model is frozen per trade (`trade_funding`): `COUNTERPARTY_FUNDED` for every trade accepted from
  migration 0024 on; `LEGACY_EXCHANGE_FUNDED` only for trades accepted before it. It is orthogonal to the execution
  mode (D-14): `TO_EXCHANGE` stays the V1 transit for trader routes, and `PER_TRADE` (D-03) is unchanged.
- An exchange-paid client payout needs counterparty funds of the same trade at the account/address it is sent from;
  a payment to the counterparty (`TO_ROUTE`) or a refund needs the client's funds of the same trade. A confirmed
  incoming movement is earmarked at most once (funding allocations, FI-70…FI-79). D-12 still holds.
- The exchange hands client funds to the counterparty only after the counterparty delivered (delivery versus
  payment). Acceptance never reserves treasury funds for a counterparty-funded trade; FI-33 keeps protecting legacy
  reservations only.
- Not part of this decision: `PREFUNDED` / `NET_SETTLED` (still refused, FI-63), credit, automatic signing, reserve
  confiscation or currency conversion, and a direct trader→client path (not offered until separately chosen).


## D-17 — Self-service: clients open their own accounts; one Security Reserve address — Resolved (owner, 2026-10-10)
- **Clients open their own accounts.** The workspace sign-in sends its email code to any address; someone new names
  the account on `/open-account` (`client.open_account`) and is its administrator, able to accept quotes, with the
  Exchange open at once. No operator admits a client. Unchanged: destinations need the administrator's authenticator,
  every request is priced by a person on the desk, `kyc_status` stays `NOT_STARTED` for every client until the
  compliance workflow exists (D-07 — counsel before launch), and one person holds one client membership.
- **One reserve address for every trader.** Traders top up their Security Reserve at one TRC20 address,
  `TJNzB4sUGBo8fv7UdeeKQKQUffpfLSXbPP` (owner-controlled; the application only watches it), shown with its QR. It
  replaces the per-trader reserve address from the custody pool; reserve addresses already issued stay watched and
  credit as before. The address is recorded by migration 0035, so changing it is a reviewed migration.
- **The sender's wallet attributes the money.** A transfer into the shared address is the reserve of the single trader
  whose registered wallet sent it and was on file before the transfer; otherwise it is nobody's until the desk
  resolves it. A trader may hand in its transaction hash; the facts are read from the chain and the same rule applies,
  so a hash cannot be claimed by another trader and a deposit is credited once (FI-83).
- **Topping up is not admission.** The address is shown from the day a trader applies, and money arriving during the
  review is credited; approval to receive orders remains the desk's separate decision (`trader.approve`). Withdrawals
  go to the registered, verified wallet only; the account's administrator may ask for one.
- Not part of this decision: automatic return of unattributed deposits, any change to how trades are funded (D-16), and
  the public site's wording about onboarding (the home page is frozen; TECH_DEBT TD-29).

## D-18 — Production on Vercel, Neon and AWS; the test bank accounts archived, `prod-v1` retired — Resolved (owner, 2026-10-11)
- **Where it runs.** The web app stays on Vercel (project `inr463rergr`, the production domains); the database is the
  existing Neon PostgreSQL 18 project (`us-east-1`); the worker runs on AWS ECS Fargate with its own task role
  (`deploy/aws/inrp2p-aws.json`). The field-encryption key is an AWS KMS key in the same account. Proposed, not decided
  by the owner: everything in `us-east-1`, where the database is. This closes D-06's open hosting question for this
  deployment; PITR is Neon's own (its restore window is the plan's).
- **No long-term AWS key anywhere.** The worker gets credentials from its task role; the Vercel web app assumes a role
  through Vercel's OIDC federation (`AWS_ROLE_ARN`, only for the project's production deployments); the worker image is
  pushed to ECR by a GitHub workflow through GitHub's OIDC federation. A production process refuses a long-term access
  key (`AKIA…`).
- **The two bank accounts in production are test data, archived — not moved.** CL-0003 and CL-0004 hold random
  details the owner added for testing, sealed under the locally held key `prod-v1` (owner, 2026-10-11, revising the
  first instruction to keep them). They are archived from the desk the ordinary way (`client_bank.archived`, with a
  reason and the authenticator, audited) once the release runs; nothing pays an archived account and the desk does not
  reveal one, so nothing ever tries to decrypt them, and `prod-v1` is retired, not carried over. The release never
  runs with a locally held key. No other sealed value exists in production, so nothing is re-sealed; the re-seal
  (`scripts/reseal-fields.ts`, migration 0036) stays available for a key that must be retired while its values must
  stay readable.
- **The web app and the worker connect as their own logins** (`inrp2p_app_login`, `inrp2p_worker_login`;
  `scripts/database-logins.ts`), never as the Neon owner role.
- **Old notifications (owner, 2026-10-12).** The events the release at 23 left undelivered reach the clients' inboxes;
  their emails are not sent late. The rule is general: an email for an event more than 24 hours old when the worker
  first dispatches it is withheld, the inbox entry kept (DEPLOYMENT §10).
- **The AWS key and the web role are the owner's** (2026-10-12): the KMS key in `eu-north-1`, the role
  `inrp2p-vercel-web` and Vercel's OIDC provider were made by hand; the stack makes only the worker's side, in
  `us-east-1`, and is given the key by ARN.
- Not part of this decision: the audit-archive retention period (the template's default is a proposal) and a second
  TRON provider (D-05).

## D-19 — The exchange's own USDT TRC20 rails — Resolved (owner task, 2026-10-12; ADR 0017)
- **An address per deal, from the exchange's own HD wallet.** BIP-44, coin type 195: the web app holds only the
  account's extended public key and derives a new address per trade; the seed (24 words on paper, twice) is sealed
  under a KMS key of its own and opened only by the worker. DERIVED custody replaces importing pool addresses for new
  trades; addresses already issued keep working.
- **The signer pays USDT directly from the deal address**, exactly once (signed bytes stored before broadcast, a new
  attempt only after the old one is proven dead, an unknown outcome stays blocked).
- **Network fees are prefunded by participants in TRX** — each trader's network deposit, apart from its Security
  Reserve; the platform budget only for desk routes and the platform's own mistakes. Acceptance holds the worst case;
  what a trader spent for a transfer the client's price paid for is paid back in INR with its rewards.
- **Every quote carries the reward and the network fee inside the client rate** and leaves at least the minimum net
  margin; the client sees the exact amounts. The TRX price is published by the desk until an oracle exists (TD-30).

## D-20 — Desks: every trader runs its own exchange; explicit fees; P2P network paid by the trader — Resolved (owner, 2026-10-17; ADR 0020)
- **A trader becomes a desk**: a page at `inrp2p.com/<handle>`, its own prices and clients, deals filled with its own
  liquidity through the P2P escrow. A desk's request is never priced or routed by the INRP2P desk.
- **INRP2P's revenue on desk deals is an explicit fee**, never a spread: 0.25% of the deal's USDT on a deal the desk fills
  itself, 0.6% on a deal the network fills for it (stage 2), paid by the desk whose client it is; executors of network
  deals pay nothing. The fee policy changes only with a second person and never touches a priced quote or trade.
- **The platform has no TRX budget**: every P2P deal's transfers are paid from its trader's network deposit and nothing is
  paid back (this revises ADR 0019 §2.3 and §2.8, where the platform paid). The INRP2P desk's own P2P quotes keep their
  whole USDT margin.
- **A client's first destinations by email (2026-10-18):** its first bank account and its first wallet may be confirmed by
  a sign-in by email code in the last ten minutes, instead of an authenticator (amends D-08; SECURITY §2.2). Any further
  destination, and every archive, still needs the authenticator.
- **A desk decides whom it deals with:** it may block a client (what the client is asking is withdrawn at once; open
  deals run on), set its own limit on one deal with it, and keep a note it alone sees.
- **A desk's team (2026-10-18):** an administrator invites people by email as administrators or operators (both can bind
  the desk); they join by signing in with that email. Inviting, changing a role and removing need the administrator's
  authenticator; the whole team is told of every change. One person, one account.

## D-21 — Network fees in USDT through GasFree: nobody prepays — Resolved (owner, 2026-10-25; ADR 0022)
- **Neither the owner nor the platform pays for anyone's network, not even as a float**; no participant needs TRX.
  Rented energy (Netts, TronZap) needs a prepaid TRX balance and was rejected for that.
- **Deal addresses are GasFree accounts** of the exchange's own HD keys: their USDT leaves by permits the key signs, and
  each transfer's network (1.5 USDT, plus 1.5 USDT the first time) is paid in USDT out of that same account.
- **The deal carries its network**: a desk's in its USDT side, INRP2P's own out of its margin (4.5 USDT a deal today);
  refunds and returns go back less their own network.
- **Custody trust accepted**: while a deal is open its USDT moves only through GasFree, whose controller is upgradable.
- Off by default after migration 0041; a person switches deals to GasFree once its fees are read on chain.


## D-22 — A P2P deal's chat, and the time to pay by rail — Resolved (owner, 2026-10-30; ADR 0023)

A private chat on every P2P deal (the two sides by role, INRP2P when called), receipts attached but never counted, and
the buyer's time to pay set by how it pays — UPI 15, IMPS 30, NEFT 60, RTGS 45 minutes, configurable — with a warning and
a short final period before a cancellation, and no cancellation at all once the payment is filed.

## D-23 — Traders go live by rule, inside limits their own reserve sets — Resolved (owner request, 2026-10-30; ADR 0024)

Applications are reviewed by rule once the desk switches it on: the wallet proven by the reserve sent from it, the bank
holder the applicant and on no other file, the programme's reserve funded — then approved, with no person; anything else
waits for a person with its reason. Every trader deals within multiples of its free reserve that grow with completed deals
and days (New 2×/4×, Proven 5×/15×, Trusted 10×/30× — one deal / all open), fall back after a failed deal, and lock the
reserve its open deals stand on. A change of an approved trader's bank account or wallet needs a fresh code, waits 24
hours with every member told and any administrator able to stop it, and then applies by rule between orders.

## D-24 — Automatic prices and the choice of trader on the INRP2P exchange — Resolved (owner, 2026-10-31; ADR 0025)

A client gets a firm 60-second price the moment it asks: the price and the trader with the highest expected net margin —
acceptance learned from INRP2P's own quotes × the trader's completion record × the kernel's USDT margin — never worse than
the market reference (two Indian books agreeing), never below the minimum net margin. Traders make a side's offer firm to be
priced on without being asked; amounts no firm offer covers go to several traders as a price request. Off until the owner
switches it on; desks and their fees unchanged; anything that cannot be priced honestly waits for a person.

## D-26 — The fully automatic INRP2P exchange — Resolved (owner, 2026-11-09; ADR 0028)

Traders may set a side's rate against the market — an offset from the confirmed bid or ask, never past their own bound — and
leave it firm until they turn it off. The client pays the deal's network as its own line on every INRP2P deal priced in
USDT (the owner's choice over carrying it out of INRP2P's margin), so any size is priced at the market's rate. A request no
firm offer prices goes to traders as a price request; anything still unpriced closes with a plain answer. With automatic
prices on, nobody at INRP2P prices or routes a deal; desks unchanged.

## D-25 — P2P only: the old settlement models are removed — Resolved (owner, 2026-11-05; ADR 0027)

INR accounts, payments through the exchange, operator-recorded payouts, direct payouts and trader rewards are deleted. TRX mode stays as the fallback for GasFree. Their tables go with migration 46.

## D-27 — One book: clients meet clients — Resolved (owner, 2026-11-27; ADR 0033)

A waiting client of the INRP2P exchange is also a price for the other side. Two waiting clients meet without a trader: the
one who says yes first is the taker (its request is the trade's), the other the route of that one deal through a PERSONAL
trader profile — never part of the trader programme. INRP2P's fee 0.25% inside the rate (at most the market's spread for
two clients at the market), the network split, ₹25,000 a meeting under 3 completed deals. The taker's yes stands an hour;
the maker starts; a silent maker is paused with a strike. Off until the owner switches it on. Stage 1 alongside: the
client's price is a bound, a lapsed held price returns to the wait, the wait's length is the client's, Web Push.

## D-28 — Bhai Pot: a spin per deal and per day — Withdrawn (owner, 2026-11-30; ADR 0037)

Built and released (migration 58), never switched on, then removed from the product on the owner's word: a casino on the
exchange is not the hook INRP2P wants. Its tables stay empty in the database until the next migration drops them (TD-49).

## D-29 — A deal carries its own path: 1.5–3 USDT of network — Proposed (owner, 2026-11-30; ADR 0038)

A GasFree deal account is used again once its deal is over and it has rested, so a deal pays an activation only on an
account nobody used yet (3 USDT) and its payout alone otherwise (1.5 USDT), where every deal carried 4.5. No deal carries a
sweep: INRP2P's fees stay at the accounts and are swept when they are worth a transfer, the transfer paid out of them. One
deal per account at a time; a waiting account is watched. Off (`SWEPT`) until the owner switches it on the Network page.

## D-30 — INRP2P's fee on a desk's own deal: 1% — Decided (owner, 2026-11-30; migration 0060)

1% of the deal's USDT on a deal a desk fills with its own liquidity (it was 0.25%); 2% recorded for a deal filled through
the network (not charged yet). Recorded by migration 0060 as the fee policy's latest row, so it is the fee of every price
made after the migration runs; a price already given keeps its own. The public site states it from `TRADER_TERMS.feeBps`,
held against the migration by the copy guard. With the network a deal carries down from 4.5 to 1.5–3 USDT (D-29), a desk's
whole cost on a 300 USDT deal goes from 5.25 to 4.5–6 USDT while INRP2P's fee goes from 0.75 to 3 USDT. The fee of a meeting
of two clients (`peer_policy`) and the spread of INRP2P's own deals are not changed by this.

## D-31 — Bring a bhai: a share of our fee for the people you bring — Proposed (owner, 2026-11-30; ADR 0039)

Every person has an invite link. An account opened through it is their bhai: for 6 months, 20% of INRP2P's take on each
deal that account completes — as client or as trader — is theirs, withdrawn in USDT from 10 USDT. Paid only from fees
already earned, so it costs nothing up front and cannot be farmed. Off until the owner switches it on.

## D-32 — A trader may start without a Security Reserve — Proposed (owner's brief, 2026-12-01; ADR 0040)

Every deal is P2P and its USDT waits in escrow before a rupee moves, so a deal cannot lose its size; a client already
meets a client with no reserve (ADR 0033). A level of the risk policy may therefore carry a limit of its own that needs
no reserve — the reserve multiplies on top — and, only then, the programme may ask for no reserve to start: a clean
applicant is approved by rule with nothing sent. A deal the trader failed takes that limit away until its record is clean
again. Nothing is on until the owner sets it on Traders → Programme; the migration changes no row.

## D-33 — Bhai answers a situation and brings the person in; he moves no money — Proposed (owner's brief, 2026-12-01; ADR 0041)

Support is one conversation with Bhai, about the deal in front of the person: he says what is true of *that* deal, the
person answers with a line of their own or their own words, and it ends in a fact of record, a move, or a person of
INRP2P brought in already briefed. What he may do for a person is fixed and small — call a person into the deal's chat,
pass a question to the desk, withdraw the person's own open request, their consent, "not now" — each the person's own
command. Paying, confirming a receipt, a dispute and accepting a price stay on their own controls; widening that list is
the owner's decision. A model, when on, first only says which of the situation's lines a sentence means.

*Amended the same day (owner: "he drops almost everything on a human, and answers with no character"):* a question
reaches a person at INRP2P when the person asks for one or taps the move that offers one — never by itself because a
rule ran out. What Bhai does not know he says, in his own voice (ADR 0041, addendum).

## D-34 — The Telegram bot speaks in cards, once per chat, and answers — Proposed (owner's brief, 2026-12-02; ADR 0042)

Every message is a card: a mark and the news with its number in bold, the deal's ticket with a copyable reference, one
line of what to do, and buttons that say what they do. One chat hears a moment once — two accounts linked to it make one
message, a waiting client is keyed by its request, and waiting clients reach a chat at most once in half an hour. The
waiting-client ping is read against the trader's own limits and can be rested until the morning ("Not today"); deal
alerts never are. The bot answers `/start`, `/rate`, `/help`, `/status`, `/human`, `/quiet`, `/stop` and a person's own
words (Bhai), and presents itself as **INRP2P · Bhai**, set up with one press in the desk. Nothing pressed or written in
Telegram moves money (D-33). No migration.

One alert, one channel per person (ADR 0042 §2.7): Telegram where the person's alerts are on for the account, their
devices otherwise — and their devices whenever Telegram cannot deliver it. A ping Telegram holds back on purpose is not
pushed either. A trader's deal alerts and deadline reminders reach its devices when Telegram does not.

## D-35 — Production follows main; the owner approves only migrations and the worker — Proposed (owner's go, 2026-12-02; ADR 0043)

After CI is green on main, the `release` workflow releases main's head in the order of DEPLOYMENT §2 — stop the worker,
migrate, switch the site, start the new worker — with the site built beforehand and switched in seconds. A release that
touches only the site goes out by itself; one that migrates, changes the worker (it moves money), finds production not
ready, or cannot read what production runs waits for the owner's Approve. Vercel no longer deploys main by itself. The
pipeline reaches AWS through two OIDC roles bound to GitHub environments on main — one reads, one rolls the worker only
through checked change sets with the template the stack already has — and the database only after the owner's Approve.
Every release ends in one Telegram message.

## D-36 — Operators sign in and confirm with a passkey; the desk is an app — Proposed (owner's brief, 2026-12-02; ADR 0044)

An operator may add their devices as passkeys — Face ID, Touch ID, Windows Hello, a phone's screen lock — and then sign in
to the desk with one touch, and confirm ⧗ actions the same way instead of typing a code. The device held and the face,
finger or PIN that unlocked it are the two factors; every ceremony requires that check, is bound to the desk's own host,
and answers a challenge the desk issued once. Adding or removing a device needs a confirmation from the last ten minutes;
removing one ends the sessions passkeys opened. The authenticator stays mandatory for every operator and is the way back
in. The desk installs as its own app, **Desk**, on a phone and a computer. Migration 0064.

## D-37 — Today opens with the owner's Pult; GitHub pushes its word to the desk — Proposed (owner's go, 2026-12-03; ADR 0045)

Today's first row says what waits for the owner (at most three, most urgent first, each one tap to where it is settled —
GitHub's Approve and merges on GitHub's own pages), four health lamps (site, worker, TRON, money), the real business with
the owner's test accounts left out, and Claude's work: the release and the open pull requests. A client can be marked a
test account (`client.set_test_account`, a reason, audited); it trades as before and only leaves these figures. GitHub
sends the desk a reading after every CI or release run (hourly only as a backstop), signed by an Actions OIDC token for the desk's origin
that the desk checks against GitHub's keys — main's own two workflows of this repository only. The desk holds no GitHub
token and calls GitHub never. Migration 0065.

## D-38 — The desk's trash: an account off every list, and back as it was — Proposed (owner's ask, 2026-12-05; ADR 0046)

An account the desk does not want — the owner's own test accounts first — goes to the trash instead of being deleted:
`client.status` TRASHED (migration 0066), with who, when, why and the status it had. `client.trash` (`client:trash`, ⧗,
with the reason) withdraws what it asks and what is asked of its desk, takes its trader offline with every side paused,
suspends its desk and hides its page, and signs its people out; every gate that refuses a suspended client refuses it.
It is refused while a deal, a dispute, a reserve withdrawal or an accepted offer of its still moves (`CLIENT_BUSY`). The
client book, the traders' and desks' lists, the Pult and the robot desk leave it out; the client book's Trash view lists
it. `client.restore` brings it back to the status it had and undoes only what the trash did to its desk; its trader
switches on itself. Deals, money and history are never touched.

## D-39 — Bhai calls: an answer's clock runs while India is awake, and the phone rings for it — Proposed (owner's go, 2026-12-06; ADR 0047)

A meeting of two clients made after midnight ended with its maker silent: the hour ran while they slept, and email was
their only channel. Now the maker's hour is an hour of India's waking time, 08:00 to 23:00 IST (`addAwakeMinutes`): a
yes at 00:05 stands till 09:00. Four moments with a clock behind them are **calls** — another client took your price, the
price you waited for is held, it is your turn to pay, a trader has a new order: pushed under `bhai-call:…`, they ring the
person's devices even when Telegram has the card (the one exception to ADR 0042 §2.7), and never in the night. A meeting
made in the night is called at 08:00 IST, and every meeting once more fifteen minutes before it ends (`peer_sweep`).
The Android app (1.3.0) shows a call as an incoming call from Bhai over the lock screen — Answer opens the deal, Later
leaves the note — on a channel of its own a person may turn off. A waiting request whose person has neither Telegram nor
notifications is asked on its card, "Where do I call you?". No migration; deals, money and prices are untouched.

## D-40 — Match day: Bhai's cricket kit is a costume for the day's pictures, never on the site — Proposed (owner's go, 2026-12-06)

On the days India's men play, Bhai wears a cricket helmet and raises a bat (`robot/kit.ts`) — on the same figure, sized
to it, with his face left as it is. The kit is put on only by the scripts that draw a picture (`Dress`, handed to the
scene by `scripts/robot-day.ts`): the page's robot never loads it and never changes. The match days are a list kept by
hand from the board's published fixtures (`content/match-days.ts`), a Test counted on each of its scheduled days, the
day being India's calendar day. `scripts/rate-card.ts` draws the rate of the day — the market's rate the public site
already shows, never a price of ours — as a square for a Telegram post and an upright frame for a Short, with the kit on
a match day and without it on any other. It only draws: nothing posts the card anywhere; whether and where it goes out
each day is a separate decision. No migration, nothing of the product changes.

The card also says how the market moved: today against yesterday to the paisa, and for how many days in a row it has
gone that way (`content/day-move.ts`, from the day-by-day file the premium page already publishes). On a match day a
rise is called as a scorer would — twenty paise a FOUR, half a rupee a SIX — and then Bhai has hit it: both arms up, the
ball (`cricketBall`) leaving the picture, the call on the board. A day that fell is shown as a fall and never called;
nothing is won, staked or drawn by lot — the call is a way of saying a figure. `--motion` writes the same card as a few
seconds of silent video for a channel that plays one by itself: he comes up, the ball comes in, the rate rolls to
today's; its last frame is the picture.

## D-41 — Super Over: a game with Bhai while a request waits, and it never costs the deal — Proposed (owner's ask, 2026-12-06)

A client whose request waits for a price has nothing to do on its page but wait. The waiting stage now offers a game for
that time: Super Over, an innings of cricket with Bhai in the match-day kit (`src/app/(client)/_play`). Its way in is a
labelled button on the stage; the game's code is fetched only when a person reaches for that button. It is offered only
while nothing on the stage asks for a decision — not beside "Where do I call you?", another client's price, a part a
trader holds ready, a meeting that waits for this client's word, or a pause.

The game has one duty besides being a game: never to cost the person the deal they came for (`exchange/waiting.ts`,
`arrivalOf`). The wait stays in sight above the pitch, and the moment it turns into something — a firm price, a deal
started, another client to act on, a part a trader can take now, the end of the search — the ball in the air is called
off, the runs are kept, the board says what came, and one button takes the person to it. A game that does not load
leaves its button with "Try again"; one that breaks leaves the page as it was.

It is a pastime: the best score stays on the person's device, there is no table and no prize, and nothing is staked, won
or drawn by lot. It is there on any day, not only a match day: a wait is as long without one. It is a part of the app —
drawn on a canvas, its sounds made in the page and on until the person switches them off — so no frame, no sound file
and nothing the page's content policy has to let in. Bhai's frames are drawn by a script from his own figure in the kit
(`pnpm --filter @inrp2p/web robot:batting`), as D-40 has it; D-40's "never on the site" now reads "never on the site's
robot": the page's robot still never loads the kit. No migration; requests, prices, deals and money are untouched.

## D-42 — SuperCricket: the day's balls, a table with an Orange Cap, a friend's link, and a game beside a deal — Proposed (owner's go, 2026-12-06)

The game of D-41 is **SuperCricket with Bhai** and is no longer only a pastime on the device (ADR 0048). Everybody bats
the same balls on an India day; the server counts each innings from its swings; a signed-in person's best stands on the
day's table under a name they choose, and the top score wears the **Orange Cap** — whoever it leaves is told once, while
India is awake. Every posted innings is a link a friend can open without an account to bat the same balls
(`app.inrp2p.com/supercricket/c/<code>`), and the game has its own page on the app's host (`/supercricket`), open to
anybody, not indexed. D-41's "no table" is replaced by this; its "nothing is staked, won or drawn by lot" stands: the cap
is the only prize.

The game is also offered beside a deal, only while the deal waits on somebody else, and stops for the viewer's move in
the deal's own words. The desk can switch the table off (Face ID, reason) and take anybody off it. Migration 0067; the
app host's `robots.txt` allows the game's pages so a messenger can read a link's card.

## D-43 — SuperCricket at the ground: scam balls, a white match ball, the sides' kits, and Bhai's jokes — Proposed (owner's go, 2026-12-06)

SuperCricket (D-42) gets the ground and the thrill it lacked (ADR 0049). From India's day `SCAMS_FROM` (2026-12-08, a day
after the release) some balls are scams — FAKE UTR, CHARGEBACK, FROZEN, PAY FIRST and the like — that look like any other
ball until late in the air and then turn red: left alone, one is blocked and worth a four that counts in the run of
boundaries; any swing at it is a wicket. None in the first over, one in the second, more as the overs go on, never shown
later than 340 ms before the bat. The match ball is white; the brand's orange ball stays on the rate card and the
landing page. The batter picks a side — India or one of ten cities — and Bhai wears its colours under our own crests,
never a league's or a team's mark. The ground is at dusk with floodlights, a crowd in the side's colours, boards that say
"NEVER PAY FIRST", fireworks and a slowed perfect six; Bhai jokes about P2P scams, never about a person.

The server counts an innings by the day of its balls, so every day before `SCAMS_FROM` keeps the balls it was bowled and
the score it was given. If the release lands on that day or later, the day moves. No migration; the table, the cap, the
friend's link, the desk and the game beside a deal are as D-42 has them, and nothing is staked, won or drawn by lot.

## D-44 — SuperCricket on India's match days: the sides, the home page, and a prize the owner pays — Proposed (owner's go, 2026-12-06)

India's match days come into SuperCricket (ADR 0050). On a match day the game puts India and its rival face to face —
Sri Lanka, Zimbabwe and Australia get kits under our own crests — and every innings is batted for a side, whose fans'
runs of the day are added up and shown. The home page carries the game in a card under the converter, fetched only when
asked for; an innings played there is carried to the app's host in the address's fragment when its player signs in. On
the match day the hero turns to dusk under floodlights, its screen reads the match, fireworks burst once, and Bhai wears
India's kit.

Some match days have a prize, listed in the code: **2026-12-13, India v Sri Lanka, 500 USDT to the day's top 30** (150,
80, 50, then 20 to #4–10 and 4 to #11–30). Entry is free and nothing is drawn by lot. Once the day is over in India the
owner closes it on the desk and its top places become awards, once and for good; each winner asks for theirs to their
account's TRC20 wallet within seven days, and the owner sends it from his own wallet, outside INRP2P, and records the
transaction — or records why it is not paid. The game page's rules, and its promise that a prize asked for goes within
three days, are the owner's, confirmed as written. D-42's "the cap is the only prize" holds on every day without one.
Migration 0068.

## D-45 — The match-day loop: SuperCricket in search and in Telegram chats, and a prize sold through us — Proposed (owner's go, 2026-12-06)

SuperCricket stops being a page only an account holder's link reaches (ADR 0051). On the public domain it has a page of
its own, a Hinglish guide, and **a page for every match India plays this season**, made from the fixtures: before the
match what the day's best share, on the day the two sides to bat for, after it how each side's fans batted. The game's
page and the guide are indexed; a match's page is for a link in a chat and asks not to be (*amended 2026-12-23, D-48*). Each
match's page says it is a game played on the day, **not the live score**; search is told it is a free browser game, never
that it is the sporting event.

In Telegram the game is the bot's own **game**: `/play`, a group, or `@bot` typed in any chat sends it, and each chat
keeps its own table under the message. The Play button opens the public page with a signed pass naming the Telegram
person and the message; the runs the server counted go on that table. The pass is no account and no session, and **no
prize is paid from a Telegram table**. A prize that was sent is offered for sale on the Exchange — on the game's page and
in its note. D-44's prize rules stand as written. No migration.

## D-46 — Operation Liquidity: a trader claims a name, a desk has a number, a partner writes a request — Proposed (owner's brief, 2026-12-07)

The exchange has clients asking and almost no trader online to answer, so the product itself becomes the way professional
liquidity arrives ([ADR 0052](adr/0052-operation-liquidity.md)). On the trader page a visitor types the name their
clients know them by and sees whether `inrp2p.com/<name>` is free — checked, never held: it is theirs the day their desk
opens — and the name travels with them through sign-in to the desk's own form. A desk is given a number the first time it
is live, by the database, once; it stands on the desk's page, and the next one stands under the claim field. An arrival
with a campaign behind it is remembered on any page of the public site, not only the trader page. A desk's page links to
the trader page with the desk as the referral. `inrp2p.com/partners` is for an OTC desk's owner, a liquidity provider or a
payment business: it says what INRP2P does and does not do between two businesses, and takes a request that opens in
Telegram to the founder — nothing is stored. The desk's Acquisition view leads with supply that is actually usable.

SuperCricket stays the clients' match-day loop (D-41–D-44); the home page's hero is unchanged. No prize, no subsidy, no
paid traffic, no held names, no stored leads. Bring a bhai (ADR 0039) is the economic reason to share and is still the
owner's switch. Migration 0069.

## D-47 — «Окошко»: the exchange is a counter window — Proposed (owner's pick of three drawings, 2026-12-22)

Out of three drawn directions the owner picked the window: Bhai stands behind a counter, and on its ledge lies one paper
slip. The slip is the whole interface. It carries one step at a time, the amount in figures **and in words**, where the
money goes, the time printed as a clock time, and the one key that step has. Selling ends with the seller **tearing the
slip**, which is the release of the escrow.

- **Where.** The home page, `/exchange`, `/trades/{ref}` and `/deals/{ref}` — one slip for both people of a deal, so a
  client who met another client sees what a client of a trader sees. Addresses, commands and the server's rules are the
  ones there were; the window only draws them. Which slip a deal is on is one pure function of the record (`momentOf`,
  held by `deal-window.unit.test.ts`): a buyer is never on the paying slip before the USDT is locked, rupees from a
  stranger's account never lead to a tear, and a closed deal always tells its buyer not to pay into it.
- **When.** A slip is priced now, at the evening hour when buyers and sellers meet (Bazaar, ADR 0054, only while it is
  on), or at the client's own price, which is looked for for a day (ADR 0033).
- **Three languages by one switch**: English, हिंदी, Hinglish. A link may ask for one (`?lang=`), the choice is kept in a
  cookie, and search is given one address, in English. The words live in `content/window/`, and a test holds the three
  to the same lines, the same placeholders and the right letters. What the server answers, Bhai's own lines, the
  guides, SuperCricket and a trader's own pages are in English only; an order and its deal speak all three, as the deal's
  other side sees it.
- **It waits at the window too.** Between a tap and the server's answer the exchange and a deal show the window with a
  slip not written yet, never the workspace's grey placeholders: moving from one slip to the next, on a slow line as
  well, stays at one window (`_window/Blank.tsx`).
- **Bhai speaks once.** His screen says the moment in one word and his lines in the deal's chat are the record's own
  facts at their own times. He is a rendered picture there, in India's kit on a match day; nothing on the page loops.
- **A buyer copies the UPI ID** instead of tapping a payment link: NPCI has not allowed such links to a person since
  April 2024. The code to scan stays for a computer.
- **The sections are called what they are**: Sell and buy, Passbook, Bank and wallet, Traders — in the frame, in Bhai's
  words and in notifications. A bar across the top or under the thumb has one word for each (Sell, Passbook, Bank), so a
  deal waiting in it never covers a section; the full name is in the list beside the window and on the link itself.
- **The home page is short.** On a phone it is three screens and the footer: today's price, large amounts and the phone
  app are lines there that open as a question does (an address that points at one finds it open). What it explained at
  length is in the guides, which keep their addresses and look. The app is offered on a phone on a slip of the page's
  own, in its language (ADR 0035 §2.5). The game's card (D-44) went with the old page: on a
  match day Bhai wears India's kit and one key leads to the game's own page, on any other day a link in the footer does.

**Every other page, the same wall (second step, 2026-12-22).** The first step drew four pages and left the rest as they
were, so a person walked from the window into another product at the first tap. Now every page of the site and the app is
one place:

- **Two kinds of page.** At *a window* somebody is served: the Passbook, bank and wallet, notifications, account, bringing
  a bhai, opening an account, sign-in, a price or a deal by link, a desk as its client sees it (`_window/Board.tsx`,
  `components/door/`). At *a counter* somebody works: the page's name in a sign on the wall, its papers hanging from the
  ledge under it — orders, reserve, settlement, a desk's deals, clients and team, the list of desks.
- **A trader has a window of their own** (`_own/OwnFront.tsx`): their name on the sign, their desk number's colour, and a
  shutter that is up while they take orders and down while they do not. Their clients, their public page and `/traders`
  show the same window, so what a trader is promised is what they get.
- **The guides** answer on the slip first, with today's price, and at length on the papers under it. Addresses, titles,
  descriptions, headings and structured data are what they were, except the heading of `/traders`.
- **The colours mean one thing.** Yellow paper is the one thing waiting on this person; hatching is read before acting;
  black glass is only for what is lit: a rate, a clock, Bhai's words; a status is a stamped word, never a coloured dot
  alone. A page says a thing once, on the wall or on the paper.
- **Pages that open to an empty hand** (404, an error, a desk that does not take a client) are the same window with its
  shutter down, and say what to do instead.
- **The pictures a link shows** in WhatsApp and Telegram are the same window (`scripts/og-card.ts`).
- **The live 3D figure is on no page.** Bhai is rendered pictures; the figure draws them and is held by its tests, and no
  visitor downloads WebGL.

Not drawn again: the operator console, the emails and the game itself. No migration.

**The logo is one drawing, and the app is the same window (third step, 2026-12-24).** With the window came a mark drawn
anew, thinner and simpler, and the name in the page's own letters: INRP2P had two logos, and its clients saw the wrong
one.

- **The logo is never drawn again.** The mark is `brand/inrp2p-mark.png` in one shape, the name is set in Sora, the two at
  the distance they always had. The site has them once, as outlines (`components/window/mark.ts`), and every page, share
  card, closed window, launch picture and screen of the app takes them from there. A look may choose their size and their
  colour, nothing else.
- **The app's own screens** — what it opens with, the rate on the home screen, Bhai's call, the bank SMS — are the window
  too ([ADR 0035](adr/0035-android-app.md) §2.9), and a test holds what they share with the site alike.
- INRP2P in dots is a sign, not the logo: on a lit sign the name is letters like any other word.

## D-48 — The rate is the page: India's own USDT price in the title, the first line and the sum — Proposed (2026-12-23)

Somebody who searches what USDT is worth in rupees is shown the dollar's rate, and India pays more. INRP2P reads India's
market every five minutes (ADR 0053), so its rate pages now say that price wherever the page is read
([ADR 0055](adr/0055-the-rate-in-the-page.md)): in the title a search shows, in the first line with the day, on the slip,
in the answers — in the HTML itself, with no placeholder a script fills in later. Under the rate the visitor types an
amount and reads what it comes to, and the key carries that very deal into the exchange. `/aaj-ka-usdt-rate` is the same
in Hinglish.

- Every figure is the **market's**, read with its time, never a price of ours; without a fresh reading a page says its
  own words and no figure.
- A title names **whole rupees and no date**: it may be read days later and must still be right.
- **One page, one reading**: an earlier answer from the edge never replaces the price a page was drawn with.
- The dollar is spoken of only to a seller, and only while India pays at least 3% over it.
- The guides on **selling** and on **buying** print it too, right after their own promise: it is the first thing anybody
  who opens one asks.
- One strong page a question, not one a city or an amount. **Match pages leave the index** (amends D-45): they are for
  chats, and were nearly the same words.

No migration, no switch.

## D-49 — The P2P market may walk away from the exchanges, not jump: up to 12% — Proposed (owner's go, 2026-12-24)

The market's rate is India's P2P market, taken only while the exchanges' books confirm it, and until now that meant no
more than 6% above them. The distance between the two moves by up to about one percent from one day to the next, so a
market that simply keeps its price while the exchanges' falls would walk out of that limit, and then be refused like a
broken read ([ADR 0053 §7](adr/0053-p2p-market-reference.md)).

- Above 6% a price is the market's while it stands **at most 3 points further** from the books than the market did when it
  was last read, three days ago at most.
- **12% is the end of it**, however slowly it got there. 2% below the books is refused, as before.
- The 5% guard between one reference and the next is not touched, and neither is what is done when the market cannot be
  read at all.

No migration, no switch; the worker is rolled with the release.

## D-50 — Who runs INRP2P has a page, and only real people are on it — Proposed (owner asked for it, 2026-12-24)

Somebody about to trust an exchange with money looks for who runs it, and a search engine weighs the same thing on pages
about money. `/about`, «Who runs INRP2P», answers with what can be checked: who answers for INRP2P, each on a card stamped
**Person** or **Robot**, the people first; the three sides of a deal, drawn by our own mark; every account that is ours, to
compare a message against; how INRP2P earns; and who writes these pages. Every guide ends with whose words it is and leads
there, and so does the foot of every page but a trader's own.

- **A person is on it under their own name, with their own photograph and their say-so**, and with a way to write to them.
  Until then the card carries INRP2P's mark. A drawn or generated face is Bhai's alone, and he is stamped a robot: Google's
  guide to people-first content counts a made-up profile as deception, and so would a client.
- **Arjun, the director, is on it with his consent** (confirmed by the owner, 2026-12-24). The photograph is his own,
  cropped and made smaller, nothing else. His account is in the list on this page and in `llms.txt`, not among the
  exchange's accounts at the foot of every page.
- **The list says "ask before you send"**, not "everybody else is a fraud": it holds the accounts the site stands behind.
- The guides' author in the structured data is the organization, because INRP2P writes them. Arjun is marked up on `/about`
  alone, as what he is there: the director.
- The page is INRP2P's, not a guide: guides are listed without it, and its slip leads to a person first, then to a deal.

No migration, no switch, nothing for the worker.

## D-51 — The premium page has the exchanges' price beside P2P's — Proposed (owner's go, 2026-12-24)

USDT has two prices in India. Whoever writes about the premium quotes the exchanges' order books; whoever sells by UPI is
paid the P2P price, some percent above them. `/usdt-premium-india` and its file had one series that was first the one and
then the other. They now have both, against the same dollar, day by day ([ADR 0053 §8](adr/0053-p2p-market-reference.md)).

- **P2P comes first**, in the largest figure and in orange: it is the price a seller on INRP2P is paid. The exchanges'
  stands under it, in a quiet colour, and is never called P2P's when P2P cannot be read.
- **Both sources are named** on the page: Binance P2P; WazirX and CoinDCX. A figure offered for citation says whose it is.
- **The rate pages keep one price**, the P2P one: somebody who came to sell needs the price they are paid.
- The page, its file and the masthead's ticker now share one dollar. Each kept its own for up to three hours, so on the day
  the ECB published, the file and the page it is downloaded from could name different ones.
- **The file keeps every day** since the first on record, and the highest and the lowest are of all of them; the chart shows
  the last ninety ([ADR 0053 §9](adr/0053-p2p-market-reference.md)).

No migration, no switch, nothing for the worker.

## D-52 — What a visitor wrote goes with them, and the way to a deal is always in reach — Proposed (owner's go, 2026-12-25)

The owner asked for a landing that loses fewer clients and fewer traders. Walked on a phone as a stranger walks it, it lost
them in places nobody had looked at together: the amount written at Bhai's window was thrown away at the sign-in; the key
under it stood below the first screen; for the rest of the page there was no key at all; and a trader who had typed the
name of their exchange came to a shutter painted "Your name" and a list with a Security Reserve on it, a screen after the
page had said "No deposit to start".

- **The deal goes all the way to its price.** `/exchange?direction=…&amount=…` keeps its deal through the sign-in, Telegram
  and the opening of the account (`components/asked-deal.ts`; SECURITY §2.3a), and every slip on that way prints it: what
  was asked for, and about what it comes to at the market's rate, with the few steps left before the exact price. Where
  the rate is not to hand in a quarter of a second its line is left out. While an account opens for a deal, the workspace's
  row of sections at the foot of a phone steps aside: every way out of that screen is a way away from the deal.
- **One deal for the whole page.** What is typed at the window is what the last key asks for, and which steps are told: a
  buyer reads a buyer's.
- **The key is on the first screen of a phone**, with what holds here and the ways to be paid under it, and so is a
  trader's on `/traders`, under the name it opens with. It stays there at every rate: the amount in words above the
  client's keeps to one line, set as small as that takes (`components/figure.ts`), and does not move as the page's
  letters load. While that key is out of reach a strip of the same paper keeps the sum and the key at the foot of the
  screen (`_landing/bar/DealBar.tsx`): on the home page and on every guide, a trader's own key on a trader's guide, none
  on the page about INRP2P and the game's. The app is offered there from the end of the paper on (ADR 0035 §2.5): two
  strips never ask for the same thumb.
- **The people are on the home page**: the director's card from `/about` (D-50), the same one, and the way to that page.
  A client is about to send money; it should not take a link at the foot to see that somebody answers for it.
- **An account opens as a person's**; a company says so in one tap. Most of those who come are one.
- **A trader's door says what the page before it said.** The name they typed is on the shutter and on the slip as their
  address; inside, it is over their window until that window opens, and the address stands by their steps, while it is
  free, until they have a page at it (ADR 0052 §2.1). The steps are the programme's as it stands: no deposit to start,
  or the reserve (ADR 0040). It offers Telegram, and offers it first: that is where traders come from, and their
  application asks for it anyway. Somebody who has nothing but Telegram gets their alerts there from the moment they
  apply (ADR 0026 §5): it is how they hear that they are approved.

Nothing here is a countdown, a counter of visitors or a number that was not read. No migration, no switch, nothing for the
worker.

## D-53 — Whoever came to look at the price is told when it is theirs — Proposed (from the owner's brief, 2026-12-25)

D-52 is for somebody ready to deal. Somebody who came to see the rate and wanted a better one had nothing to do but leave,
and nothing brought them back when it came. Under the key of the home page's slip and of every page that prints the rate
there is now one quiet line, **− Tell me when 1 USDT is ₹104 +**, and one tap from it Bhai's chat: no account, no form
([ADR 0056](adr/0056-rate-alert.md)).

- **One message, once.** When India's P2P market reaches that price Bhai writes, with a key that opens the Exchange with the
  very deal that stood on the slip, and the alert is spent. Only when Telegram never says whether it took that message does
  it go once more, an hour later; there is no third. An alert ends by itself after 30 days, `/stop` ends it sooner, and a
  chat keeps three.
- **The rate is the market's, "about"**, on the slip and in the message. Bhai's own price is held inside a deal, and each
  card says so. A price is told only on a reading of the P2P market itself: late when the market cannot be read, never wrong.
- **Nobody is written to at night**, 23:00 to 08:00 in India, unless they asked in that very night. A price that came at
  night is told at 08:00 if it is still there.
- **It does not compete with the deal.** The key stands where it stood on a phone's first screen, at every rate; the line
  is under it, with no fill and nothing that moves. Where there is no bot or no fresh rate it is not there.
- **Whose chat it is lives as long as the alert**: the number is erased when the alert ends, and no report shows it.

Migration 0071, schema 71; no switch. The worker sends the message, so it is rolled with the release.
