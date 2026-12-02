import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  changeSetParameters, changeSetProblems, ciVerdict, commitPrefixOfTags, decidePlan, imageDigest, mergedPullRequest,
  releaseParts, sameTemplate, schemaVersionOf, stagedDeploymentRequest, stagedDeploymentState, webAffects, workerAffects,
} from '../release/plan.ts';
import type { PlanInput, WorkerFiles } from '../release/plan.ts';
import { traceWorker, traceWorkerAt } from '../release/worker-files.ts';
import { SCHEMA_VERSION } from '@inrp2p/db';

/**
 * The release pipeline's decisions (ADR 0043): what a commit changes, when the owner is asked to approve, what stops a
 * release, and what a change set to the worker's stack may do. The jobs around them talk to GitHub, Vercel and AWS;
 * these are the rules that decide what they do there.
 */
const ROOT = path.join(import.meta.dirname, '../..');

describe('which side of production a change reaches', () => {
  it('rebuilds the site for anything its build can read, and not for docs, tests, tooling or the other apps', () => {
    for (const f of ['apps/web/src/app/page.tsx', 'packages/ui/src/components/Button.tsx', 'packages/db/src/pool.ts', 'pnpm-lock.yaml', 'apps/web/vercel.json', '.vercelignore', 'tsconfig.base.json']) {
      expect(webAffects(f), f).toBe(true);
    }
    for (const f of ['docs/DEPLOYMENT.md', 'README.md', '.github/workflows/ci.yml', 'scripts/release/plan.ts', 'apps/worker/src/main.ts', 'apps/android/app/build.gradle',
      'apps/web/e2e/desk.spec.ts', 'apps/web/visual/__screenshots__/home.png', 'packages/settlement/test/x.unit.test.ts', 'packages/ui/src/components/Button.stories.tsx', 'deploy/aws/inrp2p-aws.json']) {
      expect(webAffects(f), f).toBe(false);
    }
  });

  it('traces what the worker loads: a workspace package by its exports, files read beside the code, not the rest of the package', () => {
    const files: Record<string, string> = {
      'apps/worker/package.json': JSON.stringify({ name: '@inrp2p/worker' }),
      'apps/worker/src/main.ts': "import { run } from './tasks.ts';\nimport {\n  formatInr,\n} from '@inrp2p/ui/format';\nimport { createPool } from '@inrp2p/db';\nimport pg from 'pg';\n",
      'apps/worker/src/tasks.ts': "export const run = () => import('./later.ts');\n",
      'apps/worker/src/later.ts': 'export {};\n',
      'packages/ui/package.json': JSON.stringify({ name: '@inrp2p/ui', exports: { '.': './src/index.ts', './format': './src/format/index.ts' } }),
      'packages/ui/src/index.ts': "export * from './components/Button.tsx';\n",
      'packages/ui/src/components/Button.tsx': 'export const Button = 1;\n',
      'packages/ui/src/format/index.ts': "export * from './money.ts';\n",
      'packages/ui/src/format/money.ts': 'export const formatInr = 1;\n',
      'packages/db/package.json': JSON.stringify({ name: '@inrp2p/db', exports: { '.': { import: './src/index.ts' } } }),
      'packages/db/src/index.ts': "export * from './pool.ts';\nconst sql = new URL('../sql/queue.sql', import.meta.url);\nconst dir = new URL('../migrations/', import.meta.url);\n",
      'packages/db/src/pool.ts': 'export const createPool = 1;\n',
      'packages/odd/package.json': JSON.stringify({ name: '@inrp2p/odd', exports: { './x': './src/x.ts' } }),
    };
    files['apps/worker/src/later.ts'] = "import '@inrp2p/odd';\n";
    const w = traceWorker((f) => files[f] ?? null, ['apps/worker', 'packages/ui', 'packages/db', 'packages/odd']);
    expect([...w.files].sort()).toEqual([
      'apps/worker/src/later.ts', 'apps/worker/src/main.ts', 'apps/worker/src/tasks.ts',
      'packages/db/package.json', 'packages/db/sql/queue.sql', 'packages/db/src/index.ts', 'packages/db/src/pool.ts',
      'packages/odd/package.json',
      'packages/ui/package.json', 'packages/ui/src/format/index.ts', 'packages/ui/src/format/money.ts',
    ]);
    // An entry the trace cannot resolve counts as the whole package; files read by URL count as their directory.
    expect(w.dirs).toEqual(['packages/db/migrations/', 'packages/odd/']);
    expect(workerAffects('packages/ui/src/components/Button.tsx', w)).toBe(false);
    expect(workerAffects('packages/ui/src/format/money.ts', w)).toBe(true);
    expect(workerAffects('packages/db/migrations/0064_x.sql', w)).toBe(true);
    expect(workerAffects('packages/odd/src/y.ts', w)).toBe(true);
    for (const f of ['pnpm-lock.yaml', 'package.json', '.nvmrc', 'deploy/Dockerfile', 'apps/worker/src/new.ts', 'patches/pg.patch']) expect(workerAffects(f, w), f).toBe(true);
    expect(workerAffects('apps/worker/test/x.unit.test.ts', w)).toBe(false);
  });

  it('finds the real worker: its own code and the domain it runs, never the web app, and from the UI only formatting', () => {
    const w = traceWorkerAt(ROOT);
    expect(w.files.has('apps/worker/src/main.ts')).toBe(true);
    expect(w.files.has('packages/db/src/deployment.ts')).toBe(true);
    expect(w.files.has('packages/settlement/src/index.ts')).toBe(true);
    expect([...w.files].filter((f) => f.startsWith('apps/web/'))).toEqual([]);
    expect([...w.files].filter((f) => f.startsWith('packages/ui/src/') && !f.startsWith('packages/ui/src/format/'))).toEqual([]);
    expect(workerAffects('packages/ui/src/components/Button.tsx', w)).toBe(false);
  });

  it('reads the schema a commit was built for, and the commit an image was built from', () => {
    expect(schemaVersionOf(readFileSync(path.join(ROOT, 'packages/db/src/deployment.ts'), 'utf8'))).toBe(SCHEMA_VERSION);
    expect(schemaVersionOf('nothing here')).toBeNull();
    expect(commitPrefixOfTags(['632b3bc'])).toBe('632b3bc');
    expect(commitPrefixOfTags(['latest', '99259a8-cloudshell'])).toBe('99259a8');
    expect(commitPrefixOfTags(['latest', 'v1'])).toBeNull();
    expect(commitPrefixOfTags(['632b3bcz'])).toBeNull();
    expect(imageDigest(`075774506744.dkr.ecr.us-east-1.amazonaws.com/inrp2p-worker@sha256:${'a'.repeat(64)}`)).toBe(`sha256:${'a'.repeat(64)}`);
    expect(imageDigest('public.ecr.aws/docker/library/busybox:latest')).toBeNull();
  });
});

