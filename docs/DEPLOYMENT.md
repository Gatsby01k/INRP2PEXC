# INRP2P Exchange — Deployment

What a deployment of this release needs, how it starts, how it is watched, and what is still the owner's choice.
`deploy/` holds the images and a **reference** stack; the reference is how the release is started and probed on one
machine, not a production environment. Production readiness is gate 3 in `PRODUCTION_HARDENING.md` and is not claimed
here.

## 1. Choices still open (D-06)

Hosting is not chosen. Whatever is chosen has to provide, and the release refuses to start without:

| Need | Why | Today |
|---|---|---|
| PostgreSQL **18** (the CI pins 18.6), managed, with continuous WAL archiving and point-in-time recovery | money journal, audit, jobs (E4, TD-16) | owner input |
| A KMS holding the field-encryption key — **AWS KMS** is implemented; another cloud needs an adapter behind the same port | bank account numbers, codes (TD-03) | owner input |
| Object storage with the S3 API, **versioning and Object Lock** (AWS S3, or compatible) | receipts (TD-12), audit-seal export (TD-17) | owner input |
| Email: **Resend**, a verified sending domain (SPF, DKIM, DMARC) | sign-in and acceptance codes, notifications (TD-04) | owner input |
| Two **independent** TRON providers (D-05) | deposit detection and confirmation | owner input |
| A custody provider in POOL mode (D-02) | deposit and delivery addresses | owner input |
| A secret manager, a TLS load balancer per host, a monitoring system that scrapes Prometheus text and pages | everything below | owner input |

## 2. Images and processes

`deploy/Dockerfile` builds three images from one lockfile (Node 24.21.0, pnpm 12.4.2), run as the unprivileged `node`
user, with no secret in any layer:

| Image (target) | Runs | Instances | Stops |
|---|---|---|---|
| `web` | `next start` on :3000 — the desk, the client app and the public site, told apart by host | 2+ behind the load balancer | SIGTERM: stops accepting, finishes requests in flight |
| `worker` (`worker-pdf` with Chromium for PDF receipts) | graphile-worker: outbox, chain scan/confirm, sweeps, seals, exports | 1–2 (cron jobs are keyed, so two never run the same job) | SIGTERM: takes no new job, finishes running ones, closes its pool (`stop_grace_period` ≥ 60 s) |
| `migrate` | `scripts/migrate.ts`: SQL migrations under an advisory lock, then the queue schema | one-shot per release | — |

**Order of a release.** Since ADR 0043 the `release` workflow follows this order by itself after every merge to main
(§37); what follows is why the order is what it is. The schema check is strict in both directions, and it is not asked the same way everywhere:
a web instance asks at start — and **exits** if the schema is not exactly its own — and again on **every readiness
probe**, so an instance already running against a newer schema turns "not ready" and the load balancer stops sending
it traffic; a worker asks **only at start**, so a running worker never notices the schema change under it. Hence, for
every release from this one on:

1. Pull the new images; stop the old worker (SIGTERM: it takes no new job, finishes the running ones, closes its
   pool).
2. `migrate` (as `inrp2p_migrator`): the migrations under an advisory lock, then the queue schema. From this moment
   the old web instances answer "not ready" and get no traffic — an old instance never serves a newer schema.
3. Start the new web instances at once (they would have exited against the old schema, which is why they start
   after the migration) and the new worker. The desk and the client app are unavailable from step 2 until the first
   new web instance is ready — the start time of an instance, seconds — which is the price of never letting one
   release serve another's schema.
4. Remove the old web instances.

Migrations are additive; mixed-version behaviour of each one is stated in its header (0025: fails closed; 0027:
replays across the deploy are refused, not repeated). Roll forward; do not roll a schema back once new rows depend on
it.

**Upgrading from the release at schema 23 (`d0cc778`) — the first deploy of this release.** That release has **no**
schema check: its web instances would keep answering "ready" against 36, and nothing has shown that its code is safe
on 36 (0025 changes how a trade is funded; 0033–0036 add triggers its code never expected). And this release
refuses 23. So there is no rolling path for this one transition — it is a short maintenance window:

1. Note the recovery point (the time, for point-in-time recovery) and announce the window. The desk finishes or holds
   what is in hand: no payout marked sent during the window.
2. Stop the old worker (SIGTERM), so nothing scans, confirms, sweeps or delivers under the old rules once the schema
   moves.
3. Stop the old web — or put the load balancer in maintenance. The release at 23 cannot pause new business (that
   control arrives in 0033), so stopping it is the only way to be sure no request, quote or acceptance is written
   half under the old rules.
4. `migrate`: 0024–0036 and the queue schema, as `inrp2p_migrator`. Check `select inrp2p_schema_version()` = 36.
   0035 adds the shared trader reserve wallet (D-17); the scanner starts watching it from its cursor — a transfer to it
   from before that point is found when the trader hands in its hash, or through a backfill (RUNBOOKS). 0036 lets the
   schema owner move sealed values to another key, should a key ever be retired with values that must stay readable
   (RUNBOOKS `field-encryption-keys`); this deployment's first transition needs no re-seal (§10).
5. Start the new worker. It checks its configuration and the schema, records its first heartbeat — no restore fence:
   no earlier database identity is on record — and starts its jobs. The scanner continues from its cursor; events the
   old release left in the outbox are delivered to handlers that are idempotent.
6. Start the new web instances. Readiness turns 200 when configuration, login and schema are right; only then does
   traffic arrive.
7. Check System health: the expected alarms on a database that has never recorded a drill (`restore_drill_age_days`)
   aside, nothing in alarm; trades already open keep the funding model they were accepted under
   (`LEGACY_EXCHANGE_FUNDED`).
8. If the new release does not come up, do not start the old release against 36. Fix forward, or recover the database
   to the point noted in step 1 — the restore fence then holds outgoing payments until two people have reconciled —
   and redeploy the old release.

CI's `upgrade` job proved the data side of this transition while it was the next one. It now proves the next one, from
the release at 45 (§ Stage 3), the same way (`scripts/upgrade-check.ts`).

## 3. Configuration contract

`INRP2P_ENV=production` is the one switch and it only takes things away (`packages/adapters/src/production.ts`): at
start each process prints the names of what is missing or wrong — never a value — and exits. Missing configuration
never activates a development default, a sink or a fake. Secrets come from the secret manager as environment variables.

