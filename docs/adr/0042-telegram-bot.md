# ADR 0042 — The Telegram bot: one message per moment, a card you can act on, a bot that answers

Status: **Proposed** — owner's brief of 2026-12-02 ("the Telegram bot is awful — redo it properly", with a screenshot of
@inrp2p_alerts_bot); §2.7 from the owner's yes the same day to "one event, one channel". **No migration**, schema stays
63. Nothing of a deal, its escrow, the ledger or a price changes, and nothing pressed or written in Telegram moves money
(D-33).

## 1. Context — what the owner saw

The screenshot showed the same ping twice in the same minute, twice a day: *"A client is waiting for your price"*, then a
paragraph, then a button that said "Open in INRP2P". Behind it:

1. **Duplicates.** A delivery was unique per *link* and a waiting-client ping was keyed by *trader*. The owner's chat is
   linked to two of his accounts, both traders, so every waiting client reached the same chat twice.
2. **A wall of text.** The first line was the only one a phone's notification shows, and it never said the amount, the
   side or what to do. The rest repeated itself across moments ("Open in INRP2P" under every alert).
3. **Pings no one could act on or stop.** A trader was told of amounts outside its own limits, with no way to say
   "not today" short of `/stop`, which ends every alert.
4. **A deaf bot.** The webhook was registered at `https://www.inrp2p.com/…`; after the canonical host moved to the apex
   that address answers 308, and Telegram follows no redirect: 100 updates were refused between 13:42 and 16:06Z on
   2026-12-02. It was also registered for messages only, so a button press could never have reached it.
5. **A bot with no face.** Named "INRP2P Alerts", no menu, no description; `/start` without a code said nothing useful.

## 2. Decision

### 2.1 Every message is a card
`@inrp2p/notifications` `telegram-card.ts`. A card is: a **mark** (🟠 your move, ⏳ time, 🟢 new, ✅ done, 🔴 problem,
⚪️ info, 💬 chat, 📈 rate, 👋 hello, 🔕 quiet) and a **bold headline** that carries the news and its number — what the
phone's notification shows (`Your move · pay ₹100,900 to Rahul OTC`); the **ticket** set apart as a quote — the deal's
facts and its reference in `<code>` (one tap copies it); **one line** of what to do; a quiet *note*; and **buttons that
say what they do** ("Pay now", "Lock the USDT", "Check and confirm", "Raise my limit") — a link into the product or a
press the bot answers itself.

Cards are composed in Telegram's HTML with every value from outside escaped: a desk's or a client's name can never
format, link or break a message. If Telegram ever refuses the markup, the same words go again as plain text — an alert
is never lost to formatting. A card is kept for its delivery as a small JSON envelope in `telegram_delivery.body` (at
most 1,000 characters, the column as it is); a body queued before this release reads as the plain text it was.

### 2.2 One chat hears a thing once
- A delivery's identity is *(what it is about, the chat)*, decided under a lock of the chat's own: two accounts told of
  the same moment at the same instant still make one message.
- A waiting client is keyed by its request, not by the trader told of it.
- A chat hears of waiting clients at most once in 30 minutes, however many requests and accounts.
- A chat that serves more than one account says whose it is: *For Rahul OTC*.

### 2.3 The waiting-client ping is the trader's own
It is read against the trader's limits on that side (a side that buys USDT counts rupees, at the last market reading):
below its smallest order — a limit the trader chose — it is not told at all; above its largest it reads *"It is more
than your largest order (20,000 USDT). Raise it and the deal comes straight to you."* with **Raise my limit**; otherwise
**Set my price**. Never who asks; how many more wait, as a count.

