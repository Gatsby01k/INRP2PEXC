# ADR 0053 — The market reference is India's P2P market

Status: **Accepted** — owner's decision of 2026-12-14 ("переводи": the market price from India's P2P market, not from the
exchanges' books). Amends ADR 0025 §2.6; amended by §5 (2026-12-22), §6 and §7 (2026-12-23), §8 (2026-12-24). No
migration (schema 69).
Nothing of the escrow, the ledger, the pricing policy's guard-rails, the one book's rules (ADR 0033), the fee or a deal's
states changes.

## 1. Context

The market reference (ADR 0025 §2.6) was the middle of two Indian exchanges' order books, WazirX and CoinDCX. On the
evening of 2026-12-14 it stood at ₹100.50 for a client selling USDT and ₹100.95 for one buying. Binance P2P, where most of
India's USDT changes hands for rupees, paid a seller about ₹103.20 for a ₹10,000 UPI deal and asked a buyer about ₹103.40
(the middle of the ten best ads of each side). So INRP2P offered a seller 2.7% less than the market he could sell in —
about ₹2,700 on 1,000 USDT — and a buyer USDT 2.4% under the P2P market's middle. Nine requests in ten were buys; on
Binance P2P that day, 3,896 rupee ads wanted USDT and 479 offered it. The books are another market
(exchange deposits and their deductions), not the price a person selling USDT by UPI is paid.

The owner did not know where the price came from and did not want to set a number himself.

## 2. Decision

### 2.1 What the market is
Binance P2P, USDT for rupees, by UPI, in the ads that take a ₹10,000 deal — the size of a typical deal on INRP2P (the
median request is 100 USDT):
- **bid**, the reference of a client selling: the middle of the ten highest ads of people buying USDT;
- **ask**, the reference of a client buying: the middle of the ten cheapest ads of people selling it.

The middle of ten, so one ad far from the rest moves nothing; rounded towards the client (a bid down, an ask up), as the
books' middle was. Fewer than five ads on a side are not a market. Both sides are read at the same amount, so they are one
market's: a buyer and a seller "at the market" can meet on them, and INRP2P keeps at most their spread (ADR 0033). A
reading that pays a seller more than it asks a buyer is not published. *Amended 2026-12-22 (§5.1): up to 2% it is the
market, published at its middle.*

### 2.2 Read from Mumbai
Binance answers no request from the United States, where the worker runs (ECS, us-east-1); the site's functions run in one
US region on Vercel's Hobby plan, and Next.js 16.3 has no edge runtime to place one elsewhere. So the ads are read by a
function in INRP2P's own AWS account in ap-south-1, `inrp2p-p2p-price` (`deploy/aws/inrp2p-p2p-price.json`):
- it asks one fixed search a side and passes on, for each ad, its side, asset, currency, price, whether it trades and
  its payment methods — never who posted it;
- only the worker's task role may call it (a resource policy naming that role); the worker calls it by name through
  Lambda's Invoke API, signed as itself, with the signer the KMS adapter already uses — no SDK, no key, no setting;
- it is made once, by the owner, with `deploy/aws/p2p-price.sh` in CloudShell (DEPLOYMENT §47). Until it exists, and on a
  developer's machine, the reference is the books, exactly as before.

### 2.3 Confirmed by the books
*Amended 2026-12-23 (§7): above 6%, a slow drift is told from a jump.*

The books are still read as before — both exchanges must answer and agree within 2% — and become the check. Each side of
the P2P market must sit within 2% below and 6% above the books' same side; outside that band it is a broken read, not a
market. Without the books nothing is published, as before: a price nobody confirmed is not a reference.

### 2.4 A gap in the read
*Amended 2026-12-22 (§5.2, §5.3): three days instead of six hours, remembered in the database, under a feed of its own;
and the way back from the books is not held to the 5% guard.*

The worker keeps the P2P market's premium over the books from its last good reading. When the P2P read fails (the relay,
Binance, too few ads, a crossed or out-of-band reading), the reference is the books moved by that premium for six hours,
so a seller's offer does not drop on a short gap; after that, the books alone. The log says which, and why.

The reference is recorded under the feed it came from: `FEED:india_p2p` (read, or carried at the last premium) or
`FEED:indian_books` (the books alone); the audit event of each reading names the feed and what each source said. The
5% jump guard is unchanged: the switch itself moves the reference by about 2.5–2.7%.

