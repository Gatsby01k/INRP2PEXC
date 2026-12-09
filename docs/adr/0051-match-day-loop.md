# ADR 0051 — The match-day loop: SuperCricket in search, in Telegram chats, and a prize that is sold through us

Status: **Proposed** — the owner, 2026-12-06, asked for one idea "под ту игру и крикет что мы сделали и развиваем и также
этим seo качнуть и чтобы быстрее деньги заработать со всех"; shown the loop below as one table of actions, "Да, делай
PR". No migration (schema stays 68). No new secret and no new switch. The worker's image changes (the words and buttons
of the prize note). Two steps are the owner's alone, in Telegram: registering the game with BotFather, and one press of
**Set up the bot** on the desk. Nothing is staked and nothing is drawn by lot; ADR 0050's prize rules are untouched.

## 1. Context

ADR 0048–0050 made SuperCricket a daily contest with a table, an Orange Cap, India's match days and a prize day — and
kept all of it out of reach of the two places people come from. The game's page was on the app's host and marked
`noindex`: a search for "India vs Sri Lanka" or "cricket game" could not find it. It was shared only as a link from one
person to another. And a winner who was paid in USDT was left at "See it": the one thing INRP2P is for was a step the
game never offered.

India plays fourteen matches this season (`content/match-days.ts`), the first on 2026-12-13 with 500 USDT on it.

## 2. Decision

One loop a match: **search → the game → a chat's own table → a prize → rupees through INRP2P**.

### 2.1 The game's public page
`inrp2p.com/supercricket` is a page of the public site (`content/site.ts`, `game: true`): the game's ground with its
heading and words rendered on the server, the way into the game, today's table, how a prize day pays and what the prize
is in rupees at the market's rate now, the next match, every match of the season, then the page's sections and
questions. It is indexed, in the sitemap, `llms.txt` and the footer like every guide.

The same path on the app's host is still the game for somebody with an account, and still `noindex`. Two routes cannot
own one path, so on the public host the page is rendered from `/lp/supercricket` by a rewrite in the proxy, as `/` is
from `/home` and `/traders` from `/lp/traders`; the inside is not a second address (308 to the one it has). A friend's
link (`/supercricket/c/<code>`) still goes to the app's host.

The table and everything else read from the database stand behind a boundary with a time limit: the ground, its words
and the way into the game never wait for the database and never fail with it. Names on the public table are words, not
links — a friend's page is not for a search engine.

### 2.2 A page for every match
`inrp2p.com/supercricket/india-vs-sri-lanka-1st-odi-delhi-2026`, and one for each match the fixtures list
(`content/cricket.ts`, built from `INDIA_MATCH_DAYS`; a Test's five days are one page). The words are templates filled
from the fixture and the prize list:

- **before the match**: when and where it is, what the day's best share if it is a prize day, and today's game;
- **on the day**: India and the rival as two buttons that open the game batting for that side, the fans' runs, the table;
- **after it**: how each side's fans batted, the table of the day (the winners, once the desk has closed a prize day), or
  each day's Orange Cap for a Test.

A page that does not exist cannot be linked: the season list and each series' links are made from the same fixtures. A
path under `/supercricket/` that is neither a match nor a friend's link is the site's page-not-found.

**When a match's page asks to be indexed (2026-12-09).** From a week before its first day (`MATCH_INDEX_LEAD_DAYS`), on
the day and after; until then it says `noindex, follow` and is not in the sitemap. Measured on 2026-12-09, the pages of
matches still to come were 80–95% the same words (5-word shingles), and they were 14 of the sitemap's 32 addresses on a
domain Search Console had known for two weeks, with 22 of its 29 known pages left out of the index ("discovered" or
"crawled, not indexed"). A young site that offers a search engine a dozen near-identical pages teaches it to read the rest
of the site the same way. A week out, the page is what someone searching that match that week looks for; after the match
it holds how each side's fans batted. The pages themselves are there all along: the game's page lists the whole season,
and any match's link works whenever it is shared.

Every match's page says, in its fine print, its first section and its first question, that it is **not the live score**
but a game played on the day. It prints nothing from the ground.

### 2.3 The Hinglish page
`/cricket-game-khelo`, a guide like `/usdt-kaise-beche`: what the game is, how a prize is paid, how USDT becomes rupees.
Its first action is to play; the next prize day under its lede is read from the prize list.

### 2.4 What search is told
Each of these pages carries the site's structured data plus one `VideoGame` node (one id on all of them: what it is,
that it is played in a browser, that it is free) and a breadcrumb through the game's page for a match. No rating, no
offer, no price — and **no `SportsEvent`**: the match is somebody else's event, its date is our reading of a fixture
list, and a page that is a game must not present itself to a search engine as the event.

