# ADR 0038 — A deal carries its own path: GasFree accounts used again, INRP2P's sweep at its own cost

Status: **Proposed** — owner, 2026-11-30 ("at least 1.5–3 USDT a deal"). Amends ADR 0022 §2.1–§2.3 and §2.5 and FI-100;
builds on ADR 0028 (the client pays the network of INRP2P's own deal). Migration `0059`, schema 59. Nothing of the
escrow, the permits, the ledger's journals, the desks or their fees changes. Nothing changes at the release: the policy
stays `SWEPT` until a person switches it.

## 1. Context

Since ADR 0022 every deal priced in USDT carries **4.5 USDT** of network at GasFree's fees (1.5 a transfer, 1.5 an
activation, read from the controller): the activation of its account, its payout, and the sweep of INRP2P's fee. Two of
the three are not the deal's own doing.

- **The activation is paid again by every deal**, because a deal address is the GasFree account of a fresh key, used
  once and retired. GasFree charges an activation once per account, ever.
- **The sweep is carried by every deal and seldom happens.** After the payout the account holds INRP2P's fee and the
  1.5 USDT of the sweep's network. The worker sweeps an address from 20 USDT of earnings (`fee_sweep_min_usdt_minor`),
  and a used-once address never gains anything more, so only a deal whose fee is at least 18.5 USDT is ever swept
  automatically — 7,400 USDT at 0.25%. Below that the fee stays where it is, and so does the 1.5 USDT the participant
  paid for a transfer that is never made; the books carry that 1.5 USDT as margin (`network:{trade}:settle`), which
  nothing can realize: moving it costs exactly 1.5 USDT.
- On a small deal the network is the price: 4.5 USDT is 4.5% of 100 USDT and 0.9% of 500 USDT, beside a fee of 0.25%.

The owner's constraints stand (ADR 0022 §1): neither the owner nor the platform prepays anything, no participant needs
TRX, the invariants hold. Considered and not taken: rented energy on postpaid terms (cheaper per transfer, but INRP2P
becomes the debtor of an invoice at a price that moves by the hour, on a contract it does not have); a standing balance
each trader keeps with INRP2P (asks traders to park their USDT, and changes what the escrow is); charging the fee to the
Security Reserve (turns the reserve into a prepayment).

## 2. Decision

### 2.1 A deal account is used again
A GasFree deal account returns to a pool once its deal is over and it has rested (`network_fee_policy.
pool_cooldown_seconds`, a week by default, an hour to thirty days), when all of this holds — checked by the database
when it becomes `AVAILABLE` and again when it is assigned (**IX149**, `inrp2p_address_poolable`):

- it was issued with its GasFree controller on record (`deposit_address.gasfree_controller`; accounts issued before
  migration 59 have none and are retired as before);
- it is **activated** — a permit of it executed; an account whose deal ended before any transfer is retired;
- it holds **nothing but INRP2P's own earnings**: no trade's money still to be paid on, returned or refunded
  (`inrp2p_address_foreign = 0`), no earmark live;
- no transfer of it is under way, and no case is open on money that was sent to it.

One open assignment per address stands (FI-26): the account serves one deal at a time. While it waits it is **watched**
by the scanner, as a cooled-down address is: USDT that reaches it then belongs to no deal and becomes a case
(`FUNDS_AFTER_TRADE_CLOSED`), and the account is given to nobody until that case is closed. A trader's delivery counts
only from the trader's registered wallet, as before.

A plain HD address and a provider's pool address are as they were.

### 2.2 What a deal carries: its own path, exactly (FI-100 amended)
Under `network_fee_policy.usdt_path = 'POOLED'` a quote freezes one of two paths (`quote_network_fee.usdt_path`):

| path | the deal carries | at today's fees |
|---|---|---|
| `WARM` — an account an earlier deal activated | its payout | **1.5 USDT** |
| `FRESH` — an account nobody used yet | its activation and its payout | **3.0 USDT** |
| `SWEPT` — the policy before this ADR | activation, payout, sweep | 4.5 USDT |

A price is made `WARM` only while a warm account is free beyond those the prices now standing already count on
(`warmAccountsFree`: sent prices until they run out, drafts for ten minutes). **A warm-priced deal takes its account in its
acceptance** — the client's deposit address of a sale, the trader's delivery address of a buy — so the deal it was priced
for cannot lose it. Two acceptances racing for the last one: the later is refused (`DEPOSIT_ADDRESS_UNAVAILABLE`) and asks
for its price again. The database holds the match (**IX150**): a trade priced `WARM` is opened only on an activated account
of the controller its fees were read from; one priced with an activation only on an account that still needs it. So no
deal pays for an activation nobody makes, and none lacks one it needs.

