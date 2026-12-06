# ADR 0049 — SuperCricket at the ground: scam balls, a white match ball, the sides' kits, and Bhai's jokes

Status: **Proposed** — the owner played the live game of ADR 0048 on 2026-12-06: "сыграл в целом ок но немного скучно не
хватает прям азарта и в целом атмосферы от крикета … реальные значки формы на нем команд … два разные мяча еффекты реакции
юмор черный от bhai … в стиле p2p и cricket"; after playing the prototype, "Ок, открывай PR". **No migration** (schema
stays 67). The rules change in `@inrp2p/robot/super-over` from `SCAMS_FROM` (India's day 2026-12-08); every day before it
keeps its balls and its counting. Nothing is staked, won, paid or drawn by lot: the Orange Cap stays the only prize.

## 1. Context

ADR 0048 made the game a daily contest — the same balls for everybody, a table, the Orange Cap, a friend's link. It
played cleanly but flat: every ball asked the same question, when to swing, so after a few overs nothing new happened.
Nothing on the screen said cricket beyond Bhai's kit and the ball, and nothing in the game was about what the exchange is
for. The owner asked for thrill, a ground's atmosphere, real sides' colours on Bhai, two different balls, effects,
reactions and Bhai's black humour — P2P and cricket together.

## 2. Decision

### 2.1 Scam balls
From `SCAMS_FROM` some balls are scams — **FAKE UTR, CHARGEBACK, FROZEN, PAY FIRST, OTP PLS, EDITED SS, 3RD PARTY, WRONG
NET**, the ways people lose money in P2P trades (`SCAMS`). A scam looks like any other ball until late in the air; then
it turns red and its tag reads what it is. The batter's answer is the exchange's own rule: never touch it.

- Left alone, it is **blocked**: worth `BLOCK_RUNS` (4) times the multiplier of the moment, and it counts as a boundary
  in the run of boundaries that raises the multiplier (result `'B'`, `blocked`).
- Any swing at it — early, late or on it — is a wicket (`scammed`).
- None in the first over. Exactly one in the second, at its second to fifth ball and shown from the hand, so the first
  is met early, alone and with Bhai's warning. From the third over each ball is a scam with a chance of 10% plus 2.5% an
  over, at most 30%, and never two in a row before the sixth over (`isScam`).
- Each over a scam shows itself later in the air — all its flight in the second over, then 72%, 58%, 48% and 40% of it —
  but never later than `SCAM_NOTICE_MS` (340 ms) before the bat, about what a hand needs to hold back a swing.
- A ball's first four numbers (its kind, its pace, its wait) are drawn exactly as before, and a scam takes only the
  numbers after them. A day before `SCAMS_FROM` therefore bowls the very balls it bowled — a pinned test holds 36,000 of
  them — and its innings, counted again, come out the same.

### 2.2 The day scams start
`SCAMS_FROM` is an India calendar day after the release that brings scams; it is now **2026-12-08**. An innings is
counted by the day of its balls (`replay(taps, day)`; `play.ts` passes the innings' day), and the page bowls by the same
question (`scamsOn`), so a friend's link to an older day's innings bowls that day's balls without scams on both sides.
`replay(taps)` with no day counts none. A page opened before the release knows nothing of scams; the day after the
release keeps such a page from posting on a day the server counts with them. If the release lands on that day or later,
the day moves to the one after it.

### 2.3 Two balls
The match ball is **white** (`MATCH_BALL`, `sprites/ball.webp`), as under floodlights; a scam turns **red** with a hazard
band. "A red ball is a scam" — the intro's one line — is then what the batter sees. The brand's orange ball stays where
it is: the rate card and the landing page (`BRAND_BALL`).

### 2.4 The sides
Before the first ball the batter picks a side: **India** and ten cities — Mumbai, Chennai, Bengaluru, Kolkata, Delhi,
Hyderabad, Punjab, Rajasthan, Gujarat, Lucknow (`_play/kits.ts`). Bhai wears its colours — shirt, collar, sleeves and
helmet (Bengaluru's helmet black and Delhi's red, so no two sides read alike) — and the crowd holds them up. The choice
stays on the device.

The crests are ours: a shape of the city on a shield, drawn in code. No league's, board's or franchise's name, badge or
mark is used. Bhai's frames are drawn from his own figure, as D-40 has it (`node scripts/robot-batting.ts`): ten poses a
side — the old eight, and **leave** and **shock** for a scam blocked and a scam touched — 110 frames of about 48 KB.
Only the chosen side's frames are fetched, and only when a game opens.

### 2.5 The ground
One canvas, a ground at dusk: floodlights, stands, an LED screen over them, boards round the boundary ("NEVER PAY FIRST ·
ESCROW ON EVERY DEAL"), the crowd in the side's colours. A six sends fireworks and stands the crowd up strip by strip; a
perfect six slows the scene for a breath. A blocked scam is stamped **BLOCKED**; a scam touched is stamped with its name
and the screen frosts, as an account does. Bhai answers each moment in a bubble beside him. Nothing moves while there is
nothing to show: the crowd sits still between balls, and the frames stop between innings.

### 2.6 Bhai's lines
One line a moment (`_play/lines.ts`), dark P2P humour: the fake UTR, the bank's "technical issue", "pay first, bro".
The joke is always on the scammer, the bank or the batter's own timing — never on a person for who they are.

### 2.7 Sound
Made in the page, as before, and on until the person switches it off: a dhol for a boundary, a horn for a six, a siren
as a scam shows itself, a thud for a block, a freeze for a scam touched.

## 3. What does not change

No migration. The table, the Orange Cap, the friend's link, the game's page, the game beside a deal and the desk's
switch work as ADR 0048 has them. Requests, prices, deals, escrow, the ledger and fees are untouched. Nothing is staked,
won, paid or drawn by lot. The page's content policy and the proxy are untouched; the frames and the ball are the app's
own files.

## 4. Consequences

- Scores from `SCAMS_FROM` on are not like the days before it: a blocked scam is a boundary, a touched one a wicket.
  Each day has its own table, so nothing is mixed.
- A page opened before the release and left open into `SCAMS_FROM` bowls without scams while the server counts with
  them; such an innings stands lower than it was played. The day after the release makes it rare, and it is accepted.
- The game's screens look different: their visual baselines are recorded again.
- Left to the owner: which sides are offered, and whether scams start on 8 December or later.
