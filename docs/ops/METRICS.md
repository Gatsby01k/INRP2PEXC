# Metrics

What each number in a report means and where it comes from. Every metric is a label printed by
[`business-snapshot.ts`](../../scripts/ops/business-snapshot.ts); change the two together.

Counts include the owner's own test accounts and deals — the database has no test flag. Until it has one, a report
states how many of the counted clients, traders and deals were the owner's own.

## The one that matters

| Metric | Definition | Snapshot label |
|---|---|---|
| **Paid deals per week** | trades that reached `COMPLETED` in the last 7 days | `completed trades` → `last_7d` |
| **Revenue** | net credit to `REVENUE:*` ledger accounts (gross margin, platform fee, network recovered), per currency | `revenue booked (ledger, by account kind)`, `revenue booked last 7d` |
| Network cost | net debit to `EXPENSE:*` accounts | `network cost booked (ledger)` |

A deal counts as **verified paid** only when it is `COMPLETED`, its revenue is in the ledger, and the USDT it earned
is seen on chain at the deal or revenue address. The first one in each direction is recorded in the evidence
register with its trade reference.

## Funnel (client side)

| Step | Label |
|---|---|
| clients joined (7d / 30d / all) | `clients joined` |
| people signing in (7d / 30d) | `people signing in` |
| can buy USDT (active bank account) | `clients with an active bank account` |
| can sell USDT (active wallet) | `clients with an active wallet` |
| asked for a price (30d), and why unpriced ones closed | `requests (30d) by status` (`no_price_reason`) |
| got a price | `quotes (30d) by status` → `SENT`, `ACCEPTED`, `EXPIRED` |
| deal opened → completed | `trades by state` |
| why a deal did not complete (last step, system job or person, peer or not) | `how trades ended` |
| demand still waiting now | `requests open now` |

## Client↔client book (ADR 0033)

| Metric | Label |
|---|---|
| matches offered, started, ended and why | `peer matches by status` |
| started deals: who had to send the USDT, how fast both said yes, how they ended | `peer deals started` |
| reachable for a match outside the app | `reachable outside the app` (Telegram, push) |

## Liquidity (trader side)

| Metric | Label |
|---|---|
| traders approved, and online now | `traders by status` (`online`) |
| sides able to take orders | `trader sides by status` (`ACTIVE`) |
| traders with reserve, total reserve USDT | `reserve held (USDT)` |
| desks live | `desks by status` |
| who the traders are (declared P2P background), signed in this week, days since approval | `traders: experience and activity` |
| why applications were held or rejected | `review flags` |

A trader with no Security Reserve can take no deal at all: limits are `dealX` × free reserve
(`packages/kernel/src/trader-risk.ts`), so **traders with reserve** is the liquidity number, not traders approved.

Liquidity is claimed only as the snapshot shows it at the moment it was taken.

## Switches that decide whether a client gets a price without a person

`pricing policy` (`auto_quote`, `rfq`), `market reference age` (fresh under `reference_max_age_seconds`),
`network policy` (`resource_mode`, `auto_send_enabled`), `trader programme`, `new business`.

## Trader acquisition (ADR 0031)

| Metric | Label |
|---|---|
| visitors to the traders pages (7d / 30d) | `trader page visitors` |
| what they did (view, segment, estimate, CTA, contact, sign-in) | `trader page events (30d)` |
| where they came from (campaign tags only) | `trader page sources (30d)` |
| became an account | `visitors who opened an account` |
| the robot's nudges, live or dry run, by channel | `robot touches (7d)` |

## Reconciliation

| Check | Labels |
|---|---|
| what the ledger says the exchange holds | `ledger balances by kind` |
| what the chain last showed, by wallet role (no address) | `custody wallets (observed)` |
| a mismatch, or money not yet anyone's | `open exception cases` (`UNALLOCATED_DEPOSIT`, `RECONCILIATION_MISMATCH`) |

They agree when each active wallet role's observed USDT equals the ledger's matching asset balance and every suspense
balance has an open case explaining it.

## Reliability

| Metric | Source |
|---|---|
| production ready | `prod-watch` issues (open = down; the issue's open and close times = the outage) |
| worker alive | `worker` → `beat_age_s` (seconds since its last heartbeat), `config` (chain, signer, GasFree, push) |
| two independent TRON sources | `chain providers` → `ok_age_s`, `consecutive_failures` per group |
| owner switches | `new business`, `pricing policy`, `peer matching`, `robot outreach`, `pot spins` |
| messages stuck or failed | `outbox stuck >10 min`, `outbox failed (7d)` |
| money questions waiting for a person | `open exception cases` |
