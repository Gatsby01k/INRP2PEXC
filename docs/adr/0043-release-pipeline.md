# ADR 0043 — The release pipeline: production follows main, the owner taps Approve

Status: **Proposed** — owner's go of 2026-12-02 ("Да, начинай") on the automatic release, after the access review of
the same day: INRP2P is run by one person next to a main job, with Claude Code and ChatGPT as the only help. **No
migration**, schema stays 63. Nothing of a deal, a price, custody or the ledger changes.

## 1. Context

A release was four hands-on steps: merge; the owner runs the migration from his Mac; the owner dispatches the worker
image; the owner updates the worker's stack in CloudShell. Vercel deployed main by itself the moment it was merged. The
schema check is strict in both directions (packages/db `deployment.ts`), so between the merge and the owner's migration
the new site answered 500: at least seven times from 2026-11-09 to 2026-12-01, the worst for 4.7 hours. The order that
avoids it — stop the worker, migrate, switch the site, start the new worker (DEPLOYMENT §2) — was right on paper and
depended on a person being at a keyboard at the right minute.

## 2. Decision

### 2.1 Production follows main, in one workflow
`.github/workflows/release.yml` starts when `ci` finishes on main (and by hand, for main's head or a commit on main). It
releases a commit only when it is still main's head (a newer one releases both), when CI's **required** jobs are green —
`verify`, `upgrade`, `images`, the ones that judge correctness and the release images; `e2e`, `visual`, `visual-pages`
and `lighthouse` are named in the message and never block — and when its pull request is not labelled `hold-release`.
One release runs at a time and none is cancelled halfway (`concurrency: release`).

Vercel no longer deploys main by itself (`apps/web/vercel.json`, `git.deploymentEnabled.main: false`); pull requests
still get their previews.

### 2.2 What a commit changes is worked out, not assumed
`scripts/release/plan.ts`, pure and unit-tested:
- **The base** is what production runs, read from production itself: the deployment `inrp2p.com` serves (its
  `meta.release`, else Git's commit) and the commit the worker's image was built from (the stack's `WorkerImage` digest →
  its ECR tag). A diff is taken from each.
- **The site** is rebuilt for anything its build can read; documentation, tests, tooling, the worker and Android apps
  and `deploy/` are not.
- **The worker** is traced from `apps/worker/src/main.ts` through relative imports and workspace packages' `exports`
  (`worker-files.ts`): it rolls for a file it loads, the lockfile, the toolchain or the Dockerfile — not for a button in
  `@inrp2p/ui`, of which it loads only the number formatting. An entry the trace cannot resolve counts as its whole
  package.
- **A migration** is a newer `SCHEMA_VERSION` than the site's commit; it takes both sides.

### 2.3 The owner's Approve is asked only where money or the schema is
A release goes out by itself when it touches only the site, its base is known and production answers ready. The owner
is asked when it migrates, when it changes the worker (the worker moves money), when production is not ready before it,
or when the site's commit cannot be read. The ask reaches his Telegram with what will happen and a link; the tap is
GitHub's **Review deployments → Approve** on the `release-approval` environment (required reviewer: the owner). A
release is refused outright when its schema is older than production's, when the worker's stack is busy, or when the
template on main is not the template deployed (the owner updates the stack first, §2.6).

### 2.4 Built before anything moves
The site is built as a production deployment that serves no domain, marked `meta.release=<commit>`, and the worker
image is built or reused by its immutable tag (`worker-image.yml`, now callable with a commit). Only when both exist
does anything in production change, so the window between the migration and the new site is the seconds of a domain
switch (Vercel's promote), not a build.

The site's deployment is asked of Vercel's REST API, not its CLI (`scripts/release/stage-web.ts`). The CLI first asks
whose token it holds (`/v2/user`), and a token scoped to the team — the setup's "All Projects" — has no user to show:
the first release stopped on exactly that (2026-12-02, "User not found (404)"). The API takes the team's token as it is,
and no CLI is downloaded per release. It is sent what `vercel deploy --prod --skip-domain --archive=tgz` sends: the
release commit's tracked files, less what the CLI and `.vercelignore` leave out, as one gzipped tar uploaded to
`/v2/files`, then `POST /v13/deployments` of it with `target: production` and `autoAssignCustomDomains: false`. Not a
build of the commit from GitHub (`gitSource`): `git.deploymentEnabled.main: false` in `apps/web/vercel.json` keeps
Vercel's own deployments of main off and may turn such a build away as well, while an upload is not a deployment from
Git. Vercel's answer has to echo `autoAssignCustomDomains: false`, or the build is cancelled long before it could be
ready; a deployment that comes out on the domains anyway, built for another target or without the release's mark is
refused.

### 2.5 Go-live, in the order of DEPLOYMENT §2
`scripts/release/go-live.ts`: checks (the database's schema, the stack, the site not switched since the plan) → stop the
worker (`DesiredCount 0`) → migrate (the release's own `scripts/migrate.ts`, as the migrator) → switch the site and wait
until `inrp2p.com` serves it and every host answers ready → roll the worker to the new image at the count it had → wait
for its heartbeat with the release's commit (`worker_heartbeat.release`). A worker the owner stopped stays stopped.

The migration is the point of no return. Before it, any failure leaves production as it was — the worker is started
again if it was stopped. After it, the site and the worker are each brought to the release whatever happens to the
other (an old one cannot run on the new schema), and what failed is reported as **urgent** with the one action that
fixes it. A release without a migration puts back what does not come up: the previous deployment of the site, the
previous image of the worker (CloudFormation's own rollback, or a change set back to the previous digest).

The worker's change sets never turn CloudFormation's rollback off. Under `--disable-rollback` it refuses to replace the
task definition, which every new image does: the first release with a migration (2026-12-03) stopped there, after the
schema had moved, and the worker stayed stopped until the owner started it. After the stop, a rollback only puts back
the stopped worker. A stopped worker whose image is older than the database was left so by a release whose new worker
did not come up — only a release moves the schema past the worker — so the next release starts one (`workersToRun`,
and the Approve says so). A worker the owner stopped on the database's schema stays stopped.

### 2.6 Least privilege
- **GitHub environments bound to main.** `release` holds `VERCEL_TOKEN`; `release-approval` holds `VERCEL_TOKEN` and
  `DATABASE_MIGRATOR_URL` and opens only on the owner's Approve. A branch's workflow can read neither.
- **AWS through OIDC, two roles the stack makes.** `inrp2p-release-read` (subject `environment:release`) reads the
  worker's stack, its template and its images. `inrp2p-release` (subject `environment:release-approval`) may create,
  run and delete change sets named `inrp2p-release-*` on this stack only, with the template the stack already has — no
  `UpdateStack`; register the worker's task definitions and update its service; pass the worker's two roles to ECS.
  No secret, log or key, and nothing written but the worker. CloudFormation acts with the caller's rights (the stack
  has no service role), so a change set cannot do more than the role — and with those rights it also reads every
  resource the template names by attribute (`Fn::GetAtt`, `${Resource.Attribute}`), even in a change set that leaves
  it alone: the image repository, the worker's two roles, the audit bucket. The role holds those reads as each type's
  registry schema lists them, and a unit test checks every such resource against that list (the first go-live,
  2026-12-03, stopped on `ecr:DescribeRepositories`; AWS rolled the stack back). Each change set is read before it
  runs and deleted if it would change anything beyond its step (`changeSetProblems`). The template changes (the two
  roles and ten images kept instead of five, then those reads) are applied by the owner, in CloudShell
  (`deploy/aws/update-stack.sh`).
- **A public log.** The repository is public, so its Actions logs are: the scripts print what a step did and a tool's
  last line on failure, never a command line, a secret, a database URL or a worker log.

### 2.7 One message per release
Telegram (an ops bot of its own, `RELEASE_TELEGRAM_*`): ✅ released, 🟠 Approve needed, ⚠️ released with a problem put
back, 🚨 urgent with the one action, ❌ not released and production untouched. A commit that changes nothing in
production says nothing.

## 3. Consequences

- The merge→migration 500 is gone by construction: the site that needs the new schema is switched to in the same minute
  the schema moves, and never before.
- The owner's part of a release is a tap, and only for a migration, the worker, or a production already not ready.
- Releasing a commit older than this ADR by hand is not supported (its checkout has no pipeline); `vercel rollback`
  stays the site's emergency brake.
- The first release that migrates warns, until the pipeline has switched the site once, that the switch is unproven and
  how to do it by hand. The merge of this ADR is itself a site release (`apps/web/vercel.json`), so it proves it.
- Cost: no new service. A release adds about 10 minutes of Actions (gate, plan, the site's build, go-live) and the image
  build when the worker changes; Vercel builds as before; ECR keeps ten images instead of five (cents a month).
- Setup is once, about 30 minutes of the owner's (DEPLOYMENT §37.3–§37.4): a Vercel token, a Telegram bot, one script
  on his Mac, one command in CloudShell.
- The repository has to stay public. GitHub keeps environment secrets and protection rules of a private repository only
  on paid plans, and its required reviewers only on Enterprise: on Free a private repository releases nothing (no
  `VERCEL_TOKEN`), on Pro or Team it would migrate without the owner's Approve. Going private means rethinking this
  first.