| Variable | web | worker | Secret | Notes |
|---|---|---|---|---|
| `INRP2P_ENV` | ✔ | ✔ | | `production` |
| `NODE_ENV` | ✔ | ✔ | | `production` (set by the image) |
| `DATABASE_URL` / `WORKER_DATABASE_URL` | ✔ | ✔ | ✔ | the **login** roles, never the migrator |
| `DATABASE_MIGRATOR_URL` | | | ✔ | the `migrate` job only |
| `DESK_HOST`, `APP_HOST`, `PUBLIC_HOST` | ✔ | | | three different public names |
| `OPERATOR_AUTH_SECRET`, `CLIENT_AUTH_SECRET` | ✔ | | ✔ | ≥ 32 characters, different |
| `INRP2P_HEALTH_TOKEN` | ✔ | | ✔ | ≥ 32 characters; the monitor's access to status and metrics, sent as the `x-inrp2p-health-token` header |
| `OPERATOR_BASE_URL`, `CLIENT_BASE_URL`, `CLIENT_LINK_BASE` | ✔ | `CLIENT_BASE_URL` | | https; default from the hosts |
| `ANDROID_APP_CERTS` | optional | | | ADR 0035: SHA-256 fingerprints of the Android app's signing keys (Play app signing, upload), comma-separated; published in `APP_HOST/.well-known/assetlinks.json` so the app opens without Chrome's bar |
| `ANDROID_PLAY_LISTED` | optional | | | ADR 0035: `true` once the app is public in Google Play — Chrome then offers the Play app instead of installing the site |
| `INRP2P_KEK_PROVIDER=aws-kms`, `INRP2P_KEK_ID`, `INRP2P_KMS_KEY_ARN`, `INRP2P_FIELD_HMAC_BASE64` | ✔ | ✔ | HMAC ✔ | RUNBOOKS `field-encryption-keys`; credentials from the workload role |
| `INRP2P_KEK_PREVIOUS` | ✔ | ✔ | | during a key rotation |
| `AWS_ROLE_ARN`, `AWS_REGION` | ✔ (Vercel) | | | the role assumed through Vercel's OIDC federation (§10); a worker on ECS uses its task role and sets neither. A long-term `AWS_ACCESS_KEY_ID` (`AKIA…`) is refused |
| `RESEND_API_KEY`, `RESEND_FROM` | ✔ | ✔ | key ✔ | TD-04 |
| `TELEGRAM_LOGIN_CLIENT_ID`, `TELEGRAM_LOGIN_CLIENT_SECRET` | ✔ | | secret ✔ | optional (ADR 0026): Log In with Telegram, from @BotFather → the alerts bot → Login Widget; needs `TELEGRAM_BOT_TOKEN`/`_USERNAME` too |
| `WEB_PUSH_PUBLIC_KEY` | ✔ | ✔ | | optional (ADR 0033 §2.6, ADR 0035): the VAPID public key, P-256 uncompressed, base64url (`scripts/vapid-keys.ts`); without it no "Notify me here" is shown (§29) |
| `WEB_PUSH_PRIVATE_KEY`, `WEB_PUSH_SUBJECT` | | ✔ | key ✔ | the pair's private half (the worker's secret only) and a `mailto:` of INRP2P's or an `https:` URL; the worker logs `web push: configured`, and refuses to start on a malformed key |
| `ANTHROPIC_API_KEY`, `ROBOT_AI_MODEL` | ✔ | | key ✔ | optional (ADR 0034): the robot's model answers, used only after the owner switches answers to *rules, then a model*; model defaults to `claude-opus-5-5` (`claude-haiku-5-5` costs far less) |
| `INRP2P_TRON_PRIMARY_URL`/`_GROUP`/`_NAME`/`_KEY`, `INRP2P_TRON_SECONDARY_*`, `INRP2P_USDT_CONTRACT` | ✔ | ✔ | keys ✔ | two groups for large amounts (D-05) |
| `INRP2P_TRON_MONITORING` | | ✔ | | never `disabled` in production |
| `INRP2P_CUSTODY_PROVIDER`, `INRP2P_CUSTODY_CAPABILITY` | ✔ | | | `POOL` (D-02, the default) or `DERIVED` (ADR 0017: the exchange's own HD wallet; provider `hd-wallet`) |
| `INRP2P_CUSTODY_XPUB` | ✔ | | | DERIVED only: the account's extended **public** key `m/44'/195'/0'` from `scripts/custody-seed.ts`; the web app may never hold the seed |
| `INRP2P_CUSTODY_SEED_SEALED` | | ✔ | ✔ | the HD seed sealed under the custody key (RUNBOOKS `custody-seed`); without it the worker signs nothing |
| `INRP2P_CUSTODY_KEK_PROVIDER=aws-kms`, `INRP2P_CUSTODY_KEK_ID`, `INRP2P_CUSTODY_KMS_KEY_ARN` | | ✔ | | a KMS key of its own, Decrypt only for the worker's role, only under the `custody-seed` context |
| `INRP2P_OBJECT_STORE_REGION`, `INRP2P_OBJECT_STORE_ENDPOINT` | ✔ | ✔ | | https |
| `INRP2P_RECEIPTS_BUCKET`, `INRP2P_RECEIPT_RETENTION_DAYS` | ✔ | ✔ | | optional (TD-12); retention is the owner's |
| `INRP2P_AUDIT_SEAL_BUCKET`, `INRP2P_AUDIT_SEAL_RETENTION_DAYS` | | ✔ | | required (TD-17) |
| `INRP2P_PDF_RENDERER`, `INRP2P_CHROMIUM_PATH` | opt. | opt. | | `worker-pdf` sets them |
| `INRP2P_WORKER_ID`, `INRP2P_WORKER_POOL_SIZE` | | opt. | | heartbeat name; pool size |
| `SITE_WARM_INTERVAL_MS` | | opt. | | ADR 0021 §8: in production the worker asks `CLIENT_BASE_URL`'s `/api/health/live` and `/sign-in` every 180000 ms, so Vercel's Hobby plan keeps the web app warm; `0` switches it off, otherwise at least 60000; the worker logs `site warm: …` at start |
| `INRP2P_RELEASE` | ✔ | ✔ | | set by the image build (`--build-arg RELEASE`) |

Refused in production, whatever their value: `INRP2P_CLIENT_OTP_SINK_FILE`, `INRP2P_ALLOW_INSECURE_COOKIES`,
`TEST_DATABASE_URL`, a local or test field key. A database that carries the test clock permit is refused.

## 4. Hosts, TLS and cookies

Three hosts, one build: the proxy decides the surface from the `Host` header. TLS ends at the load balancer, which must
send `X-Forwarded-Proto: https`; the app then sets HSTS and `upgrade-insecure-requests`. Session cookies are always
`Secure` and host-only (the insecure-cookie switch exists for end-to-end runs and is refused in production). The public
host carries no session; the quote link lives there so it never shares an origin with a client cookie.

## 5. Database

Roles (`deploy/reference/postgres/01-roles.sh` shows the layout): `inrp2p_migrator` owns the schema and runs
migrations; `inrp2p_app_login` (web) is a member of `inrp2p_app`; `inrp2p_worker_login` of `inrp2p_worker` (which includes
`inrp2p_app`); `inrp2p_readonly_login` of `inrp2p_readonly`. Every privilege is granted by the migrations; nothing runs as a
superuser; a process connected as the owner or a superuser refuses to start (`databaseDeploymentProblems`), and the
database itself recognises the owner (`inrp2p_is_application_session()`, migration 0027). In the web app that check runs
before the process's first statement rather than at its start, and nothing reaches the database until it has passed: the
proxy — a process of its own on Vercel, at the edge — never uses the database and so never checks it (ADR 0021 §4).

Pools: the web app holds two pools per instance (application and auth, 10 each by default); the worker one
(`INRP2P_WORKER_POOL_SIZE`, default 10). Keep instances × pools below `max_connections` with headroom for the migrator
and an operator session; `db_connections_percent` warns at 70 %.

## 6. Backups and recovery

**Mechanism.** Continuous WAL archiving with point-in-time recovery: on a managed PostgreSQL, the platform's own PITR;
on the reference stack, `archive_command` to a volume with `archive_timeout=60` (for drills, not production). A logical
dump (`scripts/backup-drill.ts`) is a second, independent check — it is not the backup.

**Targets — proposed for the owner (D-06).** RPO ≤ 5 minutes (a managed platform ships logs at about that interval;
the reference stack's bound is its 60 s archive timeout). RTO ≤ 2 hours from the decision to restore to the desk
reconciling; the database recovery is the small part of it. Retention of the recovery window, snapshots and the audit
archive is an owner decision with legal input (SECURITY §9); the configuration only enforces that the audit archive has
a retention.

**Measured.** `scripts/pitr-drill.ts` on the reference stack (2026-10-09, release `56961d5`, Docker `postgres:18.6`, a
small database): base backup 0.6 s, recovery to the target 1.2 s, checks 0.2 s, the web image ready against the
recovered database in production mode 2 s. That proves the mechanism, not a production time; a drill of production size
on the chosen platform is gate 2 (**NOT RUN**).

**Recovering.** Never in place: recover a new instance to the target time, run `migrate` (a no-op when the schema
matches), point web and worker at it. Outgoing payments are held on the recovered database from its first moment — it
is on a new timeline, and its last heartbeat names the old one — and the worker's first heartbeat raises the restore
fence and pauses new business. On a platform that hides the database's cluster and timeline from the application, raise
the fence by hand before anyone opens the desk. Reconcile against the bank and the chain, two people lift the fence,
then new business is resumed (RUNBOOKS `incident-recovery`, `restore-fence`, `backup-restore-drill`).

**What a restore replays, and why it is safe.** The restored jobs run again, and every one is state-guarded: outbox
events are delivered at least once into idempotent handlers; a client email keeps its provider idempotency key, derived
from the event and the person; sealing and the seal export continue from what is recorded, adopting a range written but
not recorded; the scanner re-reads from its restored cursor and records each transfer once (unique by transaction and
log index). The platform sends no money itself (watch-only), so nothing in a restored database can pay anyone; the fence
keeps people from paying twice what it no longer remembers.

**The migrator is not a superuser.** Migrations and the queue schema install as `inrp2p_migrator`, the database's owner
and nothing more — as on a managed platform, whose administrative user is not a PostgreSQL superuser either. The
reference drill migrates that way, twice in a row.

## 7. Jobs

The worker's crontab (`apps/worker/src/tasks.ts`): `outbox_dispatch` (minute), `audit_seal` (hourly), `audit_seal_export`
(daily), `deposit_address_cooldown_release`, `quote_expiry_sweep`, `settlement_sla`,
`settlement_reconcile` (daily), `tron_scan`, `tron_confirm`, `tron_orphan_sweep`, `tron_backfill`, `custody_observe`,
`trader_orders_sweep`, `receipt_store_backfill`, `worker_heartbeat`, and the exchange's own rails (ADR 0017): `onchain_cycle`
(every minute and on every planned send: plan payouts, fuel and sign, follow transactions to the end, close holds) and
`network_fee_refresh` (every 10 minutes: the chain's energy and bandwidth prices), `trx_rate_refresh` (hourly: the TRX
price from Kraken and CoinGecko — outbound HTTPS to api.kraken.com and api.coingecko.com). Every job is state-guarded and safe
to run twice.

## 8. Health, readiness and alerts

| Endpoint | Who | Says |
|---|---|---|
| `/api/health/live` (every host) | anyone | the process answers |
| `/api/health/ready` (every host) | anyone | yes/no only: the database answers; in production also the schema version, the login and the configuration |
| `/api/health/status` (desk host) | monitoring token or an operator with `economics:view` | every signal with its group, thresholds and runbook; new business open or paused; outgoing payments flowing or held; each worker's heartbeat |
| `/api/health/metrics` (desk host) | same | the same in Prometheus text |

Signals are grouped by what fails: **money** (ledger, custody observations, blocking cases, reconciliation, route
obligations, capacity, address pool, the audit-seal archive, outgoing payments held after a database change), **infrastructure** (scanner, providers, quorum, outbox, codes and emails, audit
seal and its export, trader sweep, worker heartbeat, database connections), and **liquidity** (traders ready per side).
Liquidity is reported apart and never makes the deployment "not ready": a trader-funded exchange with nobody online is
quiet, not broken (D-16); a platform balance of zero is normal and is not a signal at all.
The monitor sends the token in the `x-inrp2p-health-token` request header, to the desk host only (behind the load
balancer, which also sets `X-Forwarded-Proto: https`); `/api/health/status` answers 503 while any money or infrastructure
signal is in alarm, so a plain HTTP check can page on it. `deploy/reference/prometheus/alerts.yml` turns states into
pages and tickets. Whether a page reaches a person is
tested only against the real paging setup (gate 2, **NOT RUN**).

## 9. Procedures

RUNBOOKS: `pause-new-business` (System → New business: no new requests, quotes, acceptances or trader offers, while
everything started settles), `incident-recovery`, `payout-ambiguous`, `secret-rotation`, `field-encryption-keys`,
`email-delivery`, `provider-outage`, `worker-stopped`, `database-pressure`, `backup-restore-drill`, `restore-fence`,
`audit-archive-mismatch`.

## 10. This deployment: Vercel, Neon and AWS (D-18)

| Part | Where | How it authenticates |
|---|---|---|
| web (desk, client app, public site) | Vercel project `inr463rergr`, production domains | database: `inrp2p_app_login` through Neon's pooler; KMS: the role `inrp2p-vercel-web`, assumed through Vercel's OIDC federation (`AWS_ROLE_ARN`) |
| database | Neon project, PostgreSQL 18, `us-east-1`; PITR is Neon's own | owner role `neondb_owner` for migrations and creating the logins only |
| worker | AWS ECS Fargate, `us-east-1` (`deploy/aws/inrp2p-aws.json`) | database: `inrp2p_worker_login`, direct (it listens for jobs); AWS: its task role; secrets: Secrets Manager `inrp2p/worker` |
| P2P price relay (ADR 0053) | AWS Lambda `inrp2p-p2p-price`, `ap-south-1` (`deploy/aws/inrp2p-p2p-price.json`, §47) | called only by the worker's task role (the function's resource policy); its own role writes its log and nothing else |
| field-encryption key | AWS KMS, `eu-north-1`, made by the owner (`kms-2026a`, `arn:aws:kms:eu-north-1:075774506744:key/f15dbe8b-22b2-4c22-9775-6ea4b06c2f34`) | `kms:Encrypt`/`kms:Decrypt` only, only under the application's encryption context: the owner's role `inrp2p-vercel-web` for the web app, the stack's task role for the worker |
| audit-seal archive | S3 under Object Lock (COMPLIANCE), versioned, private, TLS only | the worker's task role |
| worker image | ECR `inrp2p-worker`, pushed by the `Worker image (ECR)` workflow from `main` | GitHub's OIDC federation and the role `inrp2p-worker-image-push` |
| releases (ADR 0043, §37) | the `release` workflow: Vercel's promote for the site, change sets to the worker's stack | Vercel: a token in the GitHub environments `release` and `release-approval`; AWS: GitHub's OIDC federation and the roles `inrp2p-release-read` (plan) and `inrp2p-release` (go-live, after the owner's Approve); database: the migrator's URL, in `release-approval` only |

**GitHub OIDC identity.** GitHub repositories created after 2026-07-15 use an immutable subject that includes
the owner ID and repository ID ([GitHub's format](https://docs.github.com/en/actions/reference/security/oidc#immutable-subject-claims)).
INRP2PEXC was created on 2026-09-16. The stack parameter `GitHubRepository` is the identity segment of that subject:
`Gatsby01k@225718825/INRP2PEXC@1373536755`. The role still requires the exact `main` branch and
`sts.amazonaws.com` audience. A stack already created with the previous plain `Gatsby01k/INRP2PEXC` value must
update the **parameter value**: changing a template's default does not replace an existing stack's parameter.
Use the current template and previous values for the other parameters; keep `DesiredCount=0` until the image and
worker secrets are ready. For a different repository, use the identity segment in its actual OIDC subject.

No long-term AWS key exists anywhere: a production process refuses one (`AKIA…`).

**The AWS stack** (`deploy/aws/inrp2p-aws.json`, CloudFormation, created in `us-east-1`): the archive bucket, the ECR
repository, the worker's secret (created with `SET-ME` placeholders, filled in the console — plus
`INRP2P_CUSTODY_SEED_SEALED`, added by hand and empty until a custody seed exists; the template never changes the
secret's value after creation), log group, cluster, task
definition and service, GitHub's OIDC provider, the worker's three roles (execution, task, image push) and the release
workflow's two (§37: one reads the stack, one rolls the worker through change sets). It does
**not** create the field-encryption key, the web app's role or Vercel's OIDC provider — the owner made those
(2026-10-12); the task role is given the key by ARN (`FieldKeyArn`), across regions, which KMS allows. The key's policy
must let IAM grant its use (AWS's default key policy does); a key policy naming only the web role would refuse the
worker. The service is created with `DesiredCount` 0: nothing runs, and nothing is spent on compute, until the worker
is started. The bucket and the secret are kept if the stack is deleted.

**An operator's terminal.** Updating the stack, its secret and reading the worker's logs from a terminal needs no more than
`deploy/aws/operator-policy.json`: change sets on the stack, the worker's task definitions and its service only, passing
the worker's two roles to ECS and nothing else in IAM, the secret `inrp2p/worker`, and read access to the worker's logs and
images. Give it to a user of its own, use a temporary access key, and delete the key when the change is done, so that no
long-term key stays. Every change goes as a change set, read before it is executed.

**What it costs** — AWS list prices for `us-east-1` as known on 2026-10-11; confirm in the AWS Pricing Calculator
before creating anything.

| Item | Size | Per month |
|---|---|---|
| Fargate (x86) | 0.25 vCPU, 1 GB, all month | ≈ $10.63 |
| Public IPv4 address of the task | 730 h × $0.005 | ≈ $3.65 |
| KMS key | the owner's key, outside the stack: $1 a month; the worker's requests $0.03 per 10 000 | (≈ $1.00, already running) |
| Secrets Manager | one secret | $0.40 |
| CloudWatch Logs | ≈ 1 GB written, 90 days kept | ≈ $0.55 |
| ECR | up to 5 images | ≈ $0.20–0.60 |
| S3 audit seals, STS, data out (first 100 GB free) | kilobytes a day | < $0.10 |
| **Total for the stack, worker running** | | **≈ $15–16** |
| **Total for the stack while `DesiredCount` is 0** | secret, images | **≈ $0.60–1** |

Not AWS, but caused by it: a running worker holds a connection, so the Neon compute no longer suspends — about 183
compute-unit hours a month at 0.25 CU. Whether that is inside the Neon plan or billed is on the Neon billing page.

**Vercel's access to KMS** (made by the owner, 2026-10-12). Vercel → project → Settings → Security → *Secure backend
access with OIDC federation*: on, issuer mode *Team*; the role `arn:aws:iam::075774506744:role/inrp2p-vercel-web`,
`AWS_REGION=eu-north-1`. The role should trust `oidc.vercel.com/<team>` for `owner:<team>:project:inr463rergr:
environment:production` only, so previews and development cannot assume it. The web app reads the token Vercel puts
on each request and exchanges it at STS (`packages/adapters/src/aws-kms.ts`).

**Logins.** `scripts/database-logins.ts prepare` writes each login's connection string, with a fresh password, to a
local env file (mode 0600); `apply`, run by the owner role, creates the login if missing, makes it a member of its group
only and sets that password — as a SCRAM verifier on PostgreSQL (the password never reaches the server), as the
password itself on Neon, whose control plane takes role changes, accepts no verifier and stores it hashed (found in
the rehearsal) — then runs the release's deployment check as each. On Neon, roles belong to a branch: logins made on a
copy do not exist in production.

### The first transition (23 → 36)

Release `d0cc778` (schema 23) → this release (36). The rules of §2 hold: no rolling path, a short window, roll forward.
The site is down from step 8 until step 13.

Nothing sealed in production is moved to KMS. The only sealed values are the bank accounts of CL-0003 and CL-0004,
random test details the owner added (owner, 2026-10-11): the desk archives them in step 15, the ordinary way, and
`prod-v1` is retired with them. The re-seal (`scripts/reseal-fields.ts`) is not a step of this transition.

**Before the window — nothing changes in production:**

1. This release is reviewed and merged to `main`; its CI is green on the merge.
2. AWS (after the costs above are accepted): in `us-east-1`, create the stack from `deploy/aws/inrp2p-aws.json` with
   `DesiredCount` 0, `VpcId`/`SubnetIds` of the default VPC, `FieldKeyArn` (default: the owner's key). Note the outputs.
3. GitHub → Settings → Variables: `AWS_REGION=us-east-1`, `AWS_IMAGE_PUSH_ROLE_ARN` (output). Run *Worker image (ECR)*
   on `main`; update the stack's `WorkerImage` to the digest it prints (still `DesiredCount` 0).
4. Locally: `DATABASE_MIGRATOR_URL=… node scripts/database-logins.ts prepare --env-file ~/.config/inrp2p/neon-production.env --prefix PROD_`.
5. Secrets Manager `inrp2p/worker`: `WORKER_DATABASE_URL` = `PROD_WORKER_DATABASE_URL` from the file; `RESEND_API_KEY`;
   `INRP2P_FIELD_HMAC_BASE64` = the value Vercel has today (the lookup key does not change); `INRP2P_TRON_PRIMARY_KEY` or
   empty.
6. Vercel: OIDC federation on (above); production environment variables as listed in "What production still needs"
   below — `DATABASE_URL` = `PROD_DATABASE_URL` from the file, `INRP2P_KEK_ID` = the new KMS key's id. Setting them
   does not deploy anything.
7. Decide the undelivered notifications (below). Decided 2026-10-12: inbox entries kept, stale emails not sent.

**Where production stands (2026-10-12).** Steps 8–10 and 13–15 are done: the recovery branch `before-36-20261012`
(owner), the migration (11:31:41–11:31:50 UTC, `main` `849c8adc`; schema 36, the release's restore checks equal before
and after), both logins (passing the deployment check), the Vercel redeploy (`ready` 200 on www, app and desk), new
business paused (12:15 UTC), and both test accounts archived from the desk (12:18 and 12:19 UTC, audited under the
operator). Waiting: the stack and the worker image (steps 2–3, 5), then step 11 is nothing to do — the release with
the stale-email rule is the worker that starts — and steps 12, 16–18.

**The window:**

8. Note the time; Neon → Branches → create `before-36-<date>` from production (the recovery point). Confirm nothing
   else is connected (`preflight`: no sessions; no worker has ever run in this production).
9. `pnpm db:migrate` as `neondb_owner`, direct connection. `select inrp2p_schema_version()` = 36.
10. `scripts/database-logins.ts apply --env-file … --prefix PROD_`: both logins pass the deployment check.
11. The undelivered notifications, as decided in step 7: nothing to run by hand — the worker's email channel withholds
    stale emails itself (below).
12. The worker: the image built from the `main` that carries that rule; stack `DesiredCount` 1. Its log shows the configuration accepted and its first heartbeat; System →
    worker heartbeat present; the outbox drains.
13. Vercel: redeploy production. `https://app.inrp2p.com/api/health/ready` (and desk, www) answer 200.
14. Desk → System → New business → **Pause** ("transition checks"): no new request, quote or acceptance while the two
    test accounts are still active. (Until they are archived, nothing could pay them anyway: the release holds no key
    that opens them, and a payout needs the number revealed — it fails closed.)
15. The two test accounts, from the desk: Clients → CL-0003 → Bank accounts → **Archive**, reason "Random test details
    added by the owner; never a real account (D-18)", confirmed with the authenticator (OWNER or SUPPORT); then CL-0004.
    It is the desk, not the clients: both are traders only (Exchange closed), so their own Destinations page is not
    open to them, and their administrators have no authenticator. The command needs no key and is audited
    (`client_bank.archived`, the operator who did it); the client is told (`DESTINATION_ARCHIVED`). Afterwards no
    request, quote, payout, refund or destination change can use them, and the desk will not reveal them
    — nothing tries to decrypt them. The traders keep their status; a deal with them would need a new bank account,
    which is then sealed under KMS.
16. Checks: System health (expected alarms aside: `restore_drill_age_days`); a sign-in code arrives; a trader's reserve
    page shows the shared address; `preflight` shows the two sealed values under `prod-v1` both `ARCHIVED`, and no
    other sealed value.
17. Desk → System → New business → **Resume**.
18. Afterwards: remove `INRP2P_KEK_BASE64` from Vercel. `prod-v1` protects nothing anyone will read — two archived test
    accounts, in the database and in older Neon branches alike — so it need not be kept.

**If step 9–13 fails:** do not start `d0cc778` against 36 (§2). Fix forward, or restore Neon to the step-8 branch —
the restore fence then holds outgoing payments until two people reconcile — and redeploy `d0cc778`.

### The notifications the release at 23 left undelivered

No worker ever ran in this production, so its outbox waits: the 14 events the release at 23 left, and since
2026-10-12 the two of the test accounts' archiving. When the worker starts it delivers them to their handlers, which
are idempotent and act on the rows as they are *now*. **Decided (owner, 2026-10-12): the inbox entries are kept;
stale emails are not sent.** The email channel withholds the email of any event more than `EMAIL_STALE_AFTER_HOURS`
(24) old when it is first dispatched (`packages/notifications/src/email.ts`) — this backlog, and any after a worker
outage — and the worker logs `client_email.withheld_stale`; the inbox entry is written as always. Nothing is changed in
the database by hand.

Production's pending events, read on 2026-10-12 at 12:27 UTC (read-only), and what the worker does with each:

| # | Written (UTC) | Event | Client | About | Inbox | Email today's code | Email with the rule |
|---|---|---|---|---|---|---|---|
| 1 | 09-20 16:23 | `desk.new_request` | — | RQ-260920-0001, accepted | — | — | — |
| 2 | 09-20 16:58 | `quote.sent` | CL-0001 | QT-260920-0001, cancelled | `QUOTE_SENT` | sent | withheld |
| 3 | 09-20 17:02 | `quote.sent` | CL-0001 | QT-260920-0002, accepted | `QUOTE_SENT` | sent | withheld |
| 4 | 09-20 17:05 | `trade.opened` | CL-0001 | IX-260920-0002, cancelled | `TRADE_OPENED` | — | — |
| 5 | 09-27 15:59 | `desk.new_request` | — | RQ-260927-0002, withdrawn | — | — | — |
| 6 | 09-28 19:10 | `trader.applied` | CL-0003 | | — | — | — |
| 7 | 09-28 22:12 | `client.trade_cancelled` | CL-0001 | IX-260920-0002 | `TRADE_CANCELLED` | sent | withheld |
| 8 | 09-28 22:16 | `client.destination_added` | CL-0003 | bank account ••••8634 | `DESTINATION_ADDED` | sent | withheld |
| 9 | 09-28 22:16 | `client.destination_added` | CL-0003 | wallet | `DESTINATION_ADDED` | sent | withheld |
| 10 | 09-28 22:18 | `trader.approved` | CL-0003 | | `TRADER_APPROVED` | sent | withheld |
| 11 | 10-10 02:16 | `trader.applied` | CL-0004 | | — | — | — |
| 12 | 10-10 02:18 | `client.destination_added` | CL-0004 | bank account ••••2187 | `DESTINATION_ADDED` | sent | withheld |
| 13 | 10-10 02:19 | `client.destination_added` | CL-0004 | wallet | `DESTINATION_ADDED` | sent | withheld |
| 14 | 10-10 02:20 | `trader.approved` | CL-0004 | | `TRADER_APPROVED` | sent | withheld |
| 15 | 10-12 12:18 | `client.destination_archived` | CL-0003 | bank account ••••8634 | `DESTINATION_ARCHIVED` | sent | sent until 10-13 12:18, withheld after |
| 16 | 10-12 12:19 | `client.destination_archived` | CL-0004 | bank account ••••2187 | `DESTINATION_ARCHIVED` | sent | sent until 10-13 12:19, withheld after |

Twelve inbox entries either way. Today's code would send 11 emails; with the rule none of 2–14 goes, and 15–16 go only
if the worker starts within a day of the archiving (to the owner's own test clients). Each client has one verified
recipient. The two `desk.new_request` find their requests closed and offer nothing to a trader; the two `quote.sent`
schedule an expiry that finds the quotes closed — no-ops, as the rehearsal showed.

### What production still needs

Vercel, project `inr463rergr`, environment *Production* (names only; values come from the owner's accounts):

| Setting | Value / source | Today |
|---|---|---|
| `INRP2P_ENV` | `production` | check |
| `DATABASE_URL` | `PROD_DATABASE_URL` from the local file (`inrp2p_app_login`, pooled) | set (2026-10-12) |
| `DESK_HOST`, `APP_HOST`, `PUBLIC_HOST` | `desk.inrp2p.com`, `app.inrp2p.com`, `www.inrp2p.com` | check |
| `OPERATOR_AUTH_SECRET`, `CLIENT_AUTH_SECRET` | ≥ 32 characters, different; keep today's values so sessions survive | check |
| `INRP2P_HEALTH_TOKEN` | ≥ 32 random characters; the monitor's | new |
| `INRP2P_KEK_PROVIDER`, `INRP2P_KEK_ID`, `INRP2P_KMS_KEY_ARN` | `aws-kms`, `kms-2026a`, the owner's key in `eu-north-1` | set (owner) |
| `INRP2P_FIELD_HMAC_BASE64` | **unchanged** | exists |
| `AWS_ROLE_ARN`, `AWS_REGION` | `arn:aws:iam::075774506744:role/inrp2p-vercel-web`, `eu-north-1` | set (owner) |
| `RESEND_API_KEY`, `RESEND_FROM` | Resend, a sender on the verified domain | not seen (no Vercel access) |
| `INRP2P_TRON_PRIMARY_URL`, `INRP2P_TRON_PRIMARY_GROUP`, `INRP2P_TRON_PRIMARY_KEY`, `INRP2P_USDT_CONTRACT` | the TRON provider; `TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t` | new |
| `INRP2P_TRON_SECONDARY_*` | a second, independent provider (D-05) | optional; without it large amounts do not confirm |
| `INRP2P_CUSTODY_PROVIDER` | the name of the custody provider whose pool addresses SELL deposits go to (D-02) | new |
| `INRP2P_KEK_BASE64` | removed (step 18): `prod-v1` is retired, not moved | exists |

The desk's own record, entered in the desk once the release runs (System health shows it in alarm until then): the
custody provider's pool of TRC20 deposit addresses SELL deposits go to (`deposit_pool_free`, D-02). Until it exists, no SELL
trade can be accepted — nothing wrong happens, nothing happens.

AWS: the stack's parameters (`VpcId`, `SubnetIds`, `WorkerImage`, `FieldKeyArn`, retention), created in `us-east-1`, and the secret
`inrp2p/worker` (`WORKER_DATABASE_URL`, `RESEND_API_KEY`, `INRP2P_FIELD_HMAC_BASE64`, `INRP2P_TRON_PRIMARY_KEY`). The
worker's other settings are in the task definition.

## 11. The exchange's own USDT rails (ADR 0017)

What the owner sets up once, in this order. Nothing is spent and nothing is sent before step 8.

1. **Migration 37.** `DATABASE_MIGRATOR_URL=… node scripts/migrate.ts` (36 → 37); the release's deployment check then
   requires 37.
2. **A KMS key for the custody seed**, made by the owner (symmetric, `ENCRYPT_DECRYPT`; in the worker's region or any
   other — KMS allows the cross-region grant): the owner's own principal may Encrypt; the worker's task role gets
   Decrypt from the stack (`CustodyKeyArn`, below), only under `{app: inrp2p, purpose: custody-seed}`. About $1 a month.
3. **The seed.** On the owner's own machine, with an AWS session that may use that key:
   `node scripts/custody-seed.ts new` (RUNBOOKS `custody-seed`) — 24 words on paper twice; it prints the sealed seed,
   the account key, the budget wallet, the pool record address and deal address #0.
4. **Secrets and settings.** Secrets Manager `inrp2p/worker`: add `INRP2P_CUSTODY_SEED_SEALED` by hand, **before** the
   stack update — the task definition reads that key, and without it the task does not start. The template never
   carries it: the secret's placeholder in the template is frozen (a changed placeholder would make the stack update
   overwrite every value filled in by hand with `SET-ME`; a unit test holds it). Stack parameters: `CustodyKeyArn` = the key's ARN (`CustodyKekId` stays `custody-v1`). Vercel,
   Production: `INRP2P_CUSTODY_PROVIDER=hd-wallet`, `INRP2P_CUSTODY_CAPABILITY=DERIVED`, `INRP2P_CUSTODY_XPUB=xpub…`;
   redeploy. `node scripts/custody-seed.ts verify` with the sealed value and `INRP2P_CUSTODY_XPUB` says they match.
5. **Register the wallet.** Desk → **Network** → *Register the exchange's HD wallet* (OWNER, authenticator): the budget
   wallet and the pool record address as the script printed them. From now on every new trade gets its own address.
6. **Publish the TRX price** (Network → TRX price, in USDT per TRX, with its source). Keep it fresh: quotes stop after
   72 hours without one (`trx_price_age_seconds`, TD-30).
7. **Start the worker** (`DesiredCount` 1). Its log says `custody signer: signing for hd-wallet (budget wallet T…)`;
   within ten minutes the Network page shows what one transfer costs.
8. **Fund the network.** Each trader sends TRX from its registered wallet to the budget wallet and hands in the hash
   on its Traders → Network deposit page (≈ 20 TRX per open Buy order, ≈ 40 TRX per open Sell order at today's
   prices; 200 TRX covers several orders at once). The platform budget needs TRX only for desk routes (≈ 40 TRX per
   open desk-route SELL) — trader-routed trades need none.

**The first controlled trade.** Pick one approved trader with a network deposit, a client the desk knows, and an
amount above the payout two-person threshold so a second person approves the transfer (C1).

1. Price the request on the desk: the builder shows the network fee and the net margin; a rate below the break-even is
   refused and the builder says by how much.
2. The client sees the exact amount it pays and receives, "nothing is deducted", and accepts.
3. BUY: the trader's USDT reaches the deal's escrow; the client pays the trader's account; the trader confirms the rupees
   against its bank; the payout appears on **Network → Sends** as *Needs approval* — a second person approves it, and the
   signer sends the USDT straight to the client's wallet; the leg completes when TRON makes it final (the client's screen
   shows the transaction hash meanwhile). SELL: the client's USDT reaches the escrow; the trader pays the client's account;
   the client confirms the rupees against its bank, and the signer releases the USDT to the trader.
4. After completion: the trade's **Network** block shows what the price carried, what the network actually cost and
   what the trade left; the budget wallet's chain balance matches the records on the Network page.

## 12. Removed: Clean INR

ADR 0018's collecting account, statements and payment window are gone (ADR 0027): rupees go straight between the two sides.

## Stage 3: migration 46, only P2P remains (ADR 0027)

From schema 45. It drops the tables and columns of the old settlement models and refuses, whole, if any of them ever carried
money. It cannot be undone except from the backup below, and the web app and worker serve only the schema they were built for,
so the steps below are one release, with a short window where the site answers 503. Nothing here is done without the owner.

1. **Ask first, change nothing.** `DATABASE_MIGRATOR_URL=… node scripts/p2p-only-preflight.ts`, from the commit of this
   release, on the direct (non-pooler) endpoint. It runs the migration's own checks in a read-only transaction. Exit 1 lists
   what the migration would refuse over: stop there, and the owner decides what those rows are.
2. **The backup of record:** a Neon branch of production named `before-46-<date>`. It is the only way back.
3. **Stop the worker** (ECS desired count 0) and confirm its last heartbeat. With no deal open it may stay up: an old worker
   only logs errors until step 6, and a migration that deadlocks against it rolls back whole and can simply run again.
4. **Migrate.** `DATABASE_MIGRATOR_URL=… node scripts/migrate.ts` (45 → 46), through the migrator login on the direct endpoint.
   A refusal changes nothing: go back to step 1.
5. **The web app.** Merge the release to `main`; Vercel deploys it. It is ready once `/api/health/ready` answers 200 on the
   public, app and desk hosts. Merged before step 4, the site would answer 503 until the migration ran: this order keeps that
   window to the deployment.
6. **The worker.** The *Worker image* workflow builds only from `main`, so run it now, update the stack to the digest it
   prints (`inrp2p-worker@sha256:…`, not a tag), start it, and confirm its heartbeat and `onchain_cycle`.

If the release does not come up: fix forward, or recover from the branch of step 2 and redeploy the previous release. CI's
`upgrade` job proves the data side on every change: the release at 45 writes its own data and seals its audit log, and this
release carries it to 46 with nothing lost, the books balanced and the seal chain continued (`scripts/upgrade-check.ts`).

## 13. P2P escrow (ADR 0019)

For a desk with no Indian bank account: the rupees go straight between client and trader, INRP2P holds the USDT.

1. **Migration 39.** `DATABASE_MIGRATOR_URL=… node scripts/migrate.ts` (38 → 39); the release then requires 39. Nothing
   changes until the programme says P2P.
2. **The programme settles P2P.** Every trader route is P2P: migration 46 moves any older one, and a live route can be nothing
   else. Before it, at schema 45, an older route refuses acceptance until Desk → Traders → Programme is saved once.
3. **The platform's TRX budget.** P2P transfers are paid from the platform's budget, not a trader's deposit: send TRX
   from a wallet no trader registered to the budget wallet and record it on the Network page (*Record a top-up*,
   *the platform's own*). Each deal holds about two transfers' worth until it closes.
4. **Every trader's and client's own bank account.** A trader is paid into, and pays from, the account on its trader
   file; a client likewise from its registered account. The counterparty's account is shown only to the side that pays,
   only while it is to pay.
5. **The client rate on assignment.** A P2P order is sized at the client rate the desk will quote: *Assign* asks for it,
   and the quote must use exactly that rate.

The worker's `escrow_deadlines` job (every minute) cancels a deal whose seller did not fund the escrow in 30 minutes
(the trader of a BUY, the client of a SELL) or a BUY not paid in time — the trader's USDT then goes back by the signer —
and gives the desk a case for a late payment or a late confirmation (RUNBOOKS `p2p-escrow`). An unfunded escrow is
cancelled only once the deposit scanner has completed a read of the whole chain 5 minutes past its deadline and nothing
is on its way into it, so it does nothing while chain monitoring is down. It needs nothing configured; the signer must
be switched on for escrow returns to be sent.

## 14. Desks (ADR 0020)

### 14.0 The release from production at 37 (stage 1 of desks)

Production stopped at schema 37 on 2026-10-16 (new business paused, the signer's automatic sends off). This release
carries 38 (§12), 39 (§13) and 40 (below) at once, with one web deployment and one worker image. In order:

1. **The code.** The branch merged to `main` with all seven CI jobs green on its final commit — `visual-pages` against
   baselines recorded by the canonical workflow (the desk's, the P2P and the Desks/Revenue pages are new) — and the
   worker image built for that commit by the *Worker image* workflow (`inrp2p-worker@sha256:…`, not a tag).
2. **Stop the worker** (ECS desired count 0) and confirm its last heartbeat. Nothing may write while the schema moves.
3. **The backup of record**: a Neon branch of production named `before-40-<date>` (a physical copy: the audit seal chain
   restores intact). A logical JSON-rows backup as on 2026-10-16 may be taken beside it, but it cannot tell a JSON `null`
   from SQL `NULL` in `jsonb` columns, so the first audit seal of a database restored from it does not verify (seen in
   the rehearsal below) — it is not the backup to roll back to.
4. **Migrate 37 → 40** through the migrator login on the direct (non-pooler) endpoint:
   `DATABASE_MIGRATOR_URL=… node scripts/migrate.ts`. Rehearsed on 2026-10-23 on a local copy of production's rows (the
   2026-10-16 backup, at 36): 37–40 applied in 75 ms; trades, journals, entries, audit events and seals the same before
   and after, not one audit or ledger row changed; every read model of the release answered on that data.
5. **The web app.** Vercel deploys `main` on merge; it is ready once `/api/health/ready` answers 200 on the public, app
   and desk hosts (it checks schema 40 through the application login). Optional new settings: `TELEGRAM_*` (item 6 below).
6. **The worker image.** Update the stack to the image digest of step 1 (a change set, as on 2026-10-16), start it, and
   confirm its heartbeat and `onchain_cycle`. The signer stays off for automatic sends until step 8.
7. **What the owner decides on the desk**, in this order: the programme to **P2P** (§13 item 2); the TRX price renewed
   (Network); each trader's TRX network deposit sent from its registered wallet (item 2 below); the revenue wallet
   registered (item 7 below).
8. **Resume**: the signer's automatic sends on, then new business open — once the first controlled deal has settled
   end to end.

1. **Migration 40.** `DATABASE_MIGRATOR_URL=… node scripts/migrate.ts` (39 → 40), with the backup taken as for 37; the
   release then requires 40, the web app and the worker image alike. Nothing changes for open deals.
2. **P2P network fees move to the traders.** From 40 on, every new P2P quote is funded by its trader's network deposit
   (IX103): before switching the programme to P2P, each trader sends TRX from its registered wallet to the budget wallet
   (Traders → Network deposit) — about 40 TRX holds one open deal at today's prices. The platform's own TRX is no longer
   used by P2P deals; a P2P trader without TRX receives no orders (`NETWORK_DEPOSIT_SHORT`).
3. **Fees.** `fee_policy` starts at 0.25% (own deal) and 0.6% (network deal, stage 2). A change is proposed on
   *Desks* → Fee by someone with `fees:propose` and approved by another person with `fees:approve` (block 11).
4. **Team invitations are emailed** by the worker (`client_invite.send`, handler `team_invite_email`), registered whatever
   the email configuration, like acceptance codes: without `RESEND_*` they fail visibly, and an invited person can still
   sign in and accept on the client app. Links in them use `CLIENT_BASE_URL`.
5. Desks themselves need nothing configured: an approved trader's administrator opens one under **Desk** in the client
   workspace. Its page is `PUBLIC_BASE_URL/<handle>` and its links
   `PUBLIC_BASE_URL/d/<token>`, both on the public host; taking a deal from either happens in the client app (`/desks/<handle>`,
   `/d/<token>`), after signing in.
6. **Telegram alerts (optional).** Create a bot with @BotFather. On the worker (AWS): add `TELEGRAM_BOT_TOKEN` to the
   secret `inrp2p/worker` by hand **first** (a task whose secret lacks a referenced key does not start), then update
   the stack with the current template and the parameter `TelegramBotUsername`. On the web app and the worker alike,
   `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` (without @) and, on the web app, `TELEGRAM_WEBHOOK_SECRET` (24+ random
   characters). Then set the bot up once from the operator console: **Desk → Bhai → Set up the bot** (step-up). It
   points the webhook at the public host for messages and button presses, and gives the bot its name, description and
   menu (ADR 0042). Press it again whenever the public host changes or the desk says the bot is deaf or outdated.
   Without these, no "Connect Telegram" is shown and the worker registers no Telegram channel.
7. **INRP2P's earnings (block 10).** Register the platform's **revenue wallet** on *Revenue* (an address INRP2P holds the
   keys of — a hardware wallet or its cold wallet, never a deal address or an exchange account). Until it is registered
   nothing is swept: earnings stay, safe, at their deal addresses. Sweeps are paid from the **platform's** TRX budget
   (Network budget → record a TRX deposit to the budget wallet as the platform's); without platform TRX they wait. Set
   the minimum an address must hold to be worth a sweep on *Revenue* → Sweeping (default 20 USDT). TRX reclaims from idle
   deal addresses need nothing configured.
8. **INRP2P's controls over desks (block 11).** *Desks* (`/desk-ops` on the operator host) needs `desks:view` (OWNER,
   DEALER, FINANCE); suspending, hiding a page and renaming need `desks:moderate` (OWNER, DEALER) and a step-up; the fee
   needs two people (`fees:propose`, `fees:approve`: OWNER, FINANCE). Nothing to configure; the desk is told each decision
   in the app and, when connected, in Telegram.

## 15. Network fees in USDT through GasFree (ADR 0022)

Migration `0041` (schema 41) adds GasFree but **does not switch it on**: production keeps TRX deposits (`BURN`), as at
40, and nothing has to be configured for the release. Once switched on (step 4), new P2P deals get GasFree accounts as
their addresses and carry their network in USDT; nobody prepays anything — no TRX for desks, no float for the platform.
Deals already accepted keep their terms and addresses.

1. **Release order** (from production at 40): the code on `main` with all CI jobs green; stop the worker; a Neon branch
   `before-41-<date>`; `node scripts/migrate.ts` through the migrator login (direct endpoint); Vercel ready on 41; the
   worker image of the same commit. Nothing on Vercel changes: the web app derives GasFree addresses itself and never
   calls GasFree.
2. **A GasFree API key** (developer.gasfree.io, the owner's account, free): `GASFREE_API_KEY` and `GASFREE_API_SECRET`.
   First on Nile (`GasFreeNetwork = nile`, a staging stack) for the walkthrough in RUNBOOKS `gasfree`, then mainnet.
3. **The worker's secret first, then the stack.** Add `GASFREE_API_KEY` and `GASFREE_API_SECRET` to `inrp2p/worker`
   (empty strings until GasFree is used) **before** updating the stack: ECS refuses to start a task that names a key the
   secret does not have. Then update the stack with `GasFreeNetwork`, all other parameters `UsePreviousValue`. The worker
   logs `GasFree: mainnet` at start and refuses to start on half the credentials. Within ten minutes it reads GasFree's
   fees from the controller (`gasfree_fee_refresh`; the Network page shows them).
4. **Switching deals to GasFree** is one policy change (*Network* → *Deal on GasFree*, step-up), refused until the fees
   were read within the hour. **Back to TRX deposits** is the same switch the other way, never refused; deals already
   on GasFree finish on GasFree.
5. **Desks** need nothing: no deposit, no TRX. TRX left in old network deposits stays withdrawable on *Network deposit*.
6. **Custody (accepted by the owner, ADR 0022 §3):** while a deal is open its USDT sits in a GasFree account and moves only
   through GasFree. If GasFree stops answering, deals wait (RUNBOOKS `gasfree`); the health check
   `gasfree_permits_stuck` says so.


## 16. A P2P deal's chat and its time to pay by rail (ADR 0023)

Migration `0042` (schema 42) adds the deal chat (`deal_message`, `deal_file`), the per-deal pay window
(`p2p_pay_window`) and the programme's `p2p_timing` (UPI 15 / IMPS 30 / NEFT 60 / RTGS 45 minutes to pay, NEFT 180 and
RTGS 90 to confirm, a 5-minute final period). Deals waiting for their rupees at the migration keep their 30 minutes. No
new secret, bucket or service: chat files are stored in the database (3 MB each), and server actions accept up to 4 MB.

1. **Release order** (from production at 41): the code on `main` with all CI jobs green; stop the worker; a Neon branch
   `before-42-<date>`; `node scripts/migrate.ts` through the migrator login; Vercel ready on 42; the worker image of the
   same commit. The web app and the worker must both be at 42: the worker opens, warns and closes the pay windows, the
   web app shows them.
2. **Times** are changed on the desk, Traders → Programme → "P2P deal times" (`traders:configure`, ⧗); a running deal
   keeps the times it opened with.
3. **Support calls** arrive on the desk's queue as "Support called to a deal chat" (`P2P_SUPPORT`, a warning, never a
   hold); INRP2P answers in the deal's chat on the trade's panel and closes the case with "Answered in the deal chat".

## 17. Sign in with email or Telegram, confirm with another factor (ADR 0026)

Migration `0043` (schema 43) records how each session was opened, lets a step-up be a code to the email or to Telegram,
and keeps a person's linked Telegram as Better Auth's account row. Client sessions now last 30 days (7 without use).

1. **Release order** (from production at 42): the code on `main` with all CI jobs green; a Neon branch
   `before-43-<date>`; `node scripts/migrate.ts` through the migrator login; Vercel ready on 43; the worker image of the
   same commit (it checks the schema version too). Sessions opened before 43 keep working and read as opened by email.
2. **Log In with Telegram (optional, recommended).** In @BotFather open the alerts bot (`TELEGRAM_BOT_USERNAME`) → *Login
   Widget*: add the allowed URLs `https://<APP_HOST>` and `https://<APP_HOST>/api/auth/callback/telegram` (exactly
   `CLIENT_BASE_URL` + that path), keep the signing algorithm RS256, and copy the Client ID and Client Secret into the web
   app's `TELEGRAM_LOGIN_CLIENT_ID` and `TELEGRAM_LOGIN_CLIENT_SECRET` (the secret is a secret). Redeploy. "Continue with
   Telegram" then appears on the client sign-in, and "Connect Telegram" in Account & security. Without them, sign-in and
   confirmation are the email code and the authenticator, and Telegram alerts link by their `/start` code as before.
3. **Nothing to tell clients first.** A client with only their email who next adds a second bank account, withdraws, or
   changes the team is asked to connect Telegram or set up an authenticator — in place, in a minute.
4. **A lost Telegram** is disconnected by the desk after confirming the person: `client_user.reset_mfa` with
   `factor: 'TELEGRAM'` (OWNER or SUPPORT, step-up, a reason). It ends every session of that person.

## 18. Onboarding by rule and limits from the reserve (ADR 0024)

Migration `0044` (schema 44) adds to the programme `auto_review` (**off**), `risk_policy` (**on**, the default levels) and
`settlement_change_hold_hours` (24); to each trader `approved_at` (filled from the last review of approved and paused
traders), `auto_review_flags`, `auto_reviewed_at`, `proposal_effective_at`, `proposed_by`; IX138; and the inbox kind
`TRADER_SETTLEMENT_CHANGE`. No new secret or service.

1. **Release order** (from production at 43): CI green on the commit; stop the worker; a Neon branch `before-44-<date>`;
   `node scripts/migrate.ts` through the migrator login; Vercel ready on 44; the worker image of the same commit. The
   worker runs the review (`trader_auto_review` handler) and applies due changes (`trader_orders_sweep`).
2. **Before switching auto-review on:** the programme's default Security Reserve must be set (an application is never
   approved by rule without it). Then Traders → Programme → "Approve traders by rule"; every application already waiting
   is reviewed at once.
3. **Limits** are on from the release. Check each live trader's "Open of limit" on Traders: a trader whose open deals are
   already above its new limit keeps them; it receives nothing new until they finish or it deposits more. Change the
   levels, or switch the limits off, in the same form (⧗).
4. **A payee change already waiting** at the migration has no hold clock: the desk decides it as before.

## 19. Automatic prices (ADR 0025)

Migration `0045` (schema 45) adds `pricing_policy` (seeded **off**), the traders' firm offers and rails on `trader_block`,
`auto_quote`, `rfq`, `rfq_invite`, `rfq_bid` and the inbox kind `TRADER_PRICE_REQUEST`. No new secret or service: the worker
reads two public order books (WazirX, CoinDCX) with no key.

1. **Release order** (from production at 44): all CI jobs green; stop the worker; a Neon branch `before-45-<date>`;
   `node --env-file=$HOME/.config/inrp2p/neon-production.env scripts/migrate.ts`; Vercel ready on 45; the worker image of
   the same commit (it runs `reference_rate_refresh` every five minutes and `rfq_sweep` every minute).
2. **Before switching on**: the worker has published both references (Rates → Automatic prices shows their age); traders
   have made at least one side firm (Traders → their side → Instant orders); `network_fee_policy` and GasFree fees are fresh.
3. **Switch on** on Rates → Automatic prices (`pricing:configure`, ⧗, with the reason). Price requests are a second switch.
   Switching off is never refused: requests then wait for a person.

## 20. The fully automatic exchange (ADR 0028)

Migration `0047` (schema 47) adds a side's market rate and its open-ended firm offer to `trader_block`, how an order's market
rate was derived to `trader_order` (IX143), the client's network line to `quote` and `trade_economics` (IX144) and
`trade_request.no_price_reason`. No new secret, service or job.

1. **Release order** (from production at 46): all CI jobs green; stop the worker; a Neon branch `before-47-<date>`;
   `node --env-file=$HOME/.config/inrp2p/neon-production.env scripts/migrate.ts`; Vercel ready on 47; the worker image of
   the same commit. Quotes sent before the migration keep their terms (their network out of the margin) and are accepted
   as they were; every quote made after it carries the client's network line.
2. **Traders**: on their side, "Your rate → Follow the market" with their margin (and, if they want, the rate they never go
   past), then "Instant orders → On until I turn it off". A fixed rate still works, firm for at most seven days.
3. **Switch on** automatic prices and price requests on Rates → Automatic prices, as in §19. From then on a request nothing
   prices honestly closes with a plain answer to the client; nothing is left in the desk's queue for pricing.

## 21. One price for a trader (ADR 0028 §2.7)

Migration `0048` (schema 48) lets a desk's price follow its side (`desk_price.basis`, `rate_micro` and `valid_until` empty for
it). Nothing else in the schema changes; no new secret, service or job.