### 2.5 Where it shows
Everywhere the reference already reaches, with no change of its own: an automatic price's bounds (ADR 0025), a trader's
side at the market (ADR 0028), the one book's requests at the market (ADR 0033), the home page's converter, the rate
guides, Bhai, the Telegram bot and the premium page. The premium page's series steps up on the day of the switch; its
method says so. The trader's "Follow the market" option names Binance P2P instead of the two exchanges. *Amended
2026-12-24 (§8): the premium page has the exchanges' price beside the P2P market's, a series each.*

## 3. What was considered and not done
- **Bybit P2P as the second source.** Its UPI book on 2026-12-14 was thin and wide, asking ₹104–107 and paying
  ₹100–102: a market 1.5–4% from Binance's. Averaging it in would move the reference by a market few trade in.
- **A premium over the books set by hand.** The owner does not want to set a number, and the premium moves (2.5–3% that
  evening, more in a squeeze).
- **Each side at its own typical size** (a seller's 1,000 USDT, a buyer's 100): the two crossed that evening (₹103.49
  paid, ₹103.43 asked), so requests at the market would meet with nothing between them.
- **Reading Binance from the worker, or through the site.** Refused from the United States; the site has no region of its
  own outside it on this plan.

## 4. Consequences
- A client selling USDT is offered India's P2P market: about ₹103.20 instead of ₹100.50 on 2026-12-14. A client buying
  pays about ₹103.40 instead of ₹100.95.
- Two clients meeting at the market leave INRP2P at most the P2P market's spread (about 0.2% that evening), not the
  books' 0.45%.
- A trader's side set against the market (ADR 0028 §2.1) moves with it. A trader's own number does not: set against the
  books, it now stands about 2.5% from the market, so a fixed buy is rarely the one a seller is priced on.
- Owner: run `deploy/aws/p2p-price.sh` once in CloudShell (DEPLOYMENT §47), then approve the release. In either order —
  the worker takes the P2P market from its first reading after both.
