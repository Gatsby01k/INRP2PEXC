# ADR 0021 — The request path: no database at the edge, one session read per request, a page that opens on the click

Status: **Accepted** — 2026-10-24, after the owner reported that moving between sections and tabs of the operator
desk took one to two seconds. Changes where the session is checked (SECURITY §2.0–§2.1, §2.3a), not what is checked.

## 1. Context

Measured against the built app (`next start`, the visual fixture world, `pg_stat_statements`) and production's own
response headers:

- **The proxy ran at the edge and read the database.** On Vercel, `proxy.ts` is Routing Middleware: it runs in the
  region nearest the person (`x-vercel-id: fra1::…` for a request it answers itself), while the functions run in
  `iad1` and the database is Neon `us-east-1`. The proxy ran the whole session check on every request — Better Auth's
  session read (session, then user), the guard's own read, a write to `session_activity`, then roles and grants:
  **six statements, five round trips in a row, one of them a write** — across an ocean (~90 ms from Frankfurt, ~190 ms
  from Mumbai per round trip), plus a new TLS connection to Neon whenever the pool had been idle for ten seconds.
  Constructing its runtime also started Better Auth's schema introspection, from the edge.
- **Then the page did it again**, next to the database: `operatorPage()` repeated all six statements and added a
  seventh (step-up freshness); on a full render or `router.refresh()` the layout did it a third time.
- **Every link in view was prefetched through that check.** A dynamic page with no `loading.js` gives a prefetch
  nothing to keep, yet each one passed the proxy: opening Orders sent 1 navigation and 13 prefetches — 63 statements,
  10 of them writes to the same `session_activity` row; Clients 68.
- **Nothing showed until the server had answered.** With no loading boundary, a click on a section waited for the
  whole page before the router changed anything: the rail's pill, the URL and the page all moved together, late.
- **Reads that grew with the page.** Rates read three statements per open route obligation, in a row (up to 300);
  the Desk read its queue twice per refresh (layout and page) and its strip in six round trips where two suffice.

## 2. Decision

### 2.1 The proxy reads no database
It classifies the host, sets the CSP nonce and the security headers, and on a session-gated path turns away a request
that carries **no session cookie for that surface** — sign-in for a page, `401` for anything else — using Better Auth's
own optimistic helper (`getSessionCookie`, wrapped as `carriesSessionCookie`). It opens no pool and builds no Better
Auth instance (`hostConfig()` instead of `getRuntime()`); its unit test runs with no `DATABASE_URL` at all. On the
public host a session-gated path is refused whatever cookie it carries: cookies are host-only, so none belongs there.

### 2.2 The check that decides runs where the data is, once per request
Every page, route handler and server action already read the session itself (`operatorContext` / `clientContext`,
`requireOperatorSession` / `requireClientSession`), and every command authorizes again inside its own transaction
(`authorizeOperator`: session still open, roles re-read, step-up). That is now the only session check, and it is
cheaper:

- Better Auth reads the session and its user in **one** statement (`advanced.database.joins`, the framework's own
  option — no session code of ours replaces it, SECURITY §2.0).
- The guard reads everything INRP2P decides on — surface, account status, expiry, idleness, MFA enrolment and
  verification, step-up freshness, roles and grants — in **one** statement.
- `session_activity` is written at most once a minute (`ACTIVITY_WRITE_INTERVAL_SECONDS`). The idle timeout counts from
  the recorded activity, which can only be older than the real one: a session ends at most a minute *earlier* than 30
  minutes of inactivity, never later.
- React `cache` makes it one read per request: the layout, the page and anything rendered for the same request share it.
  `cache` is scoped to one server request, so nothing about one request or operator reaches another.

