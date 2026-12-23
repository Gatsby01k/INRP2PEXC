# INRP2P Exchange — Runbooks

What to do when something is wrong, written for the person who has just been woken up.

Every runbook has the same shape: **what you were told**, **what to check first**, **what to do**, and **what
never to do**. The last section is not padding — most of the ways this system can lose money involve someone
doing something reasonable-sounding under pressure, and those are named here so the answer is already decided
when nobody is in a state to decide it.

Two rules apply to all of them:

* **Nothing is fixed with SQL.** Every state change in this product goes through a command that authorizes
  itself, locks its own rows, posts its own journal and writes its own audit event. A row edited by hand is a
  row the ledger, the audit chain and the invariants all disagree with, and the disagreement surfaces days
  later as a number nobody can explain. If a situation seems to need direct SQL, it needs a new command and a
  review, not a `psql` session at 3am.
* **A trade that is paused is safe.** Holds exist so that the desk can stop and think. Leaving a trade on hold
  for an hour while you work out what happened costs a client an hour; releasing it on a guess can cost them the
  trade.

The alert definitions that point here live in `packages/desk/src/health.ts`, with the threshold for each
signal; a unit test keeps the two files in agreement, so every alert has a runbook and every runbook is reachable
from an alert.

---

## ledger-imbalance — the ledger does not net to zero

**What you were told.** `ledger_imbalance` is above zero. It is the only check whose warning threshold is zero,
because the correct value is zero and always has been.

**What to check first.**

1. `select * from ledger_global_imbalance;` — which currency, and by how much.
2. Which journals are unbalanced:
   ```sql
   select j.posting_key, e.currency,
          sum(case e.direction when 'DR' then e.amount_minor else -e.amount_minor end) as net
   from ledger_journal j join ledger_entry e on e.journal_id = j.id
   group by j.posting_key, e.currency having sum(case e.direction when 'DR' then e.amount_minor else -e.amount_minor end) <> 0;
   ```
3. `select * from audit_event order by seq desc limit 50;` — what was happening when it appeared.

**What to do.** Treat this as a defect, not an incident to clear. The database refuses unbalanced journals with
a deferred constraint (FI-41), so a non-zero result means either a constraint was dropped, a restore brought in
rows from a torn dump, or someone wrote to the ledger outside a command. Stop financial mutations (disable the
affected operator accounts rather than the app — a desk that half-works is worse than one that is plainly
down), capture the imbalance and the journals above, and escalate to engineering. The trades themselves are
still described correctly by `settlement_leg` and `fiat_transfer`; the ledger is the derived record, so the
business can be reconstructed from the movements once the cause is known.

**What never to do.** Do not post a balancing journal to make the number go to zero. That converts a
recoverable inconsistency into a permanent lie, and the original cause stays where it is.

---

## stuck-usdt-confirmation — USDT is not being detected or confirmed

**What you were told.** `scanner_lag_seconds` is above its threshold, or a client says they sent USDT and the
trade still shows nothing.

**What to check first.**

1. The USDT screen: it shows the scanner's block cursor, when it last ran, and whether that run could prove its
   whole window read. A cursor that is not moving while the scanner runs is a window it cannot prove — the notice
   says why (an interrupted page, a receipt a provider could not produce, a provider down); `scanner_block_lag`
   counts how far the cursor trails the solidified head. A cursor that moves with nothing found is a quiet day.
2. Is the worker process running, and is `outbox_oldest_pending_seconds` also climbing? Both climbing means the
   worker; only the scanner means the provider.
3. The transaction on a block explorer: does it exist, is it final, and is it to **that trade's own address**?

**What to do.**

* **Provider trouble.** The scanner reads through two providers and confirms against both (D-05). If one is
  down, the second keeps it running; if both are, that is `provider-outage` below.
* **The transfer exists and is final but the trade does not show it.** Check the address: attribution is by
  address only (D-02, FI-26), so a transfer to an address that was never assigned to this trade is not this
  client's deposit no matter what they say. It will be recorded as unallocated with a case. Resolve it through
  that case, never by attaching the transfer to the trade by hand.
* **The transfer is to the right address and final.** Use the desk's own confirm on the trade's incoming leg,
  which is the audited path, and note the delay on the case if one was opened.

**What never to do.** Do not confirm a client leg because the client sent a screenshot. Finality is a fact about
the chain, and the one thing this system must never do is pay out against money that has not actually arrived.

---

## failed-bank-transfer — a client's rupees did not arrive, or its account changed

**What you were told.** A client says the trader's rupees never arrived, or a client's registered bank account was
archived or changed while a deal was open (`CLIENT_BANK_CHANGED`).

**What to check first.** The trade's **P2P payment**: the UTR the trader filed, its time, the account it was declared from,
what each side wrote. A deal's rupees go straight between the two of them: INRP2P's desk never pays them, so there is
nothing to re-send. A payment that did not arrive is a dispute: see `p2p-escrow`.

**What to do about a changed account.** A deal pays where it agreed to pay. The client's new account is first added and
verified as usual; then, on the trade's **Destination** panel, one person asks — with why and how the client confirmed
it — and someone else with the owner or finance role approves it, each with an authenticator code. Approval answers the
case and tells the client. It is refused while a payment to the old account is unresolved: settle that first.

**What never to do.** Do not change a trade's destination on a phone call alone: the request records how the client
confirmed it, and a change nobody can show the client asked for is the destination-swap attack (SECURITY S8).

---

## duplicate-utr — the same bank reference twice

**What you were told.** A `DUPLICATE_UTR` case, or the desk refused a reference an operator was sure of.

**What to check first.**

1. Which other transfer already holds that reference: `select id, amount_minor, status, confirmed_at from fiat_transfer where utr = '…';`
2. Whether the two are the same real payment (a retry, a double entry) or two payments where somebody typed the
   wrong reference.

**What to do.**

* **The same payment recorded twice.** Void the duplicate case; the first record stands. Nothing moved twice.
* **Two payments, one reference mistyped.** Correct the reference on the wrong one through the desk's own
  correction (step-up, audited — `correct_utr`). The reference on a payment is what the payee checks in its bank, so
  it has to match the bank, not our expectation.

**What never to do.** Do not update `fiat_transfer.utr` directly. The uniqueness constraint and the audit trail
are what catch a payment the bank never made, and an edited reference quietly breaks them.

---

## provider-outage — a chain provider is unavailable

**What you were told.** `chain_providers_degraded` above zero, scanner lag climbing, or both providers failing.

**What to check first.**

1. The USDT screen's **Chain providers** table: which provider, its state (answering / failing / down), when it
   last answered, and the last failure it reported. The worker writes this after every run that used the provider
   (`chain_provider_status`); it never contains a credential. Every configured provider is used at least every
   two and a half minutes — by the balance readings (`custody_observe`), which ask every provider — and by every
   confirmation; the scanner touches the second provider only when it fails over. (Before 2026-11-22 balance readings
   and confirmations recorded nothing here, so a second provider that only ever served them looked silent — "no
   success since …" — while it was in fact failing, or answering, every minute.)
2. Whether it is failing for everyone (the provider's own status page) or only for us (credentials, rate limits,
   IP allow-lists — a run of `429` answers is the rate limit).
3. Recent balance readings that came out `SINGLE_SOURCE` carry the second provider's own words in their detail
   (`unavailable: <provider>: …`); `scripts/worker-diagnostics.ts` groups them (read only, no addresses printed).
4. The provider itself, with the worker's settings: `node scripts/tron-provider-probe.ts` (read only; prints names,
   timings and HTTP statuses, never a URL or key) times every endpoint the worker calls and reads balances the way
   the worker does, counting how often the solidified head moved under a read. A provider whose head moves under most
   reads (a slow endpoint, or nodes behind a balancer) was dropped from every reading before 2026-11-22; a balance read
   now accepts a bracket of up to two blocks and labels the reading with the lower one (`getSolidifiedBalance`).

**What actually happens, so you know what not to fix.**

* **Detection fails over.** The scanner reads heads and account history through the first provider that
  answers and moves to the next one when it cannot; the USDT screen says which provider served the last run.
  Detection never confirms money, so reading through any configured provider is safe.
* **Confirmation asks every provider, every time.** A provider that cannot answer is recorded as *unavailable*
  on the confirmation, never as "the transfer does not exist". Below the D-05 threshold one independent source
  is the documented minimum and the confirmation is marked *degraded* in the audit trail; at or above it, two
  independent sources must agree, so large transfers wait (`chain-quorum-failure`).
* **Nothing is orphaned while a provider is unreachable.** A detected transfer is stripped from its trade only
  when every configured provider answered and none of them knows it any more.

**What to do.** One provider down: fix it at its source (credentials, quota, endpoint) and watch it return to
*answering* on the next run; nothing else is needed. Both down: USDT detection and confirmation stop; trades stay
in their state and nothing is lost. Tell the desk to stop promising timings, and do not pay out against
unconfirmed deposits — an outage is exactly when that temptation appears. When the providers return, the scanner
reads the gap window by window (the cursor never jumped it); a range older than the rescan overlap that you know
was missed is read with `chain-backfill`.

**What never to do.** Do not lower the confirmation threshold, declare two endpoints of one vendor as separate
independence groups, or switch the verifier to a single provider to "get things moving". The dual-provider rule
exists because a single compromised or forked provider can report a transfer that never happened, and a payout
made against one is gone.