describe('the gate', () => {
  it('waits for the required CI jobs only, and names the others when they are red', () => {
    const jobs = (over: Record<string, string | null>) =>
      ['verify', 'e2e', 'lighthouse', 'visual-pages', 'visual', 'images', 'upgrade'].map((name) => ({ name, conclusion: name in over ? over[name]! : 'success' }));
    expect(ciVerdict(jobs({}))).toEqual({ ok: true, failed: [], note: '' });
    expect(ciVerdict(jobs({ e2e: 'failure', 'visual-pages': 'failure' }))).toEqual({ ok: true, failed: [], note: 'CI: e2e, visual-pages красные (не блокирует)' });
    expect(ciVerdict(jobs({ e2e: 'failure' })).note).toBe('CI: e2e красный (не блокирует)');
    expect(ciVerdict(jobs({ upgrade: 'failure' })).failed).toEqual(['upgrade (failure)']);
    expect(ciVerdict(jobs({ verify: 'cancelled' })).ok).toBe(false);
    expect(ciVerdict(jobs({ images: null })).failed).toEqual(['images (не закончен)']);
    expect(ciVerdict([{ name: 'verify', conclusion: 'success' }]).failed).toEqual(['upgrade (нет в прогоне)', 'images (нет в прогоне)']);
  });

  it('names a commit by the pull request merged as it', () => {
    const pr = (number: number, merge: string | null, merged = true) => ({ number, title: `PR ${number}`, merged_at: merged ? '2026-12-02T10:00:00Z' : null, merge_commit_sha: merge, labels: [] });
    expect(mergedPullRequest([pr(1, 'aaa', false), pr(2, 'bbb'), pr(3, 'ccc')], 'ccc')?.number).toBe(3);
    expect(mergedPullRequest([pr(1, 'aaa', false), pr(2, 'bbb')], 'zzz')?.number).toBe(2);
    expect(mergedPullRequest([pr(1, 'aaa', false)], 'aaa')).toBeNull();
  });
});

