/**
 * The site, built and staged (ADR 0043 §4): a production deployment of the release that serves no domain yet, so
 * switching to it later takes seconds and nothing in between can fail. Vercel builds it with the production
 * environment, as it builds every production deployment; `meta.release` marks it as the pipeline's.
 */
import { env, exec, lastLine, main, setOutput, summary, vercelApi } from './io.ts';
import type { VercelDeployment } from './io.ts';

/** The Vercel CLI the pipeline deploys with, pinned like every other tool in CI. */
const VERCEL_CLI = '65.14.0';

/** The CLI's words when it cannot load the token's user (GET /v2/user): no deploy starts with such a token. */
const NO_USER = 'Not able to load user';

main(async () => {
  const sha = env('RELEASE_SHA');
  const r = await exec('npx', [
    '--yes', `vercel@${VERCEL_CLI}`, 'deploy', '--prod', '--skip-domain', '--yes', '--archive=tgz',
    '--meta', `release=${sha}`, '--meta', `run=${env('GITHUB_RUN_ID')}`,
    '--scope', env('RELEASE_VERCEL_SCOPE'), '--project', env('RELEASE_VERCEL_PROJECT'), '--token', env('VERCEL_TOKEN'),
  ], { env: { ...process.env, VERCEL_TELEMETRY_DISABLED: '1' } });
  const inspect = /https:\/\/vercel\.com\/\S+/.exec(r.stderr)?.[0] ?? '';
  if (r.code !== 0) {
    // The CLI loads the token's user before anything else: a token that sees the project but has no user (likely one
    // made for a single project) stops every release here, and only a new token fixes it.
    const noUser = `${r.stderr}\n${r.stdout}`.split('\n').find((l) => l.includes(NO_USER));
    if (noUser) {
      throw new Error(`Токен Vercel не подходит релизу (${noUser.trim().replace(/^Error:\s*/, '').slice(0, 200)}). Одно действие: `
        + "создай новый со Scope «vbm's projects» → All Projects, No Expiration и вставь его в шаге 2/5 «Токен Vercel»: "
        + 'bash scripts/release/setup-github.sh');
    }
    throw new Error(`the site did not build: ${lastLine(r.stderr)}${inspect ? ` (${inspect})` : ''}`);
  }

  const url = r.stdout.trim().split('\n').at(-1)?.trim() ?? '';
  const host = url.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!host) throw new Error('vercel deploy printed no deployment URL');
  const d = await vercelApi<VercelDeployment>('GET', `/v13/deployments/${encodeURIComponent(host)}`);
  if (d.status !== 200 || !d.data?.id) throw new Error(`Vercel does not know the new deployment (${d.status})`);
  if (d.data.readyState !== 'READY') throw new Error(`the new deployment is ${d.data.readyState ?? 'not ready'}`);
  if (d.data.target !== 'production') throw new Error(`the new deployment was built for ${d.data.target ?? 'preview'}, not production`);
  if (d.data.meta?.release !== sha) throw new Error('the new deployment does not carry this release');

  setOutput('deployment', d.data.id);
  setOutput('inspector', d.data.inspectorUrl ?? inspect);
  summary(`Site staged: \`${d.data.id}\` (${d.data.readySubstate ?? 'staged'}), serving no domain until go-live.`);
});
