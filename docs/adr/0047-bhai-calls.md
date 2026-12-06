# ADR 0047 — Bhai calls: an answer's clock runs while India is awake, and the phone rings for it

Status: **Proposed** — owner's go of 2026-12-06 ("встреча готова → телефон звонит как входящий вызов, «Ответить» =
Start. Заявку нельзя оставить только с почтой, ночью (23–08 IST) час на ответ не тикает"). **No migration**, schema stays
66. The Android app becomes **1.3.0** (`versionCode` 4). No secret, no configuration, no switch. Nothing of a deal, its
escrow, the ledger, a price or a fee changes.

## 1. Context

Two clients met in the one book (ADR 0033) a few minutes after midnight in India. The taker said yes; the maker had an
hour to press **Start the deal**; the hour ran out while the maker slept, and the meeting ended `MAKER_SILENT`, with a
strike. The maker's only channel was email. Three things were wrong at once:

- the hour ran through the night, when nobody answers;
- a meeting was told as a note among notes — and a note does not wake a phone that is in a pocket;
- a request could wait in the book with email as its only way to reach its person, and email is read hours later.

## 2. Decision

### 2.1 India's waking hours
`packages/kernel/src/awake-hours.ts`: India is awake **08:00 to 23:00 IST**. IST is UTC+05:30 the year round, so this is
arithmetic on the instant — the browser, the worker and the database's clock agree. `addAwakeMinutes(from, n)` skips the
night; `awakeMsBetween(a, b)` is what is left of such a clock.

The maker's hour in a meeting (`PEER_YES_MINUTES`, both the taker's own price and the middle) is an hour **of waking
time**: `taker_yes_until = addAwakeMinutes(now, 60)`, still capped by the maker's own wait. A yes at 00:05 IST stands till
09:00; one at 22:30 runs half an hour before the night and half an hour after it. Everything that reads the deadline
(`peer_sweep`, `MAKER_SILENT`, the strike, the taker's price being held) is unchanged — it reads the same column.

No other clock changes: a held price is still ten minutes, a payment still runs on its rail's timer (ADR 0019). Those
start from something the person just did; the meeting's hour starts from what somebody else did.

### 2.2 A call
A few moments end a deal when their person does not answer in time. They are **calls**:

| Moment | Who is called |
| --- | --- |
| Another client took your price (`PEER_MATCH_OFFERED`, not a meeting in the middle) | the maker |
| The price you waited for is held ten minutes (`WAITING_PRICE_READY`) | the client |
| It is your turn to pay (`P2P_PAY_NOW`) | the buyer |
| A new order waits to be accepted (`NEW_OFFER`) | the trader |

A call is the same alert, pushed under a key that says so: `bhai-call:<the note's key>` (`packages/notifications/src/calls.ts`).
The key is the push's tag, so the service worker and the app know a call without anything else being stored.

- **It rings the devices whatever Telegram has.** ADR 0042 §2.7 (one alert, one channel) stands for every note; a call is
  the exception, because a message in a chat wakes nobody. Telegram still gets its card.
- **Nobody is called in the night.** Between 23:00 and 08:00 IST the same alert goes out as an ordinary note, by §2.7's
  rule.
- A meeting in the middle is an offer of another price, not a yes to one's own: it stays a note.

### 2.3 The morning call and the last call
`peer_sweep` (every minute) calls `ringMeetings` after its own work. For a meeting still waiting for its maker:

- **Morning:** the yes was given in the night → at 08:00 IST, "Good morning — a buyer took your price".
- **Last:** fifteen minutes before the hour ends, when the meeting gave at least thirty waking minutes → "15 minutes left
  to start your deal".

Each goes once per person — the key is the meeting's and the call's (`pm:<id>:morning`, `pm:<id>:last`) — as a Telegram
card and a call to the devices.

### 2.4 On the device
- **Service worker** (every browser, the installed web app on an iPhone): a call stays on screen until it is answered
  (`requireInteraction`), vibrates like a ring, and has one action, **Answer**. A note is as it was.
- **Android app 1.3.0:** Chrome hands the site's notifications to the app (`DelegationService`, ADR 0035). One whose tag
  carries `bhai-call:` also rings (`BhaiCall`): Android's own incoming-call style — **Bhai · INRP2P**, the note's title,
  Answer and Decline — as a banner while the phone is in use, and as a full screen over the lock screen
  (`IncomingCallActivity`: Bhai's portrait, what the call is about, **Answer** and **Later**). It rings for 45 seconds on
  its own channel, **Calls from Bhai** (the phone's ringtone, vibration), then leaves; the note stays in the shade, shown
  under the call without a sound of its own.
- **Answer** is the note's own tap: the site opens the page the note is about, past the lock screen. **Later** stops the
  ringing and leaves the note.
- A person who does not want to be rung turns that one channel off in Android's settings and still gets every note.
  Where Android does not let the app take the full screen, the call is the banner.

### 2.5 "Where do I call you?"
A request that waits has to be able to reach its person. When the person has neither Telegram alerts nor notifications
in this browser, the waiting card asks before anything else: **Where do I call you?** — "When a buyer comes you have one
hour to say yes, and email is too slow for that" — with **Call me on this device** (the browser's permission, then the
push subscription) and **Call me on Telegram** (the link is made in place; the card moves on by itself when the bot hears
Start). What the request is expected to bring stands under the answer.

It is a question on the card, not a rule of the server: the request is in the book already, and a person who closes the
page is still told by email. A browser that refused notifications is offered Telegram alone.

### 2.6 The meeting's stage
The ring counts waking time, so through the night it stands at 60:00. Both sides are told why: the maker — "It is night
in India. Your hour starts at 08:00 IST, or start now."; the taker — "Their hour starts at 08:00 IST and your price is
held till 09:00 IST." On a phone the clock and **Start the deal** share a line, so the button is on the first screen an
answered call opens.

## 3. Consequences

- A meeting made in the night is still there in the morning, and its maker is rung at 08:00 and once more before it ends.
  The taker's price is held for that long — the stage says till when.
- The worker sends the calls (`push_inbox_alerts`, `push_order_alerts`, `peer_sweep`): **its image is rebuilt** with this
  release. The web alone already gives the night-aware hour and the question on the card.
- Order does not matter. An older service worker shows a call as an ordinary notification (it ignores the field); an
  older app shows the note; an older worker sends no calls.
- The site hands out APK 1.3.0; an app older than it says "A new version of the app is here" (ADR 0035 §2.7).
- Checked on the Android 16 emulator through the real path (Chrome → the app): lock screen, banner, Answer, Later, the
  silent note. **Not checked:** the ringtone on a real phone (the emulator ran without audio), a push sent by the
  production push service, and an iPhone — which has no call screen, only the notification.

## 4. Alternatives

- **A real phone call or SMS.** Costs per call, needs a number we do not hold for most clients, and a provider. The app
  and the browser are already on the phone.
- **A longer hour, always.** The taker's price would hang for hours in the day, when an hour is enough.
- **Refuse a request without Telegram or notifications.** Loses the request at the moment the person decided to deal;
  asked on the card, most answer with one tap and nobody is turned away.
- **Call for every alert.** A phone that rings for everything is switched off. Four moments, each with a clock behind it.
