/**
 * Sends GitHub's pulse to the desk (ADR 0045; .github/workflows/desk-pulse.yml, and the release's own ask and go-live
 * steps). Reads main, its checks, the open pull requests and theirs, and the releases with the workflow's GITHUB_TOKEN;
 * composes them (`pulse.ts`); and posts them to the desk with the OIDC token GitHub mints for this run — the desk checks
 * GitHub's signature, this repository's ids, main and the workflow file, so no secret is shared between the two.
 *
 *   node scripts/ops/desk-pulse.ts                       # in a workflow with `id-token: write`
 *   node scripts/ops/desk-pulse.ts --waiting=<run id>    # the release's ask step: this run now waits for the Approve
 *   node scripts/ops/desk-pulse.ts --going-live=<run id> # go-live's first step: this run is releasing
 *   DESK_PULSE_DRY_RUN=1 GITHUB_TOKEN=… GITHUB_REPOSITORY=owner/repo node scripts/ops/desk-pulse.ts   # prints it
 */
import { env, githubApi, main, optionalEnv, summary } from '../release/io.ts';
import type { CiJob } from '../release/plan.ts';
import { ciOf, commitLine, newestRunBySha, pullLine, releaseJobs, releasesOf } from './pulse.ts';
import type { GhCommit, GhPull, GhRun, Pulse, PulseCommit } from './pulse.ts';

const DEFAULT_URL = 'https://desk.inrp2p.com/api/ops/pulse';

/**
 * The whole pulse gives up after this. Inside a release it runs after the owner's Approve and before go-live's own work,
 * so a slow GitHub or a cold desk may cost the release seconds, never minutes; the step's own limit is the backstop.
 */
const DEADLINE_MS = 40_000;

function flag(name: string): number | undefined {
  const arg = process.argv.find((a) => a.startsWith(`--${name}=`));
  const n = arg ? Number(arg.slice(name.length + 3)) : Number.NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

/** The run's OIDC token for the desk's origin: GitHub hands it only to a job with `id-token: write`. */
async function oidcToken(audience: string): Promise<string> {
  const url = env('ACTIONS_ID_TOKEN_REQUEST_URL');
  const res = await fetch(`${url}&audience=${encodeURIComponent(audience)}`, {
    headers: { authorization: `bearer ${env('ACTIONS_ID_TOKEN_REQUEST_TOKEN')}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`GitHub's token service answered ${res.status}`);
  const { value } = (await res.json()) as { value?: string };
  if (!value) throw new Error('GitHub gave no token');
  return value;
}

main(async () => {
  setTimeout(() => {
    console.error(`::warning::desk-pulse gave up after ${DEADLINE_MS / 1000} s`);
    process.exit(1);
  }, DEADLINE_MS).unref();
  const repo = env('GITHUB_REPOSITORY');
  const started = new Date();
  const hint = { waiting: flag('waiting'), goingLive: flag('going-live') };

  const jobs = new Map<number, Promise<{ name: string; status: string; conclusion: string | null }[]>>();
  const jobsOf = (id: number) => {
    if (!jobs.has(id)) jobs.set(id, githubApi<{ jobs: { name: string; status: string; conclusion: string | null }[] }>(`/repos/${repo}/actions/runs/${id}/jobs?filter=latest&per_page=100`).then((r) => r.jobs));
    return jobs.get(id)!;
  };

  const [commits, pulls, ci, releases] = await Promise.all([
    githubApi<GhCommit[]>(`/repos/${repo}/commits?sha=main&per_page=30`),
    githubApi<GhPull[]>(`/repos/${repo}/pulls?state=open&sort=created&direction=desc&per_page=40`),
    githubApi<{ workflow_runs: GhRun[] }>(`/repos/${repo}/actions/workflows/ci.yml/runs?per_page=100`).then((r) => r.workflow_runs),
    githubApi<{ workflow_runs: GhRun[] }>(`/repos/${repo}/actions/workflows/release.yml/runs?per_page=20&exclude_pull_requests=true`).then((r) => r.workflow_runs),
  ]);

  const lines = commits.map(commitLine);
  const known = new Map(lines.map((c) => [c.sha, c]));
  /** A commit's name: from main's list, or asked of GitHub (a release of an older head). */
  const titleOf = async (sha: string): Promise<string> => {
    const c: PulseCommit | undefined = known.get(sha);
    if (c) return c.title;
    try {
      return commitLine(await githubApi<GhCommit>(`/repos/${repo}/commits/${sha}`)).title;
    } catch {
      return sha.slice(0, 7);
    }
  };

  const byHead = newestRunBySha(ci);
  const ciJobs = (id: number) => jobsOf(id) as Promise<CiJob[]>;
  const head = commits[0];
  let mainRun = head ? byHead.get(head.sha) : undefined;
  if (head && !mainRun) mainRun = (await githubApi<{ workflow_runs: GhRun[] }>(`/repos/${repo}/actions/workflows/ci.yml/runs?head_sha=${head.sha}&per_page=5`)).workflow_runs[0];

  // Only this repository's own branches: a fork's pull request is someone else's work, not what is being built here.
  const own = pulls.filter((p) => p.head.repo?.full_name === repo);
  const [mainCi, pullLines, release] = await Promise.all([
    head ? ciOf(mainRun, ciJobs) : null,
    Promise.all(own.map(async (p) => pullLine(p, await ciOf(byHead.get(p.head.sha), ciJobs)))),
    releasesOf(releases, titleOf, async (id) => releaseJobs(await jobsOf(id)), hint),
  ]);

  const pulse: Pulse = {
    v: 1,
    generatedAt: started.toISOString(),
    repo,
    main: head && mainCi ? { sha: head.sha, ...mainCi } : null,
    commits: lines,
    release,
    pulls: pullLines,
  };

  const said = [
    `main ${head?.sha.slice(0, 7) ?? '—'} (${mainCi?.ci ?? 'none'})`,
    `releases: ${['waiting', 'running', 'red', 'live'].map((k) => `${k} ${release[k as keyof Pulse['release']]?.id ?? '—'}`).join(', ')}`,
    `pull requests: ${pullLines.map((p) => `#${p.number} ${p.ci}${p.draft ? ' draft' : ''}`).join(', ') || 'none'}`,
  ];
  console.log(said.join('\n'));

  if (optionalEnv('DESK_PULSE_DRY_RUN')) {
    console.log(JSON.stringify(pulse, null, 2));
    return;
  }
  const url = optionalEnv('DESK_PULSE_URL') ?? DEFAULT_URL;
  const token = await oidcToken(new URL(url).origin);
  const res = await fetch(url, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(pulse),
    // The token is for the desk alone: a redirect anywhere is a failure, never a second address to send it to.
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`the desk answered ${res.status}`);
  summary(`Sent to the desk (${res.status}):\n\n${said.map((l) => `- ${l}`).join('\n')}`);
});
