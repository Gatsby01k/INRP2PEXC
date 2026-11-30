# ADR 0039 — Bring a bhai: a share of our fee for the people you bring

Status: **Proposed** — owner's choice of 2026-11-30 ("Приведи бхая: рефералка из комиссии"), after Bhai Pot was withdrawn.
Migration `0061`, schema 61 (it also drops Bhai Pot's empty tables, TD-49). Nothing of a deal, its escrow, pricing or the
exchange's ledger changes: a reward is a share of a fee INRP2P has already earned, paid as a transfer of its own.

## 1. Context

INRP2P grows by people telling people: P2P USDT in India runs on WhatsApp groups and Telegram channels. What it lacked
was a reason to tell, and a way to know who told whom. It must cost nothing up front, pay only from what the exchange
earns, and be impossible to farm.

## 2. Decision

### 2.1 One link per person
Every person with an account has `inrp2p.com/b/{code}` — the first letters of their account's name and three random ones
(`ravi7kq`), made the first time they open Bring a bhai. The public page shows who invited you ("Ravi invited you"),
what INRP2P does in three lines, Bhai himself, and one button; a shared link previews as a card in WhatsApp and Telegram.
It is never indexed.

### 2.2 Joining
The button goes to `app.inrp2p.com/b/{code}`, which remembers the code and the moment in a first-party cookie
(`inrp2p_bhai`, 30 days, the first link wins) and opens the sign-in. Whatever way the person then opens an account — as
a client, as a trader, with email or Telegram — the workspace claims the link once, quietly. It counts only:

- for an account opened after the person arrived through the link (within 30 days),
- never for one's own link or one's own account,
- once per person and per account, while the programme runs.

### 2.3 What it earns
For the months the programme says (6) after joining, every deal the invited account completes — as the client, or as
the trader on the other side — earns its inviter `share_bps` (2,000 = 20%) of INRP2P's take on that deal: the platform's
fee, or on a deal through the exchange its USDT margin less the network. The worker adds it once a deal (`robot_sweep`).
A reward is always less than what the deal paid INRP2P, so the programme cannot be farmed and costs nothing up front.

### 2.4 Withdrawing
A person withdraws everything available, from the least the programme says (10 USDT), to their account's own TRC20
wallet — one withdrawal at a time. Stage 1: owner or finance send it from the hot wallet and record the TRON transaction
on the desk (`referral:pay`, step-up); the person sees it sent (TD-51 is the automatic payout).

### 2.5 Where it lives
- The account menu and the command menu: "Bring a bhai", while the programme runs.
- `/invite`: the link on Bhai's orange stage with WhatsApp, Telegram and Share; bhais, their deals, earned, available,
  Withdraw; the people it brought; how it works; withdrawals.
- Desk → Bhai → Bring a bhai: the switch and terms (`robot:configure`, owner), how far it spread, who brings the most,
  and withdrawals to send.

## 3. Consequences
- Off until the owner switches it on; terms 20% / 6 months / 10 USDT by default.
- Release: migrate production to 61 before merging, then the worker image (DEPLOYMENT §33).
- Withdrawals are sent by a person until the payout is automatic (TD-51).
