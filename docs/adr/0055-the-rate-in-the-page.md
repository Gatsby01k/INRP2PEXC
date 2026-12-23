# ADR 0055 — The rate is the page

Status: **Proposed** (2026-12-23). Amends ADR 0025 §2.6 (where the market's reference shows on the public site) and
ADR 0051 §2.2 (a match's page in search). No migration. Nothing of pricing, the escrow, the ledger or a deal's states
changes.

## 1. Context

People look for USDT in rupees many times a day and are shown the price abroad: a converter takes one USDT for one dollar
and prints the dollar's rate. India's own market pays more (`/usdt-premium-india` measures by how much), and INRP2P reads
that market every five minutes (ADR 0053). The site has had the figure since the reference went live, on two guides and
the premium page — but not where anybody looking for it would meet it:

- the rate stood behind a streaming boundary. A person saw it appear; the HTML held a `₹ …` where the page is read first
  and the figure near its end;
- titles, descriptions and first lines were the same words every day, so a search result could not say the one thing it
  was searched for;
- the first screen gave a rate, not what somebody's amount comes to;
- assistants' crawlers run no script, and were sent a page whose title was in its body;
- in Hinglish, in which much of this is searched, there was a page on how to sell and none on the rate.

## 2. Decision

### 2.1 The page waits for its figure
A rate page is drawn once the market's reading is to hand, and the figure is in the HTML where it is read: in the first
line, on the sign, on the slip, in the table, in the answers. There is no placeholder. The wait is bounded — the market
1.2 s, everything beside it (the dollar, the last days, the premium) 0.7 s — and one reading serves a server for a
minute, so a visitor seldom waits at all. Without a fresh reference the page is its own words, as before: a slow or absent
database costs a page its figure, never the page.

**One page, one reading.** The browser asks for the rate again while the page is looked at, and the edge keeps that answer
for minutes (`/api/market-rate`), so the first one it gets is usually older than the page. The answer now says when it was
read (`at`), and a page keeps to its own reading until it is given a later one (`components/later-reading.ts`): a rate
page, the home page's first screen and the exchange's slip. Then the sign, the slip and the sum move together, and the
slip's clock is the reading's own. The words and the tables stay as the page was drawn; the table has its time beside it.

### 2.2 Its words name the figure
`SitePage.live` holds the sentences that change with the market: the title, the description, the first line and the first
answers, each with names a reading fills (`{rate}`, `{dollar}`, `{more}` …; `server/rate-figures.ts`). A sentence whose
figure is not known is not said: the next version is, and at the end the page's own words. What a search result shows,
what the page says and what is marked up for an assistant are one text, made in one place (`livePage`).

- A title and a description name **whole rupees, without a date**. A result may be shown days after it was read; `₹102`
  is still right then, where a figure to the paisa under yesterday's date would not be. The page itself has the paisa, the
  day and the minute. A seller's rupees are cut, not rounded: no search result says more than the page gives.
- **The dollar is spoken of only to a seller, and only while India pays at least 3% over it.** Below that it is not worth
  a sentence, and a buyer has nothing to gain from it.
- Every figure is the **market's**, never a price of INRP2P's, and the page says so beside it. A price exists only in a
  quote.
- The copy guard still allows no figure written by hand (`test/site-copy.unit.test.ts`): a sentence may only name one.

### 2.3 The sum is on the slip
Under the rate a visitor types what they have and reads what it comes to: a seller USDT into rupees, a buyer rupees into
USDT. The key under it carries that very deal into the exchange. Beside it, on the papers: what the dollar's rate leaves
out of 1,000 USDT, drawn to scale; the amounts people search for; the market's last seven days.

### 2.4 «Aaj ka USDT rate»
`/aaj-ka-usdt-rate` is the rate page in Hinglish, written for whoever asks in it, not translated from the English one. It
leads into the app in Hinglish. A Hinglish guide's slip, tables and keys are Hinglish too.

The guides on selling and on buying (`/sell-usdt-in-india`, `/buy-usdt-in-india`) print the rate too. Whoever opens one
means to do it, and the first thing they ask is the price. Their own promise is still said first, the escrow before
anybody sends, and the price right after it. They do not list the last days: that is the rate page's.

### 2.5 What crawlers are sent
- `htmlLimitedBots` (`next.config.ts`) names the readers that get the title and description in the `<head>`: Next's own
  list, whole, with Googlebot and the assistants' crawlers.
- The sitemap gives `lastmod` to the pages that print the market, and it is the moment of the reading they print. No
  other page has one.
- A match's page asks not to be indexed and is in no sitemap (ADR 0051 §2.2).
- A page that may be found lets its picture be shown large (`max-image-preview:large`, `server/site.ts`).
- `WebSite.alternateName` lists the names people type for us, and the home page's title says "INR P2P exchange".
- `/partners` is linked from the footer: a page nothing on the site leads to is one a crawler has no reason to believe in.

## 3. What was considered and not done

- **A page for every amount** ("500 USDT to INR"). Hundreds of pages with one number different are what a search engine
  calls scaled content. One page has a field for any amount and a table of the ones people search.
- **A page for every city.** The market is one; so would the pages be.
- **The rate to the paisa, or the date, in the title.** §2.2.
- **Marking the rate up as an offer or an exchange rate.** It would present the market's figure as a price of ours.
- **Serving crawlers another page.** Everybody is sent the same HTML; `htmlLimitedBots` only decides when the head is
  complete.

## 4. Consequences

- The first byte of a rate page waits for the reading when none is held; the end of the page comes when it did.
- A rate page's title moves when the market moves by a rupee.
- The site grows by one guide; the footer of every public page gains two links, so the public pages' visual baselines
  are recorded again.
- Held by `test/rate-figures.unit.test.ts`, `test/head-readers.unit.test.ts`, `test/site-copy.unit.test.ts` and, in a
  browser with a market that has been read, `e2e/rate-pages.spec.ts`.