---

## chain-quorum-failure — transfers are held for provider quorum

**What you were told.** `chain_quorum_waiting` above zero: open `TX_NOT_FINAL` cases whose reason is
`INSUFFICIENT_PROVIDER_QUORUM` (a large transfer only one independent source vouches for), `PROVIDER_CONFLICT`
(two providers report different facts, or one says the transaction failed while the other reports the transfer) or
`PROVIDER_UNAVAILABLE` (nobody answered).

**What to check first.** The case's details (machine-readable code and reason), the Chain providers table, and the
transaction on two independent block explorers.

**What to do.**

* `INSUFFICIENT_PROVIDER_QUORUM` / `PROVIDER_UNAVAILABLE`: restore the second provider (`provider-outage`). The
  transfer confirms by itself on the next run; the case closes with the confirmation path.
* `PROVIDER_CONFLICT`: treat as an incident. One provider is lagging on a fork, misconfigured (wrong network or
  contract), or wrong. Do not pick the answer you prefer. Capture both answers, pause payouts that depend on the
  transfer (they cannot be released anyway), and escalate to engineering with the provider names and the case.

**What never to do.** Do not resolve the case by confirming the client leg by hand, and do not remove the
disagreeing provider from the configuration to make the conflict disappear — the conflict is the evidence.

---

## chain-backfill — reading a historical range again

**Not an alert.** Use it when funds are known to have reached one of the exchange's own addresses in a block range
the scanner will not read again (below its rescan overlap): an address that became watched after the funds
arrived, or a range a provider served incompletely long ago.

**How.** `chain.backfill_request` (`chain:backfill`, step-up — OWNER or FINANCE) with the block range (at or below
the solidified head the scanner last recorded, at most 2,000,000 blocks), the addresses (deposit addresses or
treasury wallets of this exchange only, at most 200) and a reason. The worker reads one bounded slice a minute
through exactly the scanner's detection path; the USDT screen's **Backfills** table shows how far it has been
proved read. One backfill runs at a time; `chain.backfill_cancel` stops it and keeps what it found.

**What it never does.** Move the scanner cursor, attribute anything other than by address (D-02), or record a
transfer twice — a second pass over the same range finds what the first one recorded and changes nothing.

---

## custody-observation-stale — USDT is waiting to leave an address nobody has read

**What you were told.** `custody_outflows_unobserved` above zero: a USDT payout or refund is planned from an
address whose latest balance reading is missing, unusable (the providers disagreed, or none answered) or older
than five minutes. The desk sees the same thing as a refusal — `CUSTODY_OBSERVATION_STALE` — when it presses
**Send**, and as the address's row in **Custody positions** on the USDT screen.

**What actually happens, so you know what not to fix.** A USDT outflow leaves an exchange address only when a
reading of the chain under five minutes old shows the money there, net of everything already leaving it (B2,
ADR 0016). The worker's `custody_observe` job reads every address that matters through every configured provider
and records each reading (`custody_balance_observation`, append-only): deal addresses every minute; a treasury wallet
every minute while money is about to leave it or its latest reading is unusable, and otherwise once its reading is two
and a half minutes old (`QUIET_WALLET_REFRESH_SECONDS`), so a quiet wallet's reading is never past the five-minute
limit. The signer does not wait for that schedule: it reads the paying address itself right before it plans or signs. Two independence groups
reporting the same balance is a usable reading; one group is usable only below the D-05 threshold; a disagreement
or no answer is recorded and never relied on. Nothing is paid while the reading is missing — that is the point.

**What to check first.**

1. The **Custody positions** table: the address, its reading (quality, block, age) and why it is unusable.
2. **Chain providers**: an outage or a provider answering with another balance explains every address at once
   (`provider-outage`).
3. The worker: if no address has a reading newer than a few minutes, `custody_observe` is not running or the
   worker's chain monitoring is `UNCONFIGURED`.

**What to do.** Fix the cause, then press **Refresh** on the address (`custody:refresh_balance` — OWNER,
SETTLEMENT_OPERATOR, FINANCE). The refresh asks the same providers and records the reading under your name; the
payout can be sent as soon as a usable reading covers it. If the reading is usable and the payout is refused with
`CUSTODY_BALANCE_INSUFFICIENT`, the chain shows less free USDT at the address than the payout needs: compare
**Trades' money** with what the chain shows — a difference that persists across readings is money that left the
address outside the platform, and is an incident, not a delay.

**What never to do.** Do not write a balance into `treasury_wallet` (the database refuses anything but the latest
recorded reading, IX089), insert an observation by hand, raise the age limit, or pay from another address that
happens to have USDT — that is another trade's money (D-16).

---

## chain-send-stuck — the signer cannot finish a transfer

**What you were told.** `chain_sends_stuck` above zero: a transfer of the exchange's own signer (ADR 0017) is
`BLOCKED`, or has been unsigned (`PLANNED`), waiting for TRX or on chain for over 30 minutes. The **Network** page lists it under **Sends**
with its transactions; a case is open on the trade (`NETWORK_BUDGET_SHORT` or `CHAIN_SEND_UNRESOLVED`).

**What actually happens, so you know what not to fix.** The signer signs a transfer once, stores the signed bytes and
its txid, and only then broadcasts it. From then on only the chain decides: a final success settles the payout,
refund or route payment by itself; a failure on chain, or proof that the transaction expired unseen by every
provider, lets it sign once more. Anything in between — providers that disagree, a provider down, a transaction
nobody can find before its expiry — keeps the send `SENDING`. Nobody can cancel a send with a live transaction: that
is what makes a second payment impossible.

**What to check first.**

1. The send's row: its status, the reason (`blocked_reason`, `last_error`) and each attempt (txid, status,
   broadcasts, expiration). Open the txid in a TRON explorer.
2. `BLOCKED` with "short of TRX": the funder's free TRX on **Funders**, and the budget wallet's balance on chain
   against the records (the line under the page). A trader's deposit runs out when it took more orders than it
   prefunded; the platform budget when a desk route or a mistake used it.
3. `SENDING` for a long time: **Chain providers** on System (an outage explains every send at once,
   `provider-outage`), and whether the worker's `onchain_cycle` runs (heartbeat, `custodySigner: signing`).
4. `PLANNED` for a long time: its `last_error` says why the signer will not sign it. `CUSTODY_BALANCE_INSUFFICIENT`
   means the chain shows less at the address than the send needs: look up the address in a TRON explorer before
   anything else — a transfer of this send that landed while every provider lost it (an attempt `EXPIRED`) leaves
   exactly this, and the client already has the money: never sign or pay it a second way; escalate as `incident-recovery`.
   `TRADE_ON_HOLD` or `PAYOUTS_HELD`: the case on the trade, or the restore fence (`restore-fence`), comes first.

**What to do.**

* Short of TRX at the budget wallet: the trader tops up its network deposit (its Traders screen shows the address),
  or — for a desk route — the platform budget is topped up and recorded (**Record a TRX deposit**, platform). Then
  **Send again** with a reason: the signer decides again (a top-up, then the transfer).
* Past its TRX cap ("may draw … TRX in all"): the transfer would cost more than was fixed for it — gas rose, or
  failed attempts burned its share. Sending again changes nothing. Decide whether the trade is still worth it: the
  extra cost comes out of the platform's margin (a trader that fronts it is paid back). If it is, **Raise TRX cap**
  (OWNER or FINANCE, authenticator, reason) to what the chain charges now; the trade's hold rises from the same
  funder's free TRX if it must, and the send goes on. If not, cancel it and settle the trade another way.
* A trade with a `NETWORK_BUDGET_SHORT` case and no blocked send: a transfer its quote never priced (a second partial
  payout, a refund on top of a payment) does not fit in what the trade holds, so it was not planned. On the trade's
  **Network** block, **Raise the hold** (OWNER or FINANCE, authenticator, reason) by about one transfer; autopay plans
  it at its next cycle. The extra cost is the platform's.
* Failed on chain three times (out of energy, reverted): read `result`; raising `reserve_energy` in the fee policy
  covers a contract whose energy factor rose. Then **Unblock**.
* Unresolved: wait for the providers. When the chain answers the send settles or is signed again by itself. If one
  provider keeps answering differently from the others, take it out of the worker's configuration
  (`provider-outage`) — never confirm by hand.
* A send that must not happen at all (the payout was already made outside the platform, the destination is wrong):
  **Cancel** — only possible while no transaction of it is alive.

**What never to do.** Do not record manual evidence for a signer's leg (the database refuses it, IX111), send the
same USDT by hand from a wallet that has the seed, edit `chain_send` or `chain_send_attempt`, raise a cap "to see if it
goes through", or switch the signer off and on to "retry" — retrying is the signer's job and it never re-signs a live
transaction.

---

## network-fees-stale — quotes cannot carry the network fee

**What you were told.** `trx_price_age_seconds` high: the TRX price quotes value the network fee with is two to three
days old; at 72 hours no quote is sent. The worker publishes the market price every hour (`trx_rate_refresh`: Kraken and
CoinGecko, only when they agree within 3% and the move from the last price is under 30%), so an old price means that
job is failing — its log line says why (no source reachable, sources disagreeing, or a move left for a person). The Network page says the same, and the quote builder refuses with
`NETWORK_FEES_UNKNOWN`. The chain's own fees (energy and bandwidth prices) are read by the worker every 10 minutes
(`network_fee_refresh`); if those are old too, the worker is not running or cannot reach a provider.

