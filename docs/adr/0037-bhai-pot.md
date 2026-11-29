# ADR 0037 — Bhai Pot: Bhai's visor is a slot machine

Status: **Proposed** — owner's brief of 2026-11-29 ("casino excitement, so everyone is pulled in"), demo approved, then
"build stage 1". Migration `0058`, schema 58. Nothing of the escrow, the ledger, settlement, pricing or a deal changes: a
spin is earned by what already happened and pays from what INRP2P chose to put aside. Off until the owner switches it on.

## 1. Context

The exchange's character (ADR 0034) talks; nothing makes anyone come back to him. Indian users already know the pull of a
daily reward and a big shared number that grows (lottery, fantasy cricket, the daily spin in every wallet app). What the
exchange has that they do not: a real flow of fees from real deals, and a robot whose face is already an LED screen.

What a spin must never be: something bought, something that can lose money, a reason to trade more than one needs, or a
number nobody can check.

## 2. Decision

### 2.1 Spins are earned, never sold
- **One per completed deal**, to the deal's client (the request's owner), for deals completed while spins are on
  (`completed_at` ≥ the start of the current ON run). A deal is spun once: `UNIQUE (source, source_key)`.
- **One a day** per person (IST calendar day), whether or not they traded.
- There is no way to buy a spin, to stake anything, or to lose: every spin pays something.

### 2.2 The draw is the server's
`playSpin` draws one number in `[0, 1 000 000)` from `crypto.randomInt` and maps it to an outcome; the reels shown are
then drawn to match. The client animates the result it is given. The odds are fixed in code and printed on the machine:

| Reels | Pays | Odds |
|---|---|---|
| Bhai Bhai Bhai | the whole **Bhai Pot** | 1 in 2,000 |
| 6 6 6 | the owner's prize in USDT (else 100 coins) | 1 in 100 |
| ₹ ₹ ₹ | the owner's prize in USDT (else 100 coins) | 3 in 100 |
| any other three alike | 100 coins | 4 in 100 |
| two alike | 50 coins | 30 in 100 |
| anything else | 10 coins | the rest |

Coins are a count on the person's account (stage 1: the number Bhai shows; no store yet). An empty pot, or a prize the
owner left at 0, pays as any three alike.

### 2.3 The pot fills from INRP2P's own take
`spin_pot_entry` (append-only) is the pot: `SEED` (a person at INRP2P puts money in — `robot:pay`, step-up, a reason),
`FEE_SHARE` (the worker's `robot_sweep` adds `pot_share_bps` of each deal's INRP2P take — `platform_fee_base_minor`, or
margin less network on older deals — once a deal, `trade_id UNIQUE`) and `JACKPOT` (the negative entry of a win). A win
takes the pot under an advisory lock so two jackpots cannot share it. The share is set by the owner, 0 by default.

### 2.4 Money won is paid by the desk and recorded
A prize in USDT is a `spin` row with `payout = DUE`. Stage 1 pays by hand: the desk's Bhai page lists prizes owed with the
client's TRC20 wallet; owner or finance (`robot:pay`, step-up) sends it and records the TRON transaction (64 hex) — `DUE →
PAID`, once. The client sees "INRP2P sends it to your wallet", or is asked to add one.

### 2.5 Where it lives
The machine is Bhai himself: the reels run on his own visor — the 26 × 16 LED matrix his eyes and words are drawn on
(`display.ts`, read by the live figure's shader and by the still's overlay) — and his antenna is the lever (drag him
down by it, or tap it, or press Spin). While a spin waits the reels idle one at a time (never three alike on their own);
pulled, they run, stop one after another on the server's result, blink and say what it paid in his LED letters
(SIX!, ₹₹₹, POT!, +50), then give his face back, smiling.

- **The end of a deal**: on a wide screen the stage's own robot, a size up; narrower, a figure of him over the button.
- **Bhai's sheet** (`/robot` and the masthead): the Bhai Pot section — the pot, coins, the daily spin.
- **The island**: the pot's figure beside the live deal, a black glass tag; hidden while a deal runs.
- **The masthead robot**: his antenna lights when a spin waits; on the Exchange he says so.
- **Telegram / inbox, 10:00–12:00 IST**: "Your daily spin is ready", only to people whose consent is `ALL`, once a day,
  through the robot's own contact rules (quiet hours, caps, snoozes, the `spin_ready` playbook switch, dry run).

### 2.6 Switches
`spin_policy` (append-only; `robot:configure`, OWNER with step-up and a reason): spins `OFF`/`ON`, the pot's share
(0–5,000 bps), the two prizes (0–10,000 USDT). `robot:pay` — OWNER, FINANCE with step-up — puts money into the pot and
records a prize paid. Desk → Bhai → Bhai Pot.

## 3. Consequences
- Nothing moves until the owner switches spins on. With it on and the share and prizes left at 0, a spin pays coins only.
- What INRP2P can owe is bounded by the owner's numbers: per spin at most the larger prize or the pot; the pot only what
  was put in. The odds give an expected payout per spin of `prize₆₆₆ × 1% + prize₹₹₹ × 3% + pot × 0.05%`.
- Prizes are paid by a person until an automatic payout exists (TD-49).
- Stage 2 (not built): a coins store, the Orange Cap leaderboard of the week, the pot's win as a shareable card.
