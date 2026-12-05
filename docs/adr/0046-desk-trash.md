# ADR 0046 — The desk's trash: accounts off every list, restorable

Status: **Proposed** — owner's ask of 2026-12-05 ("дай возможность удалять их в корзину типо"), about his own test
accounts in production. **Migration 0066**, schema 66. One permission (`client:trash`, ⧗), one error code
(`CLIENT_BUSY`), no secret, no configuration, no switch. Nothing of a deal, the ledger, a price or a fee changes.

## 1. Context

Every trader in production but one, and four clients, are the owner's own test accounts (ADR 0045 lets him mark them,
which only takes them out of the Pult's figures). They still trade: a real client's request can be matched to one of
his test desks and fail there, and when his test desks hold the only live offers in the book, every real client lands
on them. They also fill the desk's lists — the client book, the traders, the desks — and the Pult's
queue. A real platform does not delete an account with a history (deals, money, an audit trail point at it), and the
owner wants one he can take back.

## 2. Decision

`client.status` gains **TRASHED** (migration 0066), with who moved it, when, why, and the status it had.

### 2.1 Into the trash: `client.trash` (`client:trash`, ⧗, with the reason)
One account per command, so a press for many moves each on its own (the desk's bar: one reason for all, each one that
stays says why). In one transaction, in the global lock order:
- **Refused while something moves** (`CLIENT_BUSY`, the account's ref and what moves): a deal of its not finished, an
  open dispute on its deals or its trader's, a reserve withdrawal on its way, its trader's order in progress, or an offer
  its trader accepted for someone else's request (that client may be accepting the price now: a few minutes later it
  goes). The trash never strands money.
- **What it asks, and what is asked of its desk, is withdrawn**: its open requests and the ones placed with its desk — their
  meetings end, the prices sent on them are cancelled, every trader's offer on them is withdrawn or released. A client of
  its desk reads the desk's own words, "the desk is not taking deals right now", as when INRP2P suspends a desk.
- **As a trader it stops**: offline, every side paused (a firm offer ends), its own open offers withdrawn ("Your trader
  account was paused."). The waiting-client nudges (ADR 0032) no longer reach it.
- **Its desk closes**: suspended and its page taken down, with "Moved to the trash: <reason>". No message to the desk: it is
  the account's own. A suspension or a hidden page it already had stays as it was.
- **Its people are signed out** (their client sessions end) and every gate that refuses a suspended client refuses it: the
  workspace, a request, a price, an acceptance, a trader's action.
- Trashing an account already in the trash changes nothing.

### 2.2 Out of it: `client.restore` (`client:trash`, ⧗, with a note)
Back to the status it had (ACTIVE or SUSPENDED). Its desk is lifted to **paused** and its page shown again only if the
trash is what closed them (the same moment, to the microsecond): anything INRP2P did to the desk before or since stays. Its
trader stays offline with its sides paused — it switches on itself, as after any pause. `client.set_status` refuses an
account in the trash: only Restore brings it back.

### 2.3 Off every list
The client book (its views, its figures, the command bar's search), the traders' list, the desks' list, the Pult — its
queue (Bhai's handed-over questions, applications, payout changes, desks to review) and every real-business figure — and
the robot desk leave it out. The client book's **Trash** view lists them: when, by whom, why. Its page says so first, with
**Restore**. Its history — deals, money, audit — is where it was, and its deals' pages still open.

### 2.4 The permission
The trash takes a trader offline and closes its desk, so it asks what `traders:pause` and `desks:moderate` ask: the owner
or a dealer, with a fresh step-up (one Face ID covers a press of many). Support, which may suspend a client, may not trash
one.

## 3. Consequences

- The owner trashes his test accounts once — client book → tick them → **Move all N to the trash** — and the market, the
  lists and the Pult are the real business only. The Pult's footer says how many are in the trash.
- A person whose account is in the trash and signs in again meets the workspace's refusal ("this client is not active"),
  as a suspended client's people do today.
- The audit keeps `client.trashed` / `client.restored`, and for what they changed the usual events (`request.withdrawn`,
  `trader.availability_changed`, `trader.block_updated`, `desk.suspended`, `desk.page_hidden`, `desk.resumed`,
  `desk.page_shown`) with `by: client.trash` / `client.restore`.
- Release: migration 0066 waits for the owner's Approve (DEPLOYMENT §40).

## 4. Alternatives

- **Delete the rows.** Deals, money and the audit trail point at them; a test deal is still a record. Never.
- **Suspend instead.** Stops trading but leaves the account on every list, its desk live and its offers in the book, and
  it means "INRP2P stopped this client", not "the desk does not want this account".
- **A second flag beside `test_account`.** The test mark is about figures (an account may trade and be a test); the trash
  is about whether it exists for the desk. One status, with the gates that already read it, needs no gate of its own.