**What to do.** On **Network → TRX price**, publish the current price in USDT per TRX with its source (an exchange's
spot price). A change of more than ten times asks you to confirm it. If the chain's fees are stale, see
`worker-stopped` and `provider-outage`.

**What never to do.** Do not publish a guessed price to unblock a quote: the client pays the fee it carries and a
trader is paid back at it.

---

## market-rate-off-p2p — the market rate is not read from India's P2P market

**What you were told.** `p2p_market_age_seconds` high: India's P2P market (Binance P2P, UPI, a ₹10,000 deal) was last
read for the market rate more than an hour ago (worth a look) or six hours ago (an alarm). The rate is the one the site
shows and automatic prices follow (ADR 0053). For three days after the last reading it stands on the exchanges' books at
the premium the P2P market had — about the right level, and older every hour. After three days it is the books alone, and
no longer the P2P market's level.

**What to do.** The worker's log says why, every five minutes: `reference_rate_refresh: <cause>: carried on the books …` or
`… the books alone`. **Prices** in the console shows the feed the rate stands on: `FEED:india_p2p` (read),
`FEED:india_p2p_carried` (its last level), `FEED:indian_books` (the books alone). By cause:
1. `answered 404 ResourceNotFoundException`, `answered 403 AccessDeniedException` — the relay in Mumbai is missing, or no
   longer knows the worker's role: run `deploy/aws/p2p-price.sh` in CloudShell again (DEPLOYMENT §47).
2. `binance p2p BUY: answered 451` (or 403, 429) — Binance refuses Mumbai's address. If it still does the next day, the
   relay has to read from another region: a pull request, well inside the three days.
3. `binance p2p crossed` — buyers pay over 2% more than sellers ask; `outside the books' band` — the market stands more
   than 2% below the exchanges' books, or more than 6% above them and either jumped there or is past 12%. Look at Binance
   P2P yourself: if that is the market, the limit is what to change (`P2P_CROSS_BPS`, `P2P_BAND_BPS`, `P2P_DRIFT_BPS` in
   `packages/kernel/src/market-reference.ts`), in a pull request. `above the books' band … by a drift` is no fault: the
   market was read, and the line only says how far it has moved away from the exchanges.
4. `fewer than 5` — hardly an ad takes a ₹10,000 UPI deal; or Binance changed its search, and the relay reads it wrongly.
5. `moved more than 500 bps from` — the market was read, more than 5% away from the last rate recorded, and that is
   refused as a broken feed until it is near it again. No rate is shown meanwhile, and nobody can record one by hand. If
   Binance P2P shows the market really moved, `maxJumpBps` in `packages/pricing/src/policy.ts` is what stands in its way:
   a pull request.
6. No line at all — `worker-stopped`.

But for the fifth, the first good reading clears it by itself, also from the books alone: nothing is set by hand.

**What never to do.** Do not wait it out because the site still shows a rate: a rate on the books alone looks like any
other.

---

## custody-seed — the HD wallet's 24 words: making them, keeping them, recovering from them

The exchange's own deal addresses and the network budget wallet all come from one 24-word seed (ADR 0017). Whoever
has the words can move every USDT and TRX at those addresses; whoever loses every copy loses them. The worker holds
the seed only sealed under a KMS key of its own; the web app holds only the public account key.

**Making it (once).** On a machine nobody else uses, offline if possible, with the owner's AWS session for the
custody key:

```
INRP2P_ENV=production INRP2P_CUSTODY_KEK_PROVIDER=aws-kms INRP2P_CUSTODY_KEK_ID=custody-v1 \
INRP2P_CUSTODY_KMS_KEY_ARN=arn:aws:kms:… node scripts/custody-seed.ts new
```

Write the 24 words on paper twice, in order; the script asks three of them back before it seals anything. Keep the
two copies in two places, apart from every computer, phone, photo and cloud. The script prints the sealed value (the
worker's `INRP2P_CUSTODY_SEED_SEALED`, in Secrets Manager only), the account key (`INRP2P_CUSTODY_XPUB` on the web
app), the budget wallet and the pool record address (both registered once on the Network page), and deal address #0.

**Checking it.** `node scripts/custody-seed.ts verify` with the worker's sealed value and key, and
`INRP2P_CUSTODY_XPUB` set: it says whether the web app's key is this seed's. The worker refuses to start with a seed
that is not the recorded wallet's.

**Recovering.** If the sealed value or the custody KMS key is lost: `node scripts/custody-seed.ts recover --seal`,
typing the words (never shown), with a new key's settings — then replace `INRP2P_CUSTODY_SEED_SEALED` and the key ARN.
The addresses do not change. If the platform itself is gone, the words open the same addresses in any BIP-44 TRON
wallet: deal addresses at `m/44'/195'/0'/0/i` (i is the trade's address index in `deposit_address.custody_reference`),
the budget wallet at `m/44'/195'/1'/0/0`.

**If the words may have been seen.** Treat every address as exposed: stop the signer (Network → Stop the signer),
make a new seed, move what the old addresses hold under two people, and register the new wallet — a new HD account
is a reviewed change, never an edit of the recorded one.

**What never to do.** Do not type the words into a website, a chat, a password manager synced to a cloud, or the
command line as an argument; do not give the web app the seed or a key that can decrypt it.

---

## blocking-exceptions — trades are on hold

**What you were told.** `blocking_exceptions` above its threshold.

**What to check first.** The desk's exception queue, grouped by type. One type spiking means a systemic cause
(a route, a bank, a provider); a scatter of unrelated cases means the day has simply been busy.

**What to do.** Work them through the exception panel, which offers exactly the resolutions the domain accepts
for each type. Anything that moves money — an adjustment, a refund, a cancellation — is a separate command with
its own approval, and the panel says so rather than pretending to do it. Case types that resolve themselves
(`TX_NOT_FINAL` when the chain solidifies) need patience, not a resolution.

* `USDT_OVERPAYMENT` — either re-price the trade to what arrived (a financial adjustment, two people) or return the
  excess: **Cancel or refund → Return the excess** plans a refund of at most what arrived beyond the receivable to a
  wallet the client registered as sending from (or, for INR, one of their verified bank accounts), from where the
  money is. Someone else confirms it with the transaction or UTR. The trade carries on to its payout and completes
  once the excess is confirmed back. A full unwind (refund and cancel) is a different path; the two are not mixed.
* `CLIENT_BANK_CHANGED` — see `failed-bank-transfer`: a new destination is a request and an approval on the
  **Destination** panel, never a resolution clicked on the case.

**What never to do.** Do not clear a case to release a trade before you know why it opened. The hold is the
only thing standing between an unexplained state and a payout.

---

## route-settlement-overdue — a trader has not delivered its side

**What you were told.** `overdue_route_obligations` above its threshold.

**What to check first.** The trade: which order, which side, how much and since when. Then whether the trader says it has
paid — a payment filed but not confirmed sits in a different state from one that never happened.

**What to do.** A deal's timers chase the trader and open `P2P_PAYMENT_OVERDUE` or `P2P_RECEIPT_OVERDUE` on their own
(`p2p-escrow`). Beyond that:

* A trader's **USDT** that never reached the escrow (a client buying): nothing was at risk, because the client pays only
  once the escrow is funded. The deal cancels on its timer.
* A trader's **rupees** it does not pay (a client selling, its USDT in escrow): the reserve is USDT and no conversion terms
  exist (TD-21, owner), so it is only **held** — on the trader's desk page, **Reserve held → Hold the reserve** (finance or
  owner, with the USDT amount and the reason); someone else approves. The trader cannot withdraw it, nothing moves, the
  debt stays open. Then wait, or decide the payment not paid: the client's USDT goes back. The hold ends with the order, or
  release it with the reason when the trader pays.

**What never to do.** Do not pay anyone from anything but the deal's own escrow — not the treasury, not another trade's
money, not a reserve. A reserve never covers a different trader, a fee or a penalty: those are owner decisions.

---

## trader-sweep-behind — trader orders are not moving

**What you were told.** `trader_orders_overdue` above zero: offers past their expiry not routed on, holds past their
end still holding a trader's capacity, or orders whose obligation settled still open.

**What to check first.**

1. Is the worker running? Every other worker signal (`outbox_oldest_pending_seconds`, `audit_seal_age_seconds`)
   climbing at once means it is not.
2. The worker log: each order the sweep could not move is logged as
   `trader_orders_sweep: <step> <order id> failed (<code>): <message>`. The same order failing every minute is a
   problem with that order, not with the sweep — the others are still being moved.

**What to do.** A stopped worker: start it; the sweep catches up on its own (every step is state-guarded). One order
failing: read its code. A lock or a transient database error clears itself; a rule refusal (a capacity check, an
order the trade no longer matches) is a case for the trader desk — release or withdraw the order there, with a reason.

**What never to do.** Do not edit the order or its block by hand to make the sweep pass: the capacity a block holds
must equal its open orders (TR-02), and the database refuses anything else for a reason.

---

## worker-stopped — the worker has not reported in

**What you were told.** `worker_heartbeat_age_seconds` above its threshold: the worker writes a heartbeat every minute
and has not.

**What to check first.** Is the worker process running, and what did it say at start-up? It refuses to start — and
says why, naming settings only — when production configuration is missing, when its database login is the schema
owner, when the schema is not the version it was built for, or when the receipts bucket is not versioned. A process
that is up but not beating is stuck: its log shows the last job it began.

