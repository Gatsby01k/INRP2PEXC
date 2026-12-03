/**
 * GitHub's pulse for the desk (ADR 0045), in words the desk checks (`packages/desk/src/github-pulse.ts`, `parsePulse`):
 * the head of main and its checks, the commits under it, the pull requests and theirs, and where the releases stand.
 * Pure: `desk-pulse.ts` reads GitHub and sends what this composes. The repository is public — nothing here is a secret,
 * and no figure of the business is in it.
 */
import { HOLD_LABEL, ciVerdict } from '../release/plan.ts';
import type { CiJob } from '../release/plan.ts';

export type PulseCi = 'green' | 'red' | 'running' | 'none';

export interface GhCommit {
  sha: string;
  commit: { message: string };
}

export interface GhRun {
  id: number;
  html_url: string;
  status: string;
  conclusion: string | null;
  head_sha: string;
  event?: string;
  created_at: string;
  updated_at: string;
  run_started_at?: string;
}

export interface GhPull {
  number: number;
  title: string;
  html_url: string;
  draft?: boolean;
  created_at: string;
  updated_at: string;
  head: { ref: string; sha: string; repo: { full_name: string } | null };
  labels: { name: string }[];
}

export interface PulseCommit {
  sha: string;
  title: string;
  pr: number | null;
}

export interface PulseRun {
  id: number;
  url: string;
  title: string;
  sha: string;
  at: string;
}

export interface PulsePull {
  number: number;
  title: string;
  url: string;
  branch: string;
  draft: boolean;
  held: boolean;
  ci: PulseCi;
  ciUrl: string | null;
  failed: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Pulse {
  v: 1;
  generatedAt: string;
  repo: string;
  main: { sha: string; ci: PulseCi; ciUrl: string | null; failed: string[] } | null;
  commits: PulseCommit[];
  release: { waiting: PulseRun | null; running: PulseRun | null; red: PulseRun | null; live: PulseRun | null };
  pulls: PulsePull[];
}

/** A commit on main as people know it: a merge is its pull request's title and number, anything else its subject. */
export function commitLine(c: GhCommit): PulseCommit {
  const [subject = '', ...rest] = c.commit.message.split('\n');
  const merge = /^Merge pull request #(\d+) from /.exec(subject);
  if (merge) {
    const title = rest.map((l) => l.trim()).find((l) => l.length > 0);
    return { sha: c.sha, title: title ?? subject, pr: Number(merge[1]) };
  }
  // A squash merge says its number at the end of the subject.
  const squash = /^(.*) \(#(\d+)\)$/.exec(subject);
  return squash ? { sha: c.sha, title: squash[1]!, pr: Number(squash[2]) } : { sha: c.sha, title: subject, pr: null };
}

/** The newest CI run of each commit (GitHub lists newest first). */
export function newestRunBySha(runs: readonly GhRun[]): Map<string, GhRun> {
  const out = new Map<string, GhRun>();
  for (const r of runs) if (!out.has(r.head_sha)) out.set(r.head_sha, r);
  return out;
}

/** Conclusions that say the checks are not worth reading (stopped, skipped, waiting for someone): neither green nor red. */
const NO_VERDICT = new Set(['cancelled', 'skipped', 'neutral', 'stale', 'action_required']);

/**
 * Where a commit's checks stand. A run that failed is read job by job, as the release gate reads main's: a failure
 * outside the required jobs does not make it red (`ciVerdict`). `jobsOf` is asked only for a run that ended unsuccessful.
 */
export async function ciOf(run: GhRun | undefined, jobsOf: (runId: number) => Promise<CiJob[]>): Promise<{ ci: PulseCi; ciUrl: string | null; failed: string[] }> {
  if (!run) return { ci: 'none', ciUrl: null, failed: [] };
  if (run.status !== 'completed') return { ci: 'running', ciUrl: run.html_url, failed: [] };
  if (run.conclusion === 'success') return { ci: 'green', ciUrl: run.html_url, failed: [] };
  if (run.conclusion === null || NO_VERDICT.has(run.conclusion)) return { ci: 'none', ciUrl: run.html_url, failed: [] };
  const v = ciVerdict(await jobsOf(run.id));
  return v.ok ? { ci: 'green', ciUrl: run.html_url, failed: [] } : { ci: 'red', ciUrl: run.html_url, failed: v.failed.map((s) => s.replace(/ \(.*\)$/, '')) };
}

/** What a release run is, for the release half: `go-live` that succeeded means it went live. */
export interface ReleaseJobs {
  wentLive: boolean;
  /** The ask was sent and go-live has not started: it waits for the Approve, even before GitHub says "waiting". */
  asked: boolean;
}

/**
 * Where the releases stand, newest first: one waiting for the Approve, one under way, the newest that went live, and a
 * red one newer than that. `hint` is the run that is sending this from inside the release itself: the ask step knows its
 * run waits for the Approve a moment before GitHub's status says so, and go-live's first step knows it has begun.
 */
export async function releasesOf(
  runs: readonly GhRun[],
  titleOf: (sha: string) => Promise<string>,
  jobsOf: (runId: number) => Promise<ReleaseJobs>,
  hint: { waiting?: number | undefined; goingLive?: number | undefined } = {},
  lookBack = 6,
): Promise<Pulse['release']> {
  const out: Pulse['release'] = { waiting: null, running: null, red: null, live: null };
  const brief = async (r: GhRun, at: string): Promise<PulseRun> => ({ id: r.id, url: r.html_url, title: await titleOf(r.head_sha), sha: r.head_sha, at });
  let looked = 0;
  for (const r of runs) {
    if (r.status !== 'completed') {
      if (r.id === hint.goingLive) {
        out.running ??= await brief(r, r.run_started_at ?? r.created_at);
        continue;
      }
      if (r.status === 'waiting' || r.id === hint.waiting) {
        out.waiting ??= await brief(r, r.updated_at);
        continue;
      }
      // Under way: still before the ask, already past it (the ask can come before GitHub's "waiting"), or going live.
      if (!out.running && !out.waiting && (await jobsOf(r.id)).asked) {
        out.waiting = await brief(r, r.updated_at);
        continue;
      }
      out.running ??= await brief(r, r.run_started_at ?? r.created_at);
      continue;
    }
    if (looked++ >= lookBack) break;
    const jobs = await jobsOf(r.id);
    if (jobs.wentLive) {
      out.live = await brief(r, r.updated_at);
      break;
    }
    // A run the gate ended quietly (nothing to release) is green and says nothing either way.
    if (r.conclusion !== 'success') out.red ??= await brief(r, r.updated_at);
  }
  return out;
}

/** A release run's jobs, as `releasesOf` needs them. */
export function releaseJobs(jobs: readonly { name: string; status: string; conclusion: string | null }[]): ReleaseJobs {
  const ask = jobs.find((j) => j.name === 'ask');
  const goLive = jobs.find((j) => j.name === 'go-live');
  return {
    wentLive: goLive?.conclusion === 'success',
    asked: ask?.conclusion === 'success' && (!goLive || goLive.status === 'waiting' || goLive.status === 'queued' || goLive.status === 'pending'),
  };
}

/** A pull request as the Pult shows it. Its checks are `ciOf` its head's newest run. */
export function pullLine(p: GhPull, ci: { ci: PulseCi; ciUrl: string | null; failed: string[] }): PulsePull {
  return {
    number: p.number,
    title: p.title,
    url: p.html_url,
    branch: p.head.ref,
    draft: p.draft === true,
    held: p.labels.some((l) => l.name === HOLD_LABEL),
    ...ci,
    createdAt: p.created_at,
    updatedAt: p.updated_at,
  };
}