A page that finds the session over sends the person to sign in; on the client host the proxy hands it the path they
asked for (`x-inrp2p-return`, always the proxy's own value, checked again with `safeReturnPath`), so they still come back.

### 2.3 A section opens on the click
`(operator)/loading.tsx`, and one per section with records (orders, clients, traders, desks), draw the page frame in
placeholders. The router prefetches that static shape with each link and shows it on the click, so the rail and the
masthead move at once and the page arrives into its own shape. It holds no figure and no heading: a number on the desk
is either the server's current one or absent. A change of a page's own query (a tab, a period, a selected row, a
search) does not show it — Next keys loading boundaries without search params — so figures stay on screen until the new
ones are read, and the clicked tab or row says it took the click. Prefetches render only the shape: they read nothing.

React reveals a page no sooner than 300 ms after its loading shape appeared (it never flashes content), so on a
loopback server a section takes about that long. In production the answer from `iad1` takes that long anyway.

### 2.4 Reads that do not grow with the page
Route positions: two statements for the page (`obligationsRemaining` — the one formula, which `obligationRemaining`
now uses for a single obligation too — and every settlement at once). The queue's three reads go out together; the strip
reads the IST day alongside what does not depend on it (two rounds, not six); the layout's queue and clock are the Desk
page's own (`_desk/reads.ts`); the operator's name comes with the session; Traders reads each trader's standing at once.

## 3. Consequences

- Measured on the built app (`origin/main` 21b7539 against this change, one seeded database, one script; top-level
  statements from `pg_stat_statements`, i.e. round trips; first visit, so the prefetches the page triggers count):

  | | before: statements · writes | after: statements · writes |
  |---|---|---|
  | Orders (1 navigation + 8 prefetches) | 63 · 10 | 4 · 0 |
  | Clients (1 + 9) | 68 · 11 | 3 · 0 |
  | Exceptions | 29 · 4 | 6 · 0 |
  | Rates | 59 · 3 | 14 · 0 |
  | Desk | 23 · 2 | 12 · 0 |
  | Desk refresh (`LiveRefresh`, every 20 s: layout and page) | 43 · 4 | 14 · 0 |
  | Rates, full load | 67 · 3 | 20 · 0 |

  The proxy's share is zero and prefetches read nothing; the session costs two statements, and a write once a minute.
  On a click the rail and the section's shape change in 16–18 ms, before the server is asked (before: nothing changed
  until the page had arrived). On loopback the page itself then lands at 190–330 ms — React's 300 ms reveal; before, at
  25–80 ms, because a loopback server pays none of the distances above. In production the edge alone cost five round
  trips across the Atlantic (≈450 ms from Frankfurt, ≈950 ms from Mumbai, more with a new TLS connection to Neon) before
  the page began; that is gone.
- The proxy's bundle traces 146 files (was 555): no `pg`, no Kysely, no Better Auth instance.
- A request that carries a stale or forged desk cookie reaches the page, which refuses it exactly as before (sign-in,
  or `401`/`403` from a route). The built-app test checks both, and that no page renders without MFA.
