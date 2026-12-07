# Growth analytics

One funnel, read on the desk: **Traders → Acquisition**. No third-party tracker; everything is first-party and names
nobody (ADR 0031, ADR 0052).

## The funnel

| Stage | What counts | Where it is read |
|---|---|---|
| Impression | A post's or a video's views | The channel's own statistics — typed into the owner's board weekly |
| Visit | A visitor with a campaign behind them on any page of the site, or anyone on `/traders` or `/partners` | "Visitors" |
| Interest | Tried a desk name; chose a side; tried the earnings example | "Tried a name", "Chose a side" |
| Application | Pressed apply → reached sign-in → signed in → applied | "Pressed apply" … "Applied" |
| Verification | Approved | "Approved" |
| Activation | The desk is live (it has its number) | "Desk live" |
| First deal | One completed order | "First deal" |
| Repeat volume | A second completed order | "Repeat deal" |
| Revenue | INRP2P's fee on completed deals | "Liquidity, real accounts" → INRP2P's fee |
| Partner request | A request written on the partner page, by kind and tier | "Partner requests" |

The band at the top of the view — **verified traders, online now, desks live, deals completed, INRP2P's fee** — is the
campaign's measure. Everything else explains it.

## Links

One pattern for every link: `?utm_source=<where>&utm_medium=<what>&utm_campaign=naam&utm_content=<which>`, plus `ref=`
for a partner's or a desk's code, `for=usdt|inr|otc` and `name=<address>` on the trader page.

| Use | Link |
|---|---|
| Telegram pinned post | `inrp2p.com/traders?utm_source=telegram&utm_medium=pin&utm_campaign=naam` |
| Telegram post | `…/traders?utm_source=telegram&utm_medium=post&utm_campaign=naam&utm_content=<post>` |
| Telegram, to one trader | `…/traders?name=<their-name>&utm_source=telegram&utm_medium=dm&utm_campaign=naam` |
| Telegram, a community's admin | `…/partners?utm_source=telegram&utm_medium=admin&utm_campaign=naam&ref=tg_<group>` |
| LinkedIn post | `…/traders?for=otc&utm_source=linkedin&utm_medium=post&utm_campaign=naam&utm_content=<post>` |
| LinkedIn, to one person | `…/partners?utm_source=linkedin&utm_medium=dm&utm_campaign=naam&ref=<code>` |
| YouTube Short | `…/traders?utm_source=youtube&utm_medium=shorts&utm_campaign=naam&utm_content=<a1…>` |
| YouTube video | `…/traders?utm_source=youtube&utm_medium=video&utm_campaign=naam&utm_content=<b1…>` |
| A desk's own page | set by the page: `utm_source=desk&utm_medium=page&ref=<handle>` |

Words are lower-cased and cut to `a–z 0–9 . _ ~ + -`; anything else is dropped, so keep codes simple.

A partner's `ref=` code always has an underscore — `tg_<group>`, `o_<desk>`, `p_<company>` (the list is
[outreach.csv](outreach.csv)). A desk's handle never does, so the two never mix in the desk's "Referral code" column.

## Request tiers

The partner page's ticket tags each request (`components/partner-request.ts`):

| Scores a point | |
|---|---|
| Size | one for each band reached: 50,000 · 250,000 · 1,000,000 USDT a month |
| Account | a company's |
| Rails | NEFT or RTGS among them |
| Sides | brings both USDT and rupees |

**A** — four points or more: answer the same day, propose a first deal. **B** — two or three: answer within the week,
offer to sit through the first deal. **C** — fewer, or a payment business that would pay from a person's account
whatever its size: the trader page.

A trader who applies himself is scored by what he does, not by a form: named a desk → applied → approved → live → first
deal → repeat. The one to call is whoever stopped one step short.

## Why people register and do not activate

What the product's own records showed before this campaign, and what is done about each:

| Where they stop | Why | What changes |
|---|---|---|
| Before applying | The page offered a sign-up, not something of theirs | The claim field: their own address, before any sign-up |
| Applied, not live | Nothing pulled them to open the desk | The number is given only when the desk is live; the name is offered back in the desk's form |
| Live, no deal | They waited for INRP2P's clients | The message and the pinned post say it plainly: bring one deal you already have |
| One deal, no second | Nobody followed up | The founder's day-after message (the plan, daily) and "Repeat deal" on the desk |
| Offline when a request comes | No reason to stay online | Telegram alerts; the founder's nudge to whoever is approved and not available |

## Re-engaging the people already registered

Before any new traffic: every approved trader and every applicant gets one personal message from the founder with their
own name in the link (`…/traders?name=<name>`), asking for one deal. They are the cheapest liquidity there is.

## Targets, and how to recompute them

The brief's numbers are an experiment's starting guess: 100,000 impressions → 1,000 visits → 100 applications → 20
verified → 5–10 active. That assumes 1% → 10% → 20% → 25–50%. After the first week replace each rate with the measured
one and read the chain backwards from **five active desks**:

`impressions needed = 5 ÷ (active/verified) ÷ (verified/applied) ÷ (applied/visits) ÷ (visits/impressions)`

If a step is far below its guess, change that step — the offer, the audience or the channel — before adding more at the
top. Personal messages convert an order of magnitude better than posts and need no reach at all: twenty good messages a
week may be worth more than the hundred thousand.