A production worker also stops by itself when the database moves to another schema under it (a migration run while
it was up): it logs `stopping: … schema …`, lets running jobs finish, starts nothing new and exits non-zero; started
again with the same image it refuses to start. That is the release order working — deploy the worker image of the
release the database is at.

**What to do.** Fix what the start-up line names and start it again; every job is state-guarded and catches up on its
own (the scanner from its cursor, the outbox from what is pending, the sweep from what is due). Restart a stuck worker:
graceful shutdown lets running jobs finish, and anything interrupted is retried.

**What never to do.** Do not run two workers against different databases "to be safe", and do not turn chain
monitoring off to make a worker start: a worker that cannot see deposits must not pretend it can.

---

## reconciliation-mismatch — the books and the outside world disagree

**What you were told.** `reconciliation_mismatches` above zero: open `RECONCILIATION_MISMATCH`,
`ROUTE_SETTLEMENT_MISMATCH`, `ROUTE_DIRECT_PAYOUT_MISMATCH`, `DUPLICATE_UTR` or `DUPLICATE_TX_HASH` cases.

**What to check first.** The exceptions queue, filtered to those types. Each case says which movement and why: money the
chain moved for a leg given up on, a movement that does not fit its obligation, the same reference twice.

**What to do.** Establish the fact from outside the system — the chain explorer, the payee's bank screen, the
counterparty's own record — and resolve the case with the command it offers, which posts or corrects through the
ledger. A payment the bank never made is a fake-UTR case: the trade stays on hold until it is explained.

**What never to do.** Never close a mismatch by editing a record to agree with the other side. The disagreement is
the evidence; the resolution is a new, audited fact.

---

## queue-failed-rows — permanently failed rows in the worker's queue

**What you were told.** A count of "unavailable" or failed jobs in `graphile_worker` (production reported ~4,100 on
2026-11-22), or a person looking at the queue.

**What actually happens, so you know what not to fix.** Each cron job runs with a job key and few attempts. When a run
fails its attempts and the next run is added, graphile-worker moves the key to the new job and leaves the failed one in
the table, attempts spent, key cleared (`add_jobs`): one row per failed run, kept for inspection, never retried. A
periodic job carries no work of its own — every run re-reads the database and does what is due then — so the next
successful run already did what a failed one missed. The rows are not pending work, and they do not slow the queue:
the job-fetch index only holds available jobs. A worker left running across a migration fails every per-minute job
once a minute against tables or columns that are gone — up to twelve rows a minute (one per per-minute job) until its image is replaced; it now
stops itself instead (`worker-stopped`). A provider outage, a quota or a database blip adds one row per failed run.

**What to check first.** `node scripts/worker-diagnostics.ts` with a login that can read `graphile_worker` (read only):
the queue grouped by task, state and first line of the error, each failed group classified —
`SUPERSEDED_PERIODIC_RUN` (a cron run: the next run did its work), `SUPERSEDED_BY_SWEEP` (a quote's expiry:
`quote_expiry_sweep` expires every overdue quote each minute) or `REVIEW`. A group that keeps growing now, with today's
release, is a live failure: read its error and fix the cause (`provider-outage`, `database-pressure`, …).

**What to do.** Nothing, for superseded runs: they are history. Removing them is a separate, owner-approved step —
export first, then graphile-worker's own `DELETE_PERMAFAILED_JOBS` cleanup (or `graphile_worker.complete_jobs` on the
classified ids), never on a `REVIEW` group without reading it.

**What never to do.** Do not reset `attempts` to make old rows run again: a run from days ago re-executed today is a
sweep against today's state at best, and a step replayed outside its own time at worst.

---

## database-pressure — the database is running out of connections

**What you were told.** `db_connections_percent` above its threshold.

**What to check first.** Which application holds them (`select application_name, state, count(*) from pg_stat_activity
group by 1, 2;` — `inrp2p-web`, `inrp2p-web-auth`, `inrp2p-worker`, `inrp2p-migrate`), and whether many sit
`idle in transaction` (a request that never finished) or `active` on one statement (a slow query or a lock).

**What to do.** A leak or a stuck request: restart that instance; its pool closes its connections. Real load: scale the
database or lower each instance's pool size so instances × pool stays under the server limit (DEPLOYMENT.md). A lock
queue: find the blocker (`pg_blocking_pids`) before killing anything, and never kill the migrator mid-migration.

**What never to do.** Do not raise `max_connections` without memory to back it, and do not point the application at the
migrator's login to get more connections: it would run with the schema owner's rights.

---

## liquidity-thin — no trader can take an order on one side

**What you were told.** `traders_ready_sell_usdt` or `traders_ready_buy_usdt` at zero. This is a liquidity signal, not a
fault: it never makes the deployment unready, and nothing is broken.

**What to check first.** The trader desk: who is offline, paused, short of reserve, out of capacity or without an active
rate, and whether a trader's settlement details are waiting for review.

**What to do.** It is a business conversation — ask traders to come online or add capacity, review pending details. Until
then requests on that side wait in the queue; quote only what a trader has accepted.

**What never to do.** Never fill the gap with the platform's own money: under D-16 a client is served only with a
counterparty's funds, and nothing in the product will pay out otherwise.

---

## pause-new-business — stopping new trades, finishing the started ones

**When.** An incident that makes new commitments unsafe: a bank or chain outage, a key or account compromise, a
pricing fault, a regulator's instruction, a market halt.

**How.** System → **New business** → *Pause*, with the reason (OWNER or FINANCE, authenticator code). From that moment
no request is opened, no quote sent or accepted and no trader offered an order — the commands refuse with the reason,
and the database refuses whatever else tries (IX098). Clients see that new trades are paused.

**What keeps going.** Everything already started: first legs are confirmed, deliveries recorded, payouts sent and
confirmed, refunds made, receipts issued. Pausing never stops the worker and never leaves confirmed money without its
obligation. Work the open trades to completion or to an unwind as usual.

**Resuming.** *Resume*, with the reason, once the cause is understood. Quotes sent before the pause that expired during
it are re-quoted, never revived.

**Never.** Never stop the worker or the database to "pause": confirmations, deliveries and the scanner would stop with
them, and money that has arrived would sit unrecorded.

---

## payout-ambiguous — a USDT transfer may or may not have left

**What you were told.** A signer's transfer shows no final answer, a client says nothing arrived after a deal showed a hash,
or a restore put the database behind what the chain did.

**What to check first.** The chain explorer for the source address, and **Network → Sends**. Until the chain answers, the
transfer is neither sent nor failed (`chain-send-stuck`).

**What to do.** The signer settles what the chain confirms on its own. Above ₹2,500,000 a transfer waits for a second person
*before* it is signed, on **Network → Sends**, and needs nothing after.

**What never to do.** Never start a second transfer while the first is unresolved; absence of evidence is not evidence of
absence. This is how clients get paid twice.

---

## incident-recovery — after a restore, an outage or a compromise

**Order.** 1. Pause new business. 2. Bring the database back (backup-restore-drill / point-in-time recovery) and start
web and worker with the same release; they refuse a schema that does not match. Outgoing payments are held on the
recovered database from its first moment when its cluster or timeline changed (`restore-fence`). A restore in place keeps
both — Neon's restore from history, a copy loaded back into the same server — and a worker started after it has seen
nothing to compare: stop the worker before restoring, and raise the fence by hand before it starts again or anyone opens
the desk; do the same where the platform hides the database's identity. 3. Before anything moves money, reconcile against the outside world: the chain for every exchange address (the scanner
re-reads from its cursor; use chain-backfill for a gap), and the audit-seal archive (`audit-archive-mismatch`: seals up
to the recovery point must match it). 4. Record what happened outside the restored database as new facts —
evidence of payments, confirmations and failures — never by editing rows. 5. Lift the fence (two
people), then resume new business.

**Never.** Never re-send a payout the restored database thinks is pending without checking the bank or the chain
first: the database may simply not remember that it already went.

---

## restore-fence — outgoing payments are held after a database change

