#!/usr/bin/env bash
# Is production serving? Asks each host's anonymous readiness probe and keeps one GitHub issue (label `prod-down`)
# in step with the answer: opened when a host stops being ready, a reminder once a day while it stays down, closed
# with the time when every host is ready again. Run hourly by .github/workflows/prod-watch.yml; runnable by hand.
#
#   scripts/ops/prod-watch.sh                      # probe and update the issue (needs GH_TOKEN, GITHUB_REPOSITORY)
#   PROD_WATCH_DRY_RUN=1 scripts/ops/prod-watch.sh  # probe only; print what it would do to the issue
#
# Readiness says only yes or no (apps/web/src/app/api/health/ready/route.ts), so nothing private reaches the issue.
# What to do when it opens: docs/ops/README.md, "When production is down".
set -u

# The apex is the public host since 2026-11-23 (www answers 308 to it, which is not "ready"); curl does not follow.
HOSTS="${PROD_WATCH_HOSTS:-inrp2p.com app.inrp2p.com desk.inrp2p.com}"
LABEL="prod-down"
DRY="${PROD_WATCH_DRY_RUN:-}"
NOW="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

down=""
report=""
for host in $HOSTS; do
  code="000"
  # Three tries 20 s apart, so one slow cold start does not open an issue.
  for attempt in 1 2 3; do
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "https://${host}/api/health/ready" || true)"
    [ -z "$code" ] && code="000"
    [ "$code" = "200" ] && break
    [ "$attempt" -lt 3 ] && sleep "${PROD_WATCH_RETRY_SECONDS:-20}"
  done
  report="${report}| ${host} | ${code} |"$'\n'
  [ "$code" = "200" ] || down="${down} ${host}=${code}"
done
down="${down# }"
echo "readiness at ${NOW}:"
printf '%s' "$report"

run() {
  if [ -n "$DRY" ]; then echo "would run: $*"; else "$@"; fi
}

if [ -n "$DRY" ]; then
  open=""
  echo "(dry run: the open issue is not looked up)"
else
  : "${GITHUB_REPOSITORY:?GITHUB_REPOSITORY is required}"
  gh label create "$LABEL" -R "$GITHUB_REPOSITORY" --color B60205 \
    --description "Production readiness probe failing (scripts/ops/prod-watch.sh)" >/dev/null 2>&1 || true
  # If the issue list cannot be read, stop: guessing "none open" would open a duplicate every hour.
  open="$(gh issue list -R "$GITHUB_REPOSITORY" --label "$LABEL" --state open --json number --jq '.[0].number // empty')" \
    || { echo "cannot read issues; nothing changed"; exit 1; }
fi

owner="${GITHUB_REPOSITORY_OWNER:-${GITHUB_REPOSITORY%%/*}}"
table=$'| host | /api/health/ready |\n|---|---|\n'"${report}"

if [ -n "$down" ]; then
  echo "NOT READY: ${down}"
  if [ -z "$open" ]; then
    body="@${owner} production stopped answering ready at ${NOW} (checked 3 times, 20 s apart).

${table}
Pages that need the database (sign-in, deals, the worker's chain monitoring and deadlines) do not work while this is open.
First checks, in order: docs/ops/README.md, \"When production is down\" (Neon project quota/compute first — it took
production down on 2026-10-30 and again in November 2026).

This issue closes itself when every host is ready again."
    run gh issue create -R "${GITHUB_REPOSITORY:-dry/run}" --label "$LABEL" \
      --title "Production not ready: ${down}" --body "$body"
  else
    # One reminder a day while it stays down; the hourly probe otherwise stays quiet.
    updated="$(gh issue view "$open" -R "$GITHUB_REPOSITORY" --json updatedAt --jq '.updatedAt')"
    # GNU date on the runner, BSD date on a Mac.
    then_s="$(date -u -d "$updated" +%s 2>/dev/null || date -u -j -f '%Y-%m-%dT%H:%M:%SZ' "$updated" +%s 2>/dev/null || echo 0)"
    age=$(( $(date -u +%s) - then_s ))
    if [ "$age" -gt 86400 ]; then
      run gh issue comment "$open" -R "$GITHUB_REPOSITORY" --body "Still not ready at ${NOW}.

${table}"
    else
      echo "issue #${open} already open, updated ${age}s ago"
    fi
  fi
else
  echo "all ready"
  if [ -n "$open" ]; then
    run gh issue close "$open" -R "$GITHUB_REPOSITORY" --comment "Ready again on every host at ${NOW}.

${table}"
  fi
fi
