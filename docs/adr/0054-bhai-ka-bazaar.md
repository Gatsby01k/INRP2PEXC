# ADR 0054 — Bhai ka Bazaar: the minute of the deal, twice a day

Status: **Accepted** — the owner's "Да, начинай" of 2026-12-14, on the proposal "Bhai ka Bazaar". Migration `0070`,
schema 70. Amends ADR 0033 (§2.4 who confirms, §2.5 strikes) and ADR 0032 (how long a request waits), and closes the
first step of TD-52 (§2.6: an order's escrow straight from an exchange). Nothing of the ledger, the trader programme or a
desk's deals changes.

## 1. Context

What production showed (the figures stay with the owner; the repository is public):

- Buy requests far outnumber sell requests, and almost none found the other side in the book at the minute they were
  made — though most shared a week with one. The market is thin, and its two sides arrive on different days.
- Every meeting between two clients (ADR 0033) ended on the second yes: takers withdrew, or makers were silent for the
  hour — one of them a buyer reachable only by email, offered a seller at midnight.
- Most clients who asked for a price came on one day only. A request waited 24 hours by default, so most never
  overlapped with the other side.

A replay of the same requests with a week's life and two meeting times a day served most of the buyers, none of whom
were served in fact, typically within a day, every deal within the newcomer limit (₹25,000).

Matching sooner would not help: the other side is not there yet. What helps is to gather both sides at a known time,
with their yes already given, so the deal starts when they meet.

## 2. Decision

### 2.1 Two sessions a day
A **Bazaar** opens at 13:00 and at 22:00 IST every day (07:30 and 16:30 UTC) and lasts an hour (`BAZAAR_WINDOW_MINUTES`).
Both hours are inside India's waking day (ADR 0047): the evening session ends as the night begins. Kernel:
`bazaarOpenAt` (the session open now), `nextBazaar`, `bazaarFor` (open now, else the next), `lastClosedBazaar`.

Outside a session nothing changes: a trader's firm price, a meeting with two yeses, the wait — as before. A match that is
ready now is never held for a session.

### 2.2 A seat is a standing yes
- A request of the INRP2P exchange that waits for a price may take a **seat** (`bazaar.take_seat`). Who takes it is a
  decider of its client — someone who may accept a price for it (D-01). The seat records that person and the moment
  (`trade_request.bazaar_seat_by`, `bazaar_seat_at`); seats are served in that order.
- The seat is the client's yes, given in advance, to one deal in a Bazaar while the request lives: at that session's rate
  for its side, for at most the request's amount, never past the request's own bound (FI-118).
- **A seat always has a bound.** A request without one gets it when it takes the seat: the market's reference for its
  side at that moment, 1% to the worse (`BAZAAR_SEAT_SLIP_BPS`) — a buyer's ceiling, a seller's floor. That is the
  client's own act, audited as `request.bound_moved` (as `peer.meet` moves one), and the client is shown it: "never above
  ₹104.64". The bound taken is the one shown only where it is no worse for the client than the market's 1% at that
  moment — a page held open while the market moved, or a bound typed by hand, never seats anyone past it. If the market
  moves past a seat's bound, the seat waits for the market to come back; it is never dealt past it.
- A seated request waits a week from when it began waiting (`wait_hours = 168`) and carries to every session until it is
  dealt, withdrawn or its week ends. Leaving the seat (`bazaar.leave_seat`) keeps the request and its wait as they are.
- Seats exist only while Bazaar is on (`peer_policy.bazaar`, the owner's switch beside "Clients meet clients", which it
  needs) and only for a request that can be in the book (ADR 0033 §2.3: an active bank account and wallet of its own,
  no pause, fewer than three strikes).

### 2.3 Matching in a session
Every minute of a session (`bazaar_sweep`):
- Seated buyers are taken in seat order. Each meets the best seated seller it crosses, exactly as a meeting is chosen
  (ADR 0033 §2.3): the best rate for the buyer; at that rate the largest deal; then the one waiting longest. A buyer is
  dealt at most once a session.
- **The buyer is the taker and the seller the maker**: the seller's PERSONAL side serves one deal at a time, so a seller
  with several buyers deals them one after another inside the session — what a deal did not take keeps the seat
  (ADR 0033 §2.3 amended: the rest of a seated request is seated, in the same place in line).
- The meeting is made and started in one step on the two seats (`peer_match.bazaar_at` names the session):
  `taker_yes_by` is the buyer's seat, `maker_yes_by` the seller's. **No second yes is asked.** The taker's quote is
  accepted on its standing yes in the next step, as for every meeting (FI-117); the worker does it with the custody the
  web uses — addresses derived from the HD account's public key the database records (ADR 0017) — since a buyer on the
  warm path is given the order's delivery address at acceptance.
- Rates, the fee, the network's split and the size are a meeting's (FI-116): two clients at the market deal at its
  middle, INRP2P's fee half each side; the newcomer limits hold.

### 2.4 Telling people
- 60 minutes before a session, a client whose request on one side ended without a price in the last 14 days, and has
  nothing open, is told what the other side brought (`BAZAAR_INVITE`: "9 buyers want 1,150 USDT at 22:00") — only when
  someone is seated on the other side, at most once a day, never to someone who turned Bhai's messages off.
- 15 minutes before, every seated client is told to be there (`BAZAAR_SOON`).
- At the deal's start the seller is rung (ADR 0047): its deposit is the first step. The buyer is rung when it is its turn
  to pay, as today.
- When a session closes, every seat that was not dealt is told it is kept for the next one (`BAZAAR_CARRIED`).
- Email, Telegram and the devices carry these as any note (ADR 0042: one alert, one channel; a call rings the devices).
- A seat is taken on the page, never by a button in Telegram: nothing pressed there accepts (D-33). The notes' buttons
  ("Take a seat", "Open my seat") open the page where the seat is one tap.

### 2.5 Who does not come
A Bazaar deal is an ordinary P2P deal: its clocks, its unwinds and its disputes are unchanged. A seller whose meeting
could not start (its terms changed) or whose seat ends is not struck. Strikes for a missed step of a started deal stay
as ADR 0033 §2.5 has them; the second step of re-seating the other side automatically is a follow-up, not in this
decision.

### 2.6 USDT straight from an exchange (TD-52, first step)
Sellers in India keep their USDT at an exchange (Binance, Bybit), whose withdrawals come from the exchange's own hot
wallet. An order's delivery address is its deal's alone, so it already says whose USDT arrives there: an order's escrow
now counts from **any wallet** — the registered one, or an exchange's — and only two senders stay a case for the desk:
an address of INRP2P's own (never a delivery, IX095) and a wallet another person has on file (someone else's money
reaching an address that served a deal before, ADR 0038). What goes back of an escrow goes to the trader's registered
wallet only, as before (FI-98). A client's own deposit as a selling taker, and the shared reserve address (FI-83), are
unchanged.