**What you were told.** `payouts_held` is 1, the desk shows a red banner on every page, and marking a payout or refund
sent, or approving a reserve application, is refused (`PAYOUTS_HELD`, IX100). The database is not the one the workers
last wrote to: it was recovered to an earlier moment or failed over (a new timeline), or restored, upgraded or moved to
another cluster. Whatever happened after the moment it was restored to — a payout marked sent, an approval, a UTR — is
not in it, and the desk would show those payments as still to pay. The worker raised the fence (`RF-…`, by "the
system") at its first heartbeat and paused new business with it; before that heartbeat payments were already held,
because the database compares itself with the last heartbeat it holds. Clients and traders see a plain notice asking
them not to send a payment twice.

**What to check first.** System health → Outgoing payments: the fence, its reason, and **"records are known whole
until"** — the last heartbeat before the change. That moment, not the restore target, is where reconciliation starts.
Then, from that moment to now: the chain for every exchange address (the scanner re-reads from its restored cursor; `chain-backfill`
for a gap), the custody provider's outgoing history, and what each side of an open deal says it paid. The panel counts what to
check: payments filed and not confirmed, reserve withdrawals requested, route obligations open, and the exchange signer's open transfers with their undecided transactions. For the
signer, look up on the chain every transfer from the budget wallet and every deal address since that moment: a
transaction signed after the records were last whole is not in the restored database, and may have landed. While the
fence is up the signer plans, signs and broadcasts nothing — TRX top-ups and withdrawals included; a transaction it
signed before the change waits and is broadcast as the same bytes once the fence is lifted.

**What to do.** Record every payment that left since that moment as what it is — the leg's UTR or transaction, the
route's settlement, the withdrawal's transaction — through the usual commands; recording evidence is never held, and a
UTR or transaction already recorded is refused a second time, so nothing is counted twice. A leg that the bank shows
as paid but that is still *waiting to be sent* here is recorded right after the fence is lifted, before anything else
is sent. A signer's transfer the chain shows but the restored database does not cannot be recorded as evidence
(FI-93): before asking for the lift, hold its deal with a blocking case and cancel the send of every withdrawal found,
so nothing the chain already did is signed again once payments are released. Then one person (owner or finance, with
step-up) writes the reconciliation — what was compared, over which
period, what was found and recorded — and **a second person** reviews it and approves; that releases payments. A
reconciliation can be declined, or withdrawn by its author, and payments stay held. New business stays paused until
someone resumes it on its own control (`pause-new-business`).

A restore in place — the same cluster and the same timeline, as Neon's restore from history or a copy loaded back into
the same server leaves it — does not change the identity. A worker that kept running through it notices at its next
cycle, before it signs anything: the database no longer holds the heartbeat it last wrote, or a transaction or GasFree
permit its signer committed, and it raises the fence with that as the reason ("restored in place"). A worker started
after the restore has seen nothing to compare. So whoever restores stops the worker first and raises the fence by hand —
System health → Outgoing payments → *Hold outgoing payments*, with the recovery target as the reason — before the worker
starts again or the desk is opened; likewise where the platform does not let the application read its cluster and
timeline (the identity shows nothing on System health), and whenever records are known to be lost for any other reason.

**What never to do.** Never lift the fence because "nothing looks wrong": absence of evidence in a restored database is
exactly what a restore produces. Never let the person who reconciled approve their own reconciliation, and never edit
`worker_heartbeat`, `restore_fence` or a leg to make the banner go away. Never pay a leg again because it shows as
waiting — check the bank or the chain first (`payout-ambiguous`).

---

## secret-rotation — rotating keys and secrets

**What rotates how.** Field-encryption key: see `field-encryption-keys` (new KMS key, old one kept in
`INRP2P_KEK_PREVIOUS` until re-sealed). Session secrets (`OPERATOR_AUTH_SECRET`, `CLIENT_AUTH_SECRET`): set the new value
in the secret manager and roll web; every session on that surface ends and people sign in again — do it when that is
acceptable, or at once after a suspected leak. `INRP2P_HEALTH_TOKEN`: set the new value, roll web, update the monitor.
`RESEND_API_KEY`: create the new key at the provider, roll web and worker, then revoke the old one. Database logins:
create the new password, update the secret, roll, then expire the old password. TRON provider keys and object-store
access: through their own consoles and the workload roles; nothing is stored in the image.

**Never.** Never put a secret in a commit, an image, a ticket or a chat; never reuse one secret for two purposes
(the start-up check refuses the same value for both session secrets).

---

## outbox-backlog — events are not being delivered

**What you were told.** `outbox_failed` above zero, or `outbox_oldest_pending_seconds` climbing.

**What to check first.**

1. Is the worker running at all? A climbing age with a flat failure count is a worker that has stopped.
2. `select type, count(*), max(attempts), max(last_error) from outbox_event where dispatched_at is null group by type;`
   — one type failing is a handler; every type failing is the worker or the database.
3. For delivery failures specifically: is a provider configured at all? Acceptance codes and client sign-in
   codes need an email provider that V1 does not yet have (TD-04), and they fail loudly by design.

**What to do.** Restart the worker if it has stopped; the outbox is at-least-once and every handler is
idempotent, so nothing is lost or duplicated by restarting. For a failing handler, read `last_error` — it is the
domain's own message. Events that failed for a cause now fixed are retried by the worker; they do not need to be
re-created.

**What never to do.** Do not delete failed outbox events to clear the alert. Each one is a promise to a client
that has not been kept, and deleting it removes the only record that it was made.

---

## email-delivery — codes and client emails are not going out

**What you were told.** `acceptance_codes_undelivered` (someone is waiting for a code to accept a quote) or
`email_deliveries_failing` (client emails refused today, or not delivered within fifteen minutes).

**What to check first.**

1. The worker's start-up line `email: resend` — `email: unconfigured` means no provider is set (`RESEND_API_KEY`,
   `RESEND_FROM`), and every code and email is waiting by design.
2. The error codes, which are all that is ever recorded about a failure:
   `select last_error, count(*) from client_notification_email where status <> 'SENT' group by 1;` and, for codes,
   `select last_error from outbox_event where type = 'acceptance_otp.deliver' and dispatched_at is null;`
   `PROVIDER_REJECTED_401` / `_403` — the API key or the sending domain (verify the domain in Resend, rotate the key in
   the secret manager); `PROVIDER_REJECTED_422` — that address is refused; `PROVIDER_RATE_LIMITED`,
   `PROVIDER_UNAVAILABLE`, `PROVIDER_TIMEOUT`, `PROVIDER_AMBIGUOUS` — the provider; it is retried on its own.
3. The provider's status page and its dashboard (delivery, bounces), with the provider message ids recorded on the
   rows that did go.

**What to do.** Fix the configuration or wait out the provider: pending deliveries are retried each minute under the
same idempotency key, so a retry is never a second email. A code is sent only while its challenge is open, so after a
long outage the client simply asks for a new code on the quote page. For a refused address, ask the client to correct
it (their administrator, or the desk with them); the in-app inbox already has every message.

**What never to do.** Never read a code out of the database, or pass one by phone, chat or ticket: a code reaches a
person only through the channel tied to their verified address (SECURITY §2.3). Never mark a delivery as sent by hand:
a delivery is sent when the provider gave it an id, and only then.

---

## audit-archive-mismatch — the seal archive and the database disagree

**What you were told.** `audit_archive_failures` above zero: the last daily check of the seal archive found a `GAP`
(a range missing from the archive), `CHAIN_BROKEN`, `UNREADABLE`, `SEAL_DIFFERS` (a seal here is not the archived one),
`SEAL_MISSING_HERE`, `EVENTS_DIFFER` (audit events no longer hash to the archived seal), `DIVERGED` (an archived range
that leaves this database's chain and no recorded database change explains), or `NOT_ARCHIVED` (a sealed range waited
more than 48 hours for its export). The findings are on the latest `audit_archive_verification` row.

**Not a finding: superseded ranges.** After a point-in-time restore the archive still holds what the lost timeline
exported — seals made after the moment the database went back to, under numbers the restored database will use again for
other events. Ranges are named by their last seal's hash, so the two timelines never collide; the check follows this
database's chain and lists a range that leaves it *after the `known_until` of a restore fence* under `superseded` on the
same row, with the fence it belongs to. They are evidence of what existed after the recovery point, kept under Object
Lock; take them into the restore reconciliation (`restore-fence`). Continuity is checked along the event sequence and the
hash chain, never the seal numbers, which come from a sequence that skips after a crash, a failover or a recovery.

**What to check first.** `NOT_ARCHIVED` alone: the export job — the worker's log, the bucket's credentials and
reachability (`audit-seal-stale`). Anything else is a security incident until proved otherwise: the archive is written
once under Object Lock and nobody here can change it, so a difference means the database changed after it was sealed.

**What to do.** Do not "fix" either side. Preserve the database (a snapshot) and the archive's access logs; identify the
first seal that differs — the events in its range were changed, added or removed after it was sealed — and treat it as
`account-takeover` territory for whoever had write access to the database. After a restore to an earlier point, the
archive is how the restored trail is verified: seals and events up to the recovery point must match the archive
exactly, and nothing after it exists to compare.

**What never to do.** Never re-seal, delete or rewrite audit rows or seals to make the check pass. The archive is right
by construction; the database is the thing being checked.

---

## audit-seal-stale — the audit trail has not been sealed

**What you were told.** `audit_seal_age_seconds` above its threshold (sealing has stopped), or
`audit_seal_export_age_seconds` (seals are being made but not exported to the write-once archive, TD-17).

**What to check first.** Whether the worker is running (sealing and the daily export are its scheduled jobs), and
whether the last seal verifies: `verifyAuditSeals` recomputes the whole chain. For the export: the worker's start-up
line (`audit seals: exported daily to …`), its log for `audit_seal_export`, and the bucket — reachable, versioned, under
Object Lock, writable by the worker's role.

**What to do.** Restart the worker. Sealing is idempotent and catches up: the next run seals every unsealed
event, and the chain is continuous regardless of how long the gap was. The export catches up the same way — the next
run writes every seal not yet exported as one contiguous range; the database refuses a range that would leave a gap. If the chain does **not** verify, that is
a different and much more serious problem — it means events in an already-sealed range were changed — and it
goes straight to engineering with the offending seal id.

**What never to do.** Do not re-seal by hand or delete a seal that fails verification. The chain's value is
that it cannot be rewritten; a seal deleted to make verification pass is the exact failure the chain exists to
make visible.

---

## deposit-pool-low — the desk is running out of deposit addresses

**What you were told.** `deposit_pool_free` at or below its threshold, or a `DEPOSIT_POOL_LOW` case.