1. **Release order** (from production at 47): all CI jobs green; a Neon branch `before-48-<date>` (or note the time and WAL
   position: the history is the restore point); `scripts/migrate.ts` with the production env; then merge — Vercel deploys
   `main` at once, and the app at 48 refuses a database at 47. The worker image of the same commit after (it checks the
   schema when it starts).
2. Existing desk prices keep their numbers and their time; a desk changes a direction to "As on Traders" on Prices.

## 22. A deal's hand-offs, and the ways to pay a trader chose (launch audit, 2026-11-10)

Migration `0049` (schema 49) adds three inbox kinds — `P2P_PAY_NOW`, `P2P_PAYMENT_SENT`, `TRADER_SIDE_EMPTY` — to
`client_notification_kind_check`. No table, column, money rule, secret, service or job changes.

1. **Release order** (from production at 48): as §21 — CI green, a restore point, `scripts/migrate.ts` with the production
   env, then merge (the app at 49 refuses a database at 48), then the worker image of the same commit. The worker composes
   the new messages, so until its image is updated the new events (`p2p.pay_window_opened`, `trader.side_empty`) wait in
   the outbox and are delivered when it starts — the email channel withholds anything older than its freshness limit.
2. **What changes for people, with no setting to switch:**
   - Each timed step of a P2P deal is announced to the side it has just become — the seller told to lock its USDT (with the
     minutes it has), the buyer told its time to pay has started (with the IST time), the seller told the buyer says it
     paid — in the inbox and by email, not only in a linked Telegram chat.
   - A deal offers only the rails its trader's side uses (`trader_block.rails`, "Clients pay you by" / "You pay clients by").
     A trader who unticked UPI is no longer paid by UPI; every existing side has all four rails on, as before.
   - A trader's application offers UPI among "How you are paid to this account", and the sides of a trader approved on an
     account it submitted itself start with what it chose. An account the desk added narrows nothing.
   - A client must have a bank account on file before it asks for a price to **buy** USDT (`PAYER_ACCOUNT_REQUIRED`); the
     Exchange, a desk's page and a deal link each offer to add it in place.
   - A client cannot archive the bank account or wallet an open trade pays to, or its trader account settles with
     (`DESTINATION_IN_USE`). The desk still can.