- Implementation: `@inrp2p/adapters` (`p2p-price.ts`: the relay call, the ads' reading, `readMarketReference`),
  `@inrp2p/pricing` (`recordMarketReference` under the feed), `@inrp2p/quotes` (`runMarketReferenceRefresh`), the worker's
  `reference_rate_refresh` and its start-up line, `deploy/aws/inrp2p-p2p-price.json` and `p2p-price.sh`; the copy that
  named the source (the USDT to INR guide, the premium page's method, the trader's "Follow the market").

## 5. Addendum (2026-12-22): a crossed market is the market, and a gap in the read is not silent

**Why.** §2.1 took a market that pays a seller more than it asks a buyer for a broken read. On a list of ads that is an
ordinary state of the market, so such a reading is now published (§5.1). With it are settled how the reference comes back
to the P2P market (§5.2), how long the market's level is remembered (§5.3) and who is told when it is not read (§5.4).

### 5.1 A crossed market is published at its middle
Binance P2P is a list of ads, not an order book: each has its own limits, payment methods and terms, so the ten best
buyers often pay a little more than the ten cheapest sellers ask. In the readings the limit was set from, by up to 1.3%.
- **Up to 2%** (`P2P_CROSS_BPS`) both directions are published at the middle of the two sides, on the paisa grid: one rate
  for a client selling and a client buying, or two a paisa apart when the middle falls between two paise (₹102.76 for
  ₹103.25/102.27). A market closer than a whole paisa is published the same way. So a buyer and a seller at the market
  still meet (ADR 0033): they do only at a whole-paisa rate between the bid and the ask, and a crossed pair leaves none.
- **Past 2%** the two lists are not one market's, and the reading is a failed one, as before.

The middle, not one of the sides: at the bid every buyer at the market would pay more than the cheapest sellers ask, and at
the ask every seller would get less than the best buyers pay. The band of §2.3 is judged on what is published.

### 5.2 Back from the books without a jump
The P2P market stands above the books by itself, so going from one to the other is not a move of the market, and the 5%
guard compared unlike things. When the last reference is the books alone and the new one is not, each side is judged like
against like: the books now against the books last published (5%, as before), and the P2P price against the books now (the
band of §2.3). So the reference returns to the P2P market on the first good reading, wherever in that band it is.

The way down keeps the guard. Books more than 5% away from the last P2P reference are not published, and the reference
grows old instead: no rate is better than one that far from the market.

### 5.3 Three days, and nothing forgotten by a release
The premium is no longer kept in the worker's process. It is read back from what was recorded: the last `FEED:india_p2p`
reference of each direction, and the books it was read against, which the audit event of every reading now names
(`books`). No table, no migration. A reading recorded before this change names no books, so it is not carried.

The market's level is carried for **72 hours** instead of six: a weekend, and the day it takes to mend. Over any three
days of 15–21 December the last premium, held, was at most 1.1% away from the market's daily average, and the last P2P
price, held, at most 1.6%; the books alone were further from it than either. So the premium is what is carried.

A carried reading is recorded as `FEED:india_p2p_carried`, apart from `FEED:india_p2p`. The three days are therefore
counted from the last reading of the market itself, and a carried one never renews them.

### 5.4 The owner is told
System health gains `p2p_market_age_seconds`: how long ago the P2P market itself was last read, for the older of the two
directions. It is worth a look after an hour and an alarm after six, days before the level is given up. It shows where the
desk's other money signals do: the Money lamp on the desk's first page, System health, `/api/health/status` and the
metrics. Its runbook is `market-rate-off-p2p`. Where the market has never been read (no relay) it stays at nothing.

### 5.5 Consequences
- While the market is crossed, two clients who meet at the market leave INRP2P nothing or a paisa per USDT: there is no
  spread between them to keep. What it earns on a client's own price and on a trader's side is as before.
- The band of §2.3 is unchanged: past 6% above the books the reading fails, the last level is carried, and the signal says
  so. *Amended 2026-12-23 (§7).*
- Left as it was: a move of the market itself by more than 5% from the last reference is refused until it comes back, and
  since ADR 0027 no command records a reference by hand. The signal now shows it; the way out is a pull request.
- Not taken: **a wider crossing** (no reading came near 2%, and past it a middle would mean little); **the P2P price
  itself carried** instead of its premium (further from the market on the same days); **the premium in a table of its own**
  (the readings already say it).
- Implementation: `@inrp2p/kernel` (`market-reference.ts`: the band, the crossing, the middle, the carry), `@inrp2p/adapters`
  (`readBinanceP2p`, `readMarketReference`), `@inrp2p/pricing` (`recordMarketReference`, `lastP2pReading`), `@inrp2p/quotes`
  (`runMarketReferenceRefresh`), the worker's `reference_rate_refresh`, `@inrp2p/desk` (`health.ts`, `pult.ts`). Tests:
  `market-reference.unit.test.ts`, `p2p-price.unit.test.ts`, `market-reference.int.test.ts` (the crossed market, the way
  back, a restarted worker, the signal), `peer-middle.int.test.ts` (two clients meeting on a crossed market).

## 6. Addendum (2026-12-23): a day in the published series is one market's

The premium page and its file publish each day's average (§2.5). On a day that holds readings of the P2P market and of the
books alone, an average of them all is no market's price: the books stand some percent under P2P, so a few hours of them
move the day by more than the market moves from one day to the next.

A day on which the P2P market was read is now the average of that market's readings, the carried ones (§5.3) included. A
day with the books alone stays theirs. The average is taken when the page is built, so nothing recorded changes, and no day
before 15 December does. *Since 2026-12-24 (§8) this is the rule of the rate pages' days; the premium page has both markets.*

- Implementation: `@inrp2p/pricing` (`marketDays`). Test: `market-reference.int.test.ts` («the market’s days, as the
  rate pages list them»).

## 7. Addendum (2026-12-23): the band follows a slow drift

The band of §2.3 is there to catch a broken read. Its upper end was set when the P2P market stood 2.5% above the books. In
the days after 15 December the exchanges' own premium over the dollar shrank and the P2P market's did not, so the distance
between the two grew by a fraction of a percent a day. A market that walks out of a fixed band is refused like a broken
read: its last level is carried for three days, and after them the books are too far away to be published at all.

What tells the two apart is how the distance came about. It moves by up to about one percent from one day to the next; a
broken read jumps. So above 6% a price is still the market's while

- its distance from the books is at most **3 points more** than the market's own was when it was last read, within the 72
  hours a level is carried for (§5.3), which is what three days of that movement come to; and
- it stands no more than **12%** above the books, however it got there.

Inside the band nothing changes, and neither does its lower end: 2% below is refused whatever was read before. Each side
is judged by its own last reading, taken from what was recorded, so a restart forgets nothing. The 5% guard on the
reference itself (§2.4) stands beside this one and is not touched. While the market is above the band the worker's log
says so every five minutes, and it is recorded as `FEED:india_p2p`: it is the market, read.

- Considered: **a wider fixed band** (it would let a jump of that size through as well); **no upper end** (steps of three
  points could then be walked without limit); **the dollar instead of the books** as the check (a reference rate published
  once a working day confirms nothing about the last five minutes).
- Left as it is: after more than three days without a reading there is nothing to compare with, and the band alone
  decides. A market that is then more than 6% above the books needs a person: the runbook `market-rate-off-p2p` says how.
- Implementation: `@inrp2p/kernel` (`P2P_DRIFT_BPS`, `withinP2pBand`), `@inrp2p/adapters` (`readMarketReference`). Tests:
  `market-reference.unit.test.ts`, `p2p-price.unit.test.ts`, `market-reference.int.test.ts` («a P2P market that drifts
  away from the books»).

## 8. Addendum (2026-12-24): the premium page has both markets

USDT has two prices in India: what people pay each other on P2P, and what the exchanges' order books say. Whoever writes
about India's premium usually quotes the exchanges; whoever sells by UPI is paid the other one, and the two are some
percent apart. The premium page (§2.5) had one figure, the reference: the exchanges' until 15 December and the P2P market's
since. So its series stepped on that day, and a reader with the exchanges' figure in hand could not place ours.

The page, its chart, its table and `/usdt-premium-india.csv` now have both, each measured against the same dollar:
- **P2P**, a day's average of the P2P market's readings, the carried ones (§5.3) included. It begins on 15 December, with
  the first of them. While the reference stands on the books alone there is no P2P price, and the page shows none: the
  exchanges' figure is never called P2P's.
- **The exchanges**, a day's average of the books over every reading there was: the reference itself where it was theirs,
  and otherwise the books that the P2P reading was checked against (§2.3). It begins on 3 November and does not step.

Nothing new is recorded. The books of a P2P reading are in its audit event: as figures (`books`) since §5.3, and in its
words before that (`read_from`: `…; books 98.19/98.25`). A reading that names none leaves the exchanges out of that moment,
and does not take the P2P price with it. So there is no table, no migration, no setting, and nothing the worker does changes.

- **The file's columns are new**: `date_ist`, `p2p_usdt_inr`, `exchanges_usdt_inr`, `ecb_usd_inr`, `ecb_date`,
  `p2p_premium_percent`, `exchanges_premium_percent`. A market not read that day has an empty cell. The old
  `usdt_inr_market_day_average` was one market's price or the other's by the date, so no new column takes its name.
- **What it costs.** The audit log is looked up once a reading, by its own index. A server reads every day once and from
  then on only from the last day it has, since a day that is over does not change; "now" is read once a minute.
- **The method on the page** names the exchanges (WazirX and CoinDCX) as it names Binance P2P: a figure offered for
  citation has to say whose it is.
- Not taken: **the exchanges' price on the rate pages** (a seller there comes for the price he is paid); **each exchange
  apart** (their two books are averaged when they are read, and no reading records them one by one); **the old columns kept
  beside the new** (one of them would mean two things).
- Implementation: `apps/web/src/server/market-days.ts` (`marketsDays`, `marketsNow`), `premium.ts` (`premiumReading`), the
  page's `Premium.tsx` and the CSV's route. Tests: `market-reference.int.test.ts` («India’s two markets, as the premium
  page shows them side by side»), `premium-markets.unit.test.ts`, `rate-figures.unit.test.ts`, `site-copy.unit.test.ts`.

## 9. Addendum (2026-12-24): the file keeps every day

The page and its file had the last ninety days. From 1 February 2027 on, November would have dropped out of them a day at a
time, and with it what a series is worth to whoever cites one: that it goes back.

- **The file has every day since the first on record**, and so have the page's highest and lowest day of each market, which
  are named with their year once that is a year ago. The chart shows the last ninety days.
- **A server reads no more than it did.** It reads its last ninety days itself, as in §8. What came before is read a whole
  month at a time, once for all servers, and kept in the framework's data cache, as the dollar is: neither the prices nor
  the dollar of such a day change any more. A month is kept under the id of the record's first reading, so that another
  database is never given it.
- **The dollar of those months** is from the ECB's short file, which the server has anyway: when a month is first asked
  for, that file still reaches its first day, and does for a week and more after. The ECB's full file
  (`eurofxref-hist.xml`, about a megabyte) is read only to put a month together later than that, once the framework's
  cache has lost it.
- **The file is the whole record or nothing.** It waits for the days longer than a page does, and answers 503 rather than
  begin in the middle: somebody downloads it and counts on it. A page that cannot have the older days is drawn without them
  and does not name a first day in its structured data.
- Considered: **everything read by every server that starts** (more than a second for a year of readings, and more each
  month); **a table of finished days** (a migration and a job of the worker's for what can be read again at any time); **an
  archive in the repository** (somebody would have to go on adding to it).
- Implementation: `premium.ts` (`marketsPast`, `premiumRecord`), `market-days.ts` (`marketsDays` of a month,
  `marketsFirst`). Tests: `premium-markets.unit.test.ts` («of a record older than the days a server reads itself»),
  `market-reference.int.test.ts` («are given as a whole month»).