Who carries it is unchanged: a desk's deal in the desk's USDT side beside the fee, INRP2P's own deal by its client as its
own line (ADR 0028), a meeting of two clients split as before (ADR 0033). A meeting is priced when its taker says yes and
starts up to an hour later: it keeps the path it was priced on (`peer_match.usdt_path`) and, priced `WARM`, counts on an
account until its maker starts it — so an account coming back or being taken meanwhile changes nothing of it. A refund or a return still goes back less its
own network — 1.5 USDT from a warm account, where it was 3.

### 2.3 INRP2P sweeps its own fees, at its own cost
A deal no longer carries a sweep. INRP2P's fee stays at the account, with the fees of every deal that passes through it,
and the address is swept when what they add up to reaches the policy's minimum — one transfer for all of them. The
sweep's network is **INRP2P's own**: taken out of the fees being swept, at GasFree's fee as read now (`gasFreeSweepCap` —
no deal's terms price it), earmarked from the swept trades' own margins, the one that earned most first, each within what
it may give up (IX130). Fees that would not outlast their own transfer are not swept yet. This holds for every sweep out
of a GasFree account, whatever path its deals were priced on: for a `SWEPT` deal it takes the same 1.5 USDT the deal left
for it.

A sweep and a new deal may reach a waiting account in the same moment. Nothing is at risk: the sweep moves only what is
earmarked from finished trades' margins, and the new deal's payout waits for the sweep's permit to be decided (one permit
per owner, FI-102).

### 2.4 Books
The journals are those of ADR 0022 §2.5. A deal's allowance is now exactly what its transfers cost at the fees it was
priced on, so `network:{trade}:settle` recovers it in full and leaves no unused remainder booked as margin. A sweep's
network is `EXPENSE:NETWORK_FEES` when its permit confirms, with no allowance against it: INRP2P's own cost of collecting
its revenue, visible as such.

### 2.5 The switch
Migration 0059 leaves `SWEPT`: production prices and issues exactly as at 58. A person switches on the Network page
(*Use accounts again*, `settings:network_fees`, reason and code); switching back is never refused. Deals already priced
keep their terms. Accounts issued from migration 59 on can be used again whichever policy they were issued under;
switching back keeps the waiting ones for the next switch.

## 3. Consequences

- **A deal's network falls from 4.5 to 3.0 USDT at once and to 1.5 USDT as accounts come back** — the first week every
  deal opens an account (3.0), after it a deal takes one that rested (1.5), and only growth beyond the pool opens new ones.
  For a 300 USDT deal at 0.25% the desk's whole cost goes from 5.25 USDT (1.75%) to 2.25 USDT (0.75%).
- **INRP2P's fee is collected for deals of every size**, and pays for its own collection: 1.5 USDT a sweep, out of at
  least the policy's minimum — 7.5% of a 20 USDT sweep, 1.5% of a 100 USDT one. The owner sets the minimum.
- **Revenue is what can be realized**: no deal leaves 1.5 USDT of unswept network booked as margin.
- **An address is used by more than one deal, one after another.** USDT sent late to an address whose deal is over is a
  case while the address rests or waits (as today), but once another deal uses it, a late transfer from the earlier
  client would be read as the new deal's deposit — the amount and, for a client with registered wallets, the sender then
  raise a case (`USDT_WRONG_AMOUNT`, `USDT_OVERPAYMENT`, `USDT_UNEXPECTED_SENDER`), and the money stays in the escrow
  either way. The rest is what keeps this rare; it is the owner's to shorten (TD-50).
- Custody trust is as in ADR 0022 §3; what waits at accounts between sweeps is INRP2P's own fees, never a participant's.
- Error codes IX149, IX150. Implementation: `@inrp2p/network` (`usdtNetworkTerms`, `usdtPathNow`, `warmAccountsFree`,
  `allowanceOf`, `gasFreeSweepCap`, policy `usdtPath` / `poolCooldownHours`), `@inrp2p/treasury` (`takeWarmAccount`,
  `releaseCooledDownAddresses`), `@inrp2p/settlement` (`earmarkSendNetwork`, `planFeeSweepInTx`), `@inrp2p/quotes`
  (acceptance), `@inrp2p/scanner` (`watchedAddresses`), the desk's Network page. Tests: `warm-accounts.int.test.ts`;
  `gasfree.int.test.ts` holds the `SWEPT` policy as it was.