**🔕 Not today** under the ping rests that kind of ping for the people of the chat until 09:00 in India at least three
hours away (`robot_preference.snoozed`, the field Bhai's own snooze uses); the button turns into **🔔 Turn back on** in
place. Deal alerts are never rested: a deal that needs you always reaches you.

### 2.4 The bot answers
`apps/web/src/server/telegram-bot.ts`, behind the webhook (which still checks Telegram's secret and acknowledges every
update):
- `/start` greets as Bhai with one button to connect, or — in a connected chat — says whose alerts come here.
- `/start <code>` links the chat and says what will come: a trader's list or a client's.
- `/start r…`, the link under the site's own key, asks to be told once when the market reaches a price; it needs no
  account. *Added 2026-12-25 (ADR 0056).*
- `/rate` — the market's rate per USDT, buy and sell, with when it was read and **↻ Refresh** that updates the same
  message; "Prices are paused" when there is no fresh reading. `/help` — what the bot does.
- `/status`, `/human` and anything in a person's own words are Bhai's to answer (ADR 0034, ADR 0041), with "typing…"
  while he thinks and the button his answer names.
- `/quiet` (or **Quiet, Bhai** under one of his notes) ends his tips; `/stop` ends every alert here.
- A chat is heard at most 20 times a minute; groups are never answered.

### 2.5 How the bot presents itself
Name **INRP2P · Bhai**, the words before Start, a profile line, and a menu of six commands (`rate`, `status`, `help`,
`human`, `quiet`, `stop`). One press in the desk — **Desk → Bhai → Set up the bot** (step-up, audited
`telegram.bot_set_up`) — points the webhook at this deployment's public host for messages *and* presses and applies the
profile; the name is changed only when it differs (Telegram allows few changes a day). The desk says when the bot is
deaf (its webhook is elsewhere) or outdated (presses are not delivered, or the menu differs).

### 2.6 Step-up codes
A code sent to Telegram for a step-up (ADR 0026) is a card too: 🔐 and the code in `<code>`, one tap to copy.

### 2.7 One event, one channel
*(ADR 0047: a call — a moment with a clock behind it — is the one exception; it rings the devices whatever Telegram has.)*

The owner asked the same day whether the bot is still worth having beside the app and the site. It is — it is what
reaches a trader's phone the moment a deal needs it — but a person with Telegram *and* notifications on heard every moment
twice (ADR 0033 §2.6 pushed "every kind Telegram gets"). Now each alert reaches each person once:
- **Telegram, where its alerts are on.** A person whose Telegram alerts are on for an account hears that account's alerts
  there, and their browsers are not told (`heardOnTelegram`). Turning them off — the **Deal alerts** switch in the
  account's Telegram card, or `/stop` — hands them to the devices.
- **The devices, when Telegram cannot.** The chat blocked the bot, Telegram refused the message, or Telegram stayed down
  through its eight tries: that very alert goes to the person's devices. While Telegram is still trying, the devices
  wait, so nothing is told twice.
- **Held back on purpose stays held back.** A waiting-client ping Telegram keeps from a chat — "Not today", one already
  within the half hour, an amount below the trader's smallest order — does not go to the devices of that chat's people
  either.
- **A trader's deals reach its devices.** Push carried only inbox notes, so a trader without Telegram heard of its move
  only by opening the app. The alert Telegram sends — a new deal, your move, the client paid, a dispute, done, and the
  last ten minutes of a step — is now pushed to the people of the account Telegram does not reach (`pushOrderHandler`,
  the deadline round), opening the deal's own page.
- Decided per person and per alert, in the worker's order: Telegram's handlers first, the devices' after them (one key per
  alert on both channels). Without a bot configured every device is told, as before. Bhai's own notes already chose one
  channel (ADR 0034) and do not change.
- The account page says which: the device card reads *"Your alerts go to Telegram now. Turn this on and this device takes
  over whenever Telegram can't reach you."* while Telegram alerts are on; the switch reads *"Off: your devices get them
  instead."*

## 3. Consequences

- The screenshot's pairs cannot happen: one chat, one message per moment; the second waiting client within half an
  hour is not a second ping.
- A trader's phone shows the move and its number before the chat is opened; the button does the next thing.
- One alert, one channel per person: Telegram where its alerts are on, the devices otherwise and whenever Telegram cannot
  deliver. A trader without Telegram now hears of its deals and its deadlines on its devices.
- No migration, no new table, no new secret. The worker needs no new setting.
- Not done here, on purpose: buttons that pay, confirm or accept (D-33); per-kind settings beyond "Not today"; a web
  app inside Telegram.
- **To release:** merge (the web deploys); **rebuild the worker image** — alerts are sent by the worker, and §2.7 is the
  worker's order of handlers; then the owner presses **Set up the bot** once, which also ends the deaf webhook of §1.4. A rollback is a revert; a delivery queued as
  a card and retried by the old worker would be sent as its raw JSON — deliveries are sent at once, so only a retried
  one could be.
