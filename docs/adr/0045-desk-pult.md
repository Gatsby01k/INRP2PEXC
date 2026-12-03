# ADR 0045 — The Pult on Today: what waits for the owner, the exchange's health, the real business, and Claude's work

Status: **Proposed** — owner's go of 2026-12-03 ("Да, начинай") to step two of his plan: run the whole project from the
desk on his phone and his PC (step one was Face ID and the installable desk, ADR 0044; step three is owner push).
**Migration 0065**, schema 65. No error code, no secret, no configuration, no switch. Nothing of a deal, the ledger, a
price or a permission changes.

## 1. Context

The owner runs INRP2P alone, next to a main job, from a phone. What needs him lives in five places: the desk's queue,
System health, Bhai's handed-over questions, trader applications, and GitHub — a release that waits for his Approve, a
pull request Claude opened that waits for his merge, a check that went red. He learns about most of it from Telegram
and then goes looking. The desk's Today page showed the queue's own figures; it did not say what waits for **him**, nor
whether the exchange as a whole is well, nor how the real business is doing — every trader in production is his own
test account and so are a handful of the clients, so every figure of supply counted his own accounts as the market.

## 2. Decision

Today's first row becomes the **Pult**, built only from what the desk already reads, plus one reading GitHub sends.

### 2.1 Waiting for you (every operator, by permission)
At most three items, the rest behind "N more", most urgent first: an **alarm** (a lamp in alarm, §2.2) → a **release
waiting for the Approve** → a deal on hold → the oldest request to price → the oldest question **Bhai passed on** → a
refund or adjustment to approve → a USDT send (blocked says so) → the oldest **trader application** → a trader's changed
payout details → a desk to review → pull requests **ready to merge** → a release that **stopped** (only while nothing
newer runs or waits) → **main is red**. Each is one plain line with its age and one tap: to the desk page that settles it,
or — for GitHub's — to GitHub's own page (the Approve is GitHub's "Review deployments"; the desk never approves). Each
item shows only to an operator whose permissions open what it links to; GitHub's are the owner's. Nothing waiting is
"All clear", on green paper. Nothing on it moves by itself (no idle animation).

### 2.2 Health: four lamps (owner)
**Site** (database connections, email and acceptance-code delivery), **Worker** (its heartbeat, the outbox, the order
sweep, seals, the archive check, the restore drill), **TRON** (the scanner, its providers and quorum, the address pool,
sends, GasFree, the TRX price, custody readings) and **Money** (the ledger, reconciliation, held payouts, blocking
cases, overdue obligations, fee sweeps): every System-health signal but liquidity (D-16) lights exactly one lamp, by
`LAMP_OF`; a new signal lights the worker's until it is given one. A lamp is its worst signal — said in plain words
("no beat for 6 min", "a backup restore was never tested"), the most important of a lamp first — and links to System
health. All fine says how each is: the site's commit and whether everything merged is live, the release the worker
runs and when it beat, when the scanner last ran.

### 2.3 Real business (owner)
Real traders, deals this week (and ever), clients asking this week, and what today earned — **test accounts left out**.
A client carries `test_account` (default false), set by `client.set_test_account` (`client:manage`, a reason, an audit
event each way) from the client's page or the trader's profile; the client book has a **Test accounts** view. A test
account trades, settles and is paid exactly as before: only these figures leave it out. A deal is real when its client
is not a test account and no trader on it is one. Zero real traders reads "the first one is the goal".

### 2.4 Claude at work: GitHub's pulse (owner)
GitHub **pushes** a reading to the desk; the desk never calls GitHub and holds **no GitHub token**.
- `scripts/ops/desk-pulse.ts` (run by `.github/workflows/desk-pulse.yml` when a CI or release run starts or ends, hourly
  at :23 as a backstop, or by hand; and by the release's own `ask` and `go-live` jobs, so a waiting release shows at once) reads
  main's head and checks, the last 30 commits, the open pull requests and their checks (`ciVerdict`, as the release gate
  reads them), and where the releases stand. Only this repository's own branches; nothing of the business is in it —
  the repository is public, and so is everything the pulse says.
- It posts that to `https://desk.inrp2p.com/api/ops/pulse` with a **GitHub Actions OIDC token** minted for the desk's
  origin as audience. The desk checks it against GitHub's published keys (`jose`, RS256): GitHub's issuer, this
  audience, at most 15 minutes old, **this repository by id and its owner by id**, `refs/heads/main`, a GitHub-hosted
  runner, and a workflow file of main's own — `desk-pulse.yml` or `release.yml` — not called from another. A fork, a
  pull request, another branch or workflow, a self-hosted runner, an expired or foreign token: 401.
- The body is at most 64 KiB, checked field by field (`parsePulse`): links kept only into this repository on GitHub,
  text stripped of control characters and cut, at most 40 commits and 40 pull requests, a time no more than five minutes
  ahead. One row, `github_pulse`, keeps the **newest** reading; an older one arriving late changes nothing.
- Inside a release the pulse can neither stop nor hold it up. Its step continues on error and has a one-minute limit. The
  script gives up after 40 s: 10 s for the token, 10 s for the post, and no redirect followed. The
  release's secrets stay on go-live's own step and never reach the pulse.
- The route is open without a session on the **desk host only** (404 elsewhere), like the desk's manifest.
- The card shows the release (waiting for the Approve, releasing now, stopped, or the last that went live), the open
  pull requests that need the owner first, and when GitHub last spoke, amber after a day without a word. The reading
  comes with every CI and release run. GitHub's hourly schedule is only a backstop: it seldom fires in this repository
  (prod-watch ran three times in three days), so nothing waits for it.
- A newer release held behind the one under way (`pending`, `queued`) is neither waiting nor under way until it starts.
  The run that sends from inside a release names itself first.

## 3. Consequences

- One statement reads the Pult's facts (`pultFacts`); the health read is the one Today already made; the pulse is one
  primary-key read. Today costs the owner two statements more, other operators none.
- A stopped workflow shows as GitHub "quiet" rather than as a release that never comes.
- The owner marks his test accounts once (client page → Real or test). Until then the business figures count them.
- Release: migration 0065 waits for the owner's Approve (§37). The first pulse arrives with the next CI or release run,
  or Actions → desk-pulse → Run workflow.

## 4. Alternatives

- **The desk reads GitHub's API.** A token in the desk — read-only, still a credential in a public repository's
  deployment — and a call to GitHub on every page load. Pushed readings need neither.
- **A shared secret for the push.** A secret to make, store twice and rotate. OIDC is per run and expires in minutes.
- **A test flag on traders only.** Test clients ask for prices too; the demand figure would count them.