describe('the plan', () => {
  const worker: WorkerFiles = { files: new Set(['packages/settlement/src/index.ts', 'packages/settlement/package.json']), dirs: [] };
  const base: PlanInput = {
    sinceWeb: ['apps/web/src/app/page.tsx'],
    sinceWorker: ['apps/web/src/app/page.tsx'],
    worker,
    schema: { release: 63, web: 63, worker: 63 },
    prodReady: true,
    webByPipeline: true,
    stack: { status: 'UPDATE_COMPLETE', desired: 1, templateMatches: true },
  };
  const plan = (over: Partial<PlanInput>) => decidePlan({ ...base, ...over });

  it('lets a site-only release go out by itself', () => {
    const p = plan({});
    expect(p).toMatchObject({ go: true, web: true, worker: false, migrate: false, approval: false, stop: null, desired: 1 });
    expect(releaseParts(p)).toBe('сайт');
  });

  it('releases nothing for docs, tests and tooling', () => {
    const p = plan({ sinceWeb: ['docs/DEPLOYMENT.md', 'scripts/release/plan.ts'], sinceWorker: ['docs/DEPLOYMENT.md'] });
    expect(p).toMatchObject({ go: false, stop: null, approval: false });
  });

  it('asks the owner when the worker changes: it moves money', () => {
    const p = plan({ sinceWeb: ['packages/settlement/src/index.ts'], sinceWorker: ['packages/settlement/src/index.ts'] });
    expect(p).toMatchObject({ go: true, web: true, worker: true, migrate: false, approval: true });
    expect(p.asks).toEqual(['новый воркер (он двигает деньги)']);
    expect(releaseParts(p)).toBe('сайт · воркер');
  });

  it('takes both sides and the owner’s Approve for a migration', () => {
    const p = plan({ schema: { release: 64, web: 63, worker: 63 }, sinceWeb: ['packages/db/migrations/0064_x.sql'], sinceWorker: ['packages/db/migrations/0064_x.sql'] });
    expect(p).toMatchObject({ go: true, web: true, worker: true, migrate: true, approval: true, fromSchema: 63, toSchema: 64 });
    expect(p.asks[0]).toBe('миграция базы 63→64');
    expect(releaseParts(p)).toBe('миграция 63→64 · сайт · воркер');
    // Until the pipeline has switched the site once, the owner is told what to tap if switching fails.
    expect(plan({ schema: { release: 64, web: 63, worker: 63 }, webByPipeline: false }).notes.join(' ')).toMatch(/Promote в Vercel/);
  });

  it('rolls a worker that runs another commit’s schema, or one it cannot name', () => {
    expect(plan({ sinceWorker: [], schema: { release: 63, web: 63, worker: 62 } })).toMatchObject({ worker: true, approval: true });
    expect(plan({ sinceWorker: null })).toMatchObject({ worker: true, approval: true });
  });

  it('never releases an older schema than production runs', () => {
    const p = plan({ schema: { release: 62, web: 63, worker: 63 } });
    expect(p.go).toBe(false);
    expect(p.stop).toMatch(/старше прода/);
  });

  it('asks when it cannot see what the site runs, and treats the schema as the database will tell', () => {
    const p = plan({ sinceWeb: null, schema: { release: 63, web: null, worker: 63 } });
    expect(p).toMatchObject({ go: true, web: true, worker: true, migrate: true, approval: true });
    expect(p.asks[0]).toMatch(/версия сайта неизвестна/);
  });

  it('asks when production is not ready before the release', () => {
    const p = plan({ prodReady: false });
    expect(p).toMatchObject({ go: true, web: true, worker: false, approval: true });
    expect(p.asks).toEqual(['прод сейчас не отвечает «готов»']);
  });

  it('lets the site go out without AWS, but never a migration', () => {
    const p = plan({ stack: null, sinceWorker: null });
    expect(p).toMatchObject({ go: true, web: true, worker: false, approval: false });
    expect(p.notes).toEqual(['воркер не проверен: AWS не читается']);
    expect(plan({ stack: null, schema: { release: 64, web: 63, worker: null } }).stop).toMatch(/AWS не читается/);
    expect(plan({ stack: null, sinceWeb: null, schema: { release: 64, web: null, worker: null } }).stop).toMatch(/вслепую/);
  });

  it('stops a worker release while the stack is busy, or when the template on main is not the one deployed', () => {
    const workerChange = { sinceWeb: ['packages/settlement/src/index.ts'], sinceWorker: ['packages/settlement/src/index.ts'] };
    expect(plan({ ...workerChange, stack: { status: 'UPDATE_IN_PROGRESS', desired: 1, templateMatches: true } }).stop).toMatch(/занят/);
    expect(plan({ ...workerChange, stack: { status: 'UPDATE_ROLLBACK_FAILED', desired: 1, templateMatches: true } }).stop).toMatch(/занят/);
    expect(plan({ ...workerChange, stack: { status: 'UPDATE_COMPLETE', desired: 1, templateMatches: false } }).stop).toMatch(/обнови стек/);
    // A site-only release goes out anyway, with a reminder.
    const site = plan({ stack: { status: 'UPDATE_COMPLETE', desired: 1, templateMatches: false } });
    expect(site).toMatchObject({ go: true, stop: null });
    expect(site.notes.join(' ')).toMatch(/обнови стек/);
  });

  it('keeps a worker the owner stopped stopped', () => {
    expect(plan({ stack: { status: 'UPDATE_COMPLETE', desired: 0, templateMatches: true }, sinceWorker: ['apps/worker/src/main.ts'] })).toMatchObject({ worker: true, desired: 0 });
  });
});