The copy guard (`test/site-copy.unit.test.ts`) reads the new pages and every template: no regulatory claim, no invented
figure, no bare number; a template may name only what a page fills in.

### 2.5 The game in Telegram
SuperCricket is the bot's **game** on Telegram's own game platform (`server/telegram-game.ts`):

- `/play` — or the word, or `t.me/<bot>?start=play` from the game's page — sends the game message in the bot's chat, with
  **Play** and **Play with friends**;
- `/play` in a group the bot was added to sends it there — the one thing the bot answers in a group;
- `@bot` typed in any chat offers the game to that chat (an inline query), without the bot being in it;
- under the game message Telegram keeps **that chat's own table**.

A press of Play asks the bot where the game is. It answers with the game's public page and a **pass** in the address's
fragment (`#tg=…`, never sent to a server): which Telegram person pressed Play under which message, until when, signed
with HMAC-SHA256 keyed from the webhook's secret under a name of its own. The page keeps the pass for that tab, cleans
the address and opens the game. An innings posted from the tab carries the pass, and after the server has counted the
runs from the swings — as for every innings — it puts them on that message's table (`setGameScore`), once the batter has
their answer. Only an innings that stands on its day counts.

The pass identifies no INRP2P account, opens no session and moves nothing. **No prize is paid from a Telegram table**: a
prize day is the game's own table and ADR 0050's rules.

While BotFather has no game of that name, `/play` sends a link that plays the same game, without the chat's table. The
desk's Telegram check reports the bot as needing its new setup until inline queries reach the webhook and the menu has
`/play`.

### 2.6 A prize that was sent
On the game's page a paid prize offers **Sell for rupees** — the Exchange in the sell direction with the prize's amount —
beside "See it". The Telegram note that a prize was sent carries the same button, and both notes say it in a sentence.

## 3. What does not change

Who wins what, when it is asked for and how it is paid (ADR 0050). The game, its balls and how runs are counted. The
app host's game page and the friend's link. The bot's alerts, the rate and Bhai's answers, which stay in its own chat;
nothing pressed or written in Telegram moves money (D-33). The security headers: the game's page is not framed by
anybody (`frame-ancestors 'none'`).

## 4. Consequences

- The site grows by two guides and fourteen match pages; the footer of every public page gains two links, so the public
  pages' visual baselines are re-recorded.
- **Telegram Web** opens a game inside a frame, which the site refuses. The phone and desktop apps open it in a browser
  view, where it plays. Loosening the header for one page was not taken.
- A score on a Telegram table is as trustworthy as an innings posted without an account: counted on the server, refused
  when no hand could have played it, rate-limited per Telegram person — and worth nothing but the table.
- The fixtures are a list in the code. A match that moves is a one-line change; its page moves with it.
- Next season's list replaces this one's; last season's addresses then answer page-not-found unless the list keeps them.

## 5. Not taken

A `SportsEvent` in structured data (§2.4). A live score or ball-by-ball text. A prize for a Telegram chat's table. A
Telegram Mini App, which would need its own sign-in. Paying prizes into an INRP2P balance: there is none (ADR 0019).