3. **Visual baselines** change on: the trader application's last step, the Traders home (each side shows its rails), the
   Exchange ticket when buying, and Bank accounts (the per-account transfer list is no longer shown). Re-record them.

## 23. UPI IDs as payment destinations of their own (ADR 0029)

Migration `0050` (schema 50) adds `upi_id`, `p2p_pay_window.payee_upi_id`, `fiat_transfer.payer_upi_id`, the inbox kind
`DESTINATION_REJECTED` and two guards (IX145, IX146). No secret, service or job changes.

1. **Release order** (from production at 49): CI green, a restore point, `scripts/migrate.ts` with the production env, then
   merge — the app at 50 refuses a database at 49 — then the worker image of the same commit. Merging first makes the
   site answer 500 until the migration runs (as on 2026-11-09 and 2026-11-10).
2. **What changes for people at once:** no deal is paid by UPI until someone has a verified UPI ID. Deals that would have
   gone by UPI to the account address go by IMPS until then. Nothing in progress changes: a window already open keeps its
   method.
3. **The desk's new task:** Clients → "UPI IDs to verify". For each, start a payment to the address in a UPI app without
   paying, type the name it shows, and verify — or reject with a note the client reads.
4. **Before switching it on for real money:** one rupee by a deal's code to a verified UPI ID from GPay, PhonePe and Paytm
   on Android and iOS.

