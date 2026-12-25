# ADR 0052 — Operation Liquidity: the name claim, a desk's number, the partner page, and attribution on every entry

Status: **Proposed** — owner's brief of 2026-12-07 ("Operation Liquidity"): turn the product into the thing that brings
professional USDT and INR liquidity, with no advertising budget, through what the product already has. Migration `0069`,
schema 69. Nothing of the escrow, the ledger, settlement, pricing, the trader programme's rules or a deal's states
changes. The campaign itself — its idea, the research behind it, the channel packs, the outreach list and the thirty-day
plan — is in `docs/growth/operation-liquidity/`.

(ADR 0051 is the match-day loop, open as its own pull request; this one does not depend on it.)

## 1. Context

Demand arrives and is not served: the exchange has clients asking and almost no trader online to answer. The trader page
(ADR 0031) explains the programme well and converts poorly for a reason its copy cannot fix — a professional who already
trades on a P2P board is offered one more sign-up. What he does not have on any board is **his own name**: his clients
belong to the board, his page is a row in its list, contact details and links to other platforms are forbidden there.
INRP2P gives exactly that (ADR 0020: a page at `inrp2p.com/<handle>`, a link per deal, his prices, his clients) and never
said so in the one place a stranger decides.

Three further gaps, each small:

- Only an arrival at `/traders` was attributed. A Telegram post that linked to the home page, a guide found in search or a
  desk's own page lost its source by the time the visitor reached the trader page.
- A desk's page — the only page of INRP2P a trader's own clients ever see — led nowhere for the next trader.
- An OTC desk's owner or a payment business was offered the same self-serve sign-up as an individual. They do not sign up;
  they ask.

## 2. Decision

### 2.1 The name claim
On the trader page's hero, between the words and the way in, a field on the robot's black glass: `inrp2p.com/` and the
name the visitor's clients know them by. `GET /api/desk-name?name=` (public host only) answers `FREE`, `TAKEN`, `RESERVED`
or `INVALID` by the rule `desk.open` applies, offers another free name when the one asked for is gone, and gives the number
the next desk to go live will get. It reads; it holds nothing and writes nothing, and the page says so: *free now, yours
the day your desk opens*. The edge keeps an answer for thirty seconds.

A free name then rides on every "Open your exchange" on the page (`?name=`) to the trader sign-in, where the proxy keeps
it in a cookie of the app's host (`inrp2p_name`, 90 days, an address — not a person) and cleans the address; the desk's
own opening form offers it back. Until then it stands where the trader looks (D-52): on the shutter and the slip of
their door, over their window inside until it opens, and by their steps to a first order while the address is free.
`inrp2p.com/traders?name=sharma-otc` opens the page with the field filled — a message written to one person shows that
person their own address. The same field stands in the home page's section for traders, where a free name opens the
trader page with it.

The page reports that a name was tried and whether it was free (`NAME`, placement `hero_free` / `hero_taken`); the name
itself is never recorded.

### 2.2 A desk's number
`desk.desk_no`: 1, 2, 3 … in the order desks first went live, given by the database once and kept for good. No login is
granted the column; `desk_immutable` refuses any statement that changes it; a trigger that fires after that guard
(`desk_number`) is the only thing that sets it, under an advisory lock so two desks going live together get two numbers.
A test account's desk and a trashed account's desk get none, so the count is of real desks. The desks live at migration
time are numbered in the order they were opened.

The number stands on the desk's page ("Desk №4, since December 2026") and, as the next one, under the claim field ("Desk №5
is the next one to open"). It is a fact, not a countdown: nothing expires and nothing is promised to a low number.

### 2.3 Attribution on every entry
The proxy now remembers an arrival on **any** page of the public site — the home page, a guide, a desk's page — when it
says where it came from (a campaign's words, a referral code, an ad click, another site), in the same first-party cookie
ADR 0031 defined. A person who simply opens the site is given nothing to carry. The partner page, like the trader page,
always knows its visitor. Only a browser's page request sets it, never the inside of a rewrite. Nothing else about the
cookie, its contents or its lifetime changes, and the CSP is unchanged.

### 2.4 Every desk's page is a way in
The footer of a desk's page links to the trader page with the desk's handle as the referral code
(`?ref=<handle>&utm_source=desk&utm_medium=page`), so the desk view's "Referral code" grouping shows which desks bring
desks. What a desk earns for it is Bring a bhai's (ADR 0039), unchanged and still the owner's switch.

### 2.5 The partner page
`inrp2p.com/partners`, a page of the public site in the trader page's frame: what INRP2P is between two businesses, the
three kinds it is for (an OTC desk, a liquidity provider, a payment business), how a settlement runs, what works today
and — as part of the offer — what INRP2P does not do: hold rupees, take payments from third parties, promise volume.

Its one device is a ticket: five answers (who, which side, about how much a month, which rails, whose account) written
out as a message and opened in Telegram to the founder. **Nothing is stored**: INRP2P receives the request when the
partner presses send in Telegram. The page records that a request was written (`LEAD`), with the ticket's own tag in the
placement — `<kind>_<tier>` — against the campaign that brought the visitor. The tier (`components/partner-request.ts`,
pure, tested) is A, B or C by size, whose account pays, the rails and whether the request is two-sided; a payment business
that would pay from a person's account is C whatever its size.

### 2.6 What the desk sees
The Traders page's Acquisition view gains the campaign's one measure at the top — verified traders, online now, desks
live, deals completed in the period with their volume and INRP2P's fee, all of real accounts only — three stages in the
funnel (tried a name, desk live, repeat deal) and a table of partner requests by kind, tier and source.

## 3. What was considered and not done

- **Holding a name for a visitor.** It would need a table, an expiry and a rule against squatting, to promise something
  the desk's opening form already decides. The page says what is true instead.
- **A stored lead form or a CRM.** The founder works alone and answers in Telegram; a request that opens there with its
  answers written out is the whole pipeline, and INRP2P keeps no stranger's contact details.
- **Replacing SuperCricket.** It is the clients' match-day loop and the prize of 13 December is a public promise. The
  campaign for traders stands beside it: the trader page, the partner page and the home page's section for traders.
  The home page's hero is unchanged.
- **Folding the code's reserved words into `inrp2p_desk_handle_reserved`.** Left for a migration with no campaign riding
  on it; `partners` joins the code's list, which every desk command already applies.

## 4. Consequences

- A release at 69 needs the migration before the web deploys (the app at 69 refuses 68) and a worker image of the same
  commit; the worker reads none of this.
- Campaign links: `inrp2p.com/<any page>?utm_source=…&utm_medium=…&utm_campaign=…&ref=…`, `&for=usdt|inr|otc` and
  `&name=<address>` on the trader page. `docs/growth/operation-liquidity/ANALYTICS.md` lists the ones the campaign uses.
- Copy: `content/traders.ts` (`NAME_CLAIM`) and `content/partners.ts`, both under the copy guard.
- The trader page's and the home page's visual baselines change (the claim field); the partner page has none yet.
