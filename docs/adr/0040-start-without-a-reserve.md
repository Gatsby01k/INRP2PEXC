# ADR 0040 — A trader starts without a Security Reserve: a level's own limit, the reserve on top

Status: **Proposed** — the owner's brief of 2026-12-01 ("Trader & Exchange Activation": find why traders do not reach a
first deal and nobody opens an exchange; rethink the Security Reserve without creating uncovered risk; implement the
strongest safe variant on a branch; changes of financial terms, risk policy and production only with the owner's yes).
Migration `0062`, schema 62. Builds on ADR 0019 (P2P escrow), ADR 0024 (review by rule, limits from the reserve), ADR 0027
(every deal is P2P) and ADR 0033 (a client meets a client with no reserve).

**Nothing changes until a person changes it.** The migration alters no row. The risk policy in force keeps its levels, the
programme its reserve, every trader its requirement. The start described here exists only once the owner sets it on
Traders → Programme.

## 1. Context — what the study found

From the code on `main` and a read-only look at production (aggregates only, `scripts/ops/business-snapshot.ts`). The
figures themselves are in the study's report, which is kept off this repository (OD-006); what they say is here.

1. **Applications stop at the Security Reserve.** It is the step every application reaches and none has passed by
   itself: an applicant waits on `RESERVE_SHORT` and `WALLET_NOT_PROVEN`, and a trader approved by hand with a
   requirement it has not funded cannot go online.
2. **The reserve is asked first, of someone who has seen nothing work yet.** Review by rule (ADR 0024) approves "the moment
   the reserve lands": after typing a bank account and a wallet, the next thing a stranger must do is send the programme's
   reserve to an exchange they met a minute ago. On the boards they come from, a merchant's deposit is a frozen balance
   in their own account at an exchange they already use — and smaller; a deposit asked up front by a site they do not
   know is what the scams they are warned about look like.
3. **The reserve does not cover what its size suggests.** Since ADR 0027 every deal is P2P: the seller's USDT waits in the
   deal's own escrow before a rupee moves, and whoever's money is at risk acts second (ADR 0019 §2.4). A trader that
   never funds, never pays or goes silent ends in a cancelled deal or an unwound escrow — the principal goes back. What a
   failed deal costs is time and its network transfers, not its size.
4. **The exchange already deals without a reserve.** Since ADR 0033 any client with an active bank account and wallet is
   the other side of a deal with no reserve and no review at all: ₹25,000 a deal under three completed deals, ₹1,00,000
   under ten, ₹5,00,000 after. A trader of the programme — whose bank holder was matched to its name and whose details are
   on no other file — is asked for a reserve before a deal of any size. The stricter rule is applied to the better-known
   party.
5. **What clients ask for is small.** Most requests are for a few hundred USDT, and most are buys: what is missing is
   someone selling a few hundred USDT at a time. The reserve asks that person for more than the deals they would do.

So the barrier is not the amount alone but the order of things: collateral first, proof never. And the collateral is
sized for a risk the escrow already carries.

## 2. Decision

### 2.1 A level has a limit of its own
A level of the risk policy (`trader_program.risk_policy`, ADR 0024 §2.2) may carry two more numbers, in whole USDT:
`baseDeal` — one deal it allows before any reserve — and `baseOpen` — all open deals together. The reserve multiplies on
top, as before:

```
one deal up to   = baseDeal + free reserve × dealX
open deals up to = baseOpen + free reserve × openX
```

Absent or zero is ADR 0024 exactly as it was, and that is how the policy in force stays. `baseOpen ≥ baseDeal`; a higher
level never allows less than the one below. The kernel (`trader-risk.ts`: `limitsOf`, `baseOf`, `requireRiskPolicy`) and
the database (`inrp2p_valid_risk_tier`, `inrp2p_valid_trader_risk_policy`) hold the same rule, and a test keeps them
agreeing case for case.