## 24. The one who pays a UPI ID checks it (ADR 0030)

Migration `0051` (schema 51): `upi_id` gains `name_confirmed_*` and `reported_*`, `p2p_pay_window` gains
`payee_name_confirmed_at`, a UPI ID may go `ACTIVE → PENDING_REVIEW`, `ACTIVE` no longer needs a reviewer, and the inbox
kind `DESTINATION_PAUSED`. It makes any UPI ID still waiting from 0050 live, and gives verified ones their confirmation.
No secret, service or job changes; no new IX code.

1. **Release order** (from production at 50): CI green, `gh pr view` to see the PR is **not merged yet**, a restore point,
   `scripts/migrate.ts` with the production env, then merge — the app at 51 refuses a database at 50 — then the worker
   image of the same commit. The worker at 50 keeps running on a database at 51 until it restarts: it handles no event of
   0051 (`client.destination_paused` waits for the new worker; nothing about money depends on it).
2. **What changes for people at once:** a UPI ID is ready the moment it is added — up to ₹25,000 a payment and a day until
   one deal to it is confirmed. A buyer paying it ticks "My UPI app shows <name>" before "I've paid", or says it shows
   another name and pays the bank account instead.
3. **The desk's task changes:** Clients → "UPI IDs paused by a payer" lists only addresses a payer reported. Look the address
   up in a UPI app: the owner's own name puts it back (full limits); another name rejects it with a note.
4. **Before real money** (unchanged from §23.4): one rupee by a deal's code to a UPI ID from GPay, PhonePe and Paytm.

## 25. Where each sign-in came from

Migration `0052` (schema 52): the table `sign_in`, one row per sign-in on either surface — who, the session it opened,
how (email code, Telegram, password), the address Better Auth resolved, the country / subdivision / city from Vercel's
`x-vercel-ip-country`, `x-vercel-ip-country-region` and `x-vercel-ip-city` headers, and the user agent. The application
adds and reads rows; it cannot update or delete them (`sign_in_append_only`, grants). Rows are never exported. No secret,
service or job changes; no new IX code; nothing is sent to a third party to look an address up.

1. **Release order** (from production at 51): CI green, `gh pr view` to see the PR is **not merged yet**, a restore point,
   `scripts/migrate.ts` with the production env, then merge — the app at 52 refuses a database at 51 — then the worker
   image of the same commit. The worker at 51 keeps running on a database at 52 until it restarts; it writes no sign-in.
2. **What changes at once:** every sign-in from then on is recorded. Clients → Joined shows the city of a client's first
   recorded sign-in; a client's page shows its first sign-in and the latest ones with place, address and device; a trader's
   applicant sheet shows where it signed in from. Clients who signed in before 52 show their live sessions' address and
   device, without a place, until they sign in again.
3. **Who sees it:** `client:manage` only — the roles that see a client's contacts.


## 26. Where traders come from: `inrp2p.com/traders` (ADR 0031)

Migration `0053` (schema 53): three new tables — `acquisition_visitor`, `acquisition_event`, `acquisition_link` — and
nothing else in the schema changes. The application adds and reads rows; it cannot update them (`*_append_only`, grants).
Rows are never exported. No secret, env variable, service or job changes; no new IX code; no third party is loaded.

1. **Release order** (from production at 52): CI green, `gh pr view` to see the PR is **not merged yet**, a restore point,
   `scripts/migrate.ts` with the production env, then merge — the app at 53 refuses a database at 52 — then the worker
   image of the same commit. The worker at 52 keeps running on a database at 53 until it restarts; it reads none of these.
2. **What changes at once:** `inrp2p.com/traders` is the trader page instead of a redirect to the workspace (everything
   under it still redirects); the client site's "For traders" links lead there; the trader sign-in's "Back" leads there;
   the sitemap lists it. Desk → Traders → **Acquisition** shows the funnel from the first visit on.
3. **Campaign links:** `https://inrp2p.com/traders?utm_source=telegram&utm_medium=post&utm_campaign=<name>&ref=<code>&for=usdt`
   (`for` is `usdt`, `inr` or `otc`; every parameter is optional).


## 27. Opening an account with Telegram (ADR 0026, amended 2026-11-22)

Migration `0054` (schema 54): a check on `auth_user` (a `@telegram.invalid` placeholder address belongs only to a client
and is never verified) and a new body for the IX136 trigger (an account without a verified email may hold only the
Telegram its placeholder names). No table, secret, env variable, service or job changes; no new IX code.

1. **Release order** (from production at 53): CI green, `gh pr view` to see the PR is **not merged yet**, a restore point,
   `scripts/migrate.ts` with the production env, then merge — the app at 54 refuses a database at 53 — then the worker
   image of the same commit. The worker at 53 keeps running on a database at 54 until it restarts; it never creates users.
2. **What changes at once** (where Login with Telegram is configured): "Continue with Telegram" on the workspace sign-in
   opens an account for someone new instead of sending them to email first; the sign-in page says either way opens an
   account. Such a person is shown by their Telegram (`@username`) in the workspace and on the desk, adds their email from
   Account & security (or when a change first needs a second factor), and cannot disconnect Telegram until they have.
3. **The same person, twice:** a still-empty Telegram account that adds the email of an account opened earlier joins it —
   the Telegram moves there, the empty one is closed. Audited as `client_user.identity_joined` and `user.telegram_linked`
   (`via: joined`).

## 28. No client turned away (ADR 0032)

Migration `0055` (schema 55): `trade_request.waiting_since/waiting_until` (a request nothing priced waits for a trader),
`no_price_reason` allowed on a request that waited, `auto_quote.held` and a new body for the IX139 trigger (a price held for
a waiting client is 600 seconds, IX147: only for a request that waited), and three inbox kinds — `WAITING_PRICE_READY`,
`WAITING_ENDED`, `TRADER_CLIENTS_WAITING`. A new worker job, `waiting_requests_sweep` (every minute), and a Telegram handler
for those three notes. No secret, env variable or service.

1. **Release order** (from production at 54): CI green, `gh pr view` to see the PR is **not merged yet**, a restore point,
   `scripts/migrate.ts` with the production env, then merge — the app at 55 refuses a database at 54 — then the worker image
   of the same commit. Until that image runs nobody looks at a waiting request again — it is never priced, and the old
   worker's expiry closes it after a day without a message — so roll the worker the same hour.
2. **What changes at once** (with automatic prices on): a request nothing prices is no longer declined. It stays open for
   24 hours; the traders with that side hear "A client is waiting for your price" (inbox, email, Telegram — once per half
   hour each); the Traders home leads with the waiting demand. The minute a firm offer takes it, the price is held for the
   client for 10 minutes and it is told by inbox, email and Telegram; a day with no price closes it with a plain message.
3. **Nothing to switch:** it follows automatic prices. With them off, requests wait for a person as before, and a request
   that was waiting when they were switched off goes to the desk's queue at the next minute.

## 29. One book: clients meet clients, and nothing waiting is lost (ADR 0033)

Migration `0056` (schema 56): `peer_policy` (off, 25 bps, 50 USDT minimum), `peer_match` (IX148), `peer_strike`,
`push_subscription`/`push_delivery`; `trade_request.wait_hours/peer_paused_at/held_lapses/peer_told_at/peer_told_rate_micro`,
status `MATCHED`, `no_price_reason = 'OUTSIDE_LIMIT'`, `target_rate_micro` movable by its client; `trader_profile.status =
'PERSONAL'` (and `PERSONAL > UNDER_REVIEW`); `quote.accepted_via = 'STANDING'`; IX144 allows the taker's half of a meeting's
network; `inrp2p_reserve_sender_trader` leaves personal sides out; six inbox kinds. A new worker job, `peer_sweep` (every
minute), handlers for the meetings' notes, `waiting.look_now` (the waiting sweep runs at once when a trader comes online, a
side changes or the market is read) and Web Push.

1. **Release order** (from production at 55): CI green, `gh pr view` to see the PR is **not merged yet**, a restore point,
   `scripts/migrate.ts` with the production env, then merge — the app at 56 refuses a database at 55 — then the worker
   image of the same commit, the same hour (until it runs, no meeting ends, no lapsed held price is resumed, nobody is told).
2. **Web Push (optional).** `node scripts/vapid-keys.ts ~/.inrp2p-push/vapid.json` makes the deployment's one VAPID key
   pair (P-256, base64url): the private half only in that file, readable by its owner alone; the public half printed.
   **The worker's secret first, then the stack**: add `WEB_PUSH_PRIVATE_KEY` to `inrp2p/worker` (an empty string until push
   is wanted) — ECS refuses to start a task that names a key the secret does not have — then update the stack with
   `WebPushPublicKey` and `WebPushSubject` (`mailto:` an address of INRP2P's), all other parameters `UsePreviousValue`.
   On Vercel, `WEB_PUSH_PUBLIC_KEY` (the same value, Production) and a redeploy. Without them "Notify me here" and the
   Account card are not shown and the worker logs `web push: not configured`; nothing else changes. With them the worker
   logs `web push: configured`, and a malformed key stops it at start — the stack's patterns refuse one first. Keep the
   pair: a new one drops every browser's subscription.
3. **What changes at once** (automatic prices on): a client's own price bounds every automatic price (a price past it is
   not sent — the request waits, `OUTSIDE_LIMIT`); a lapsed held price returns its request to the wait instead of the desk's
   queue; the client chooses how long it waits (1 h, a day, 3 days, a week) and gets "Keep looking" when a wait ends; "N
   traders online" replaces "N traders know"; a client's deal moments reach its Telegram (TD-46).
4. **Switch on (owner):** Rates → *Clients meet clients* → *Let clients meet clients* (reason + authenticator code). Fee
   and smallest meeting are on the same card. From then on two waiting clients see each other's price, meet in one tap, and
   the one asked starts the deal from its Exchange (`/deals/<ref>` follows it to the end).

## 30. The robot at the front line (ADR 0034)

Migration `0057` (schema 57): `robot_policy` (append-only; starts in a **dry run**, rules-only answers, quiet 22:00–09:00 IST,
300 model answers a day), `robot_preference` (each person's consent, snoozes, what they saw), `robot_touch` (every message it
decided, sent or rehearsed, and whether the person then acted), `robot_case` (a question passed to a person), `robot_exchange`
(questions and answers, deleted after 90 days); inbox kinds `ROBOT_NOTE`, `ROBOT_REPLY`; a note's link may carry a short
query (`/exchange?again=RQ-…`). A new worker job, `robot_sweep` (every ten minutes), and its delivery handler. The web app
serves `/robot`, `/api/client/robot`, the stop link `/robot-quiet/{touch}.{token}` (no session) and the desk's `/robot-desk`;
the bot now answers every message.

1. **Release order** (from production at 56): CI green, `gh pr view` to see the PR is **not merged yet**, a restore point,
   `scripts/migrate.ts` with the production env, then merge — the app at 57 refuses a database at 56 — then the worker image
   of the same commit, the same hour (until it runs, nothing is rehearsed and no answered question reaches its asker
   outside the inbox).
