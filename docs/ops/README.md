# Operating system

How INRP2P Exchange is run day to day by its owner and one AI operator. Lean on purpose: plain files in this
folder, four scripts, two scheduled workflows. Nothing here moves money or changes production.

## Mission

Turn the built product into a business that completes paid deals every week — verified in the ledger and on chain,
not claimed. Stage goal now: **the first verified paid deal** (a trade `COMPLETED`, its revenue in the ledger, the
USDT seen at the revenue address), then one in each direction, then a weekly count that grows.

## Who does what

| Role | Who | Owns |
|---|---|---|
| Owner | the founder | every approval below: money, accounts, vendors, merges and deploys, switches, outreach that leaves the building |
| Business Operator | one Claude Code session at a time | priorities, [BACKLOG](BACKLOG.md), [reports](reports/), [evidence](EVIDENCE.md), PRs on branches |
| Engineering · Operations · Growth/Sales · Risk/Finance | role agents in [`.claude/agents/`](../../.claude/agents/) | the backlog rows tagged with them |

The Operator runs [`/ops-review`](../../.claude/commands/ops-review.md) weekly and
[`/ops-next`](../../.claude/commands/ops-next.md) to take the next row it owns. It delegates to a role agent only when
that saves context; each agent has only the tools its role needs:

| Agent | Tools | Writes |
|---|---|---|
| `ops-engineering` | read, edit, shell | its own branch and PR |
| `ops-operations` | read, shell (snapshot, probes, `gh` reads) | nothing |
| `ops-growth` | read, write, web search | drafts in `docs/ops/growth/` |
| `ops-risk-finance` | read, shell (snapshot, tests) | nothing |

Only the Operator writes the backlog, the evidence register and the reports, so there is one version of each. Every
finished piece ends as a PR, a file here, or a line in the evidence register.

## What the Operator may do, and what it may not

| Without asking | Only with the owner's yes, each time | Never |
|---|---|---|
| read the repository, run non-production tests on throwaway local databases | merge to `main` (Vercel deploys `main` to production) | move, fund or sign for money; enable live trading |
| run [`business-snapshot.ts`](../../scripts/ops/business-snapshot.ts) against production (read-only, aggregates) | any production write: migration, setting, switch, SQL, desk action | spend money, accept terms, sign agreements |
| branches, commits, PRs with code; drafts of outreach | push business numbers while the repository is public | claim liquidity or capacity a snapshot does not show |
| reports, backlog, evidence (local until the repository is private) | send outreach, messages, posts; change vendor settings, secrets, repository visibility | put names, emails, phones, addresses, IPs, chain addresses or account numbers into reports or agent context |

How the limits are enforced, not just written down:

- **Database reads**: the snapshot runs every query inside one `BEGIN READ ONLY` transaction and refuses to read if
  Postgres does not report it read-only, so a write fails in Postgres itself. It selects aggregates only (E-006).
  Gap until OPS-08 is applied: the URL it uses is the application's login from the owner's Mac.
  [`metrics-login.sql`](../../scripts/ops/metrics-login.sql) makes a login that can SELECT only the columns the
  snapshot reads — no names, contacts, addresses, IPs, chain addresses, messages or account numbers, and no writes even
  if it lifts read-only mode (E-010, re-tested at schema 58 in E-019).
- **Claude Code itself** ([`.claude/settings.json`](../../.claude/settings.json), for every session in this repository):
  file tools cannot read or edit `~/.config/inrp2p/` (production secrets); force-push, repository settings, GitHub
  secrets and the AWS CLI are refused; merging a PR, pushing to `main`, running a workflow, any `vercel` deploy,
  promote, rollback or env change, and any migration or release script always stop for the owner's confirmation —
  also in auto mode.
- **Production code** reaches production only through a merge, which is the owner's.
- **Monitoring**: the hourly workflow holds a token that can write issues and read code — nothing else. The morning
  brief reads GitHub, and Vercel through the release environment's token, which it only reads with. It sends one
  Telegram message with only what GitHub and the public readiness probes already show, never a business figure.
- **Secrets** stay in `~/.config/inrp2p/` on the owner's Mac; nothing in this folder or in CI reads them. Scripts parse
  the env file and never print a URL.

## Cadence

| When | What | Where it lands |
|---|---|---|
| hourly | [`prod-watch`](../../.github/workflows/prod-watch.yml) asks every host if it is ready | a `prod-down` issue, opened and closed by itself |
| daily, 05:47 UTC | [`morning-brief`](../../.github/workflows/morning-brief.yml): does production answer, is everything merged live, can the release still reach Vercel, what waits for the owner (an Approve, a PR, a release that ended red) | the owner's Telegram, from the release bot |
| every CI or release run (hourly as a backstop) | [`desk-pulse`](../../.github/workflows/desk-pulse.yml): main, the open PRs and the releases, signed by an Actions OIDC token (ADR 0045) | the owner's Pult on the desk's Today |
| every PR | existing CI (`ci.yml`) | the PR |
| weekly (Monday, IST morning) | snapshot → report: facts, assumptions, recommendations, done, approvals pending | `reports/YYYY-MM-DD.md` |
| after any production change or owner switch | snapshot before and after | the evidence register |

## Rules for writing

Every report separates **Facts** (each with an evidence id from [EVIDENCE](EVIDENCE.md)), **Assumptions**,
**Recommendations**, **Done** and **Waiting on the owner**. Unknown is written as unknown. A number without a source
is not a fact. Counts include the owner's own test accounts: the desk marks them (`client.test_account`, ADR 0045) and
its Pult leaves them out, but the snapshot does not yet; say so. Decisions go to
[DECISION_LOG](DECISION_LOG.md); metric meanings live in [METRICS](METRICS.md).

## Taking a snapshot

```bash
node --no-warnings scripts/ops/business-snapshot.ts ~/.config/inrp2p/neon-production.env --url-var PROD_DATABASE_URL
```

After OPS-08: `node scripts/ops/business-snapshot.ts ~/.config/inrp2p-metrics/metrics.env` — a folder of its own,
because the agents may not read anything under `~/.config/inrp2p/`. `--json` for machine output. Neon's
pooled endpoint works (the limits are set inside the transaction). In a fresh worktree without `node_modules`, prefix
`INRP2P_ROOT=<main checkout>`.

## When production is down

`prod-watch` opens the issue; work through it in this order.

1. **Neon** (the cause on 2026-10-30 and 2026-11-20): Neon console → the production project → usage and billing.
   "Exceeded the quota" means the free monthly compute is spent and the compute is suspended until the next cycle.
   Only the owner can fix it: a paid plan; compute resumes at once. Confirm with the snapshot (`schema` answers) and
   `prod-watch` closing the issue.
2. **The release**: Vercel → latest production deployment → logs; the line starting `not ready:` names the problem
   (schema version mismatch → DEPLOYMENT.md release order; missing configuration → the variable it names).
3. **After recovery**: take a snapshot. Look at open deals whose deadlines passed while the database was away
   (`trades by state`, `open exception cases`) before anyone else touches them; check the worker beat age.