- Budgets that fail when this regresses: `packages/identity/test/session-cost.int.test.ts` (two statements, a write at
  most once a minute, none for no session), `packages/desk/test/read-cost.int.test.ts` (route positions in three
  statements whatever the number of obligations; the queue's and strip's statements in flight together),
  `apps/web/test/proxy.unit.test.ts` (the proxy with no database), `apps/web/e2e/navigation.spec.ts` (a section opens
  with the server's answer held back; a tab keeps the page; one request per click; every section within budget).

## 4. Addendum (2026-10-31): the proxy's own start, the workspace's frame, the public pages, the robot

A production-focused audit of the public site and the client app, after §1–§3. Production was down for the whole audit
(the Neon project over its quota), so the only production figures are the outage's own; everything else was measured
against the built app (`next start`, the visual fixture world, `pg_stat_statements`), on a Pixel 7 profile with the CPU
slowed four times, through a TCP proxy shaped like a phone in India reaching Vercel (`apps/web/e2e/netsim.ts`: two
last-mile round trips to open a connection, one per request, and the Mumbai → `iad1` round trip for everything the
edge cannot answer). The proxy is a model, not India; the figures it uses are stated there.

### 4.1 The proxy still reached the database — through its own start
§2.1 made `proxy.ts` read no database, but Next 16 runs the proxy on the Node.js runtime and registers instrumentation
there too (`build/templates/middleware.js` → `ensureInstrumentationRegistered` → `register()`). `register()` ran the
production start-up check, whose database half opened a connection to Neon and sent a statement — from the edge region
nearest the visitor, on every cold proxy: TCP, the TLS request and handshake, the login and the statement, about seven
round trips (≈0.6 s from Frankfurt, ≈1.3 s from Mumbai at §1's figures) before the proxy could classify a host. And a
database the proxy never reads could take every surface down: during the outage every request to `www.inrp2p.com`,
public pages included, spent 1.85–2.0 s and answered `500 MIDDLEWARE_INVOCATION_FAILED` (measured from Europe, five in a
row), while `favicon.ico`, which skips the proxy, answered in 0.13 s.

Decision: the check keeps both halves and moves one. The configuration half still runs in `register()`. The database
half (`databaseStartCheck`) runs before the first statement a process sends: `getRuntime()` gates both pools on it
(`createDb(pool, { ready })`, Kysely's lazily resolved pool), so nothing — not a session read, not a command — reaches the
database until it has passed, and a failed check still exits the process before anything of the application's is sent.
A process that never uses the database (the proxy, a public page) never checks it. A flag set by the proxy's module was
rejected: `next start` registers instrumentation lazily on the first request, after loading the proxy, so the flag would
have switched the check off for a whole self-hosted server. Pages that only need host names read `hostConfig()`, not
the runtime, so the public pages and the sign-in page no longer build pools or Better Auth instances.

### 4.2 The public pages stay rendered per request
Their HTML carries the per-request CSP nonce, and it has to: Next 16.3 sends a page's data as inline scripts, which a
strict policy allows only by nonce or hash. A cached page would replay one nonce to everyone (no nonce at all);
experimental SRI hashes only the external scripts; and a hash of each inline script would have to be in the header
before the page is rendered. So the HTML is not cached and the CSP is unchanged. What changes is that the public pages
no longer touch the database anywhere — not in the proxy, not in their function — so a cold start does not wait for
Neon and a database outage no longer takes the public site down. Their server time is small (TTFB 5–16 ms on loopback);
the cost a visitor in India pays is the round trip to `iad1` (≈190 ms on every page view). Rendering the public segments
nearer (a `preferredRegion` of their own, now that they need no database) is a deployment decision left open here.

### 4.3 The client workspace reads once, together
- Who is asking is one statement (`workspaceAccess`: the user, their membership and its client joined; all unique), and
  it is read once per request: `clientContext` holds the frame's `workspaceContext` to the Exchange's gate instead of
  reading it again, and Exchange, Bank & wallets and Account no longer read it a third time for the email.
- The frame's own reads — inbox, payment hold, the trader's standing with its desk (one join), desks dealt with — go out
  together (`server/workspace-frame.ts`): one round trip, not five.
- The Exchange screen reads the destinations (banks and wallets) and the latest request together, and a quote's
  destination and network fee together.

Measured on the built app: an Exchange load (with the prefetches it triggers) 22–23 → 17–18 statements; a click from
History to the Exchange 16 → 13. With the database 3 ms away, as `iad1` is from Neon, the Exchange's whole response took
39 → 29 ms (cold) and 42 → 32 ms (warm); 10 ms away, 121 → 81 ms and 125 → 84 ms — about twelve database round trips in
a row before, seven and a half after. Budgets: `packages/portal/test/read-cost.int.test.ts`,
`apps/web/test/workspace-frame.int.test.ts`. No index was added: each of these reads is served by a unique key or an index that
exists (`client_user_user_id_key`, `client_notification_unread`, `trader_profile_client_id_key`, `desk_trader_id_key`,
`desk_client_client_idx`, `bank_account_client_idx`, `crypto_wallet_client_idx`, `trade_request_client_idx`,
`quote_request_idx`, `quote_network_fee_pkey`), and the slowest of the seventeen took 0.31 ms (`pg_stat_statements`):
the cost was the round trips, not the plans.

### 4.4 The robot starts in steps
On the phone profile the live robot used to start in one task of 330–338 ms (135 ms on a desktop), at about the moment
people start to touch the page: the figure's geometry, the renderer, the studio's reflections and the programs, all at
once. It now starts a step per task — the display's frame rate, the body, the arms, the head, the headset, the renderer
and reflections, the programs — the same parts in the same order (`figureSteps`; `buildFigure` still builds at once for
the poster scripts). Measured in a GPU-backed Chromium: the robot's own blocking time 280 → 34–50 ms, its longest task
330–338 → 84–100 ms (phone profile); 85 → 0 ms with no long task (desktop). The home page's total blocking time 333–353 →
92 ms (with a GPU), 353 → 265 ms (without one, where the robot stays the poster). Frames at rest and while scrolling held
16.7 ms at the 95th percentile on this GPU before and after.

The robot also stays the still image on a connection the browser rates 3G or slower (its code is about 150 KB
compressed), production builds skip three's per-program shader logs (synchronous calls into the GPU process), and a
device whose GPU cannot keep up hands back to the still image by itself: `governor.ts` watches the robot's frames against
the display's own (measured before the robot drew, so a 30 Hz battery-saving cap is not mistaken for a slow GPU), steps
the pixel ratio down a quarter at a time to one, then shows the poster. A device that keeps up is never touched (the
e2e test checks the full pixel ratio is kept, and plays a slow GPU to see the poster come back).

### 4.5 Found, not changed here
On a cold load of the Exchange the workspace's loading shape (`(client)/loading.tsx`) paints first and the page arrives
in the same response a few milliseconds later; React 19.3 then reveals a streamed boundary no sooner than 300 ms after
the shell's first frame. On the 4G profile the heading arrives at ≈635 ms and is shown at ≈995 ms (LCP ≈1.07 s instead of
≈0.84 s); it is the same on `main`. The loading shape is §2.3's decision for clicks; changing how a full load uses it is
left to its own change (made in the follow-up at the end of this section).

On Slow 4G a cold search page is drawn before Geist arrives (`font-display: swap`), and when it does a line re-wraps: in
CI a page's onboarding note gained a line 1.8 s in and everything under it moved 17 px (CLS 0.14 on two of three loads;
none on a Mac, whose fallback happens to wrap the same). A stand-in for Geist scaled to its width (Arial at 102 %) was
tried and did not remove it in CI; it would not reach Android, whose fallback is Roboto, either. What removes a swap is
not drawing the fallback at all — `font-display: optional` with the fonts preloaded — and that shows a first slow view in
the system's face instead of Geist. That trade is the brand's to make, so the Slow 4G budget prints layout shift rather
than holding it, and the 4G budget holds it.

#### Follow-up (2026-10-31): a full load draws the page
Traced on the 4G profile: the Exchange's whole HTML — frame, loading shape and page — is in the browser by ≈390 ms; its
six stylesheets arrive at ≈640 ms. The parser stops at its first inline script until they land, and when they do the
browser draws a frame first (the frame and the shape) and reads on after it. React's shell script marks that frame
(`$RT`), so when the page's reveal (`$RC`) runs at ≈705 ms it is held to ≈1000 ms. On a warm load the stylesheets are
cached, the parser reaches `$RC` before any frame, and the page is shown at once: the hold was a cold load's alone.

Decision: the workspace's layout puts `<link rel="expect" href="#page-head" blocking="render">` in the document's head,
and `PageHead`, which every workspace page opens with (the desk's `DeskHead` is one), carries that id. Chrome draws
nothing until the heading has been read; the parser then runs on through the page to `$RC` in the same breath, so the
first frame is the page — no loading shape, no hold. Clicks are untouched: a link holds rendering only while the
document's own head is being read, so on a client navigation it does nothing, and the shape opens the section on the
click (§2.3). Browsers without `expect` (Safari, Firefox) draw as before. Every workspace page reads only the database,
in parallel with the layout, so its heading follows the frame by a few database round trips, never a call elsewhere.

Measured with the probe behind `mobile-perf` (Exchange, Pixel 7, CPU ×4, medians of 5 loads, 8 for the chosen one):

| | 4G cold: heading shown / LCP | 4G warm LCP | Slow 4G cold: heading shown / LCP | Slow 4G warm LCP | HTML |
| --- | --- | --- | --- | --- | --- |
| before | 999 / 1084 ms | 344 ms | 1592 / 1820 ms | 444 ms | 8.4 KB |
| `experimental.inlineCss` | 565 / 752 ms | 504 ms | 1035 / 1592 ms | 816 ms | 110 KB |
| `expect` until the document ends | 704 / 872 ms | 496 ms | 1333 / 1832 ms | 608 ms | 8.4 KB |
| **`expect` until the page's heading** | **703 / 880 ms** | **352 ms** | **1335 / 1832 ms** | **456 ms** | 8.4 KB |

The suite itself, before → after (medians of 3, CPU ×4): the Exchange's cold LCP 1100 → 856 ms on 4G and 1852 → 1828 ms on
Slow 4G, its heading shown 300 → 47 ms and 301 → 48 ms after reaching the document; warm LCP 352 → 348 and 472 → 464 ms.
A click from History to the Exchange drew the shape 85–96 ms after the click and the page 427–441 ms after it, before
and after (554 → 555 ms to the heading, as the suite times it). In 31 of 32 loads `$RC` ran before the first frame; the other was a warm load where a cached script ran in the
middle of the page, which was then held as before — never later than before.

Rejected:
- `experimental.inlineCss`: no stylesheet to wait for, so no hold, but the Exchange's stylesheets are 51 KB compressed
  and Next inlines them twice (in `<style>` and again in the page's data): every document grows from 8.4 to 110 KB,
  cached stylesheets or not, and warm loads lose 160 ms on 4G and 370 ms on Slow 4G. It applies to every page.
- Holding the first paint until the document ends (an id no element has): the same on a cold load, but on a warm load
  the document ends only after the cached scripts it starts have run (hydration), and the first frame moved from 344 to
  496 ms.
- Moving the loading boundary: whichever boundary the page streams into, React writes the page outside the shell (it is
  over the 12.8 KB React inlines) and reveals it with `$RC`, so the frame the stylesheets' arrival draws comes first.
- Clearing React's `$RT` from a script of our own: it works, but it edits React's private runtime and still shows the
  shape for a frame.

What is left: on a cold load the LCP is now the page's lede, recorded when Geist arrives — the fonts are requested only
once the first frame lays out text (≈780–870 ms on 4G, ≈1.8 s on Slow 4G), so on Slow 4G the heading shows 260 ms sooner
but LCP did not move. Preloading the fonts would start them with the stylesheets; it is the same trade as the swap
above, so it stays with that decision.

### 4.6 Budgets that fail when this regresses
`apps/web/test/production-start.unit.test.ts` (no statement before the check, one check per process, a failed check
sends nothing), `apps/web/test/robot-governor.unit.test.ts`, the read-cost tests above, and `apps/web/e2e/mobile-perf.spec.ts`
(project `mobile-perf`; the CPU calibrated per machine to an M1 slowed four times): the home page, a search page, the
client's sign-in and the Exchange, three cold and three warm loads each on the 4G and Slow 4G profiles, held to TTFB,
LCP 2.5 s, CLS 0.1 (4G; printed on Slow 4G, §4.5), and — generously, because CI's runners moved the same build's home
page between 388 and 858 ms of blocking time — total blocking time and a tap answered within 500 ms, both judged on the
fastest of the runs (a busy machine only adds to them; a regression is in every run); the Exchange's heading shown within
200 ms of reaching the document, cold and warm (React's hold is 300 ms: §4.5's follow-up), the hold's link in the head
and its target in the page; one request per click inside the workspace, and a click that draws the section's shape
within 500 ms with the server's answer held back; and, where the browser has a hardware GPU, the robot's start
(no task over 200 ms), its frames at rest and scrolling (95th percentile under 25 ms) and its hand-back to the poster.

## 5. Addendum (2026-11-23): a database that does not answer is not a wrong configuration

§4.1 kept the database half of the start-up check and its rule that a failed check exits the process. Since then the public
pages read the database again (the rate guides' `marketReading`, the masthead's `/api/market-rate`, the trader page's
islands), and on Vercel one process serves many requests at once. On 2026-11-23, between 11:06 and 11:10 UTC, four of about
fifteen cold starts logged `the database could not be checked (08P01)` — Neon's pooler not answering for a moment — and
exited: every request in flight on that process answered Vercel's static `500`, `inrp2p.com/traders` and the home page
among them, and the reload a second later, on a new process, worked. The owner saw it as "the link falls, then works".

Decision: the check tells the two kinds of failure apart (`databaseStartCheck`).
- **An answer that is wrong** — another schema version, the migrator's or a superuser's login, a test permit, or the
  database refusing the check itself (SQLSTATE classes 28, 3D, 42) — still stops the process before anything of the
  application's is sent, as before.
- **No answer** — a connection refused, reset or timed out, the pooler's `08P01`, a database starting or over its
  connections — is asked again after 150, 450 and 1,000 ms. If it still does not answer, the statement waiting on the check
  fails with the reason in the log, the process stays up, and the next statement checks again. A public page that reads
  the database only for a rate draws itself without it, as it was built to.

Tests: `apps/web/test/production-start.unit.test.ts` (a refused login stops; a moment's `08P01` is retried and nothing stops;
a database out of reach fails the statement, keeps the process, and the next statement checks again).

## 6. Addendum (2026-11-30): only a move between pages is animated

Since 2026-11-28 the workspace's pages flow into each other: the client layout wraps a page in
`<ViewTransition default="ix-page">` (`PageTransition.tsx`). React animates such a boundary on **every** transition that
changes what is inside it, not only on a move, and a view transition is not free: while it runs the page is a picture
that takes no taps, and whatever arrives next is committed after it.

Measured on the built app (the visual fixture world, a Pixel 7 profile; Chrome's headless shell and full Chrome, with and
without a GPU):

- **A full load started one** 150–350 ms after the navigation began — right after the first paint — of the whole page,
  for hydration, which changes nothing: 280–480 ms as a picture, and on the Exchange at a desk's width two in a row.
  Where the browser was slow to capture the page (the first load of a fresh browser; every load on CI's runners) the
  transition waited for the browser's own limit, four seconds (`Transition was aborted because of timeout in DOM
  update`), and for those seconds the page drew no frame.
- **A move started two**, one after the other: the section's loading shape, then the page arriving into it — the old page
  left, the shape rose, left again, and the page rose. About half a second each.
- **A refresh started one** (`router.refresh()`, so every action's answer and every live read that redraws the page): the
  whole page out and in for a figure that changed.
- CI had said so since that day: `mobile-perf`'s History → Exchange went from 1,050 to 2,055 ms (the tap lands three
  seconds into the freeze and waits for a frame). `main` was red for other reasons, and it was not read.

Decision: the class is keyed by a transition type. `instrumentation-client.ts` names every move the router makes
(`onRouterTransitionStart` — Next.js calls it inside the move's own transition: a link, `router.push`/`replace`, back and
forward) as `ix-move`, and the boundary's class is `{ 'ix-move': 'ix-page', default: 'none' }`. With `none` React starts
no view transition at all.

- A full load: none. The page is shown the frame it arrives, as §4.5 asked.
- A move: one — the click's. The page then arrives into its shape without a second one.
- A page's own updates (a refresh after an action, a live read) are shown as they arrive; what should move there is the
  thing that changed, which is the page's own business.
- Back and forward are named too and stay as they were, unanimated: React commits a `popstate` at once, as the browser's
  own back gesture expects.

| | before | after |
|---|---|---|
| full load | 1 (2 on the Exchange at a desk's width) | 0 |
| a link, `router.push` | 2 | 1, `ix-move` |
| back, forward | 0 | 0 |
| `router.refresh()` | 1 | 0 |

History → Exchange on the 4G profile, click to heading (this machine, CPU ×2.75): 1,031–1,033 ms.

Budget: `mobile-perf` — a full load starts no view transition, a move between pages starts exactly one, of that type.

Also here: the frame of §4.3 reads five things since Bring a bhai (ADR 0039: whether the programme is on, for the account
menu) — still together, one round trip; `apps/web/test/workspace-frame.int.test.ts` holds five statements in flight.

## 7. Addendum (2026-12-02): a cold start loads only what the request uses

The owner: on its first opening the site takes so long, on a dark screen, that one wants to close it. Measured in
production at 15:11Z after ~13 idle minutes: the home page's first byte in 3.2 s, the next ones in 0.4 s. In a browser the
edge answers at once (103 Early Hints, 136 ms) and the page itself arrives at 2.9 s, its styles after it, the first frame at
3.5 s: until then the screen is whatever was there before. A warm request has the whole page in 0.5–0.7 s.

Every page and route is one function (9.97 MB compressed, `iad1`), and the proxy is a Node.js process of its own in the
visitor's region. On the Hobby plan neither is kept warm: an instance stops after a few idle minutes, and Vercel keeps
production instances warm only on paid plans. So the first person after a quiet spell starts two processes, one after the
other — the runtime log of that request shows the proxy's `register()` done at +1.06 s and the page function's at +2.40 s —
and with real traffic as thin as it is today, that person is most visitors.

What a cold process evaluated before it could answer was mostly code the request never used:

- `register()` (the production start-up check, §4.1) imported the whole `@inrp2p/adapters` index for the configuration
  contract — with it Playwright (6.4 MB; 345 ms to load on this Mac), the model's SDK (160 ms) and every other adapter.
  In the proxy and in the function, on every cold start, for a PDF printer production has not configured and a model
  asked a few times a day.
- The public pages' market (home, the rate API, the quote link, the traders' pages) read the database through
  `getRuntime()`, which builds both Better Auth instances — and `@inrp2p/pricing` imported the `@inrp2p/identity` index for
  two helpers, so the auth library (a 480 KB chunk) was loaded for a stranger either way. §4.1 had taken the public pages
  off the runtime; the live market brought them back.
- The `@inrp2p/outbox` index exported the queue's installer, so graphile-worker — and through cosmiconfig the TypeScript
  compiler, 20 MB — shipped in the function of a web app that only enqueues rows.

Decision: an index exports what its users load on every request; a heavy part used by one path has an entry of its own.

- `@inrp2p/adapters/chromium-pdf`: the Chromium printer, for the receipts route and the worker. `@inrp2p/adapters/production`:
  the configuration contract alone, which `production-start.ts` imports. The model's SDK is loaded with the first question
  (`AnthropicRobotMind`), and a failed load is tried again with the next.
- `server/database.ts`: the database handles without the rest of the runtime. `getRuntime()` takes its handles from it (one
  application pool and one auth pool per process, whichever is asked first); a page that only reads asks `appDatabase()`.
- `@inrp2p/identity/command`: `operatorCommand` and `actorLabel` without the auth library, for pricing and routes.
- `@inrp2p/outbox/install`: the queue's installer, for the migrator, the drills and the test worlds.

Measured on the built app, a fresh process per sample, routes loaded by their first request as on Vercel (local
`next start` otherwise preloads every route at start), median of five, this Mac:

| | before | after |
|---|---|---|
| a cold proxy: `register()` and the proxy module | 195–376 ms | 79–97 ms |
| `/`, first request | 454 ms | 317 ms |
| `/sign-in`, first request | 370 ms | 246 ms |
| `/exchange` signed in, first request | 569 ms | 414 ms |
| the home page's server chunks | 1,663 KB | 907 KB |
| the function's traced files | with TypeScript (19.9 MB) | without |

What a warm request does is unchanged. Vercel's instances are slower than this machine — production's cold first byte is
several times the figures here — so the saving there should be larger in milliseconds; it is to be measured after the
release, the same way as above (a first request after ~15 idle minutes, and the runtime log's `register()` times).

Left open:

- A process still starts for the first request after an idle spell. Pre-warmed production instances (a paid plan), or a
  request every few minutes from the worker, would keep one running: the owner's decision.
- `/lp/traders` and `/q/[token]` still load Better Auth, through `@inrp2p/quotes`, which imports the identity index.
- Playwright still ships in the function (the receipts route imports the printer), unevaluated unless a PDF is printed.

Budget: `packages/adapters/test/cold-start.unit.test.ts` (the index and the contract load neither Playwright nor the SDK),
`packages/outbox/test/index.unit.test.ts` (enqueueing loads no part of graphile-worker),
`packages/adapters/test/robot-mind.unit.test.ts` (no client before the first question).

## 8. Addendum (2026-12-02): the worker keeps the site warm

The owner took the free way §7 left open: the worker asks the web app for an answer every three minutes, so a process is
already running when a person arrives. Pre-warmed production instances (a paid plan) remain the other way; Vercel's
settings and plan are unchanged.

**A proxy and two functions, not one function.** §7 counted one function for every page and route. After an idle spell a
process starts for the first request that needs it, one for each part the request passes: the proxy, then the function
that draws pages (`/sign-in`, `/`, `/exchange` and every other page) or the one that answers route handlers
(`/api/health/live`, `/api/market-rate`, the sitemap). A request warms only the parts it passes: after
`/api/health/live` had started its function, `/sign-in` started another 5 s later, and `/` right after `/sign-in`
answered warm; after a visitor's `/api/market-rate` had started the route handlers' function, `/api/health/live`
answered warm. The proxy runs where the request entered Vercel (§1): a redirect it answers alone carries `x-vercel-id:
fra1::…`, a function's answer `fra1::iad1::…`, and on one open connection through `fra1` its redirect came 10–25 ms
after a static file did (0.054–0.076 s against 0.039–0.055 s, one outlier aside), where a trip to `iad1` and back takes
~90 ms. Requests through `sfo1` and through `fra1` each started a proxy of their own; `arn1` used `fra1`'s.

**The idle window, measured first** (production, the release of §7, 2026-12-02 16:05–16:47Z, from Europe through
`fra1`). Each part asked on its own — `app.inrp2p.com/` (a 307 the proxy answers alone), `/api/health/live`, `/sign-in`,
then `inrp2p.com/` — once, and again after an idle spell. A process that starts for a request prints `register()`'s
warning once in the runtime log, so each answer below is known cold or warm, not guessed from its time. Idle is counted
from the last request anyone sent to the same part (the request log); first byte in seconds:

| idle | proxy | `/api/health/live` | `/sign-in` | `/` right after |
|---|---|---|---|---|
| none (the release's first requests) | cold 0.39 | cold 0.56 | cold 1.65 | warm 0.46 |
| 3 min 14 s | warm 0.16 | warm 0.33 | warm 0.32 | warm 0.35 |
| 5 min 13 s | warm 0.19 | warm 0.30 | warm 0.42 | warm 0.33 |
| 6 min 13 s | cold 0.82 | cold 1.01 | cold 1.68 | warm 0.65 |
| 7 min 13 s | cold 0.53 | cold 1.07 | cold 1.44 | warm 0.61 |

The release before it was cold after 6 min 12 s too. The probe after 12 minutes found everything warm, because a person
had come 50 s before it, after 11 minutes of silence — and their first requests were the cold ones: `/` started the
proxy and the pages' function, the converter's `/api/market-rate` the route handlers'. That person is who this addendum
is for. An idle process is stopped between 5¼ and 6¼ minutes, so the worker asks every 3 minutes
(`SITE_WARM_INTERVAL_MS`, default 180000): more than two minutes inside the window.

**What it asks.** Two addresses on the client host, through the proxy, neither reading the database nor recording
anything: `/api/health/live` (the route handlers' function) and `/sign-in` (the pages' function — the one that draws
`/`, `/exchange` and every other page). Never `/` or a public page: their requests are read as visits. Never `www`: it
answers 308 before anything runs. The host is `CLIENT_BASE_URL`'s, which the worker already has: one deployment answers
every host with the same proxy and functions, and a worker release keeps the stack's template, so a setting of its own
would not reach the worker without a stack update.

**What it covers, and what it does not.** The worker runs in AWS us-east-1, so its requests enter Vercel at `iad1`.

- Both functions, for every visitor: pages and routes run in `iad1` wherever the person is, so the first one after a
  quiet spell no longer waits for the pages' function to start (cold 1.44–1.68 s, warm 0.28–0.42 s, from Europe) or for
  the route handlers' (cold 0.56–1.07 s, warm 0.30–0.33 s).
- The proxy only for people whose requests enter at `iad1`. People in India enter at `bom1` (every request from India in
  the request log that day), and after a quiet spell there their first request still starts a proxy near them (in
  `bom1`, or the nearest region the Hobby plan runs it in; Vercel does not list them): from Europe a cold proxy answered
  in 0.39–0.82 s and a warm one in 0.16–0.20 s. Only a request that enters at `bom1` keeps that one warm — from a
  machine in India, not from this worker.
- Not a page's own code: a process loads a route's code with its first request, so the first `/` in a warm process took
  0.46–0.65 s and later ones 0.33–0.35 s. Nor the first request after a deploy, until the worker's next round, nor a
  second instance Vercel starts when requests arrive together.

**Cost.** Two requests every three minutes: 960 a day, about 29,000 a month against the Hobby plan's 1,000,000
invocations, the larger of the two one render of the sign-in page; no database, no queue row. The worker's log has one
line at start (`site warm: every 180 s, …`) and then only failures: when one starts, about once an hour while it lasts,
and when it ends. The requests carry the user agent `inrp2p-worker (site warm)`.

**Release.** The worker image only (CloudShell, as usual); nothing to set. Outside production, or towards a host that is
not public (the image checks' `app.inrp2p.example`), it never sends a request. `SITE_WARM_INTERVAL_MS=0` switches it
off; the worker's task definition has no such variable today, so that takes a stack update with the template — or the
previous image.

Tests: `apps/worker/test/site-warm.unit.test.ts`.

## 9. Addendum (2026-12-22): a word in Hindi says so, and a page's styles are its own

Every page became one wall (DECISIONS D-47, second step), and the Exchange missed §4.6's limit for the first time since
§4.5: on a phone its heading was shown 209–231 ms after it had been read, against 200. The frame was traced; two causes,
and neither was the page's size.

**One word sent the browser through every font of the system.** The round stamp prints चुकता beside its English words.
Until our letters arrive the browser needs a face of the system's for it, and nothing said the word was Hindi, so it
asked them all (`FontCache::FallbackFontForCharacter`): 84–93 ms of a layout of 112–121, longer than the rest of the
page together. With `lang="hi"` on the word it goes straight to a Devanagari face and the search is gone. The rule that
follows: **Hindi text has an ancestor whose `lang` says so** — the word itself where the page around it is English (the
stamp, a sign), the bar and the notices of the workspace in the chosen language. A screen reader needs the same mark to
read it in its own voice. In Hindi, a workspace page ran 6–11 such searches before; now it runs none.

**A page read styles of pages it is not.** `cssChunking: 'graph'` weighs a request against styles nobody uses; at 30 KB a
request the Exchange read the kit's receipt, quote and settlement parts and the trader's papers. At 12 KB it does not:
its styles went from 38.8 to 33.3 KB compressed, sign-in's from 31.2 to 26.2 KB, and the files from 12 to 13 and 8 to 9.
Lower was tried (9, 7.5 and 6 KB): 6 KB cut the Exchange to 32.9 KB but in 19 files, and its largest paint came 160 ms
later on Slow 4G.

**A page that is not there travels inside every page that is.** Next sends `not-found.tsx` with each page it could stand
in for, drawn. The workspace has its own now (Bhai at his window, in the person's language), and drawn on the server it
put 14 KB into every page's HTML and one more stylesheet in front of its first paint. It is a part fetched on demand
(`_window/Lost.tsx`), so a page carries its name and nothing else.

| Exchange, Pixel 7, CPU ×2.75, medians of 3 | 4G cold: heading shown / LCP / blocked | Slow 4G cold: heading shown / LCP / blocked |
| --- | --- | --- |
| the word unmarked | 215 / 924 / 82 ms | 209 / 1680 / 77 ms |
| **the word marked** | **125 / 824 / 0 ms** | **127 / 1660 / 0 ms** |

Rejected: the five Hindi words' file inside the stylesheet as a `data:` address. It would arrive with the styles, but the
policy's `font-src 'self'` refuses it, and a header is not loosened for a word. The file itself is now those words and
nothing else, 4 KB instead of 8.7 (`packages/ui/scripts/subset-fonts.py`).