2. **What changes at once:** the robot appears in every workspace page's masthead and answers questions in the app and in
   the bot (rules first; anything else goes to a person on the desk's Robot page). Outside the app it **sends nothing**: it
   rehearses (dry run) and the desk reads every message it would have sent under Robot → Activity.
3. **Switch on (owner):** Robot → *Switch outreach on* (reason + authenticator code). Optional: set `ANTHROPIC_API_KEY` (and
   `ROBOT_AI_MODEL`) on Vercel, redeploy, then *Let a model answer too*. Each playbook can be switched off on the same card.
4. **Cost:** one indexed statement every ten minutes plus a few people's reads; at night or switched off, none. A model call
   only for a question no rule knows, capped per day.

## 31. Bhai Pot (ADR 0037) — withdrawn

Migration `0058` (schema 58) is applied in production; the feature was removed from the code on 2026-11-30 without a
migration of its own, so its removal needs no release order. Its three tables (`spin_policy`, `spin`,
`spin_pot_entry`) hold only the seed row and are read by nothing; the next migration drops them (TD-49). A worker image
older than the removal still runs the pot's sweeps, which do nothing while spins are off.

## 32. Deal accounts used again (ADR 0038), and the fee at 1% (D-30)

Migration `0060` (schema 60) adds one row to `fee_policy`: **INRP2P's fee on a desk's own deal is 1% from the moment the
migration runs** (0.25% before) — every desk price made after it; prices already given keep theirs. Say so to the desks
before migrating. Nothing else is in it.

Migration `0059` (schema 59): `network_fee_policy.usdt_path` (**`SWEPT`** after the migration — nothing changes) and
`pool_cooldown_seconds` (a week), `deposit_address.gasfree_controller`, `quote_network_fee.usdt_path`, the guards IX149
and IX150, and the network earmark of a fee sweep taken from the swept trades' margins. With it, for the one book (ADR
0033, amended): `peer_match.usdt_path`, `trade_request.continues_request_id` and the note kind `REQUEST_CONTINUES` —
they change nothing until clients meet (*Rates* → *Clients meet clients*, still the owner's switch). The worker needs no
new configuration: the same GasFree credentials, the same jobs (`deposit_address.cooldown_release`, `onchain_cycle`,
`tron_scan`).

1. **Release order** (from production at 58): CI green, `gh pr view` to see the PR is **not merged yet**, a restore point,
   `scripts/migrate.ts` with the production env (59, then 60), then merge — the app at 60 refuses a database at 58 — then the worker
   image of the same commit, before the switch below: only a worker of this release gives a deal a waiting account, returns
   accounts to the pool and records a new account's controller.
2. **What changes at once:** every sweep out of a GasFree account pays its network out of the fees it moves, at GasFree's
   fee as read now — the same 1.5 USDT a `SWEPT` deal left for it. New deal accounts record their controller. Nothing a
   client, a desk or a trader sees.
3. **Switch on (owner), Desk → Network:** *Use accounts again* (reason + code), with the web app and the worker both at 60.
   From then a new deal carries 3 USDT on a new account and 1.5 USDT on one that has rested; INRP2P's fees are swept by
   address once they reach the sweep minimum (*Revenue* → policy; 20 USDT by default). Deals already priced keep their
   terms. *Use accounts once* switches back and is never refused.
4. **What to watch:** *Network* → *Accounts waiting* (and resting); *Revenue* → earned at addresses against swept;
   `FUNDS_AFTER_TRADE_CLOSED` cases on waiting accounts (RUNBOOKS `gasfree`).
5. **Cost:** the scanner also reads the accounts that wait (as it reads the ones that rest, TD-47); a price reads the pool
   with one indexed statement.

## 33. Bring a bhai (ADR 0039)

Migration `0061` (schema 61): `bhai_policy` (append-only; starts **off**, 20%, 6 months, 10 USDT), `bhai_code`,
`bhai_referral` and `bhai_reward` (append-only), `bhai_payout` (a withdrawal; `REQUESTED` → `PAID` with its transaction).
It also drops Bhai Pot's empty tables (TD-49). The worker's `robot_sweep` adds each invited account's completed deals'
rewards. The web app serves `inrp2p.com/b/{code}` (public), `app…/b/{code}` (remembers the link, opens the sign-in),
`/invite`, and the desk's Bring a bhai section on `/robot-desk`.

1. **Release order** (from production at 60): CI green, `gh pr view` to see the PR is **not merged yet**, a restore point,
   `scripts/migrate.ts` with the production env, then merge — the app at 61 refuses a database at 60 — then the worker
   image of the same commit (CloudShell).
2. **What changes at once:** nothing a person sees; the programme is off.
3. **Switch on (owner), Desk → Bhai → Bring a bhai:** *Switch Bring a bhai on* (reason + code); terms on the same card.
   Owner or finance send withdrawals from the TRC20 hot wallet and record each transaction there.
4. **Cost:** one indexed statement per sweep; the layout reads the switch with its other frame reads (one round trip).

## 34. A trader starts without a Security Reserve (ADR 0040)

Migration `0062` (schema 62): replaces `inrp2p_valid_risk_tier`, `inrp2p_valid_trader_risk_policy` and
`inrp2p_guard_trader_approval` (IX138), adds `inrp2p_base_usdt`, `inrp2p_base_of`, `inrp2p_starts_without_reserve`, and
lets the programme's and a trader's reserve be zero — only while the policy's first level has a limit of its own
(`trader_program_start_without_reserve`). **No row changes**: the policy, the programme's reserve and every trader's
requirement are what they were.

1. **Release order** (from production at 61): CI green, `gh pr view` to see the PR is **not merged yet**, a restore point,
   `scripts/migrate.ts` with the production env, then merge — the app at 62 refuses a database at 61 — then the worker
   image of the same commit (CloudShell): review by rule and Bhai's sweep run there.
2. **What changes at once:** nothing a trader or a client sees. One thing for Bhai: an approved trader whose reserve does
   not cover its requirement is now told that (`fund_reserve`), not to set prices; and an approved, priced, offline trader
   is told when clients asked for its side (`go_online`). Both are SERVICE playbooks under the robot's own switches
   (Desk → Bhai); hold them there first if a trader should not be written to yet.
3. **Switch on (owner), Desk → Traders → Programme** — one save, with a reason and a code:
   - *Limits*: "No reserve: one deal" and "No reserve: open" on each level (suggested: 300 / 600, 1,000 / 3,000,
     5,000 / 15,000);
   - *Default Security Reserve*: `0`.
   The form refuses the reserve at zero without the first level's limit, and so does the database. Applications already
   waiting are reviewed again at once; the public page says "No deposit to start" within a minute.
4. **Switch back:** set a reserve above zero (new applicants are asked for it again), or clear the levels' own limits
   after it. Traders already approved at zero keep a requirement of zero; `trader.set_required_reserve` changes one.
5. **Watch:** Desk → Traders (applications approved `via AUTO_REVIEW` with "no Security Reserve to start"), the trader's
   level and open deals, and disputes or unwinds on a trader with no reserve — each takes its own limit away for the
   policy's clean days.

## 35. Meeting in the middle (ADR 0033 addendum)

Migration `0063` (schema 63): `peer_match.halfway` and IX148 for such a meeting (bounded by both yeses and the fee, once
per pair of requests). The worker ends silent meetings and tells clients (`peer_sweep`, the peer inbox handler): a worker
older than this commit would strike a silent maker of a middle and never mention the middle, so it ships with it.

1. **Release order** (from production at 62): CI green, `gh pr view` to see the PR is **not merged yet**, a restore point,
   `scripts/migrate.ts` with the production env, then merge — the app at 63 refuses a database at 62 — then the worker
   image of the same commit (CloudShell) within the hour.
2. **What changes at once** (peer matching is on in production): two waiting clients whose prices do not cross are each
   offered the deal half way between them, and told once; the desk queue shows each waiting request's gap and middle.
3. **Switch:** none of its own — it follows Rates → Clients meet clients.
4. **Cost:** the desk reads its book in six statements with the queue's; a client's wait reads one more indexed statement.

## 36. The proxy kept warm for visitors from India (`deploy/aws/inrp2p-warm-bom1.json`)

The proxy (`apps/web/src/proxy.ts`) runs where a request enters Vercel, not in `iad1` with the functions, and on the Hobby
plan an idle one is stopped after 5¼–6¼ minutes like every process (ADR 0021 §8). The worker's site warm enters at `iad1`;
visitors from India enter at `bom1`. On 2026-12-02 (05:50–15:08Z) people in India came 6 times (191 requests through the
proxy at `bom1`, besides a bot's 2), and every visit began after 9 minutes to 3 hours of silence there — so if `bom1`
runs a proxy of its own, each visit's first request waited for it to start. Whether it does is not published: Hobby
runs the proxy "in fewer regions". Requests through `arn1` used `fra1`'s (a warm `/` came 40–50 ms after a static file,
against 10–25 ms through `fra1` itself; measured 2026-12-02 from Europe). So it is measured from Mumbai first, in the
owner's own AWS account; the address goes to no third-party probe service.

1. **Measure (owner, ~17 minutes):** AWS CloudShell in ap-south-1 (Mumbai) → Actions → Upload file →
   `deploy/aws/proxy-probe.sh`, then `bash proxy-probe.sh`. Keep the tab open and click into it once halfway (a session
   ends after 20–30 minutes without input). It asks only `app.inrp2p.com/` (a 307 the proxy answers alone) and
   `/favicon.ico` (static, never seen by the proxy): now, after 3, 5 and 8 idle minutes, and once right after. It prints,
   per round, whether the proxy was cold and how far it runs (a warm `/` minus the static file), and its last line reads
   the result. A visitor from India in between resets the idle clock; the request log tells (`edgeNetworkRegion` `bom1`,
   `requestId` = the end of `x-vercel-id`).
2. **Create the stack** only when the last line says a quiet spell stops the proxy visitors from India use (cold after
   8 minutes, wherever it runs but the US). Upload `deploy/aws/inrp2p-warm-bom1.json` the same way, then:

   ```bash
   aws cloudformation deploy --region ap-south-1 --stack-name inrp2p-warm-bom1 --template-file inrp2p-warm-bom1.json --capabilities CAPABILITY_IAM
   ```

   Four resources and no code: an EventBridge rule, `rate(3 minutes)` with no retries, whose target is an API destination
   sending `GET https://app.inrp2p.com/api/health/live` — the liveness route, which passes the proxy and reads nothing;
   never `/` or a public page (read as visits), never `www` (308). EventBridge requires an authorization on every
   connection, so it sends a fixed header, `x-inrp2p-warm: bom1`; there is no credential. The role may call that one
   destination only. Created anywhere but ap-south-1, the rule stays DISABLED. The owner's own CloudShell identity creates
   it: `deploy/aws/operator-policy.json` covers the worker's stack in us-east-1 only. Wherever the proxy for `bom1` runs,
   these requests meet the same one as visitors from India — except that if it runs in the US (more than 170 ms over the
   static file: `iad1`'s), the worker's site warm already keeps it and this stack adds nothing.
3. **Check (ten minutes later):** the request log shows `/api/health/live` answered 200 every 3 minutes with
   `edgeNetworkRegion` `bom1` and the user agent `Amazon/EventBridge/ApiDestinations`; EventBridge → Rules →
   `inrp2p-warm-bom1` → Monitoring: Invocations every 3 minutes, FailedInvocations 0 (a non-2xx answer or more than 5 s
   counts as failed; nothing is retried). Run the probe again: every round warm.
4. **Switch off:** the same command with `--parameter-overrides State=DISABLED` keeps the stack;
   `aws cloudformation delete-stack --region ap-south-1 --stack-name inrp2p-warm-bom1` removes it.
5. **Cost:** 480 requests a day, about 14,400 a month: on AWS about $0.003 (API destinations are $0.20 per million
   invocations; the connection's secret is included in that price; the data out is kilobytes). On Vercel each is one pass
   of the proxy and of the route handlers' function: with the worker's 29,000, about 43,000 requests a month against
   the Hobby plan's 1,000,000 invocations.

## 37. The release pipeline (ADR 0043)

Production follows main. When `ci` finishes on main, `.github/workflows/release.yml` releases the commit if it is still
main's head, CI's required jobs (`verify`, `upgrade`, `images`) are green and its pull request is not labelled
`hold-release`. Vercel no longer deploys main by itself (`apps/web/vercel.json`); pull requests keep their previews.

### 37.1 What a release does

| Job | What it does | Touches production |
|---|---|---|
| gate | main's head? required CI green? held? | no |
| plan | reads what runs now (the deployment `inrp2p.com` serves, the worker's image → its commit), diffs, traces what the worker loads, checks the stack and that production answers ready | no |
| stage-web | uploads the release commit's files as `vercel deploy` would and has Vercel build them as a production deployment serving no domain (`meta.release=<commit>`; Vercel's REST API, so the team's token works) | no |
| image | builds the worker image, or reuses the one already pushed for the commit (`worker-image.yml`) | no |
| ask | Telegram: 🟠 Approve needed, with what will happen | no |
| go-live | stop the worker → migrate → switch the site (promote) → the new worker → its heartbeat; see ADR 0043 §2.5 | yes |
| report | one message if a job failed without saying so | no |

A site-only release goes out by itself (about 10 minutes from the end of CI). The owner taps **Approve** (GitHub →
the run → Review deployments, or the GitHub app's notification) when a release migrates, changes the worker, finds
production not ready, or cannot read what the site runs. The Telegram message says which.

### 37.2 What the owner reads

✅ released · 🟠 Approve needed · ⚠️ released, a part did not come up and was put back · 🚨 urgent, with the one action
· ❌ not released, production untouched · ⏹ not released (Approve not given). A commit with nothing for production
(documentation, tests, tooling) says nothing. RUNBOOKS `release-failed` covers each.

Each morning at 05:47 UTC the same bot sends the ☀️ brief (`.github/workflows/morning-brief.yml`, docs/ops/README.md).
It says whether production answers and whether everything merged is live. It warns when Vercel no longer takes the
release token, so a release does not find out first. It lists what waits for the owner: an Approve, a pull request, or
a release that ended red.

### 37.3 Setup in GitHub (once, owner, about 15 minutes)

1. **A Vercel token:** vercel.com → Account Settings → Tokens → Create: scope the team `vbm's projects` → All Projects,
   no expiration.
2. **A Telegram bot of its own** (the alerts bot has a webhook and cannot be read this way): @BotFather → `/newbot` →
   `INRP2P Release`; open it and press Start.
3. **On the Mac:** `bash scripts/release/setup-github.sh` — it creates the environments `release` and
   `release-approval` (deployments from main only; Approve: the owner, who may approve his own merge), sets
   `VERCEL_TOKEN` in both, `DATABASE_MIGRATOR_URL` (from `~/.config/inrp2p/neon-production.env`, never shown) in
   `release-approval` only, the variables `AWS_RELEASE_READ_ROLE_ARN` and `AWS_RELEASE_ROLE_ARN`, the Telegram secrets
   and the `hold-release` label, and sends a test message. Running it again is safe: Enter keeps the saved Vercel token
   and bot, a token pasted twice is taken once, and it names the bot and waits for its Start. It saves no Vercel token
   that does not see the project. The release talks to Vercel's REST API only, so a token scoped to the team ("All
   Projects"), which has no user behind it, is the right one; the Vercel CLI, which asks for the user first, is not
   used (ADR 0043 §2.4).

Until the roles exist (§37.4), a release can still switch the site; one that needs the worker stops with a message.

**The repository stays public** (ADR 0043 §3): in a private repository GitHub Free ignores environment secrets and
protection rules (nothing releases), and Free, Pro and Team ignore required reviewers (a migration would go without the
Approve).

### 37.4 The worker's stack (once per template change, owner, CloudShell)

The pipeline may not change IAM or the template, by design, so a change to `deploy/aws/inrp2p-aws.json` reaches AWS
through the owner — the plan refuses to roll the worker while the template on main is not the one deployed, and
reminds him otherwise. In AWS CloudShell (us-east-1):

```bash
curl -fsSL https://raw.githubusercontent.com/Gatsby01k/INRP2PEXC/main/deploy/aws/update-stack.sh | bash
```

It keeps every parameter's value and reads the change set itself, one plain line per resource, instead of leaving the
judgement to a `y` (on 2026-12-02 a change set of seven rows, three of them expected, was answered `y`):

- **✗ never applied here**: a change to the worker's secret beyond its description or tags (the template holds only
  its placeholder), a removal, a replacement of anything but the worker's task definition, and a change to the worker
  while the stack's `WorkerImage` or `DesiredCount` is not what the worker runs (it would move the worker to another
  image, or start or stop it). The change set is deleted and the output goes to Claude.
- **↻ the worker restarts** (its task definition or service): it runs only on the typed word `restart`, on the image
  the worker already runs; a stopped worker stays stopped and takes `y`.
- **✓ the rest** (roles, the image repository's settings, the logs, the stack's outputs): `y`.

Whatever fails before the change set runs deletes it and says that nothing changed. The template is plain ASCII and the
script reads it as UTF-8: on 2026-12-02 the stack kept a template that did not match main's right after an update, most
likely its `§ … →` mangled by CloudShell's locale, and the release refused every worker change until then. The first
run after ADR 0043 added the roles `inrp2p-release-read` and `inrp2p-release` and made the repository keep ten worker
images instead of five. The second, after the first go-live stopped on `ecr:DescribeRepositories` (2026-12-03), gives
`inrp2p-release` the reads CloudFormation makes in its name (ADR 0043 §2.6): one ✓ row, the release role. If the link
does not load, upload `deploy/aws/inrp2p-aws.json` and `deploy/aws/update-stack.sh` (Actions → Upload file) and run
`bash update-stack.sh inrp2p-aws.json`.

### 37.5 By hand

- **Hold a merge:** label its pull request `hold-release` before merging. The next merge releases everything, the held
  change included; to keep a change out, do not merge it.
- **Release again** (after a fix of the setup, or a held merge): Actions → release → Run workflow (main's head, or a
  commit on main; `ignore_hold` to release a held one).
- **The site's emergency brake** stays Vercel's: the project → Deployments → the previous production deployment →
  Promote (or `vercel rollback`). The next release switches to its own deployment again.
- **A release older than ADR 0043** cannot be released by the workflow (its checkout has no pipeline).

### 37.6 What it costs

No new service. GitHub Actions: about 10 minutes per release (the gate and report run on every main CI, about a minute),
plus the image build (about 8 minutes) when the worker changes. Vercel builds as before. ECR: ten images instead of five,
cents a month.

## 38. Face ID on the desk, and the desk as an app (ADR 0044)

Migration `0064` (schema 64): `auth_passkey` and IX151; `PASSKEY` as a desk session's sign-in method, a sign-in's method
and a step-up's. Additive — code at 63 runs on it unchanged — but the schema check is exact, so the web and the worker
at 64 follow it at once, as with every migration. No secret, no configuration, no switch.

1. **Release:** by the pipeline (§37) once the pull request is merged. It migrates and the worker changes, so it waits for
   the owner's **Approve** (Telegram 🟠); go-live then stops the worker, applies 0064, switches the site and starts the
   worker at 64 — the order of §2, with no minute in which a site at 64 meets a database at 63. Main is released only by
   the pipeline now, so its setup (§37.3, and §37.4 for the worker) comes first.
2. **What changes at once:** the desk's `Permissions-Policy` lets its own pages ask for a passkey (the client app and the
   public site still may not); after a sign-in with the code, a device that can hold one is offered **Face ID** (Touch
   ID, Windows Hello) once; the account menu has **Face ID & passkeys**; the step-up prompt offers **Confirm with Face
   ID** to an operator who has a passkey. `desk.inrp2p.com/manifest.webmanifest` answers without a session.
3. **Install the desk** — iPhone: Safari → `desk.inrp2p.com` → Share → Add to Home Screen ("Desk"). Mac: Chrome or Edge →
   Install; Safari → File → Add to Dock. Windows: Chrome or Edge → Install. Then sign in once with the code and turn on
   Face ID when the desk offers it; a passkey made on the iPhone is in iCloud Keychain, so the Mac's Safari offers it too.
4. **A lost phone:** sign in elsewhere with the password and the code → account menu → Face ID & passkeys → Remove: the
   passkey and every session a passkey opened end.
5. **Watch:** the audit trail (`session.login_passkey`, `user.passkey_added`, `user.passkey_removed`, `session.failed` on
   `/passkey/*` with its reason) and `sign_in` rows with method `PASSKEY`.

## 39. The Pult on Today (ADR 0045)

Migration `0065` (schema 65): `client.test_account` (default false) and `github_pulse` (one row). Additive — code at 64
runs on it unchanged — but the schema check is exact, so the web and the worker at 65 follow it at once. No secret, no
configuration, no switch: GitHub's token is minted per run by Actions itself.

1. **Release:** by the pipeline (§37) once the pull request is merged. It migrates, so it waits for the owner's
   **Approve** (Telegram 🟠, and from now on on Today too).
2. **The first reading:** with the next CI or release run, or at once: GitHub → Actions → **desk-pulse** → Run workflow.
   Today's "Claude at work" then says "GitHub just now". Until then it says GitHub has not reported yet.
3. **Mark the test accounts, once:** for each of the owner's own traders and clients — the client's page (or the
   trader's profile) → **Real or test** → Mark as a test account, with a reason. The client book's **Test accounts**
   view lists them; Today's real business leaves them out.
4. **Watch:** `desk-pulse` runs in Actions (a red one means the desk refused or did not answer: its summary says which);
   `github_pulse.generated_at`; the audit trail (`client.marked_test`, `client.marked_real`). The reading comes with
   CI and release runs; GitHub's hourly schedule seldom fires here, so "GitHub … ago" turns amber only after a day.
5. **If the desk ever refuses the pulse (401):** the repository was renamed, transferred or forked, or the workflow
   moved: the expectation is `PULSE_REPOSITORY` and `PULSE_WORKFLOWS` in `apps/web/src/server/github-pulse.ts`.


## 40. The desk's trash (ADR 0046)

Migration `0066` (schema 66): `client.status` may be `TRASHED`, with `trashed_at`, `trashed_by`, `trash_reason` and
`status_before_trash` (null on every row until something is trashed). Additive — code at 65 never writes or reads the new
status — but the schema check is exact, so the web and the worker at 66 follow it at once. A new permission,
`client:trash` (owner and dealer, ⧗); no secret, no configuration, no switch.

1. **Release:** by the pipeline (§37) once the pull request is merged. It migrates, so it waits for the owner's
   **Approve**.
2. **Trash the test accounts, once:** the desk → Clients → tick the owner's own test accounts (traders included: a trader
   is its client's row) → **Move all N to the trash**, with a reason, and confirm it is you (Face ID). One that stays says
   why (a deal or a withdrawal still moving): try it again once that is done. Today's real business then counts only the
   real ones; its footer says how many are in the trash.
3. **Watch:** the client book's **Trash** view (when, by whom, why); the audit trail (`client.trashed`,
   `client.restored`); no live offer in the book from a trashed trader (`trader_block.status` PAUSED, `available` false).
4. **Undo:** the account's page → **Restore**. Its desk comes back paused (its people take it live), its trader offline
   until it switches on.

## 41. Bhai calls (ADR 0047)

No migration (schema stays 66), no secret, no configuration, no switch. The web carries the night-aware hour, the
question on the waiting card, the service worker that keeps a call on screen, and the Android app's file,
`public/download/inrp2p.apk` **1.3.0** (`ANDROID_APP_VERSION` 4). The worker sends the calls.

1. **Release:** by the pipeline (§37) once the pull request is merged. The worker's image changes
   (`push_inbox_alerts`, `push_order_alerts`, `peer_sweep`), so it waits for the owner's **Approve**. Either half may go
   first: an older service worker or app shows a call as an ordinary notification, an older worker sends none.
2. **The app, once:** on a phone with the app, open it — "A new version of the app is here" → install 1.3.0 over the old
   one (same key). Android → Settings → Apps → INRP2P → Notifications then lists **Calls from Bhai** after the first call.
3. **Check on a phone:** leave a request that waits from an account with no Telegram and no notifications: the card asks
   "Where do I call you?" → **Call me on this device**. Have a second account take its price: the phone rings as an
   incoming call from Bhai; **Answer** opens the Exchange with **Start the deal** on the first screen.
4. **Watch:** `push_delivery.dedupe_key like 'bhai-call:%'` (one row per device per call); the worker's
   `peer_sweep: calls {"morning":…,"last":…}`; `peer_match.end_reason = 'MAKER_SILENT'` should no longer carry a
   `taker_yes_at` in India's night.
5. **Undo:** revert the pull request. Nothing is stored that an older build cannot read; a meeting already made keeps
   the deadline it was given.
6. **Later versions of the app** go out with the site and need no step of their own: 1.3.1 (`ANDROID_APP_VERSION` 5) and
   1.4.0 (6), the app in the window's look (ADR 0035 §2.9). After the release, on a phone with the app: its first page
   offers the update, the file installs over the old app, and it opens with Bhai at his window. Then hold a finger on the
   home screen → Widgets → INRP2P, and drag the widget from two cells by two to the full width: the rate is read at every
   size.

## 42. SuperCricket (ADR 0048)

Migration `0067` (schema 67): `play_policy`, `play_batter`, `play_innings`, `play_best`, `play_day` — new tables only, so
code at 66 never reads them, but the schema check is exact: the web and the worker at 67 follow it at once. The worker
gains the `play.cap_taken` handler. No secret, no configuration. One switch, the SuperCricket table, **on** from the
migration.

1. **Release:** by the pipeline (§37) once the pull request is merged. It migrates and the worker's image changes, so it
   waits for the owner's **Approve**.
2. **Check on a phone:** open `app.inrp2p.com/supercricket` signed out → **Play today's balls** → after the innings the
   card says where it would stand → **Sign in** puts your name on it. Signed in, name yourself; the top of the table wears
   the Orange Cap. **Challenge** shares a link; opened in WhatsApp or Telegram it shows the SuperCricket card.
3. **In a deal:** while the other side has the move, the deal's page shows **SuperCricket · While you wait**; when it is
   your move the game stops by itself and its one button goes back to the deal.
4. **Watch:** Bhai's desk → **SuperCricket table** (innings today, batters, too regular to be a person, taken off); the
   audit trail (`play_policy.set`, `play_batter.struck`, `play_batter.restored`); `push_delivery.dedupe_key like
   'play-cap:%'` for cap notes.
5. **Switch off:** the desk → SuperCricket table → **Switch the table off** (Face ID, reason): nothing more is posted, the
   table and the cap leave the game and its page, and the game stays a game. That switch is the undo: the schema check
   is exact, so code at 66 does not run on a database at 67.

## 43. SuperCricket at the ground (ADR 0049)

No migration (schema stays 67), no secret, no configuration, no switch. The game's rules change in `packages/robot`
(`super-over.ts`, `play.ts`), which the worker loads, so the worker's image changes with the site.

1. **Release:** by the pipeline (§37) once the pull request is merged; the worker's image changes, so it waits for the
   owner's **Approve**. It must go live before India's day `SCAMS_FROM` begins (2026-12-08 00:00 IST = 2026-12-07 18:30
   UTC). If the merge waits past that, move `SCAMS_FROM` to the day after the release first — never after it is live.
2. **Check on a phone:** `app.inrp2p.com/supercricket` → **Play** → pick a side on the first sheet; Bhai bats in its
   colours with a white ball. Before `SCAMS_FROM` no ball is a scam and the day's balls are the ones it had. From it, the
   second over brings one red ball: leave it → **BLOCKED** and four runs; swing → a wicket and a frozen screen.
3. **Undo:** revert the pull request through the pipeline. Innings already posted keep the score they were given; on a
   day with scams, the table then holds innings counted both ways, so a revert is cleanest before `SCAMS_FROM`.

## 44. SuperCricket on India's match days, with a prize (ADR 0050)

Migration `0068` (schema 68): `play_innings.side`, `play_day.awards_at` and `awards_by`, and the table `play_award` — a
new column on each and a new table, but the schema check is exact: the web and the worker at 68 follow it at once. The
worker gains the `play.prize_won` / `play.prize_paid` handler. No secret, no configuration, no switch: the prize days are
in `packages/robot/src/prize.ts`.

1. **Release:** by the pipeline (§37) once the pull request is merged. It migrates and the worker's image changes, so it
   waits for the owner's **Approve**. It must be live before India's 13 December begins (2026-12-12 18:30 UTC).
2. **Check on a phone, before the day:** `inrp2p.com` → under the converter the card reads **Sun 13 Dec · IND v SL ·
   500 USDT** → **Play** opens the game in place → after an innings, **Sign in** opens `app.inrp2p.com`, and once signed
   in the innings is yours. `app.inrp2p.com/supercricket` names the prize day ahead.
3. **On the day (13 December, India):** the hero is at dusk with floodlights, the screen reads **IND v SL**, fireworks
   burst once; the card offers India and Sri Lanka. `/supercricket` says "Free to play. Today's top 30 share 500 USDT",
   opens the rules, and shows the fans' bar; the table's top 30 carry their USDT.
4. **After the day (from 14 December, India):** Bhai's desk → **SuperCricket table** → **Prize · Sun 13 Dec**: look down
   the top 30 (the account, since when, innings that day, too regular), take anybody off with a reason, then **Close the
   day and fix the places** (Face ID). Winners are told and ask on `/supercricket` by 20 December. For each one asked
   for: send it from your own wallet, paste the TRON transaction, **Record it sent** (Face ID). **Don't pay**, with a
   reason, for any you will not.
5. **Watch:** the audit trail (`play_day.awarded`, `play_award.claimed`, `play_award.paid`, `play_award.voided`);
   `push_delivery.dedupe_key` and `telegram_delivery.dedupe_key` `like 'play-prize:%'` for the winners' notes.
6. **Undo:** forward only — the schema check is exact, so code at 67 does not run on a database at 68. A prize day is
   called off before it starts by taking it out of `PRIZE_DAYS` in a pull request; once it has started, it is paid as the
   page says. The SuperCricket table's switch (§42) still takes the table and the cap off the game.

## 45. The match-day loop: SuperCricket in search and in Telegram (ADR 0051)

No migration (schema stays 68), no secret, no configuration, no switch. The worker's image changes (the prize note's
words and its **Sell for rupees** button), so the release waits for the owner's **Approve**.

1. **Release:** by the pipeline (§37) once the pull request is merged. Live before India's 13 December begins
   (2026-12-12 18:30 UTC).
2. **Check in a browser, signed out:** `inrp2p.com/supercricket` — the ground, **Play today's balls**, today's table, the
   next match, every match of the season. `inrp2p.com/supercricket/india-vs-sri-lanka-1st-odi-delhi-2026` — "Coming up ·
   Sun 13 Dec", what the top 30 share, "Not the live score". `inrp2p.com/cricket-game-khelo` — **Abhi khelo**.
   `inrp2p.com/sitemap.xml` lists the game's page and the guide; a match's page asks not to be indexed and is not in it
   (ADR 0051 §2.2). `app.inrp2p.com/supercricket` is the game as before.
3. **Register the game with BotFather (once, owner, two minutes).** In Telegram, to `@BotFather`:
   - `/setinline` → the bot → placeholder `Send SuperCricket to this chat` (lets `@bot` offer the game in any chat);
   - `/newgame` → the bot → title `SuperCricket with Bhai` → description `Bat today's balls. Your chat keeps its own
     table.` → photo `brand/telegram/supercricket-game-640x360.jpg` → skip the GIF (`/empty`) → short name exactly
     **`supercricket`**.
   Until this is done `/play` sends a link that plays the same game, without a chat's table.
4. **Set up the bot:** the desk → Bhai's desk → the Telegram line reads "needs its new setup" → **Set up the bot** (Face
   ID). It registers the webhook for inline queries and puts `/play` in the menu.
