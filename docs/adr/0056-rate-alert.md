# ADR 0056 — "Tell me when 1 USDT is ₹104": a rate alert in Telegram

Status: **Proposed** — from the owner's brief of 2026-12-25: a landing that loses fewer of the people who open it (D-52),
and what could be better still (D-53). Migration `0071`, schema 71; the site, its bot and the worker. Nothing of a deal,
its escrow, the ledger, a price or how the market is read (ADR 0053) changes. The alert moves nothing (D-33) and promises
no price.

## 1. Context

D-52 made the way to a deal short for somebody who is ready to make one. Many who open the home page or a rate page came
to look at the price: that is what those pages are found by (ADR 0055). When today's price is not the one they want, the
page had nothing for them but to leave, and nothing told them when it came. How many leave like this is not measured.

What it takes to write to them is already there: a bot (ADR 0042), a chat with which needs no account, no email and no
form, and a market read every five minutes (ADR 0053).

## 2. Decision

### 2.1 One quiet line under the key
Under a page's own keys: **− Tell me when 1 USDT is ₹104 +**, and beside it "One message on Telegram". It is on the home
page's slip and on every page that prints the rate with a sum of its own (`/usdt-to-inr`, `/aaj-ka-usdt-rate`,
`/sell-usdt-in-india`, `/buy-usdt-in-india`, `/inr-to-usdt`, `/usdt-kaise-beche`, `/usdt-kaise-kharide`), in the page's
language.
- **The side is the slip's.** Selling, it waits for a price above today's; buying, for one below. It starts at the nearest
  half-rupee that is at least half a rupee better than the market now, and a step is half a rupee. It never goes to a
  price the market already gives, nor further than ten rupees from it.
- **It keeps ahead of the market.** A page left open while the rate moves offers the next half-rupee; a price the visitor
  chose stays until the market has reached it.
- **It never competes with the deal.** No filled key, nothing that moves, below the key and not beside it. The key stands
  where it stood: on a 360×640 phone the home page's ends at 633–636 px of 640 at every rate from ₹88 to ₹132, in all
  three languages. On a computer it is one line on the wall under the two keys, which stand twelve units higher in the
  drawing, so that the line and the ways to be paid under it are all on a small laptop's first screen.
- Without a fresh rate, or on a deployment without a bot, there is nothing: the page offers only what will be kept.

### 2.2 The link is the whole form
One tap opens `t.me/<bot>?start=<payload>`. The payload is in the server's HTML, so it works before any script does:

| | | |
| --- | --- | --- |
| `r` | an alert | |
| `s` or `b` | the side | sell, buy |
| `e`, `h` or `g` | the language | English, Hindi, Hinglish |
| 4 characters | the price | paise, base 36 |
| `u` or `i`, up to 7 characters | the amount typed, if any | hundredths of a USDT or paise, base 36 |

`rse080wu12kw` is "sell 500 USDT, tell me at ₹104, in English". It is never longer than fifteen characters, and a code
that links an account (`/start <code>`, ADR 0020 §2.14) is never shorter than sixteen; `play` does not fit the form.
None can be read as another. Whoever edits a link gets an alert at the price they wrote, for themselves: nothing in it is
trusted with anything else.

### 2.3 What the bot answers
One card, at once, in the language of the page:
- **Written down** — "Okay. I'll write when 1 USDT is ₹104", what the amount on the slip comes to at that price, the rate
  now, that it is one message, that it ends by itself in 30 days and that `/stop` ends it now.
- **There already** — the market moved while the page was open: the rate and the key to the deal, and nothing is kept.
- **Not written down** — it says so, and to open the link again in a minute. Nobody waits for a message that will not come.

A chat keeps **three** alerts; a fourth takes the place of the oldest, and the card says which. The same price asked
again is the same alert with its thirty days counted anew. `/stop` ends every price's alert together with every other. An
hour takes 30 such requests from one chat, and a minute 20 messages of any kind, as before (SECURITY §2.3b).

### 2.4 When the market is there
Right after each reading of the market (`reference_rate_refresh`), the worker looks for the alerts it has reached: the
market pays at least the price somebody selling asked for, or asks at most the price of somebody buying.
- **Only the P2P market itself counts.** A level carried over a gap in the read is an estimate, and the exchanges' books
  stand some percent below the market (ADR 0053 §5): on those a buyer would be told of a price nobody asks. While the
  market cannot be read an alert is late, never wrong.
- **Nobody is called to a closed window.** While new deals are paused, alerts wait.
- **One message a side.** Of several prices a chat waits for on one side the furthest that was reached is told, and it
  ends the ones before it.
- **The price is read again as the message goes.** If the market went back in between, the alert waits on.
- What happens between two readings is not seen: a price that stood for two minutes may be missed.

The message says the market's rate, "about", what the amount comes to at it, what was asked for, and that the exact price
is held before anything is agreed. Its key opens the Exchange with that very deal and in that language
(`/exchange?direction=sell&amount=500`), which goes with the person through the sign-in and the opening of an account
(D-52).