**The record earns it, and a failed deal takes it away.** While a deal the trader failed in the last `cleanDays` holds it
back (a dispute INRP2P decided against it, or a client's escrow unwound because it did not pay — ADR 0024), the level's
own limit is zero: only what its reserve backs is allowed. One failure costs a trader with no reserve its access for the
policy's clean period; a reserve lets it deal meanwhile.

**The reserve backs only what is beyond the level's own limit** (`backingFor`): the largest open deal less `baseDeal`,
divided by `dealX`; everything open less `baseOpen`, divided by `openX`. A trader inside its level's own limit has nothing
locked; one that deposited to deal larger cannot withdraw what its larger deals stand on (TR-14 unchanged).

### 2.2 The programme may ask for no reserve to start
`trader_program.default_required_reserve_minor` and a trader's own `required_reserve_minor` may be **zero** — "none to
start" — but only while the policy's first level has a limit of its own. One without the other is a programme whose new
traders could never deal, so the pair is refused whichever half a change would leave alone:

- `trader_program.configure` refuses it (`INVALID_ARGUMENT`), and the table refuses it for any writer
  (`trader_program_start_without_reserve`);
- `trader.approve` and `trader.set_required_reserve` refuse a zero outside such a programme, and **IX138** says the same
  for whoever approves: a trader is approved without a reserve only while the programme lets a trader start without one.

A zero is still a decision someone made: the reserve is never invented, and "not set" (null) still stops an approval.

### 2.3 Review by rule, with nothing to send
Under such a programme `RESERVE_SHORT` never arises, and the wallet's proof is not waited for: the proof was the reserve
sent from it, and there is none. The wallet is held to what a *changed* wallet already is after its hold (ADR 0024 §2.3) —
on no other client's file, never rejected — and is proven by the first USDT it sends: the escrow of its first sale, which
is counted only from the registered wallet anyway. A clean applicant is approved on the worker's next pass after it
applies; whatever a rule cannot settle still waits for a person with its reason. Lowering the programme's reserve reviews
every application already waiting, as switching the rules on does.

### 2.4 What the trader sees
- **Before applying** (`/traders`, the app's Traders screen, the application): where the programme asks for none, "No
  deposit to start", three steps — apply, prices, online — and the fourth stop is how the limit grows; the application's
  last step shows the size of a first deal instead of an amount to send.
- **Under review**: `review.waitingOn = 'RULES'` — nothing to send, nobody to wait for — said as "Checking your details".
- **Working**: the reserve tile is the limit ("One deal up to …", the next level, *Raise it*); the reserve screen opens
  with "No reserve needed" and carries the ladder (`LevelsCard`): each level's own limit, its multiple, what it asks for.
- **The public page** says "no deposit" only while the programme itself asks for none (`programmeStartsOpen`, read once a
  minute; a read that fails says a reserve is asked for). No figure is written on it.
- **The desk** sets it on Traders → Programme: the reserve field accepts 0, and the levels table has two more columns.

### 2.5 Bhai (ADR 0034)
- `RESERVE_SHORT` is a stage of an **approved** trader: a requirement not covered means no order reaches it whatever its
  prices, so that is its step (`fund_reserve`) — before, such a trader was told to set prices or go online and nothing it
  did could bring an order.
- `go_online`: an approved, priced, offline trader is told so only when clients really asked for its side that week.
- `set_prices` and `apply_trader` say "no deposit" and the size of a first deal where that is the programme's; the world
  the robot reads carries the programme's start (`RobotWorld.start`).

## 3. What it does not cover, said plainly

- **A trader that wastes a deal.** The client's time, and the network of an escrow that goes back. Bounded by the first
  failure: it takes the level's own limit away for the clean period.
- **Seeing the other side's account.** The paying side sees the payee's account for that deal (ADR 0019 §2.9), so an
  approved trader with no reserve can see one client's account before it fails once. A client meeting a client already
  can (ADR 0033); a bank account is on one trader's file only, so each attempt needs another account.
- **Rupees of bad origin.** Not covered by a reserve of any size today (TD-21: a reserve is only held against rupees);
  the sender check of ADR 0018/0030 is the control, and it is unchanged.
- **A wrong decision in a dispute.** The escrow is what a decision moves; a reserve never entered it.

## 4. What is recommended to the owner, and is the owner's alone

Not applied anywhere. Suggested first setting, mirroring what ADR 0033 already allows a client: the programme's reserve
`0`; New 300 USDT a deal / 600 open; Proven (10 deals, 7 days) 1,000 / 3,000; Trusted (50 deals, 30 days) 5,000 /
15,000; multiples unchanged. At the market's rate 300 USDT is close to the ₹25,000 a new client may already meet another
client for, and covers most of what clients ask for.

## 5. Consequences

- Release: migrate production to 62 **before** merging (the web at 62 refuses 61), then a worker image of the same commit
  (DEPLOYMENT §34). The migration only replaces three functions and three checks.
- Until the owner sets the programme, every screen, message and limit is what it was.
- The four traders approved by hand keep their own requirement; lowering the programme's default never edits a trader's
  terms (`trader.set_required_reserve` does, one trader at a time).
- Not in this change: a reserve built out of a trader's own deals (a share withheld until a target), a sender other than
  the registered wallet for an escrow, a desk's deal filled by another trader (ADR 0020 stage 2), and opening a desk
  before approval — each is in the study's report with what it would take.
