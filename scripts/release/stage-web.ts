/**
 * The site, built and staged (ADR 0043 §2.4): a production deployment of the release that serves no domain yet, so
 * switching to it later takes seconds and nothing in between can fail. Vercel builds it with the production
 * environment, as it builds every production deployment; `meta.release` marks it as the pipeline's.
 *
 * Through Vercel's REST API, not its CLI: the CLI first asks whose token it holds, and the token the setup makes is
 * scoped to the team ("All Projects"), which has no user to show — the first release stopped on exactly that
 * (2026-12-02, "User not found (404)"). The API takes the team's token as it is. What it is sent is what
 * `vercel deploy --prod --skip-domain --archive=tgz` sends: the checkout's files as one gzipped tar, uploaded, then a
 * deployment of it. Not a build of the commit from GitHub: `git.deploymentEnabled.main: false` (apps/web/vercel.json),
 * which keeps Vercel's own deployments of main off, may turn that away too, and an upload is not a deployment from Git.
 */
import { createHash } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { env, git, main, packSource, setOutput, sleep, summary, vercelApi, vercelUpload } from './io.ts';
import type { VercelDeployment } from './io.ts';
import { archiveParts, SITE_BUILD_MINUTES, stagedDeploymentRequest, stagedDeploymentState } from './plan.ts';
import type { UploadedFile } from './plan.ts';

type ApiError = { error?: { code?: string; message?: string; missing?: string[] } };
type Answer = VercelDeployment & ApiError;
type Project = { id?: string; name?: string; rootDirectory?: string | null; sourceFilesOutsideRootDirectory?: boolean } & ApiError;

const why = (r: { status: number; data: ApiError | null }) =>
  `${r.status}${r.data?.error?.message ? `: ${r.data.error.message.slice(0, 200)}` : ''}`;

main(async () => {
  const sha = env('RELEASE_SHA');
  const projectId = env('RELEASE_VERCEL_PROJECT');
  const project = await vercelApi<Project>('GET', `/v9/projects/${encodeURIComponent(projectId)}`);
  if (project.status !== 200 || !project.data?.name) throw new Error(`Vercel did not show the project (${why(project)})`);

  // What is uploaded is the release's commit exactly as CI tested it: nothing else checked out, nothing changed.
  if ((await git('rev-parse', 'HEAD')) !== sha) throw new Error('the checkout is not the release commit');
  if (await git('status', '--porcelain', '--untracked-files=no')) throw new Error('the checkout has changed files');

  const packed = await packSource(mkdtempSync(path.join(process.env.RUNNER_TEMP || tmpdir(), 'site-')));
  const parts = archiveParts(packed.archive).map((p) => ({
    ...p,
    sha: createHash('sha1').update(p.data).digest('hex'),
    size: p.data.byteLength,
    mode: 0o666,
  }));
  const upload = async (part: (typeof parts)[number]) => {
    const r = await vercelUpload(part.sha, part.data);
    if (r.status !== 200) throw new Error(`Vercel did not take the site's files (${r.status || 'no answer'}${r.message ? `: ${r.message.slice(0, 200)}` : ''})`);
  };
  for (const part of parts) await upload(part);
  console.log(`uploaded ${packed.files.length} files (${(packed.archive.byteLength / 1048576).toFixed(1)} MB packed)`);

  const files: UploadedFile[] = parts.map(({ file, sha: digest, size, mode }) => ({ file, sha: digest, size, mode }));
  const body = stagedDeploymentRequest({
    project: { id: projectId, name: project.data.name, rootDirectory: project.data.rootDirectory, sourceFilesOutsideRootDirectory: project.data.sourceFilesOutsideRootDirectory },
    files,
    repository: env('GITHUB_REPOSITORY'),
    subject: await git('log', '-1', '--format=%s', sha),
    sha,
    run: env('GITHUB_RUN_ID'),
  });
  const create = () => vercelApi<Answer>('POST', '/v13/deployments?skipAutoDetectionConfirmation=1', body);
  let created = await create();
  // Vercel names a file it does not hold (as it answers the CLI): sent again, once, and asked again.
  const missing = created.data?.error?.code === 'missing_files' ? created.data.error.missing ?? [] : [];
  if (missing.length) {
    for (const part of parts.filter((p) => missing.includes(p.sha))) await upload(part);
    created = await create();
  }
  if (created.status >= 300 || !created.data?.id) throw new Error(`Vercel did not start the build (${why(created)})`);
  const id = created.data.id;
  const cancel = async () => {
    const r = await vercelApi<ApiError>('PATCH', `/v12/deployments/${encodeURIComponent(id)}/cancel`);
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