5. **Check in Telegram, on a phone:** to the bot, `/play` → a game message with **Play SuperCricket** and **Play with
   friends** → Play opens the game → after an innings the message shows your score. In a group: type `@<bot>` and a
   space, tap the game; two people play, the message shows both.
6. **Search (owner):** Google Search Console → URL inspection → request indexing for `/supercricket`. Never for a match's
   page: it asks not to be indexed.
7. **On the day and after:** as §44. A winner whose prize was recorded sent sees **Sell for rupees** on
   `app.inrp2p.com/supercricket` and in the Telegram note.
8. **Watch:** `rate_limit` buckets `telegram_game` and `telegram_score`; the web log line `telegram game: a score was
   not set` (a table that could not be written — the innings itself is unaffected).
9. **Undo:** revert the pull request; nothing is stored. A game registered with BotFather stays registered and `/play`
   falls back to the link.

## 46. Operation Liquidity: the name claim, desk numbers, the partner page (ADR 0052)

Migration `0069`, schema 69: `desk.desk_no` with its trigger (the desks live now are numbered in the order they were
opened), and two more kinds and two more pages for `acquisition_event`. No new environment variable, no new secret, no
switch: the pages are there when the release is.

1. **Release:** the migration, then the web, then the worker of the same commit, as any release at a new schema.
2. **Check:** `inrp2p.com/traders` — the field under the hero's words; type a name: it answers Free or Taken, and "Open
   your exchange" then carries `name=`. `inrp2p.com/traders?name=test-name` opens with the field filled.
   `inrp2p.com/partners` — fill the ticket, **Send on Telegram** opens the founder's chat with the request written out.
   `inrp2p.com/?utm_source=check` sets `inrp2p_touch`; `inrp2p.com/` alone does not. A live desk's page shows its number
   and, in the footer, "Open an exchange of your own".