**What to check first.** The USDT screen's pool status: how many addresses are available, assigned, and in
cooldown. Addresses return to the pool after their cooldown window, so a low number with many in cooldown is a
busy day rather than a shortage.

**What to do.** Import more addresses from the custody provider through the desk's own import. Each one is
recorded with its provider reference, and the domain never derives an address itself.

**What never to do.** Do not reuse an address that is still assigned or in cooldown, and do not reassign one
manually. Attribution is by address alone (D-02): two trades sharing an address means two clients' money
arriving at the same place with nothing to tell them apart.

---

## account-takeover — an operator account may be compromised

**What you were told.** Unexpected role changes, step-ups from an unfamiliar place, actions nobody recognises,
or an operator reporting that their authenticator was lost or stolen.

**What to check first.**

1. `select * from audit_event where actor_id = '…' order by seq desc limit 200;` — what that account did, and
   when. The audit trail records the session id and a hashed IP for every action.
2. `session.login` and `session.step_up` events for that account: when did the pattern change?
3. Whether anything financial completed: adjustments, payouts confirmed, destinations confirmed, role grants.

**What to do, in this order.**

1. **Revoke the sessions** for that account, then disable it — one audited step:
   `scripts/operator-admin.ts disable-operator` (`operator-access`).
2. **Reset the authenticator** — a new enrolment, verified in person or through a channel that does not depend
   on the account itself.
3. **Review every financial action** taken in the window. Corrections are made as audited adjustments with a
   second approver (FI-31), never as edits.
4. **Check role grants.** A compromised account's first move is often to grant itself more, and role changes are
   audited precisely so this question has an answer.
5. Only then, restore access.

**What never to do.** Do not let the person who reported the problem be the one who approves the corrections,
and do not re-enable the account before the authenticator is re-enrolled. Every financial correction needs a
second approver who is not the requester, and that rule matters most on the day someone is trying to get around
it.

---

## operator-access — the first OWNER, a lost OWNER, ending someone's access

**Not an alert.** The procedures the desk deliberately cannot perform, so that no session — however privileged — can
perform them silently. They run from `scripts/operator-admin.ts` with the infrastructure database credential
(`INRP2P_ADMIN_DATABASE_URL`, the role that runs migrations) and secrets from the secret manager — never the
application's credential, never a password on the command line. Each writes an audit event with the machine, the OS
user and the reason. Without `--yes` they only say what they would do.

**The first OWNER.** `node scripts/operator-admin.ts bootstrap-owner --email … --name … --reason "…" --yes` with
`OPERATOR_AUTH_SECRET`, `OPERATOR_BASE_URL` and `INRP2P_BOOTSTRAP_PASSWORD` (≥ 16 characters) in the environment.
Refused while any OWNER is active. The new OWNER enrols TOTP at first sign-in; nothing works before that.

**More OWNERs.** In the desk, not here. With one OWNER, that OWNER grants it (single-OWNER mode, audited). With two or
more, one requests and another approves in their own session (SECURITY §3).

**Ending someone's access** (a leaver, a compromised account — see `account-takeover`):
`node scripts/operator-admin.ts disable-operator --email … --reason "…" --yes` revokes every session and disables the
account in one audited step. It refuses the last active OWNER.

**A lost sole OWNER** (authenticator and recovery gone, or the account compromised): disable it with
`--allow-last-owner`, then bootstrap a new OWNER. Both steps are audited; two people should be present.

**What never to do.** Insert or delete `operator_user_role` rows by hand (the database refuses the application role
anyway, IX091), re-enable a disabled account without a new authenticator enrolment, or run these procedures to get
around a second OWNER's approval.

---

## field-encryption-keys — the key that protects bank account numbers

**Not an alert** — but a KMS outage shows up as refused client-destination changes and failed acceptance-code
deliveries (`KMS_UNAVAILABLE`), and a misconfiguration as a process that will not start
(`FIELD_PROTECTION_MISCONFIGURED`).

**What it is.** Every sealed value (an account number, a contact phone, an acceptance code) has its own data key; the
data key is wrapped by one AWS KMS symmetric key and recorded with the application's key id (`INRP2P_KEK_ID`). The
application never holds the KMS key. The hosting account is **not chosen yet** (DECISIONS: hosting remains open): the
implemented adapter is AWS KMS; another cloud needs its own adapter behind the same port before it is used.

**Provisioning (once per environment, by whoever owns the cloud account).**

1. Create a symmetric KMS key (`SYMMETRIC_DEFAULT`, `ENCRYPT_DECRYPT`) in the region the database lives in; turn on
   automatic rotation. Record its **key ARN** (not an alias).
2. Give the web and worker roles exactly this, and nothing else on the key:
   ```json
   {
     "Effect": "Allow",
     "Action": ["kms:Encrypt", "kms:Decrypt"],
     "Resource": "<key ARN>",
     "Condition": { "StringEquals": { "kms:EncryptionContext:app": "inrp2p", "kms:EncryptionContext:purpose": "field-data-key" } }
   }
   ```
   No `kms:*`, no `CreateGrant`, no key administration for the application roles; key administration stays with the
   account owner. Log KMS calls (CloudTrail).
3. Set `INRP2P_ENV=production`, `INRP2P_KEK_PROVIDER=aws-kms`, `INRP2P_KEK_ID` (a short id, e.g. `kms-2026a`),
   `INRP2P_KMS_KEY_ARN`, and `INRP2P_FIELD_HMAC_BASE64` (32 random bytes from the secret manager) for both the web app
   and the worker; `INRP2P_KMS_ENDPOINT` only for a VPC endpoint. Credentials come from the workload's role — never
   access keys in configuration.

**Rotation.** KMS's automatic rotation needs nothing from us: old ciphertexts decrypt under the same ARN. To move to a
**new** key: create it, add it with a new `INRP2P_KEK_ID`, and list the old one in
`INRP2P_KEK_PREVIOUS='[{"id":"kms-2026a","provider":"aws-kms","arn":"…"}]'` — new values are sealed under the new key,
old ones still open. Keep the old key enabled until nothing references it (`select count(*) … where
account_number_enc like 'v1.kms-2026a.%'`, per sealed column), and only then schedule its deletion.

**Credentials.** On ECS the worker uses its task role. On Vercel the web app assumes `AWS_ROLE_ARN` with the OIDC token
Vercel puts on every request (project → Settings → Security → OIDC federation on, issuer *Team*); the role trusts only
the project's production deployments (DEPLOYMENT §10). `KMS_REFUSED: STS refused the web identity` means the role's
trust does not match the token — the team slug, the project name or the environment; `AWS_ROLE_ARN is set but there is
no web identity token` means OIDC federation is off for the project.

**Moving values off a key — the re-seal** (`scripts/reseal-fields.ts`, migration 0036; production's move off the locally
held `prod-v1`, D-18). Each value's data key is unwrapped with the old key and wrapped by the new one; the encrypted
field itself, its iv and tag are kept, and the database refuses a re-seal that changes anything else, is not declared,
or is not the schema owner's. Run it with the schema owner's connection (`DATABASE_MIGRATOR_URL`), the target exactly
as the release will have it (`INRP2P_ENV=production`, `INRP2P_KEK_PROVIDER=aws-kms`, `INRP2P_KEK_ID`,
`INRP2P_KMS_KEY_ARN`), the **unchanged** `INRP2P_FIELD_HMAC_BASE64`, the old key in
`INRP2P_RESEAL_FROM='[{"id":"prod-v1","provider":"local","base64":"…"}]'`, and temporary AWS credentials (IAM Identity
Center: `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`/`AWS_SESSION_TOKEN`), with no process running:

1. `node scripts/reseal-fields.ts plan` — writes nothing. Every value must open with the keys given, every account
   number must match its stored lookup HMAC (a different HMAC key is found here, before anything moves), and the target
   must wrap and unwrap. `NOT OK` → stop; the reason is printed per row id, never a value.
2. `node scripts/reseal-fields.ts apply` — checks everything again, then moves one row per transaction, each opened with
   the target alone and compared before it is written, and audited (`field.resealed`, key ids only). `--limit N` moves
   at most N. If it stops — a crash, KMS unavailable, a lost connection — every row is either moved or untouched: run
   `apply` again; moved rows are skipped.
3. `node scripts/reseal-fields.ts verify` — the target alone, as the release: everything opens, every HMAC matches,
   nothing is left under another key. Only now does the release start.

Afterwards the old key leaves the configuration, but is kept in the secret manager while any backup or database branch
from before the re-seal exists: those still hold values sealed under it.

Not every value has to move. A value nobody will read again — an archived destination: never paid, never revealed —
can stay under a retired key; production's first transition did exactly that with its two test bank accounts (D-18)
and re-sealed nothing.

**KMS unavailable.** Writes that seal and reads that open fail with `KMS_UNAVAILABLE` after bounded retries; nothing
falls back to plaintext and nothing is stored half-sealed. Check the region's KMS status and the role's permissions
(an `AccessDeniedException` is `KMS_REFUSED`, not retried). Nothing needs repairing afterwards.

**What never to do.** Use a locally held key in production (the process refuses), put the HMAC key or AWS access keys
in the repository or a ticket, schedule deletion of a key that still has values sealed under it, or widen the IAM
policy to make an error go away.

---

## client-authenticator-lost — a client user lost their authenticator

