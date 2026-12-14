# ADR 0053 — The market reference is India's P2P market

Status: **Accepted** — owner's decision of 2026-12-14 ("переводи": the market price from India's P2P market, not from the
exchanges' books). Amends ADR 0025 §2.6. No migration (schema 69). Nothing of the escrow, the ledger, the pricing
policy's guard-rails, the one book's rules (ADR 0033), the fee or a deal's states changes.

## 1. Context

The market reference (ADR 0025 §2.6) was the middle of two Indian exchanges' order books, WazirX and CoinDCX. On the
evening of 2026-12-14 it stood at ₹100.50 for a client selling USDT and ₹100.95 for one buying. Binance P2P, where most of
India's USDT changes hands for rupees, paid a seller about ₹103.20 for a ₹10,000 UPI deal and asked a buyer about ₹103.40
(the middle of the ten best ads of each side). So INRP2P offered a seller 2.7% less than the market he could sell in —
about ₹2,700 on 1,000 USDT — and a buyer USDT 2.4% cheaper than anywhere he could buy it. Nine requests in ten were buys;
across India's P2P boards the same evening, 3,896 Binance ads wanted USDT and 479 offered it. The books are another market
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
reading that pays a seller more than it asks a buyer is not published.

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
The books are still read as before — both exchanges must answer and agree within 2% — and become the check. Each side of
the P2P market must sit within 2% below and 6% above the books' same side; outside that band it is a broken read, not a
market. Without the books nothing is published, as before: a price nobody confirmed is not a reference.

### 2.4 A gap in the read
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
method says so. The trader's "Follow the market" option names Binance P2P instead of the two exchanges.

## 3. What was considered and not done
- **Bybit P2P as the second source.** Its UPI book on 2026-12-14 was ten ads deep on the buy side, asking ₹104–107 and
  paying ₹100–102: a thin market 1.5–4% from Binance's. Averaging it in would move the reference by a market few trade in.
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