3. **On the desk:** Traders → **Acquisition** — "Liquidity, real accounts" at the top, the funnel's "Tried a name", "Desk
   live" and "Repeat deal", and "Partner requests".
4. **Watch:** `acquisition.not_recorded` in the web's log (an event the database refused); `select desk_no, handle from
   desk where desk_no is not null order by desk_no` reads the numbers given.
5. **Undo:** forward only — the schema check is exact, so code at 68 does not run on a database at 69. The claim field
   and the partner page are taken off by a pull request; a number once given stays.

## 47. India's P2P market as the market reference: the relay in Mumbai (ADR 0053)

No migration (schema 69), no new environment variable, no new secret. The worker reads India's P2P market (Binance P2P,
UPI, a ₹10,000 deal) through one function in the owner's AWS account in ap-south-1, `inrp2p-p2p-price`, because Binance
answers no request from the United States where the worker runs. Only the worker's task role may call it (the function's
resource policy names it); the worker calls it by name and needs no setting. Until the function exists the reference is
the exchanges' books, exactly as before — so the two steps below may come in either order.

1. **The function (owner, ~2 minutes, once):** AWS CloudShell, any region:

   ```bash
   curl -fsSL https://raw.githubusercontent.com/Gatsby01k/INRP2PEXC/main/deploy/aws/p2p-price.sh | bash
   ```

   It reads the worker's task role from the `inrp2p-worker` stack (us-east-1), creates the stack `inrp2p-p2p-price` in
   ap-south-1 (a function, its log for 14 days, the role that writes that log, the worker's permission), asks it once
   and prints what Binance P2P answered from Mumbai: "купить" and "продать", HTTP 200, 20 ads each, the best five prices.
   Its last line is "Готово…" — or, when Binance answered otherwise, a line asking for the output to be sent to Claude.
   Running it again changes only what the template changes. About 9,000 calls a month at 128 MB: inside Lambda's free
   tier.
2. **Release:** the worker and the web of the same commit, as any release.
3. **Check:** the worker's start-up line reads `market reference: India's P2P market through inrp2p-p2p-price in
   ap-south-1, …`; within five minutes `reference_rate_refresh: p2p: binance p2p upi ₹10000 …/… from ap-south-1; books
   …/…` follows; `, the middle …/…` in it means buyers paid more than sellers asked, and both are published at the middle
   (ADR 0053 §5). `select direction, rate_micro, source, effective_at from rate_snapshot where kind = 'REFERENCE' order by
   effective_at desc limit 2` reads `FEED:india_p2p`. The home page's converter and `/usdt-to-inr` show what Binance P2P
   shows for a ₹10,000 UPI deal.
4. **Watch:** the desk's `p2p_market_age_seconds` (System health; the Money lamp on the first page): worth a look when the
   P2P market has not been read for an hour, an alarm after six; runbook `market-rate-off-p2p`. The log says the same every
   five minutes: `reference_rate_refresh: … carried on the books at the last P2P premium` — the P2P read failed and its
   last level is carried on the books, for three days (`FEED:india_p2p_carried`); `… the books alone` — it is the books
   again (`FEED:indian_books`). The line names the cause: `answered 404 ResourceNotFoundException` (the stack is missing),
   `answered 403 AccessDeniedException` (the worker's role changed: run the script again), `binance p2p BUY: answered 451`
   (Binance refused Mumbai), `outside the books' band`, `crossed` (by more than 2%), `fewer than 5`. A line that says
   `above the books' band … by a drift from its last reading: still the market` is no fault: the market was read, and has
   moved away from the exchanges slowly (ADR 0053 §7).
5. **Undo:** delete the stack `inrp2p-p2p-price` in ap-south-1 (CloudFormation → the stack → Delete): the worker's next
   readings carry the market's last level for up to three days, then the reference is the books again, or none while they
   stand more than 5% away from it. Nothing else changes.

## 48. The rate in the page (ADR 0055)

No migration, no secret, no configuration, no switch.

1. **Release:** by the pipeline (§37) once the pull request is merged. The new page's address joins the names a desk may
   not take (`packages/kernel/src/desk-handle.ts`), a file the worker loads as well, so the worker is rolled and the
   release waits for the owner's **Approve**. Nothing the worker does changes.
2. **Check in a browser, signed out:** `inrp2p.com/usdt-to-inr` — the tab's title names today's rupees, the first line the
   rate and the day, and the sum on the slip moves with the amount typed. `inrp2p.com/aaj-ka-usdt-rate` — the same in
   Hinglish, and its key opens the app in Hinglish. `inrp2p.com/sell-usdt-in-india` and `inrp2p.com/buy-usdt-in-india` name
   the price in the title and right after their first sentence. The rate is what Binance P2P shows for a ₹10,000 UPI deal
   (§47.3).
3. **Check what a crawler is sent:**

   ```bash
   curl -s -A 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' https://inrp2p.com/usdt-to-inr | grep -o '<title>[^<]*</title>'
   ```

   The title has the rupees in it. `inrp2p.com/sitemap.xml` has a `lastmod` on the pages that print the market and on no
   other, and lists no match.
4. **Search (owner, ten minutes, once):** Google Search Console → the URL inspection field → the address → **Request
   indexing**, for `/usdt-to-inr`, `/aaj-ka-usdt-rate`, `/usdt-kaise-beche`, `/sell-usdt-in-india` and
   `/usdt-premium-india`. Then Sitemaps → the sitemap → send it again.
5. **Watch:** Search Console → Pages, once a week: how many are indexed, and "Discovered – currently not indexed". A page
   with no rate on it is the reference, not the page: runbook `market-rate-off-p2p`.
6. **Undo:** revert the pull request; nothing is stored.

## 49. Who runs INRP2P (D-50)

No migration, no secret, no configuration, no switch. The worker loads nothing that changed.

1. **Before the release (owner):** the description of the channel @INRP2P_Exchange names Arjun's role as the page does,
   Director: people compare the two.
2. **Check in a browser, signed out:** `inrp2p.com/about` — Arjun, with his photograph, and the CEO are stamped Person, the
   robot Robot; the list has every account of ours, the bot among them when Telegram is configured (§14, step 6). Any guide
   ends with "Written by INRP2P" and leads there, and so does the foot of every page but a trader's own.
   For the next person's card: their own yes in writing, a photograph of theirs, the name they go by, and the same role in
   our Telegram channels and on LinkedIn (`ABOUT_WORDS.answers` in `apps/web/src/content/site.ts`,
   `_landing/about/About.tsx`).
3. **Search (owner, once):** Search Console → the URL inspection field → `/about` → **Request indexing**.
4. **The dollar beside the rate** now comes from the file the European Central Bank keeps ready, and from its data API only
   when the file is not given. After the release open `inrp2p.com/usdt-premium-india.csv`: its last row is today's, with the
   dollar in it.
5. **Undo:** revert the pull request; nothing is stored.

## 50. The exchanges' price beside P2P's (ADR 0053 §8)

No migration, no secret, no configuration, no switch, and nothing the worker loads changed: by itself it has nothing to
approve. Released together with the P2P market's wider limit (ADR 0053 §7), it goes out on that release's Approve.

1. **Check in a browser, signed out:** `inrp2p.com/usdt-premium-india` — the first line names both markets' premiums and
   prices, the slip has the exchanges' premium under P2P's, and the paper has three prices, the chart with P2P's part in
   orange from 15 December, and a table with both. P2P is what Binance P2P shows for a ₹10,000 UPI deal (§47.3); the
   exchanges are about the middle of what WazirX and CoinDCX show.
2. **Check the file:** `inrp2p.com/usdt-premium-india.csv` — its columns are `date_ist`, `p2p_usdt_inr`,
   `exchanges_usdt_inr`, `ecb_usd_inr`, `ecb_date`, `p2p_premium_percent`, `exchanges_premium_percent`; the P2P cells are
   empty before 15 December, and the last row's dollar is the one on the page. They are new names: whoever reads the file
   by a program needs to be told.
3. **When the page shows only the exchanges,** the reference is off the P2P market: runbook `market-rate-off-p2p`.
4. **Undo:** revert the pull request; nothing is stored.

## 51. The premium's file keeps every day (ADR 0053 §9)

No migration, no secret, no configuration, no switch, and nothing the worker loads changed: there is nothing to approve.

1. **On the day** nothing is to be seen: the record is younger than ninety days, and the page and the file are as they were.
   `inrp2p.com/usdt-premium-india.csv` begins on 3 November 2026 and has every day since but the 20th.
2. **On 18 January 2027** the file begins to take November as a month of its own. Open it: it answers, and begins on
   3 November as it did the day before.
3. **On 2 February 2027,** the first day the record is longer than the chart, open the file again: it still begins on
   3 November and no day is missing at the turn of a month, while the chart on the page begins on the 4th.
4. **When the file answers 503** and the page is drawn without its older days, a month could not be put together: the
   database did not answer, or the framework's cache had lost the month and the ECB's full file did not. It is tried again
   within a minute, and a month once made is kept.
5. **Undo:** revert the pull request; nothing is stored but copies in the framework's cache.

## 52. The rate alert in Telegram (ADR 0056)

Migration `0071`, schema 71: the table `rate_alert`, which the site's role and the worker's may add to and close, and
reports may read without whose chat it is. No new environment variable, no new secret, no switch. It is there wherever the
bot is configured on both the site and the worker (§14); the bot is not set up again.

1. **Release:** the migration, then the site, then the worker of the same commit (§37): the owner's **Approve**.
2. **Check on a phone, signed out:** `inrp2p.com` — under the two keys, "Tell me when 1 USDT is ₹…" between − and +, a
   little above the rate on Bhai's lights; turned to buying, a little below. The same line on `inrp2p.com/usdt-to-inr`, and
   in Hinglish on `inrp2p.com/aaj-ka-usdt-rate`. Tap it, then **Start** in Telegram: one card, "Okay. I'll write when
   1 USDT is ₹…". `/stop` ends it — and in a chat connected to an account ends that account's alerts too, so check from a
   chat that is not.
3. **Check the message:** ask for the nearest price (tap − until it goes no further) between 08:00 and 23:00 in India. It
   comes within five minutes of Binance P2P reaching that price for a ₹10,000 UPI deal, once, and its key opens the
   Exchange with the amount that stood on the page. The worker's log then has `reference_rate_refresh: rate alerts
   {"raised":1,"ended":0}`.
4. **Watch:** `select status, direction, count(*) from rate_alert group by 1, 2` — how many wait, were told (`SENT`), ran out
   (`EXPIRED`) or were stopped. `last_error` on a waiting one is what Telegram answered last; `tries` of 1 on a waiting one
   and of 2 on any is a message Telegram never answered for. While P2P is not read, alerts wait: runbook
   `market-rate-off-p2p`.
5. **Undo:** forward only — the schema check is exact, so code at 70 does not run on a database at 71. A pull request takes
   the line off the pages; the alerts already asked for are told, or end by themselves within 30 days.
