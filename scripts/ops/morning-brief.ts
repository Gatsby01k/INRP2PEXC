/**
 * The morning brief, gathered and sent (.github/workflows/morning-brief.yml). Reads what the readiness probes, Vercel
 * and GitHub say, and sends scripts/ops/brief.ts's words to the owner through the release bot. Each source is read on
 * its own: one that does not answer is named in the brief, and the rest still goes out.
 *
 * It runs in the `release` environment because that is where the release token is. Asking Vercel what the site serves
 * shows, every morning, whether the pipeline can still reach Vercel. On 2026-12-03 the token had been deleted, and that
 * only came out when a release stopped on it.
 *
 *   GITHUB_TOKEN=… GITHUB_REPOSITORY=owner/repo node scripts/ops/morning-brief.ts   # without Telegram set up: prints it
 */
import { allReady, deploymentCommit, env, githubApi, main, optionalEnv, telegram, vercelApi } from '../release/io.ts';
import type { VercelDeployment } from '../release/io.ts';
import { HOLD_LABEL, PRODUCTION_HOSTS, ciVerdict, mergedPullRequest } from '../release/plan.ts';
import type { CiJob, PullRequest } from '../release/plan.ts';
import { composeBrief, cut, mergedPullNumbers } from './brief.ts';
import type { BriefFacts, BriefRun } from './brief.ts';

interface Run {
  id: number;
  html_url: string;
  status: string;
  conclusion: string | null;
  head_sha: string;
  created_at: string;
  updated_at: string;
  run_started_at?: string;
}