describe('change sets to the worker’s stack', () => {
  const change = (LogicalResourceId: string, Action = 'Modify', Replacement = 'False') => ({ Type: 'Resource', ResourceChange: { Action, LogicalResourceId, Replacement } });

  it('runs a step only when it changes exactly what the step should', () => {
    expect(changeSetProblems('stop', [change('WorkerService')])).toEqual([]);
    expect(changeSetProblems('start', [change('WorkerService')])).toEqual([]);
    expect(changeSetProblems('roll', [change('WorkerTask', 'Modify', 'True'), change('WorkerService')])).toEqual([]);
    expect(changeSetProblems('stop', [change('WorkerService'), change('WorkerTask', 'Modify', 'True')])).toEqual(['stop would change WorkerTask']);
    expect(changeSetProblems('roll', [change('WorkerService', 'Modify', 'True')])).toEqual(['roll would replace WorkerService']);
    expect(changeSetProblems('roll', [change('WorkerService', 'Modify', 'Conditional')])).toEqual(['roll would replace WorkerService']);
    expect(changeSetProblems('roll', [change('WorkerTask', 'Remove')])).toEqual(['roll would Remove WorkerTask']);
    expect(changeSetProblems('roll', [change('ReleaseRole', 'Add')])).toEqual(['roll would change ReleaseRole']);
    expect(changeSetProblems('roll', [{ Type: 'Something' }])).toEqual(['roll: a change that is not a resource (Something)']);
  });

  it('keeps every parameter as it is except the ones a step sets', () => {
    const current = [{ ParameterKey: 'WorkerImage' }, { ParameterKey: 'DesiredCount' }, { ParameterKey: 'SubnetIds' }];
    expect(changeSetParameters(current, { DesiredCount: '0' })).toEqual([
      { ParameterKey: 'WorkerImage', UsePreviousValue: true },
      { ParameterKey: 'DesiredCount', ParameterValue: '0' },
      { ParameterKey: 'SubnetIds', UsePreviousValue: true },
    ]);
    expect(() => changeSetParameters(current, { Nope: 'x' })).toThrow(/no parameter Nope/);
  });

  it('compares templates by content, not by the order of keys', () => {
    expect(sameTemplate({ a: 1, b: [{ c: 2, d: 3 }] }, { b: [{ d: 3, c: 2 }], a: 1 })).toBe(true);
    expect(sameTemplate({ a: 1, b: [1, 2] }, { a: 1, b: [2, 1] })).toBe(false);
    const t = JSON.parse(readFileSync(path.join(ROOT, 'deploy/aws/inrp2p-aws.json'), 'utf8')) as unknown;
    expect(sameTemplate(t, JSON.parse(JSON.stringify(t)))).toBe(true);
  });
});