### 2.5 One message, whatever is delivered again
An alert is spent by its message. The event, the job and the round may each run twice, and at the same moment: every step
takes the chat's own lock, reads the alert again and does nothing when it is no longer waiting to be told. The try itself
is written down first, in a step of its own, and the message goes after it, so that nothing that fails in between can send
it again unseen. Nothing is held while Telegram answers: a `/stop` in that moment is heard at once.
- **Telegram says that it did not take it** (a limit, a fault of its own): the try is taken back and the alert waits again;
  the next reading, five minutes later, raises it if the price is still there. For a minute after a failure the others are
  not tried: they share the outbox with the deals' own messages, which must not stand behind them. For the same reason one
  reading raises at most a hundred a side, the oldest first; the one that failed goes after all the others, so that no one
  chat keeps them waiting.
- **A fault of ours:** an event the outbox has given up on, after ten tries, leaves its alert waiting again for the next
  reading.
- **The person blocked the bot:** all their alerts end. Telegram refuses one message: that alert alone ends.
- **The one case left: nobody can know whether it arrived.** Telegram did not answer in ten seconds, its answer was lost on
  the way back, or the worker died before writing it down. Telegram gives the sender no key to know a message by. Not to
  try again would leave somebody who asked waiting for ever; to try at every reading would write to them every five minutes
  for as long as Telegram is slow. So it goes **once more, an hour later**, if the price is still there, and **never a third
  time**: the table takes no more than two tries, and an hour after the second the alert ends. In a break of over an hour
  between the worker and Telegram the few alerts tried twice in it are lost; the others wait it out.

### 2.6 The night
Nobody is written to from 23:00 to 08:00 IST (ADR 0047), with one exception: somebody who asked in that very night, who is
awake and is answered as soon as the price comes. For everybody else a price that came at night is told at 08:00 if it is
still there; if it is gone, the alert waits on. A message at three in the morning about a price that has passed by the
time it is read is worse than none.

### 2.7 Whose chat it is
The alert is the first thing kept about somebody who has no account: the number of their chat with the bot, a price, a
language and an amount. The number is there only while the alert is open and is erased when it ends, however it ends. The
audit trail, the outbox and the command log never have it, and the reports' role cannot read it. It is never tied to an
account, not even when the same person opens one.

### 2.8 The record
`rate_alert` (migration 0071): `WAITING` → `REACHED` (the message is on its way; back to `WAITING` when it could not go) →
`SENT`, or `STOPPED`, `EXPIRED`, `FAILED`. The database holds the transitions, one open alert for a price and a chat, a
chat's number exactly while an alert is open, no more than two tries, and that nothing is deleted. The site and the worker
may add a row and change the seven columns that say how it went; reports may read all but the chat and the message's
number.

## 3. What was considered and not done
- **Email, or a browser's notification.** An address is a form and a code to confirm it; a browser asks for its permission
  before anything was useful, and an iPhone gives it only to an installed app. Telegram is one tap.
- **A field for any price.** A form again. Half-rupee steps say what people wait for; the bot takes a price to the paisa.
- **A daily rate, or an alert that repeats.** They asked for one message. More of them is a mailing list, and the way to
  be blocked.
- **INRP2P's own price instead of the market's.** It exists only inside a deal, for an amount and a side.
- **Telling on the books, or on a carried level.** §2.4.
- **The gain in rupees on the slip** ("₹490 more"). It would be a figure of a price nobody has offered.

## 4. Consequences
- Bhai writes to people who have no account, once each time they ask. Nothing else is ever sent to such a chat.
- An alert can be asked for only while the market is fresh, and is told only while P2P is read. A long gap in the read is
  the runbook's `market-rate-off-p2p`, and it now delays these too.
- How many ask, how many are told and what they wait for is in the table. No screen shows it yet.
- The recorded page pictures (`docs/VISUAL_BASELINES.md`) stay as they are: the site they are taken of has no bot, so the
  line is not on them. Its place under the key is held by `rate-alert.spec.ts`.
- **To release:** the migration, the site and the worker together (ADR 0043 §2.5), so it waits for the owner's Approve. No
  switch and no new secret. In the bot nothing is set up again: `/start` is not in its menu.
- Implementation: `@inrp2p/kernel` (`rate-alert.ts`: the payload, "reached", the steps, the night; `awake-hours.ts`:
  `nightSinceIst`), `@inrp2p/robot` (`rate-alert.ts`: asking, stopping, the finder, the sender; `rate-alert-words.ts`: the
  cards), the bot (`apps/web/src/server/telegram-bot.ts`), the worker's `reference_rate_refresh` and the handler of
  `rate_alert.reached`, the site (`_landing/alert/RateAlert.tsx`, `content/window/alert.ts`). Tests:
  `rate-alert.unit.test.ts`, `awake-hours.unit.test.ts`, `rate-alert-words.unit.test.ts`, `asked-deal.unit.test.ts` (the
  deal behind the key), `rate-alert.int.test.ts` (both sides, retries, two at once, the night, a pause, an outage, an
  answer that never came, a worker that died on the way, whose chat is left), `telegram-bot.int.test.ts`, `rate-alert.spec.ts` (from the slip to the bot's link).