### 2.7 Bhai's first reply
What a person types first is answered toward a deal, in Bhai's words and in Telegram alike (ADR 0041):
- A side and an amount said together ("sell 500 usdt", "1 lakh ka usdt chahiye @ 92") are a deal: Bhai says what it
  comes to at the market and gives it ready to send — the Exchange's form filled in (`direction`, `amount`, `in=inr`,
  `rate`). Sending it is the person's tap.
- A waiting request is never told "no price": it is told the next session and who is in on the other side, with "Take my
  seat"; seated, it is told when, and — reachable only by email — asked to connect Telegram, since the deal starts by
  itself.
- A seller asking how is told who waits for it in the next session; "how long" is answered with the two sessions.

## 3. Invariants
- FI-117 amended: a Bazaar meeting's quote is accepted on its taker's seat, by the user who took the seat, inside the
  meeting's hour, at the meeting's rate.
- New FI-123: a Bazaar meeting joins two seated requests in a session's hour; its taker's yes is the taker's seat and its
  start the maker's seat — the users who took them — and its rates keep inside both requests' bounds, which every seat
  has. IX152 (`inrp2p_guard_bazaar_match`).
- New FI-124: an order's escrow at its own address counts from any wallet but INRP2P's or another person's on file;
  what goes back goes to the registered wallet only.
- FI-116, FI-77, FI-96, FI-97, FI-98, FI-100 and FI-118 hold as they are.

## 4. Consequences
- Both sides of a thin market meet at a time they know, with their yes already given: the second yes, on which every
  meeting of real clients died, is gone for seated requests.
- A request lives a week when seated, so the two sides no longer miss each other by a day.
- The owner switches Bazaar on (Rates → Clients meet clients → Bazaar). Off, nothing here runs and no seat is offered.
- Not in this decision: a seat before bank and wallet are added, one USDT lock for a whole evening (prepayment stays
  refused, FI-63), automatic re-seating after a no-show, a Telegram Mini App. Each needs its own decision.
- Implementation: kernel `bazaar.ts`; `@inrp2p/quotes` `bazaar.ts` (seats, the session's matching, the notes'
  events), `peer.ts` (`startMeetingInTx` shared with `peer.start`, seated rest); notifications (kinds, calls); worker
  `bazaar_sweep` and the custody it derives with; `@inrp2p/settlement` `recordTraderDelivery` (§2.6); `@inrp2p/robot`
  (`dealAsked`, the Bazaar in the world, the brief and the answers); web: the seat on the waiting request, the form
  filled from Bhai's link, the switch on Rates; migration `0070`.