**Not an alert.** A client user cannot confirm a change to their destinations or quote authority because their
authenticator is gone (phone lost, app wiped), and their recovery codes are gone too.

**What to do.** Confirm it is the person, through a channel that does not depend on the account — a call to the number
on file, or a video call against the identity documents on file. Then, on the client's page,
`client_user.reset_mfa` (`client_user:reset_mfa`, OWNER or SUPPORT, step-up) with a reason that says how they were
verified. It removes the authenticator and ends every session of that user; they sign in again with an email code and
set up a new authenticator within ten minutes of signing in.

**What never to do.** Reset on the strength of an email or a message from the account itself, or "temporarily" make the
change for them without the same verification — that is exactly what someone who has taken over the mailbox would ask
for.

---

## receipt-integrity — a receipt could not be served as issued

**What you were told.** A client or an operator got "This receipt could not be reproduced from its record" (HTTP 500,
`RECEIPT_HASH_MISMATCH`) instead of a download.

**What to check first.** Which receipt and format, and whether the deployment stores receipts
(`INRP2P_RECEIPTS_BUCKET`). With storage: `select format, object_key, version_id, sha256 from receipt_object where
receipt_id = …;` then, with the bucket's read credentials, fetch that exact version and hash it. Without storage: the
generator changed under a document that was supposed to be fixed — a code change since the receipt was issued.

**What to do.** A stored version whose bytes differ, or that is missing, is a security incident, not a bug: treat it as
`account-takeover` territory for whoever holds the bucket's credentials, keep the evidence (the bucket's own versions
and access logs), and do not replace anything. The receipt itself is not lost — its snapshot and hashes are in the
database, immutable — so once the incident is understood a correct copy can be reissued as a new version through a
code change and review. A regeneration mismatch without storage is a release defect: the document was changed in place.
Put the earlier writing back as an entry of `RECEIPT_HTML_EDITIONS` (`packages/reporting/src/artifacts.ts`), which is
how receipts issued before 22 December 2026, with rupees in thousands, still open.

**What never to do.** Never serve, email or print a receipt that failed the check, and never "fix" the recorded hash.
A receipt is evidence because its hash does not move.

---

## backup-restore-drill — proving the backups are real

**What you were told.** `restore_drill_age_days` above 35 (warning) or 95 (alarm): no drill has been recorded as
passing for that long (`backup_verification`, written by both drills below). Otherwise this is the drill the launch
checklist requires, run monthly and after any change to the database's shape or hosting.

**Point-in-time recovery — what production relies on.** The database runs with continuous WAL archiving (a managed
PostgreSQL's point-in-time recovery, or the reference stack's `archive_command`) and a retention window; a logical dump
is not point-in-time recovery. The drill recovers a **separate** server to a chosen moment and checks it:

```bash
node scripts/pitr-drill.ts [--image inrp2p-web:<release>]
```

On the reference stack it does everything itself, in throwaway containers: PostgreSQL 18.6 with WAL archiving and the
reference roles; migrations as the non-superuser migrator; a base backup; writes before and after a recovery target;
recovery of a new server to that target; then the checks — nothing after the target and everything before it, the
schema version, sign-in data, the queued job and the chain cursor, the ledger balanced and every journal balanced, the
audit seal chain, grants (the application login can neither change the schema nor delete ledger entries), the checks a
production process runs before it serves (through the application's and the worker's own logins), and that outgoing
payments are held on the recovered copy before any worker runs and that the worker's first heartbeat raises the restore
fence (`restore-fence`). It prints the timings (base backup, recovery, checks) and records the result.

