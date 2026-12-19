# ADR 0036 — Bhai reads the bank's SMS for the one being paid

Status: **Proposed** — owner's choice of 2026-11-29 ("top features for the app: less scam, better payments, speed"),
the first of them. No migration; no server change: nothing of the escrow, the payer check (ADR 0030) or a command
changes. Android app only (ADR 0035).

## 1. Context

The seller of USDT confirms the rupees arrived, and the scam is to make it believe they did: an edited screenshot, a
"payment done" message, a short amount sent first. The truth is in the seller's own bank, and the first thing the bank
says is an SMS — on the seller's phone, seconds after the credit, with the amount, the reference and usually who sent it.

Reading SMS needs care. An app that asks for `READ_SMS` or `RECEIVE_SMS` and is installed from a browser is blocked by
Google Play Protect's fraud protection in India, and that is how this app is installed (ADR 0035 §2.5). So it asks for no
SMS permission at all.

## 2. Decision

### 2.1 SMS User Consent, one message at a time
Google Play services' SMS User Consent API: the app asks to be offered the next SMS; when one arrives Android shows the
whole message and asks "Allow INRP2P Exchange to read the message below?". Only an allowed message reaches the app. The
API offers messages that arrive after it is asked, for five minutes at a time.

### 2.2 Watch before the money comes
So the watch starts before the buyer pays: the deal page offers "Watch for the SMS" to the one being paid — a client
selling (step PAY and CONFIRM) and a trader selling — on an Android phone. It opens the app's watcher
(`inrp2p://sms-check?ref&amount&back`, `SmsCheckActivity`): the amount and the deal, a half-hour countdown (asked again
every five minutes), and what will happen. In the bank's app meanwhile, the arrival is a notification ("Your bank's SMS
is here — tap to let Bhai check it"). A message not allowed, or not the bank's, and it keeps watching. Without the app the
link opens `inrp2p.com/app`.

The watch outlives the app's own process (app 1.2). Android often closes a backgrounded app while the person is in their
bank's app, so the watch is kept on the phone (`SmsWatch`: the deal, the amount, the way back, the half hour, and a
random token of its own) and Play services' broadcast is received by a receiver declared in the manifest
(`SmsConsentReceiver`, which only Play services may call), not by the closed screen. The arrival notification is
high-priority and carries the watch's token: only a tap on the notification of this watch, for this deal, opens
Android's consent sheet, and only Play services' own consent intent is ever started (no other app's, and none that grants
access to anything). The way back is one of the deal pages of the app's own host, never an address from the link.

### 2.3 Read on the phone, never sent
An allowed message goes back to the deal page, on the app's own host, in the address fragment (`#bank-sms=`), which no
request carries. The page reads it with `readBankSms` (`@inrp2p/kernel`: money in or out, the amount — never the
balance —, the reference, the sender's name or UPI ID, the account's last digits, the rail; the shapes of India's banks
in its tests), drops the fragment from the address, and keeps only what it read for the tab (`sessionStorage`).

An address is something anyone can write and send, and a message typed by someone else reads exactly like the bank's.
So the page reads a message only when it answers a watch this browser started (amended 2026-12-19): "Watch for the SMS"
keeps a nonce for the deal (`localStorage`, 35 minutes), the request carries it (`nonce=`), the app keeps it with the
watch and hands it back with the message (`#bank-sms=…&n=…`), and the page takes it once. A fragment without that
nonce — a link from the other side of the deal, or an app built before this amendment — is not read: the card says Bhai cannot
vouch for it and to check the bank app before releasing (`bank-sms-watch.ts`).

### 2.4 It shows; the person decides
`checkBankSms` decides one thing, from the amount to the paisa: **MATCH**, **AMOUNT_DIFFERS** ("Your bank says ₹9,500.00,
not ₹10,000.00. Don't release."), or not money in. Beside it, the reference against the buyer's and the account against
the deal's. A match fills in the sender's name as the bank wrote it — the name the payer check reads. Nothing is
confirmed for the person: "I see … credited in my bank app" and Release stay theirs, and the card says to count only a
message from the bank's own name, never a phone number — an SMS can be faked too.

## 3. Not now
- Recording that a confirmation was read from an SMS (for a dispute) — a command and a column.
- iPhone: no app, and iOS lets no app read an SMS.
