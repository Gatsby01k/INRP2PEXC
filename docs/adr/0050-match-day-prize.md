# ADR 0050 — SuperCricket on India's match days: the sides, the home page, and a prize the owner pays

Status: **Proposed** — the owner, 2026-12-06, after ADR 0049 went live: "давай добавим например приз 500 юсдт … 13 числа
или когда ближайший матч чтобы заходили в игру за команды которые будут участовать … еще добавить игру на лендинг в hero
сбоку … в день матчей что-то меняеться тема например в hero под матч"; a paid entry was asked about and not taken
(entry is free); after playing the prototype, "Ок, делай PR"; asked to confirm the game page's five rules and its
promise that a prize asked for goes within three days, "Confirm as written". Migration **0068** (schema 68). The
worker gains one outbox handler (`play.prize_won`, `play.prize_paid`). No new switch: which days have a prize, and what
each place is paid, is in the code. Nothing is staked and nothing is drawn by lot. The prize leaves a wallet of the
owner's own, outside INRP2P: no wallet, escrow, ledger entry or fee of the exchange is touched.

## 1. Context

ADR 0048 made SuperCricket a daily contest — the same balls for everybody, a table, the Orange Cap — and kept the cap as
its only prize ("a prize would need more than this", §5). ADR 0049 gave it a ground and scam balls. The game lived on
the app's host only: somebody landing on inrp2p.com never saw it. The owner wants India's matches to pull people in: a
prize on India's next match day, the game on the home page, and the home page dressed for the match on the day.

India's next match is the 1st ODI against Sri Lanka in Delhi on **2026-12-13**.

## 2. Decision

### 2.1 India's match days in the game
A match day is an India calendar day of India's fixtures (`content/match-days.ts`) against a side the game has a kit
for: Sri Lanka, Zimbabwe and Australia join India and the ten cities, under crests of our own drawing (`_play/kits.ts`,
`Crest.tsx`), never a board's mark. On a match day the game's first sheet puts India and the rival face to face; the
ground's screen reads **IND v SL**, its boards carry the match and the day's prize, and the stands wear both sides'
colours. The side picked is kept on the device for that day.

