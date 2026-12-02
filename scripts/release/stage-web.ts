/**
 * The site, built and staged (ADR 0043 §2.4): a production deployment of the release that serves no domain yet, so
 * switching to it later takes seconds and nothing in between can fail. Vercel builds it from the commit on GitHub with
 * the production environment, as it builds every production deployment; `meta.release` marks it as the pipeline's.
 *
 * Through Vercel's REST API, not its CLI: the CLI first asks whose token it holds, and the token the setup makes is
 * scoped to the team ("All Projects"), which has no user to show — the first release stopped on exactly that
 * (2026-12-02, "User not found (404)"). The API takes the team's token as it is, and nothing is uploaded.
 */
import { env, main, setOutput, sleep, summary, vercelApi } from './io.ts';
import type { VercelDeployment } from './io.ts';
import { SITE_BUILD_MINUTES, stagedDeploymentRequest, stagedDeploymentState } from './plan.ts';

type Answer = VercelDeployment & { error?: { message?: string } };

const why = (r: { status: number; data: { error?: { message?: string } } | null }) =>
  `${r.status}${r.data?.error?.message ? `: ${r.data.error.message.slice(0, 200)}` : ''}`;

main(async () => {
  const sha = env('RELEASE_SHA');
  const projectId = env('RELEASE_VERCEL_PROJECT');
  const project = await vercelApi<{ name?: string; error?: { message?: string } }>('GET', `/v9/projects/${encodeURIComponent(projectId)}`);
  if (project.status !== 200 || !project.data?.name) throw new Error(`Vercel did not show the project (${why(project)})`);

  const body = stagedDeploymentRequest({ project: projectId, name: project.data.name, repository: env('GITHUB_REPOSITORY'), sha, run: env('GITHUB_RUN_ID') });
  const created = await vercelApi<Answer>('POST', '/v13/deployments?forceNew=1&skipAutoDetectionConfirmation=1', body);
  if (created.status >= 300 || !created.data?.id) throw new Error(`Vercel did not start the build (${why(created)})`);
  const id = created.data.id;
  const cancel = async () => {
    const r = await vercelApi<{ error?: { message?: string } }>('PATCH', `/v12/deployments/${encodeURIComponent(id)}/cancel`);
    if (r.status >= 300) console.log(`could not cancel ${id} (${why(r)})`);
  };
  // What keeps it off the domains until go-live: unless Vercel took it, the build is cancelled long before it is ready.
  if (created.data.autoAssignCustomDomains !== false) {
    await cancel();
    throw new Error('Vercel would have put the new deployment on the domains as soon as it was ready: cancelled it');
  }
  console.log(`building ${id}`);

  for (let waited = 0; waited < SITE_BUILD_MINUTES * 60_000; waited += 15_000) {
    await sleep(15_000);
    const d = await vercelApi<Answer>('GET', `/v13/deployments/${encodeURIComponent(id)}`);
    if (d.status !== 200 || !d.data?.id) continue; // a blip: the next look decides
    const state = stagedDeploymentState(d.data, sha);
    if (!state.done) continue;
    if (state.problem) throw new Error(state.problem);
    setOutput('deployment', d.data.id);
    setOutput('inspector', d.data.inspectorUrl ?? '');
    summary(`Site staged: \`${d.data.id}\` (${d.data.readySubstate ?? 'staged'}), serving no domain until go-live.`);
    return;
  }
  await cancel();
  throw new Error(`the site did not build in ${SITE_BUILD_MINUTES} minutes: cancelled it`);
});