On a managed database, recover to a new instance from the provider's console (never in place), then run the same checks
against it: `scripts/restore-checks.ts` (ledger, journals, audit chain, settled trades), `databaseDeploymentProblems`
through the application and worker logins, `select inrp2p_payouts_held()`, then start one worker against it and see it
raise the fence. Compare `select inrp2p_database_identity()` on the copy with the original's: where the provider keeps
the same cluster and timeline (Neon's branches from history may), a worker starting on the copy raises nothing by
itself — write that down in the drill's ticket, because a real restore there is fenced by hand (`restore-fence`).
Record the measured recovery time and the target in the drill's ticket and in `backup_verification`.
Targets proposed for the owner (D-06): **RPO ≤ 5 minutes** (the managed platform's log-shipping interval; the reference
stack's `archive_timeout` is 60 s), **RTO ≤ 2 hours** from the decision to restore to the desk reconciling, of which the
database recovery itself is the smaller part.

**Logical dump — a second, independent check.**

```bash
DATABASE_MIGRATOR_URL=postgres://…/inrp2p PG_BIN=/usr/lib/postgresql/18/bin node scripts/backup-drill.ts
```

It dumps, restores into a **new** database (never over an existing one), and then asks the restored copy the
same questions: is it at the same migration, does its ledger still net to zero, does its audit seal chain
still verify, is every completed trade still fully settled, and do the counts match the source. It exits
non-zero and names each problem if not.

`PG_BIN` matters: `pg_dump` refuses to dump a server newer than itself, and the machine running the drill is
rarely the machine running the database. The checks themselves are in `scripts/restore-checks.ts` and are
tested against deliberately corrupted databases in `test/integration/restore-check.int.test.ts` — a check that
passes on a bad restore would be worse than no check, because it is what stands between a bad backup and the
decision to rely on it.

**What never to do.** Do not restore or recover over the production database to "test the backup", and do not record
the drill as done on the basis that a dump file or a snapshot exists. A backup nobody has restored is a hope. Never lift
the restore fence on a drill's recovered copy and then point anything at it that can send money.

---

## inr-unexpected-sender — rupees came from someone other than the payer

**What you were told.** A case *Rupees from someone else* (`INR_UNEXPECTED_SENDER`) on a trade, and the trade on hold. The
payee, or a person checking the credit, named a remitter who is not the holder of the payer's registered account — a
relative, a friend, a business, a stranger.

**Why it matters.** This is how scam money reaches a P2P desk. If it counts, the victim's complaint (1930 / NCCRP) puts a
lien on the payee's account, and on every deal with it.

**What to do.**
1. Ask the payee for the credit as its bank shows it: the remitter's name, account or UPI ID, and the amount.
2. If the name was simply mistyped, the payee confirms again with what the bank shows. A credit that showed someone else
   cannot be outvoted.
3. Otherwise the payee sends the rupees back to the account they came from — **never to anyone else** — with a remark
   naming the UTR, and keeps the bank's confirmation.
4. Decide the payment not paid (`p2p-escrow`) and resolve the case with *Record that it went back to the sender*, naming the
   return's UTR.
5. A payer who keeps paying from other accounts is a compliance question: escalate.

**What never to do.** Do not accept a stranger as "the client's family" or re-assign the rupees to another trade or client.

---

## inr-sender-partial — the sender only partly matches

**What you were told.** A payee confirmed a payment and it shows *Partial match*, so the escrow stays locked: its bank showed
too little to be sure (an initial and a surname, a company's first word) or the right name from an account the payer never
registered.

**What to do.** Ask the payee what its bank shows. If the payee can read the full name, or the account's last digits match
the registered account, it confirms again with them — matching digits settle it. Otherwise decide it on the trade's **P2P
payment** panel with what you saw (authenticator); a relative's account is a stranger's (see `inr-unexpected-sender`).

---

## fee-sweep — INRP2P's earnings are not moving to the revenue wallet

**What you were told.** `fee_sweeps_waiting` above zero (a sweep blocked for the platform's TRX, or not final after 30
minutes), or *Revenue* shows "worth sweeping now" above zero for a while, or a sweep *Waiting* on *Recent sweeps*.

**Why it matters.** Nothing is lost — earnings stay at their deal addresses, in the books — but they are spread over many
addresses until swept, and the revenue wallet is where INRP2P spends from.

**What to do.**
1. *No revenue wallet.* Register it on *Revenue* (an address INRP2P holds the keys of). Nothing is swept before.
2. *Waiting for the platform's TRX.* The sweep says so. Send TRX to the budget wallet and record it as the platform's
   deposit (Network budget); the sweep goes on by itself within minutes.
3. *Below the minimum.* An address is swept once it holds the policy's minimum (*Revenue* → Sweeping). Lower it only if
   TRX is cheap enough: each sweep costs one USDT transfer's energy. *Sweep now* moves one free address at once.
4. *A deal address still in use* is swept once its deal is done and the address is free.

**What never to do.** Do not move USDT off a deal address by hand: the books would not know, and the next deal at that
address would be short. Do not register an exchange deposit address as the revenue wallet.

## p2p-escrow — a P2P payment is disputed or late, or an escrow went back

**What you were told.** A case on a P2P trade (ADR 0019, ADR 0020 §2.15): *P2P payment disputed* (`P2P_DISPUTE`) — the
one who received the rupees (the trader on a client's BUY, the client on a SELL) says they did not arrive; it blocks the
trade. *P2P receipt overdue* (`P2P_RECEIPT_OVERDUE`) — that payee has neither confirmed nor disputed them 30 minutes after
the payer filed them. *P2P payment overdue* (`P2P_PAYMENT_OVERDUE`) — a SELL being unwound whose refund the signer
cannot make. Or a client or trader asks why a deal was cancelled and USDT went back.

**Why it matters.** The escrow holds someone's USDT while the other side's rupees are in a bank account INRP2P never
sees. Nobody may be left holding both — and nobody may be left holding neither.

**What to do.**
1. *Disputed or overdue.* Open the trade: **P2P payment** leads the workspace — the payment as filed (UTR, time, the
   account it was declared from), what the payee and the payer each wrote. Ask the payee for its bank's evidence — its
   own app's screen or a statement line for that UTR — and the payer for its bank's transaction receipt. Then decide:
   *Paid* with the sender exactly as the payee's bank shows it (and its account digits if shown) — the escrow releases;
   or *Not paid* with what the payee's bank shows — a BUY is cancelled and the trader's USDT goes back, a SELL unwinds and
   the client's goes back. The evidence you type is kept with the decision; both sides are told the outcome, never your
   words or each other's. A payee who confirms after all closes the dispute by itself.
2. *Unwinding SELL.* Nothing to do while the refund is on its way: the worker sends the client's USDT back to the wallet
   it came from (a refund over the approval threshold waits for a second person on the Network page) and cancels the
   trade once it is final. If the unwind says it waits for a person (a deal address the signer does not hold, a sender the
   client never registered), refund it by hand to a wallet the client registers and use *Refund and cancel* on the trade
   record (second approver); the case closes with it. A trader that paid after its window is told to ask the client for
   the rupees back — the deal is gone.
3. *A cancelled BUY.* The worker's `escrow_deadlines` cancels a client's BUY whose seller did not fund the escrow in 30
   minutes, or whose client did not pay the funded escrow in 30 minutes and never said it paid. Whatever the trader
   delivered goes back to its registered wallet by the signer (`ESCROW_RETURN`, Network page), paid by the trader's
   deposit; a return over the approval threshold waits for a second person there. A client who paid after the cancel is
   told to ask the trader to return the rupees — the escrow is already back with the trader.
4. *A SELL nobody funded.* `escrow_deadlines` cancels a client's SELL whose USDT did not arrive in 30 minutes (5 more for
   a last-minute transfer to be seen, and only after the scanner has read the chain since). USDT that lands afterwards —
   or a trader's delivery still on its way when a deal is cancelled — becomes a `FUNDS_AFTER_TRADE_CLOSED` case and is
   parked in suspense once final: refund it to the wallet it came from, as for any late deposit.

**What never to do.** Do not confirm a payment because the payer insists, nor release an escrow on a screenshot: only the
payee's bank — its own screen, or a statement — shows who sent what. Do not move an escrow to another trade.

## desk-moderation — a desk should stop, its page should go, or its fee should change

**What you were told.** A client or the bank complains about a desk (late payments, promises it should not make), its
page's name or words do not belong on INRP2P, *Desks* shows *Page changed — review*, or the fee is to change.

**Why it matters.** A desk deals under INRP2P's name. INRP2P can stop its new deals or take its page down at once — and
its people read why, so the reason has to be one they can act on.

**What to do.** Everything is on *Desks* (`/desk-ops`) → the desk (ADR 0020 §2.17).
1. *New deals must stop.* **Suspend**, with the reason. Prices asked now are withdrawn, links cannot be taken; deals
   already accepted settle as usual — a disputed one is decided on its trade. **Lift the suspension** when it is
   resolved: the desk becomes paused and its people take it live again.
2. *The page does not belong.* **Hide the page**, with what has to change. Clients and links keep working. When the desk
   edits its name or words, *Desks* flags it: look, then **Show the page** or leave it hidden with a new note.
3. *The address itself does not belong.* **Rename** — every link to the old address stops working, so prefer hiding the
   page and letting the desk choose.
4. *The fee.* *Desks* → Fee → propose the new bps with why; someone else approves it there. It applies to prices given
   from then on.

**What never to do.** Do not change a desk or the fee in the database: the desk would not be told, nothing would be
recorded, and a live desk's address is guarded (IX121). Do not suspend to settle a single dispute — decide it on its trade.

## gasfree — GasFree fees not current, or a permit not carried out

**What you were told.** The Network page or the health check says GasFree's fees are not current
(`gasfree_fees_stale`), or permits are neither executed nor dead after 30 minutes (`gasfree_permits_stuck`); a
`CHAIN_SEND_UNRESOLVED` case names a permit whose nonce was used without a transaction anyone could name; a send is
*blocked* with "GasFree now charges … its cap is …".

**Why it matters.** Nothing is lost: a permit pays only the receiver and amount it names, only once (its nonce), and
never after its deadline. But while GasFree does not answer, deals priced on GasFree cannot be quoted (no current fees)
or paid out (their permits wait).

**What to do.**
1. *Fees not current.* The worker's log (`gasfree_fee_refresh`): it reads `tokenFees` and `activateFees` from the
   controller through the TRON providers — a TRON provider problem, not GasFree's. Fix that; the next reading clears it.
2. *Permits stuck.* GasFree's status page and the worker's log (`onchain_cycle: GasFree permit …`). A permit GasFree
   never carries out dies at its deadline (three minutes); the signer proves it on chain and signs the send again with
   the same nonce. Nothing to do but wait — unless GasFree is down for long: then **switch deals back to TRX deposits**
   (*Network* → *Back to TRX deposits*) so new deals do not depend on it; open ones finish when GasFree is back.
3. *A permit executed, no transaction named.* Open the deal address (a GasFree account) on Tronscan, find the USDT
   transfer to the send's receiver for its amount, and resolve the permit with that transaction's hash
   (`gasfree_permit.resolve`). Only a final, successful transaction that pays exactly that is accepted.
4. *GasFree's fee rose past a send's cap.* On *Sends*, raise its fee cap to what GasFree charges now, with the reason;
   the difference comes out of INRP2P's fee at that address.
5. *USDT reached a deal account that waits for its next deal* (ADR 0038; a `FUNDS_AFTER_TRADE_CLOSED` case on an
   account shown under *Accounts waiting*). The account is given to no deal while the case is open, so nothing mixes;
   new deals meanwhile open accounts of their own (3 USDT instead of 1.5). Decide the case as any late transfer — send it
   back to where it came from — and close it: the account is used again from the next price.
6. *A price was refused with "the account this price was made on has just been taken".* Two acceptances met at the last
   waiting account; the client asks for its price again and gets one. Nothing to do. If it happens often, more deals
   open than accounts come back: shorten the rest (*Network* policy, `poolCooldownHours`) only with the owner.

**What never to do.** Do not send TRX or USDT to a deal address to "unstick" it: a GasFree account pays its network out
of its own USDT, and anything sent there only sits there. Never sign a permit by hand.

## release-failed — a release did not go out, or went out with a problem

**What you were told.** A Telegram message from the release bot (ADR 0043, DEPLOYMENT §37), or a red `release` run.

**Why it matters.** It depends on the mark. ❌ and ⏹: nothing in production changed — the site and the worker run what
they ran. ⚠️: the release went out, a part of it did not come up and the pipeline put that part back (the previous site,
or the previous worker image), so production works as before for that part. 🚨: the database was migrated and the site
or the worker is not on the new release — an old one cannot run on the new schema, so that part is down until fixed.

**What to do.**
1. *❌ CI red / not set up / the stack is busy / the template on main is not deployed / the site did not build / AWS
   refused a step.* Fix what the message names: a red required job is a bug to fix on main; a missing setting is
   §37.3; a changed template is §37.4 (one command in CloudShell); a site that did not build says why in the run — a
   build error is a bug on main, `Vercel did not show the project` or a 401/403 is the token (§37.3, step 2 again),
   `Vercel did not take the site's files` with a 5xx is Vercel's own outage (run it again later). A step that ended
   `UPDATE_ROLLBACK_COMPLETE (… not authorized to perform: …)` is a right the role `inrp2p-release` lacks: AWS put the
   stack back as it was; tell Claude — the fix is a template change, then §37.4 (on 2026-12-03 it was
   `ecr:DescribeRepositories`). Then Actions → release → Run workflow.
2. *⏹ Approve not given.* Nothing to do; Run workflow when you want it out — or the next merge carries it.
3. *⚠️ the site was put back.* The new deployment did not answer ready: the run's link says which host. Open the
   deployment in Vercel (Runtime logs) or tell Claude; the next release tries again.
4. *⚠️ the worker was put back.* The new image did not stabilise or send its heartbeat in six minutes. ECS → cluster
   `inrp2p` → service `inrp2p-worker` → the stopped task's reason, or the worker's log; tell Claude.
5. *🚨 the site did not switch after a migration.* The message carries the deployment's link: open it in Vercel and press
   **Promote** — one action, seconds. Then check `https://inrp2p.com/api/health/ready` answers 200.
6. *🚨 the worker did not come up after a migration.* Outgoing payments and the chain scan wait until it does. The
   message names the reason (the stack's first failure). Tell Claude: a fix is a new release; do not start the old
   image — it refuses the new schema. Once the cause is fixed, Actions → release → Run workflow starts the new worker:
   a release starts a stopped worker that is older than the database (ADR 0043 §2.5). If the stack is stuck
   (`UPDATE_FAILED`, `UPDATE_ROLLBACK_FAILED`), the release refuses it as busy: Claude gives one CloudShell command
   (2026-12-03: `rollback-stack`, then `update-stack` with the previous template, the release's image and a count
   of 1).
7. *🚨 a migration stopped halfway.* The database is between two schemas, and neither release accepts it. Do not retry
   by hand: tell Claude ("релиз упал на миграции") with the run's link. Point-in-time recovery to before the run is the
   last resort (DEPLOYMENT §6, and `restore-fence` here).