### 2.2 The side an innings is batted for
An innings is posted with its side (`play_innings.side`, a kit's name; anything else is kept as none). The side changes
nothing of the innings' runs or its place. A day's runs by side — every innings that stands on its day, signed in or not —
are its **fans' total**: under the card after an innings ("+58 for India · India fans 12,345 runs today") and as a bar
on the game's page on a match day.

### 2.3 The game on the home page
> 2026-12-22 (DECISIONS D-47): the home page is Bhai's window now. The card and the floodlit hero of 2.4 are gone from it;
> on a match day he wears India's kit there and one key leads to the game's own page, where the rest of this holds.

Under the converter, a card: on most days "SuperCricket · Orange Cap" and **Play**; in the week before a prize day its
first line names the day and the prize (`prizeAhead`); on India's match day, India and the rival face to face, each a
button that opens the game batting for that side, under the day's prize. The game's code is fetched when it is asked for
(the tap, or the pointer coming to the card), never with the page. On a desktop the converter keeps the middle of its
column and the card stands under it, so `/sign-in`'s access surface still stands where the converter stood; the card is
two rows on every day, the match day's included, so that holds on a laptop's 900 px.

The home page is on the public host, which never has a session. An innings played there is posted as one by somebody not
signed in (ADR 0048 §2.5: kept under a secret the browser holds, rate-limited by address) and stands on no table until it
is claimed. The card's **Sign in** carries this browser's innings to the app's host in the address's fragment (`#keep=`,
the latest ten, each checked as it arrives), which a browser never sends to a server; the app's game page keeps them as
its own, cleans the address and opens the sign-in; once signed in, they are claimed as ADR 0048 has it.

### 2.4 The home page on a match day
The hero turns to dusk (`data-match`): two banks of floodlights over Bhai's shoulders and the stands across the hero's
foot in both sides' colours, drawn on the server; the ground's screen over his head reads the match and switches on
column by column once; five fireworks shells burst once as he raises his bat on arrival, about three seconds, none for
reduced motion. Bhai wears India's kit — the posters are rendered from his own figure (`KIT=india node
scripts/robot-poster.ts`), and the live robot was dressed the same way. After the opening nothing
moves. On every other day the hero is as it was, with the card.

### 2.5 The prize
Prize days are listed in `packages/robot/src/prize.ts`, where a pull request shows them. The first: **2026-12-13, 500
USDT to the top 30** — #1 150, #2 80, #3 50, #4–10 20 each, #11–30 4 each. Free to play. The day's table is the table
every day has (ADR 0048): a signed-in person's best innings of the day under their name, innings no hand could play never
on it, and the desk can take anybody off. The game's page says so in five lines: free to play; sign in and put your name
on the table; who shares what; one account a person, and the top is checked before paying; ask by the seventh day after,
and it goes in USDT (TRC20) to your wallet within three days.

### 2.6 Closing a prize day
Once the day is over in India, the owner closes it on Bhai's desk (**Close the day and fix the places**, Face ID). Before
that, the desk shows the table's top as it stands with what the owner looks at before paying anybody: the account behind
the name, when it was opened, how many innings it played that day and how many were too regular to be a hand's — and a
hand to take anybody off. Closing makes the top places, as they stand then and without anybody taken off, **awards** of
what the day promised (`play_award`); a tie goes to whoever made the score first, as on the table. Once: a closed day is
never closed again, and its places never move, whoever is taken off or put back later. Each winner is told once, on one
channel — Telegram where they linked it, their devices where they did not (ADR 0042 §2.7).

### 2.7 Asking for it, and paying it
A winner asks for the prize on the game's page by the seventh India day after the match (`CLAIM_DAYS`). It goes to the
account's newest TRC20 wallet to receive at, added under **Bank & wallets** with the step-up that asks for, as a referral
withdrawal does (ADR 0039); without one the page says to add it. Until it is sent it may be asked for again, to another
wallet of the person's own.

The owner sends it from a wallet of his own, outside INRP2P, and the owner or finance record it sent with the TRON
transaction that carried it (**Record it sent**, Face ID); one transaction carries one prize, and the winner is told where
it went. The owner may instead record a prize **not paid**, with why — a second account, a score no hand made, not asked
for in time; nobody moves up into its place. For two weeks the game's page shows each closed prize day's winners and
which were sent; a prize not paid is not listed.

### 2.8 What the database holds
Migration 0068: `play_innings.side`, with an index for a day's runs by side; `play_day.awards_at` and `awards_by`, set
once by a trigger's rule; `play_award` — the day, the place, the person, the innings and its runs, the name it stood
under, the amount in millionths of USDT, then the claim (account, wallet, address, when), the payment (transaction, by
whom, when) or why not (by whom, when, the reason). It is never deleted; its place, person and amount never change; it
moves only AWARDED → CLAIMED → PAID, or to VOID before it is paid; a transaction is recorded for one award only.

## 3. What does not change

Requests, prices, meetings, deals, escrow, the ledger, fees and the exchange's wallets. The table, the Orange Cap, the
friend's link, the desk's switch and the game beside a deal are as ADR 0048 has them; the balls and scams as ADR 0049.
Nothing is staked, and nothing is drawn by lot. The page's content policy and the proxy's gates are untouched.

## 4. Consequences

- A prize makes the table worth gaming. The server's count of every swing and the too-true rule keep a script's innings
  off it; a second account is the owner's to find, with the facts the desk shows, before closing — or after, by not
  paying that prize.
- The fans' totals count innings played without an account, so a script could swell a side's total; nothing is paid
  for a total.
- A page opened before the release posts no side: its innings count for no side.
- Left to the owner: closing 13 December, and paying each winner within three days of their ask, as the page promises
  and he confirmed; any next prize day, which is a line added to `PRIZE_DAYS` in a pull request.