describe('the staged site', () => {
  const sha = 'abcdef1234567890abcdef1234567890abcdef12';

  it('asks Vercel for a production build of the commit on GitHub that no domain serves, marked as the release', () => {
    expect(stagedDeploymentRequest({ project: 'prj_1', name: 'web', repository: 'Gatsby01k/INRP2PEXC', sha, run: '42' })).toEqual({
      name: 'web',
      project: 'prj_1',
      target: 'production',
      gitSource: { type: 'github', org: 'Gatsby01k', repo: 'INRP2PEXC', ref: 'main', sha },
      meta: { release: sha, run: '42' },
      autoAssignCustomDomains: false,
    });
    expect(() => stagedDeploymentRequest({ project: 'prj_1', name: 'web', repository: 'INRP2PEXC', sha, run: '42' })).toThrow(/not a GitHub repository/);
  });

  it('waits while it builds, takes it staged, and refuses it built for another target, unmarked, failed or already live', () => {
    const staged = { readyState: 'READY', readySubstate: 'STAGED', target: 'production', meta: { release: sha } };
    expect(stagedDeploymentState({}, sha)).toEqual({ done: false });
    for (const readyState of ['QUEUED', 'INITIALIZING', 'BUILDING']) expect(stagedDeploymentState({ readyState }, sha)).toEqual({ done: false });
    expect(stagedDeploymentState(staged, sha)).toEqual({ done: true, problem: null });
    expect(stagedDeploymentState({ ...staged, target: null }, sha)).toEqual({ done: true, problem: 'the new deployment was built for preview, not production' });
    expect(stagedDeploymentState({ ...staged, meta: { release: 'other' } }, sha)).toMatchObject({ problem: 'the new deployment does not carry this release' });
    expect(stagedDeploymentState({ ...staged, readySubstate: 'PROMOTED' }, sha)).toMatchObject({ problem: 'Vercel put the new deployment on the domains by itself' });
    expect(stagedDeploymentState({ readyState: 'ERROR', errorCode: 'BUILD_FAILED', errorMessage: 'Command "pnpm build" exited with 1' }, sha))
      .toEqual({ done: true, problem: 'the site did not build (ERROR, BUILD_FAILED: Command "pnpm build" exited with 1)' });
    expect(stagedDeploymentState({ readyState: 'CANCELED' }, sha)).toEqual({ done: true, problem: 'the site did not build (CANCELED)' });
    expect(stagedDeploymentState({ readyState: 'ERROR', errorMessage: 'x'.repeat(500) }, sha)).toMatchObject({ problem: `the site did not build (ERROR, ${'x'.repeat(200)})` });
  });
});
