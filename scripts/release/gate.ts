/**
 * The release's gate (ADR 0043 §2): CI on main finished, or the owner started a release by hand. A commit is released
 * when it is main's head, the required CI jobs are green and its pull request is not held; anything else ends the run
 * quietly or with one line to the owner. Reads GitHub only.
 */
import { HOLD_LABEL, ciVerdict, mergedPullRequest } from './plan.ts';
import type { CiJob, PullRequest } from './plan.ts';
import { env, eventPayload, githubApi, main, optionalEnv, runUrl, setOutput, summary, telegram } from './io.ts';

interface WorkflowRunEvent {
  workflow_run: {
    id: number;
    event: string;
    head_branch: string;
    head_sha: string;
    html_url: string;
    head_repository?: { full_name?: string };
  };
}

main(async () => {
  const repo = env('GITHUB_REPOSITORY');
  const event = env('GITHUB_EVENT_NAME');
  const head = (await githubApi<{ sha: string }>(`/repos/${repo}/commits/main`)).sha;
  const quiet = (why: string) => {
    setOutput('go', 'false');
    console.log(why);
    summary(`Nothing to release: ${why}`);
  };

  let sha: string;
  let ciRun: { id: number; url: string } | null;
  const manual = event === 'workflow_dispatch';
  if (event === 'workflow_run') {
    const run = eventPayload<WorkflowRunEvent>().workflow_run;
    if (run.event !== 'push' || run.head_branch !== 'main' || run.head_repository?.full_name !== repo) return quiet('CI ran for something other than a push to main');
    if (run.head_sha !== head) return quiet(`main has moved on to ${head.slice(0, 7)}; its own CI run releases it, with this commit in it`);
    sha = run.head_sha;
    ciRun = { id: run.id, url: run.html_url };
  } else if (manual) {
    const input = optionalEnv('INPUT_SHA');
    sha = input ? (await githubApi<{ sha: string }>(`/repos/${repo}/commits/${encodeURIComponent(input)}`)).sha : head;
    const compare = await githubApi<{ status: string }>(`/repos/${repo}/compare/${sha}...${head}`);
    if (!['identical', 'ahead'].includes(compare.status)) throw new Error(`${sha.slice(0, 7)} is not on main`);
    const runs = await githubApi<{ workflow_runs: { id: number; html_url: string }[] }>(`/repos/${repo}/actions/workflows/ci.yml/runs?head_sha=${sha}&status=completed&per_page=10`);
    const latest = runs.workflow_runs[0];
    ciRun = latest ? { id: latest.id, url: latest.html_url } : null;
  } else {
    throw new Error(`unexpected event ${event}`);
  }

  const pulls = await githubApi<PullRequest[]>(`/repos/${repo}/commits/${sha}/pulls`);
  const pr = mergedPullRequest(pulls, sha);
  const message = (await githubApi<{ commit: { message: string } }>(`/repos/${repo}/commits/${sha}`)).commit.message;
  const title = (pr?.title ?? message.split('\n')[0] ?? '').slice(0, 120);
  const name = pr ? `${title} (#${pr.number})` : `${title} (${sha.slice(0, 7)})`;

  if (!ciRun) {
    await telegram(`❌ Не выпустил: ${name}\nУ коммита нет законченного прогона CI. Прод не тронут.\n${runUrl()}`);
    return quiet('no finished CI run for this commit');
  }
  const jobs = await githubApi<{ jobs: CiJob[] }>(`/repos/${repo}/actions/runs/${ciRun.id}/jobs?filter=latest&per_page=100`);
  const ci = ciVerdict(jobs.jobs);
  if (!ci.ok) {
    // A run cancelled by a newer push, or by hand, says nothing: the newer commit's run speaks for both.
    if (ci.failed.every((f) => f.includes('(cancelled)'))) return quiet(`CI was cancelled: ${ci.failed.join(', ')}`);
    await telegram(`❌ Не выпустил: ${name}\nCI красный: ${ci.failed.join(', ')}. Прод не тронут.\n${ciRun.url}`);
    return quiet(`required CI jobs are not green: ${ci.failed.join(', ')}`);
  }
  if (pr?.labels.some((l) => l.name === HOLD_LABEL) && !(manual && optionalEnv('INPUT_IGNORE_HOLD') === 'true')) {
    await telegram(`⏸ Отложен меткой ${HOLD_LABEL}: ${name}\nВыпустит следующий merge или кнопка Run workflow в Actions → release.\n${runUrl()}`);
    return quiet(`pull request #${pr.number} is labelled ${HOLD_LABEL}`);
  }

  setOutput('go', 'true');
  setOutput('sha', sha);
  setOutput('name', name);
  setOutput('ci_note', ci.note);
  summary(`Releasing **${name}** at \`${sha.slice(0, 7)}\`${ci.note ? ` (${ci.note})` : ''}.`);
});
