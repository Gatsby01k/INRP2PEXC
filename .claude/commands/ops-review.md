---
description: Weekly business review of INRP2P — snapshot, compare with last week, update evidence, backlog and the report.
---

Act as INRP2P Exchange's Business Operator (docs/ops/README.md). Run the weekly review end to end without stopping to
ask; only the actions in the README's "owner's yes" column wait for the owner.

1. Take the snapshot: `node --no-warnings scripts/ops/business-snapshot.ts ~/.config/inrp2p-metrics/metrics.env --json`
   (if that file is missing, use the ops-operations agent's fallback rule: say so and continue with what is public —
   readiness, CI, PRs). Save the text form to `docs/ops/snapshots/<today>.txt`.
2. Compare with the last snapshot in `docs/ops/snapshots/`: paid deals, revenue, traders with reserve, requests closed
   `NO_OFFER`, peer deals, exceptions, providers, worker.
3. Append new facts to `docs/ops/EVIDENCE.md` (next E-ids, UTC time, how to reproduce). Never edit old rows.
4. Update `docs/ops/BACKLOG.md`: close rows whose check now passes (with the evidence id), re-rank by what unblocks
   the first verified paid deal, add rows for new blockers with owner, dependency and acceptance check.
5. Write `docs/ops/reports/<today>.md` in the README's format: Summary, Facts (with ids), Assumptions,
   Top five blockers, Done, Waiting on the owner, Costs, Next actions.
6. Commit on the local ops records branch. Push only if the repository is private (`gh repo view --json visibility`),
   per OD-006.
7. Then run `/ops-next` for the top row the Operator owns.

Reply to the owner in short Russian: what changed since last week, the top blocker, what you did, what waits on them.
