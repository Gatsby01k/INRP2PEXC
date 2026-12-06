# ADR 0048 — SuperCricket: the day's balls, the Orange Cap, a friend's link, and a game beside a deal

Status: **Proposed** — owner's go of 2026-12-06 ("Кепка и мячи дня"), then "игру можно играть когда создал запрос на
поиск или уже в сделке … название SuperCricket … в стиле нашего дизайна и крикета … и bhai". Migration **0067** (schema
67). The worker gains one outbox handler (`play.cap_taken`). One switch on the desk (the SuperCricket table), **on** from
the migration. Nothing of a deal, its escrow, the ledger, a price or a fee changes; nothing is staked, won, paid or drawn
by lot.

## 1. Context

D-41 gave a client whose request waits a game with Bhai: Super Over, an innings of cricket in his match-day kit, offered
only while the stage asks nothing of the client, and stopped the moment the wait turns into something. Its best score
stayed on the device; there was no table and nobody to play against.

A game that is played once and forgotten does not bring anybody back. What brings people back to cricket is a target
somebody else set: the day's top score, a friend's runs. And the longest waits are not only before a price — they are
inside a deal, while the other side pays or the chain confirms.

## 2. Decision

### 2.1 The name
The game is **SuperCricket with Bhai**, everywhere a person reads it: the way in, the game's title, its page, a friend's
link, the desk. The code keeps its working names (`super-over.ts`, `SuperOver.tsx`, the migration's file), and the day's
seed keeps the string it is made from — renaming that would change every day's balls.

### 2.2 A day's balls
Everybody who bats on one of India's calendar days is bowled the same balls (`@inrp2p/robot/super-over`: `dayOf`,
`daySeed`). The balls change at midnight IST. The rules moved from the web app into `packages/robot` so the server plays
an innings with exactly the code the browser does.

### 2.3 An innings is counted by the server
The browser sends the swings, never the runs: each ball's tap in whole milliseconds from the ball reaching the bat, or
null for a ball let through (`isTap`, at most `MAX_BALLS`). The server plays the innings again (`replay`) and stores what
it counted. It refuses swings no ball could have had and balls after the last wicket. An innings whose swings land
closer together than a hand can (`tooTrue`: eighteen met balls within a 9 ms spread) is kept and never stands on a
table; the desk counts them. One innings posted twice is one (the browser's `ref`). An innings stands on a day's table
only when it was played on that day.

### 2.4 The table and the Orange Cap
A signed-in person's best innings of the day stands on the day's table under a name they choose (two to sixteen letters
and digits, with a space, a dot, a hyphen or an underscore inside; the house's own names are refused). Whoever is on top
wears the **Orange Cap** (`play_day`) until somebody makes more; of two equal scores the earlier stands higher.

When the cap leaves somebody on its own day, they are told once — "Ravi took your Orange Cap … Take it back" — through
the outbox (`play.cap_taken`): on Telegram where they linked it, on their devices where they did not (ADR 0042 §2.7).
Only while India is awake, at most three times a day, and never as a call: a call is for a deal (ADR 0047).

An innings played without an account is posted too, with the hash of a secret the browser keeps; after signing in, the
person puts their name to it once (`claimInnings`). Somebody not signed in is told where the innings would stand and that
signing in puts their name on it.

### 2.5 A friend's link
Every posted innings has a code: eight letters with no 0/o or 1/l/i. **Challenge** on the card after an innings sends
"I made 81 on today's balls in SuperCricket with Bhai. Beat it." — with the day's USDT-to-INR rate when the market
reference is fresh — and `app.inrp2p.com/supercricket/c/<code>`, by the phone's share sheet or the clipboard. Challenge
takes Done's place once an innings is posted; the bar's close is always there.

The link opens the game on that innings' balls, its target on the scoreboard ("One more than Ravi"), and the card after
the friend's innings says how it went against it. An innings on another day's balls is still played and compared, but
stands only on its own day's table. A link to an innings that is not there, that was too true, or whose batter the desk
took off the tables, opens today's game.

### 2.6 The game's page
`/supercricket` on the app's host, open without a session: Bhai at the crease in his kit on the orange field, the Orange
Cap's holder and runs on an LED scoreboard, today's table (top ten; tap a batter to bat their balls), how it plays, and
yesterday's cap. The public domain sends a person who types it to the app's host, as it does the workspace's sections.
`supercricket` is reserved as a desk handle. Its pages ask not to be indexed; the app host's `robots.txt` allows
`/supercricket` so a messenger may read a link's card, and the card itself is served from the public domain.

### 2.7 While a request waits
As D-41, playing the day's balls, posting each innings, and with the table's answer on the card after it.

### 2.8 Beside a deal
The trade page offers the game, under the deal's stage, only while the deal waits on somebody else — the other side's
move, the chain's confirmations of the seller's USDT, or the escrow's release (`trades/[tradeRef]/dealPlay.ts`,
`spareTime`). The bar shows the deal ("Buyer's move · 2 of 4", "Confirming on TRON"), and Bhai says "The moment the deal
needs you, the game stops."

It stops for the viewer's move in the deal's own words — a seller's "The buyer says they paid ₹… → Check it now", a
buyer's "Your 1,000 USDT is locked. Pay the seller now." — for the deal done, ended, disputed, going back or held. Each
once, by what it is; what was there when the game was opened is not announced again. If what came goes before it is
answered, the board says "Nothing to do yet. The deal goes on." The page already looks again every few seconds while a
deal moves; the game adds no request of its own.

### 2.9 The desk
Bhai's desk gains **SuperCricket table**: the switch (owner, `robot:configure`, Face ID and a reason) — off, nothing is
posted, and the table and the cap disappear from the game and its page, which stays a game; the day's figures (innings,
batters on the table, too regular to be a person, taken off); today's top, where anybody can be **taken off the table**
with a reason (`robot:answer`) and put back. Each is audited (`play_policy.set`, `play_batter.struck`,
`play_batter.restored`).

## 3. Data — migration 0067

`play_policy` (append-only; ON from the migration), `play_batter` (the name, whether taken off, how often told today),
`play_innings` (the swings and what the server counted; a code, the day, the day it was played on, whose or a claim's
hash, too true, the innings it answers; nothing changes once posted but whose it is), `play_best` (each person's best of
a day), `play_day` (who wears the day's cap, and since when). Nothing references a deal, a client's money or the ledger.

## 4. What does not change

Requests, prices, meetings, deals, escrow, the ledger, fees and payouts. No prize, pool or stake: the cap is a cap. The
page's content policy, the proxy's gates beyond the game's own two paths, and the landing page are untouched.

## 5. Consequences

- A table can be gamed by a script; the server's replay and the too-true rule keep the obvious ones off it, and the desk
  can take anybody off by hand. A prize would need more than this, which is one reason there is none.
- Innings are kept; at a few hundred bytes each, a busy day is small. Nothing purges them yet.
- Left to the owner: whether the game is offered every day or on match days only, whether its sound starts on, and any
  reward beyond the cap.
