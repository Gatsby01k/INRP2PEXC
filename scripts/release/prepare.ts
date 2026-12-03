/**
 * The release's plan (ADR 0043 §3): what production runs now, what the release changes, and whether the owner is asked.
 * Reads Vercel (the deployment each host serves), AWS through the read-only role (the worker's stack and image) and the
 * production hosts' readiness; changes nothing. Runs in the `release` environment, on the release's own checkout.
 */
import { readFileSync } from 'node:fs';
import {
  PRODUCTION_HOSTS, REPOSITORY, STACK, commitPrefixOfTags, decidePlan, imageDigest, releaseParts, sameTemplate, schemaVersionOf, templateDifferences,
} from './plan.ts';
import type { PlanInput, ReleasePlan } from './plan.ts';
import { traceWorkerAt } from './worker-files.ts';
import {
  allReady, aws, changedFiles, commitOf, deploymentCommit, env, fileAt, main, optionalEnv, runUrl, servedDeployment, setOutput, summary, telegram,
} from './io.ts';
import type { VercelDeployment } from './io.ts';

const TEMPLATE = 'deploy/aws/inrp2p-aws.json';

interface StackDescription {
  StackStatus: string;
  Parameters?: { ParameterKey?: string; ParameterValue?: string }[];
}

main(async () => {
  const sha = env('RELEASE_SHA');
  const name = env('RELEASE_NAME');
  for (const v of ['VERCEL_TOKEN', 'RELEASE_VERCEL_SCOPE', 'RELEASE_VERCEL_PROJECT']) {
    if (!optionalEnv(v)) {
      setOutput('reported', 'true');
      await telegram(`❌ Не выпустил: ${name}\nКонвейер не настроен: нет ${v} (DEPLOYMENT §37.3). Прод не тронут.\n${runUrl()}`);
      throw new Error(`${v} is not set in the release environment (DEPLOYMENT §37.3)`);
    }
  }

  // The site: the deployment inrp2p.com serves, and the commit it was built from.
  let web: VercelDeployment | null = null;
  let webSha: string | null = null;
  try {
    web = await servedDeployment(PRODUCTION_HOSTS[0]);
    const c = deploymentCommit(web);
    webSha = c ? await commitOf(c) : null;
  } catch (e) {
    console.log(`site: ${(e as Error).message}`);
  }

  // The worker: its stack, its image and the commit the image was built from (read-only role; absent → unknown).
  let stack: PlanInput['stack'] = null;
  let workerSha: string | null = null;
  let workerImage: string | null = null;
  if (optionalEnv('AWS_ACCESS_KEY_ID')) {
    try {
      const [s] = (await aws<{ Stacks: StackDescription[] }>('cloudformation', 'describe-stacks', '--stack-name', STACK)).Stacks;
      if (!s) throw new Error(`no stack ${STACK}`);
      const param = (k: string) => s.Parameters?.find((p) => p.ParameterKey === k)?.ParameterValue ?? '';
      const deployed = (await aws<{ TemplateBody: unknown }>('cloudformation', 'get-template', '--stack-name', STACK, '--template-stage', 'Original')).TemplateBody;
      const body = typeof deployed === 'string' ? tryJson(deployed) : deployed;
      const ours = JSON.parse(readFileSync(TEMPLATE, 'utf8')) as unknown;
      const templateDiff = templateDifferences(body, ours);
      if (templateDiff.length) console.log(`AWS: the deployed template differs at ${templateDiff.join(', ')}`);
      stack = { status: s.StackStatus, desired: Number.parseInt(param('DesiredCount') || '0', 10), templateMatches: sameTemplate(body, ours), templateDiff };
      workerImage = param('WorkerImage') || null;
      const digest = workerImage ? imageDigest(workerImage) : null;
      if (digest) {
        const images = await aws<{ imageDetails: { imageTags?: string[] }[] }>('ecr', 'describe-images', '--repository-name', REPOSITORY, '--image-ids', `imageDigest=${digest}`);
        const prefix = commitPrefixOfTags(images.imageDetails[0]?.imageTags ?? []);
        workerSha = prefix ? await commitOf(prefix) : null;
      }
    } catch (e) {
      console.log(`AWS: ${(e as Error).message}`);
    }
  } else {
    console.log('AWS: no credentials (the read role is not set up, or it was refused)');
  }

  const schemaAt = async (c: string | null) => (c ? schemaVersionOf((await fileAt(c, 'packages/db/src/deployment.ts')) ?? '') : null);
  const release = await schemaAt(sha);
  if (release === null) throw new Error('SCHEMA_VERSION not found in the release');
  const ready = await allReady(PRODUCTION_HOSTS);

  let plan = decidePlan({
    sinceWeb: webSha ? await changedFiles(webSha, sha) : null,
    sinceWorker: workerSha ? await changedFiles(workerSha, sha) : null,
    worker: traceWorkerAt(process.cwd()),
    schema: { release, web: await schemaAt(webSha), worker: await schemaAt(workerSha) },
    prodReady: ready.ok,
    webByPipeline: Boolean(web?.meta?.release),
    stack,
  });
  if (!plan.stop && plan.worker && optionalEnv('RELEASE_ROLE_SET') !== 'true') {
    plan = { ...plan, stop: 'нет переменной AWS_RELEASE_ROLE_ARN: воркер не обновить (DEPLOYMENT §37.3)' };
  }
  const out: ReleasePlan = { ...plan, sha, webDeployment: web?.id ?? null, webByPipeline: Boolean(web?.meta?.release), workerImage };

  summary([
    `| | now | release |`,
    `|---|---|---|`,
    `| site | ${webSha ? `\`${webSha.slice(0, 7)}\`` : 'unknown'} (schema ${plan.fromSchema ?? '?'}) | ${plan.web ? 'yes' : 'no'} |`,
    `| worker | ${workerSha ? `\`${workerSha.slice(0, 7)}\`` : 'unknown'} | ${plan.worker ? 'yes' : 'no'} |`,
    `| schema | ${plan.fromSchema ?? '?'} | ${plan.toSchema}${plan.migrate ? ' (migrate)' : ''} |`,
    '',
    `Production ready: ${ready.ok ? 'yes' : `no (${ready.down.join(', ')})`}. Approve: ${plan.approval ? `yes — ${plan.asks.join('; ')}` : 'no'}.`,
    ...plan.notes.map((n) => `- ${n}`),
  ].join('\n'));

  setOutput('plan', JSON.stringify(out));
  if (plan.stop) {
    setOutput('reported', 'true');
    await telegram(`❌ Не выпустил: ${name}\nПричина: ${plan.stop}.\nПрод не тронут.\n${runUrl()}`);
    throw new Error(`release stopped: ${plan.stop}`);
  }
  setOutput('go', String(plan.go));
  setOutput('web', String(plan.web));
  setOutput('worker', String(plan.worker));
  setOutput('approval', String(plan.approval));
  setOutput('parts', releaseParts(plan));
  if (!plan.go) console.log('Nothing in this commit reaches production (documentation, tests or tooling only).');
});

function tryJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}
