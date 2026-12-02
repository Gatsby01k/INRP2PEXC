#!/usr/bin/env bash
# Does a request from India start a proxy of its own where it enters Vercel (bom1), and how long does that proxy stay
# warm? (DEPLOYMENT §36.) The worker in us-east-1 keeps only the one in iad1 warm (ADR 0021 §8).
#
# Run it in AWS CloudShell in ap-south-1 (Mumbai): Actions → Upload file → this file, then
#
#   bash proxy-probe.sh
#
# About 17 minutes. Keep the tab open and click into it once halfway: CloudShell ends a session after 20–30 minutes
# without a key press or a click (a running command does not count). Paste everything it prints back.
#
# Two addresses on the client host, on one connection per round: /favicon.ico (a static file, which the proxy never
# sees) and / (a 307 to /exchange that the proxy answers alone: no page is drawn, nothing is read or recorded), three
# times each, in turn. The first / of a round meets the proxy as the idle spell left it; the later ones meet it warm:
#   start = first / − later /         the proxy's own start: +0.2–0.6 s when cold, about 0 when warm
#   where = later / − the static file  +10–25 ms when the proxy runs where the request entered; one round trip more
#                                      elsewhere (through arn1, whose proxy runs in fra1 ~25 ms away: +40–50 ms)
# Rounds: now, after 3, 5 and 8 idle minutes, then one right away (a warm reference for "where": the requests just
# after a cold start can be slow too). A visitor from India in between resets the clock; the request log tells
# (edgeNetworkRegion bom1; requestId is the end of x-vercel-id).
#
#   PROBE_WAITS="3 5 8 0"  idle minutes before each later round (whole minutes)
#   PROBE_HOST=app.inrp2p.com
set -u

host="${PROBE_HOST:-app.inrp2p.com}"
waits="${PROBE_WAITS:-3 5 8 0}"
static="https://${host}/favicon.ico"
proxy="https://${host}/"

# One round → "<static ms> <first / ms> <warm / ms> <entry regions> <x-vercel-id of the first /> [unexpected answers]".
round() {
  curl -sS --max-time 20 -A 'inrp2p-probe (proxy warmth)' \
    -w '%{http_code} %{time_pretransfer} %{time_starttransfer} %header{x-vercel-id}\n' \
    -o /dev/null "$static" -o /dev/null "$proxy" -o /dev/null "$static" \
    -o /dev/null "$proxy" -o /dev/null "$static" -o /dev/null "$proxy" |
    awk '{
        n++; ms = ($3 - $2) * 1000; e = $4; sub(/::.*/, "", e); if (e == "") e = "?"
        if (index("," en ",", "," e ",") == 0) en = en (en == "" ? "" : ",") e
        if (n % 2) { if (s == "" || ms < s) s = ms; if ($1 != 200) bad = bad " favicon.ico=" $1 }
        else { if (n == 2) { f = ms; id = $4 } else if (w == "" || ms < w) w = ms; if ($1 != 307) bad = bad " /=" $1 }
      }
      END { if (n < 6) print "failed"; else printf "%d %d %d %s %s%s\n", s + .5, f + .5, w + .5, en, (id == "" ? "-" : id), bad }'
}

printf 'proxy probe: https://%s from %s, %s\n' "$host" "${AWS_REGION:-${AWS_DEFAULT_REGION:-this machine}}" "$(date -u '+%Y-%m-%d %H:%M:%SZ')"
printf '%-5s %-8s %-5s %-6s %7s %8s %7s %6s %6s  %s\n' round UTC idle entry static 'first /' 'warm /' start where 'x-vercel-id of the first /'

i=0 idle='?' minutes='' entry='' best='' states='' longest=0 after_longest='' failed=0
for next in $waits end; do
  at="$(date -u +%H:%M:%S)"
  # shellcheck disable=SC2046 # one word per field
  set -- $(round)
  if [ "${1:-failed}" = failed ] || [ $# -lt 5 ]; then
    printf '%-5s %-8s %-5s no complete answer\n' "$i" "$at" "$idle"
    failed=$((failed + 1))
  else
    s=$1 f=$2 w=$3 en=$4 id=$5; shift 5
    start=$((f - w)) where=$((w - s)) state=warm
    [ "$start" -gt 150 ] && state=cold
    printf '%-5s %-8s %-5s %-6s %4d ms %5d ms %4d ms %+6d %+6d  %s %s%s\n' "$i" "$at" "$idle" "$en" "$s" "$f" "$w" "$start" "$where" "$id" "$state" "${*:+  unexpected:$*}"
    entry="${entry:-$en}"
    if [ -z "$best" ] || [ "$where" -lt "$best" ]; then best=$where; fi
    if [ "${minutes:-0}" -gt 0 ]; then
      states="${states}, after ${minutes} min ${state}"
      if [ "$minutes" -ge "$longest" ]; then longest=$minutes after_longest=$state; fi
    fi
  fi
  [ "$next" = end ] && break
  sleep $((next * 60))
  i=$((i + 1)) idle="${next}:00" minutes="$next"
done

echo
if [ -z "$best" ]; then echo 'no complete round: nothing to read (is curl 7.84 or later? curl --version)'; exit 1; fi
# A warm proxy where the request entered answers 10–25 ms after the static file; elsewhere, one round trip more.
if [ "$best" -le 30 ]; then place="where the request entered ($entry)"
elif [ "$best" -le 100 ]; then place="in a nearby region, not $entry itself (from bom1: dxb1 ~30 ms away, sin1 ~60)"
elif [ "$best" -le 170 ]; then place="in Europe or East Asia, not $entry (from bom1: fra1 ~120 ms away)"
else place="in the US (from bom1: iad1 ~190 ms away)"; fi
echo "where: a warm proxy answers ${best} ms after the static file, so it runs ${place}"
[ -n "$states" ] && echo "idle: ${states#, }"
case "$after_longest" in
  cold) if [ "$best" -le 170 ]; then
          echo "→ a quiet spell stops the proxy visitors from India use: deploy/aws/inrp2p-warm-bom1.json keeps it running (DEPLOYMENT §36)"
        else
          echo "→ visitors from India use a proxy in the US (likely iad1's): the worker's site warm (ADR 0021 §8) keeps that one; the stack adds nothing"
        fi ;;
  warm) echo "→ still warm after ${longest} min: it lives longer here, or a visitor from India came in between (request log, edgeNetworkRegion bom1)" ;;
esac
[ "$failed" -gt 0 ] && echo "note: ${failed} round(s) got no complete answer, so the reading above is partial: run it again"
exit 0