main(async () => {
  const repo = env('GITHUB_REPOSITORY');
  const unread: string[] = [];
  /** One source: its answer, or the fallback and its name in the brief's "could not read" line. */
  const read = async <T>(what: string, fn: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await fn();
    } catch (e) {
      console.log(`${what}: ${e instanceof Error ? e.message : String(e)}`);
      if (!unread.includes(what)) unread.push(what);
      return fallback;
    }
  };

  const named = new Map<string, { name: string; held: boolean }>();
  /** A commit as the release gate names it: its pull request's title and number, else its subject and short sha. */
  const nameOf = async (sha: string, message?: string) => {
    const known = named.get(sha);
    if (known) return known;
    const pr = mergedPullRequest(await githubApi<PullRequest[]>(`/repos/${repo}/commits/${sha}/pulls`), sha);
    const subject = pr ? '' : (message ?? (await githubApi<{ commit: { message: string } }>(`/repos/${repo}/commits/${sha}`)).commit.message).split('\n')[0] ?? '';
    const v = {
      name: pr ? `${cut(pr.title, 70)} (#${pr.number})` : `${cut(subject, 70)} (${sha.slice(0, 7)})`,
      held: pr?.labels.some((l) => l.name === HOLD_LABEL) ?? false,
    };
    named.set(sha, v);
    return v;
  };

  const [ready, head, live, pulls, releases] = await Promise.all([
    allReady(PRODUCTION_HOSTS, 3),
    read('GitHub (main)', async () => {
      const c = await githubApi<{ sha: string; commit: { message: string } }>(`/repos/${repo}/commits/main`);
      return { sha: c.sha, ...(await nameOf(c.sha, c.commit.message)) };
    }, null),
    read('Vercel', async (): Promise<BriefFacts['live']> => {
      if (!optionalEnv('VERCEL_TOKEN')) throw new Error('VERCEL_TOKEN is not set');
      const r = await vercelApi<VercelDeployment>('GET', `/v13/deployments/${encodeURIComponent(PRODUCTION_HOSTS[0])}?withGitRepoInfo=true`);
      if (r.status === 401 || r.status === 403) return 'refused';
      const sha = r.status === 200 && r.data ? deploymentCommit(r.data) : null;
      if (!sha) throw new Error(`Vercel answered ${r.status} without a commit`);
      return { sha, name: (await nameOf(sha)).name };
    }, null),
    read('GitHub (pull requests)', async () =>
      (await githubApi<{ number: number; title: string; draft?: boolean }[]>(`/repos/${repo}/pulls?state=open&sort=created&direction=desc&per_page=50`))
        .filter((p) => !p.draft)
        .map(({ number, title }) => ({ number, title })), []),
    read('GitHub (releases)', async () => {
      const { workflow_runs: runs } = await githubApi<{ workflow_runs: Run[] }>(`/repos/${repo}/actions/workflows/release.yml/runs?per_page=20&exclude_pull_requests=true`);
      const brief = async (r: Run, at: string): Promise<BriefRun> => ({ name: (await nameOf(r.head_sha)).name, url: r.html_url, at });
      let waiting: BriefRun | null = null;
      let running: BriefRun | null = null;
      let lastRed: BriefRun | null = null;
      for (const r of runs) {
        if (r.status === 'waiting') {
          waiting ??= await brief(r, r.updated_at);
          continue;
        }
        if (r.status !== 'completed') {
          running ??= await brief(r, r.run_started_at ?? r.created_at);
          continue;
        }
        // Newest first: a release that went live ends the look back; a red one before that is the one to name. Runs
        // the gate ended quietly (nothing to release) are green and say nothing either way.
        const { jobs } = await githubApi<{ jobs: { name: string; conclusion: string | null }[] }>(`/repos/${repo}/actions/runs/${r.id}/jobs?filter=latest&per_page=50`);
        if (jobs.some((j) => j.name === 'go-live' && j.conclusion === 'success')) break;
        if (r.conclusion !== 'success') {
          lastRed = await brief(r, r.updated_at);
          break;
        }
      }
      return { waiting, running, lastRed };
    }, { waiting: null, running: null, lastRed: null }),
  ]);

  const [ci, notLive, downIssue] = await Promise.all([
    head
      ? read('GitHub (CI)', async (): Promise<BriefFacts['ci']> => {
        const { workflow_runs: runs } = await githubApi<{ workflow_runs: Run[] }>(`/repos/${repo}/actions/workflows/ci.yml/runs?head_sha=${head.sha}&per_page=5`);
        const run = runs[0];
        if (!run) return { state: 'none', failed: [], url: null };
        if (run.status !== 'completed') return { state: 'running', failed: [], url: run.html_url };
        const { jobs } = await githubApi<{ jobs: CiJob[] }>(`/repos/${repo}/actions/runs/${run.id}/jobs?filter=latest&per_page=100`);
        const v = ciVerdict(jobs);
        return { state: v.ok ? 'green' : 'red', failed: v.failed.map((s) => s.replace(/ \(.*\)$/, '')), url: run.html_url };
      }, { state: 'none' as const, failed: [], url: null })
      : { state: 'none' as const, failed: [], url: null },
    head && live && live !== 'refused' && live.sha !== head.sha
      ? read('GitHub (compare)', async () => {
        const c = await githubApi<{ status: string; commits: { commit: { message: string } }[] }>(`/repos/${repo}/compare/${live.sha}...${head.sha}`);
        return c.status === 'ahead' ? mergedPullNumbers(c.commits.map((x) => x.commit.message)) : null;
      }, null)
      : [],
    ready.down.length
      ? read('GitHub (issues)', async () =>
        (await githubApi<{ html_url: string }[]>(`/repos/${repo}/issues?labels=prod-down&state=open&per_page=1`))[0]?.html_url ?? null, null)
      : null,
  ]);

  const text = composeBrief({
    now: new Date(),
    hosts: PRODUCTION_HOSTS,
    down: ready.down,
    downIssue,
    live,
    head,
    notLive,
    ci,
    ...releases,
    pulls,
    unread,
    repoUrl: `${process.env.GITHUB_SERVER_URL ?? 'https://github.com'}/${repo}`,
  });
  // Unset, it prints the brief instead (and says so); set and refused, the run goes red where the owner can see it.
  if (!(await telegram(text)) && optionalEnv('RELEASE_TELEGRAM_BOT_TOKEN')) throw new Error('Telegram did not take the brief');
});
