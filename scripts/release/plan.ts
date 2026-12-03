/**
 * The release pipeline's decisions (ADR 0043, DEPLOYMENT §37), kept pure so they are tested without GitHub, Vercel or
 * AWS: which side of production a commit changes, when the owner taps Approve, what stops a release, and whether a
 * CloudFormation change set does only what its step should. Every call to the outside world is in the job scripts
 * beside this file; the words the owner reads are Russian, the way he reads everything else from the pipeline.
 */

/** The CI jobs a release waits for. The others (e2e, visual, lighthouse) are named in the message, never blocking. */
export const REQUIRED_CI_JOBS = ['verify', 'upgrade', 'images'] as const;

/** A merged pull request with this label is not released until the owner starts the release himself. */
export const HOLD_LABEL = 'hold-release';

/** The production hosts: every one must answer ready before and after a release. */
export const PRODUCTION_HOSTS = ['inrp2p.com', 'app.inrp2p.com', 'desk.inrp2p.com'] as const;

/** The worker's CloudFormation stack and its image repository (deploy/aws/inrp2p-aws.json). */
export const STACK = 'inrp2p-worker';
export const REPOSITORY = 'inrp2p-worker';

/** Stack states a change set may start from. Anything else is an update in flight or a failure to look at first. */
const STABLE_STACK = /^(CREATE_COMPLETE|UPDATE_COMPLETE|UPDATE_ROLLBACK_COMPLETE|IMPORT_COMPLETE|IMPORT_ROLLBACK_COMPLETE)$/;
export const stackIsStable = (status: string) => STABLE_STACK.test(status);

/** Paths the web app's build never reads: documentation, tooling, the other apps and test-only trees. */
const NOT_WEB: readonly RegExp[] = [
  /^docs\//, /^\.github\//, /^\.claude\//, /^ads\//, /^deploy\//, /^scripts\//, /^test\//,
  /^apps\/(?!web\/)[^/]+\//,
  /^apps\/web\/(e2e|test|visual|lighthouse|scripts)\//,
  /^packages\/[^/]+\/(test|visual)\//,
  /^[^/]+\.md$/,
  /\.(test|spec)\.tsx?$/,
  /\.stories\.tsx?$/,
];

/** Whether a changed file can change what the site serves. When unsure it says yes: a rebuild costs minutes, not money. */
export function webAffects(file: string): boolean {
  return !NOT_WEB.some((re) => re.test(file));
}

/** What the worker loads at run time, traced from its entry point (worker-files.ts). */
export interface WorkerFiles {
  files: ReadonlySet<string>;
  /** Directories read whole: a package whose entry could not be resolved, or files read beside the code. */
  dirs: readonly string[];
}

/** Files every image build reads (toolchain, lockfile, Dockerfile) and the worker app itself, tests aside. */
const WORKER_ALWAYS: readonly RegExp[] = [
  /^package\.json$/, /^pnpm-lock\.yaml$/, /^pnpm-workspace\.yaml$/, /^\.nvmrc$/, /^\.npmrc$/, /^patches\//,
  /^deploy\/Dockerfile$/, /^\.dockerignore$/, /^apps\/worker\/(?!test\/)/,
];

/** Whether a changed file changes the worker that would run: the image's build inputs, or a file the worker loads. */
export function workerAffects(file: string, worker: WorkerFiles): boolean {
  return WORKER_ALWAYS.some((re) => re.test(file)) || worker.files.has(file) || worker.dirs.some((d) => file.startsWith(d));
}

/** The schema a commit was built for, read from packages/db/src/deployment.ts at that commit. */
export function schemaVersionOf(source: string): number | null {
  const m = /export const SCHEMA_VERSION = (\d+);/.exec(source);
  return m ? Number.parseInt(m[1]!, 10) : null;
}

/**
 * The commit an image was built from, by its tags: the pipeline tags images with the short commit
 * (`632b3bc`); images built by hand carry a suffix (`99259a8-cloudshell`).
 */
export function commitPrefixOfTags(tags: readonly string[]): string | null {
  for (const tag of tags) {
    const m = /^([0-9a-f]{7,40})(?:$|[-_.])/.exec(tag);
    if (m) return m[1]!;
  }
  return null;
}

export interface CiJob {
  name: string;
  conclusion: string | null;
}

/** The CI run's verdict for a release: the required jobs all green; the other jobs' failures named, not blocking. */
export function ciVerdict(jobs: readonly CiJob[]): { ok: boolean; failed: string[]; note: string } {
  const failed: string[] = [];
  for (const name of REQUIRED_CI_JOBS) {
    const job = jobs.find((j) => j.name === name);
    if (job?.conclusion !== 'success') failed.push(job ? `${name} (${job.conclusion ?? 'не закончен'})` : `${name} (нет в прогоне)`);
  }
  const red = jobs
    .filter((j) => !(REQUIRED_CI_JOBS as readonly string[]).includes(j.name) && j.conclusion !== null && !['success', 'skipped', 'neutral'].includes(j.conclusion))
    .map((j) => j.name);
  return { ok: failed.length === 0, failed, note: red.length ? `CI: ${red.join(', ')} ${red.length > 1 ? 'красные' : 'красный'} (не блокирует)` : '' };
}

export interface PullRequest {
  number: number;
  title: string;
  merged_at: string | null;
  merge_commit_sha: string | null;
  labels: readonly { name: string }[];
}

/** The pull request a commit on main came from: the one merged as that commit, else any merged one containing it. */
export function mergedPullRequest(pulls: readonly PullRequest[], sha: string): PullRequest | null {
  return pulls.find((p) => p.merged_at && p.merge_commit_sha === sha) ?? pulls.find((p) => p.merged_at) ?? null;
}

export interface PlanInput {
  /** Files changed between the commit the site runs and the release; null when that commit is unknown. */
  sinceWeb: readonly string[] | null;
  /** Files changed between the commit the worker runs and the release; null when it is unknown. */
  sinceWorker: readonly string[] | null;
  worker: WorkerFiles;
  /** SCHEMA_VERSION of the release, of the site's commit and of the worker's commit (null: unknown). */
  schema: { release: number; web: number | null; worker: number | null };
  /** Every production host answered ready before the release. */
  prodReady: boolean;
  /** The live site was promoted by this pipeline before, so switching it is proven. */
  webByPipeline: boolean;
  /** The worker's stack, or null when AWS could not be read. */
  /** templateDiff: where the deployed template differs from the release's (paths only, no values). */
  stack: { status: string; desired: number; templateMatches: boolean; templateDiff?: readonly string[] } | null;
}

export interface Plan {
  /** Something to release. False with no `stop` means nothing in the commit reaches production. */
  go: boolean;
  web: boolean;
  worker: boolean;
  /** The release needs a newer schema than the site runs on (or the site's schema is unknown: go-live asks the database). */
  migrate: boolean;
  approval: boolean;
  /** Why the release stops, for the owner. Production is untouched when it does. */
  stop: string | null;
  /** Why the owner is asked to approve. */
  asks: string[];
  /** Things the owner should know, release or not. */
  notes: string[];
  fromSchema: number | null;
  toSchema: number;
  /** Workers the stack runs now; a worker the owner stopped (0) stays stopped (`workersToRun`). */
  desired: number | null;
  /** SCHEMA_VERSION the worker's image was built for (null: unknown). */
  workerSchema: number | null;
}

/**
 * How many workers a release runs: as many as the stack runs, so a worker the owner stopped stays stopped — unless the
 * stopped worker is older than the database. Only a release moves the schema past the worker, and a release that
 * finishes leaves the worker on its image, so that worker was left stopped by a release that did not finish (its new
 * worker never came up): the next release starts one. Unknown versions keep the stack's count.
 */
export function workersToRun(stackDesired: number, workerSchema: number | null, dbSchema: number | null): { desired: number; leftStopped: boolean } {
  const leftStopped = stackDesired === 0 && workerSchema !== null && dbSchema !== null && workerSchema < dbSchema;
  return { desired: leftStopped ? 1 : stackDesired, leftStopped };
}

/**
 * What to release and how. The order of production (DEPLOYMENT §2) makes the rules: a newer schema means stopping the
 * worker, migrating, switching the site and starting the new worker, so a migration takes both sides and the owner's
 * Approve; the worker moves money, so changing it does too; a site-only release with a known base and a ready
 * production goes out on its own.
 */
export function decidePlan(i: PlanInput): Plan {
  const plan: Plan = {
    go: false, web: false, worker: false, migrate: false, approval: false, stop: null, asks: [], notes: [],
    fromSchema: i.schema.web, toSchema: i.schema.release, desired: i.stack?.desired ?? null, workerSchema: i.schema.worker,
  };
  const stop = (why: string): Plan => ({ ...plan, stop: why });

  if (i.schema.web !== null && i.schema.release < i.schema.web) {
    return stop(`релиз старше прода: схема ${i.schema.release}, а прод уже на ${i.schema.web}`);
  }
  const webUnknown = i.sinceWeb === null || i.schema.web === null;
  const migrate = webUnknown || i.schema.release > (i.schema.web ?? 0);
  const web = migrate || i.sinceWeb!.some(webAffects);
  let worker = migrate
    || i.sinceWorker === null
    || i.schema.worker !== i.schema.release
    || i.sinceWorker.some((f) => workerAffects(f, i.worker));

  if (!i.stack) {
    if (migrate) return stop(webUnknown ? 'не видно ни версии сайта, ни AWS: релиз не выпускаю вслепую' : 'AWS не читается, а релиз меняет схему базы: воркер не остановить');
    if (worker) plan.notes.push('воркер не проверен: AWS не читается');
    worker = false;
  }
  if (worker && i.stack) {
    if (!stackIsStable(i.stack.status)) return stop(`стек воркера в AWS занят (${i.stack.status})`);
    if (!i.stack.templateMatches) return stop(`шаблон AWS в релизе не совпадает со стеком${where(i.stack.templateDiff)}: сначала обнови стек (DEPLOYMENT §37.4)`);
  } else if (i.stack && !i.stack.templateMatches) {
    plan.notes.push(`шаблон AWS в репозитории новее стека${where(i.stack.templateDiff)}: обнови стек, когда будет минута (DEPLOYMENT §37.4)`);
  }

  if (!web && !worker) return plan;

  if (migrate) plan.asks.push(webUnknown ? 'версия сайта неизвестна: схему проверю по базе' : `миграция базы ${i.schema.web}→${i.schema.release}`);
  if (worker) plan.asks.push('новый воркер (он двигает деньги)');
  // The site runs on the database's schema, so it stands in for the database here; go-live asks the database itself.
  if (worker && i.stack && workersToRun(i.stack.desired, i.schema.worker, i.schema.web).leftStopped) {
    plan.asks.push('воркер стоит после незаконченного релиза: запущу новый');
  }
  if (!i.prodReady) plan.asks.push('прод сейчас не отвечает «готов»');
  if (migrate && !i.webByPipeline) plan.notes.push('сайт ещё ни разу не переключал конвейер: если переключение не пройдёт, нажми Promote в Vercel по ссылке из сообщения');

  return { ...plan, go: true, web, worker, migrate, approval: plan.asks.length > 0 };
}

/** What go-live needs from the plan job, passed between jobs as one JSON output. */
export interface ReleasePlan extends Plan {
  sha: string;
  /** The deployment the site serves now: the one a failed site-only release goes back to. */
  webDeployment: string | null;
  webByPipeline: boolean;
  /** The worker's image now (by digest): the one a failed worker release without a migration goes back to. */
  workerImage: string | null;
}

/** The release in a few words: `миграция 63→64 · сайт · воркер`. */
export function releaseParts(p: Pick<Plan, 'web' | 'worker' | 'migrate' | 'fromSchema' | 'toSchema'>): string {
  const parts: string[] = [];
  if (p.migrate) parts.push(p.fromSchema === null ? `схема ${p.toSchema}` : `миграция ${p.fromSchema}→${p.toSchema}`);
  if (p.web) parts.push('сайт');
  if (p.worker) parts.push('воркер');
  return parts.join(' · ');
}

/** The steps the pipeline takes in AWS, each a change set to the worker's stack with the template it already has. */
export type StackStep = 'stop' | 'start' | 'roll';

/** What each step may change. `true`: may be replaced (a task definition is, by a new revision). */
const STEP_CHANGES: Readonly<Record<StackStep, Readonly<Record<string, boolean>>>> = {
  stop: { WorkerService: false },
  start: { WorkerService: false },
  roll: { WorkerTask: true, WorkerService: false },
};

export interface ChangeSetChange {
  Type?: string;
  ResourceChange?: { Action?: string; LogicalResourceId?: string; Replacement?: string };
}

/** Everything a change set would do beyond its step: it is deleted instead of run when this is not empty. */
export function changeSetProblems(step: StackStep, changes: readonly ChangeSetChange[]): string[] {
  const allowed = STEP_CHANGES[step];
  const problems: string[] = [];
  for (const c of changes) {
    const r = c.ResourceChange;
    if (c.Type !== 'Resource' || !r) {
      problems.push(`${step}: a change that is not a resource (${c.Type ?? '?'})`);
      continue;
    }
    const id = r.LogicalResourceId ?? '?';
    if (!(id in allowed)) problems.push(`${step} would change ${id}`);
    else if (r.Action !== 'Modify') problems.push(`${step} would ${r.Action ?? '?'} ${id}`);
    else if (r.Replacement !== 'False' && !allowed[id]) problems.push(`${step} would replace ${id}`);
  }
  return problems;
}

export interface StackParameter {
  ParameterKey: string;
  ParameterValue?: string;
  UsePreviousValue?: boolean;
}

/** Every parameter the stack has, kept as it is, except the ones a step sets. */
export function changeSetParameters(current: readonly { ParameterKey?: string }[], set: Readonly<Record<string, string>>): StackParameter[] {
  const keys = current.map((p) => p.ParameterKey).filter((k): k is string => Boolean(k));
  for (const k of Object.keys(set)) if (!keys.includes(k)) throw new Error(`the stack has no parameter ${k}`);
  return keys.map((k) => (k in set ? { ParameterKey: k, ParameterValue: set[k]! } : { ParameterKey: k, UsePreviousValue: true }));
}

const where = (diff: readonly string[] | undefined) => (diff?.length ? ` (расходится: ${diff.join(', ')})` : '');

/**
 * Where two templates differ, as paths to the first differing values (at most `limit`), for a person to read: names
 * of sections, resources and properties only, never a value.
 */
export function templateDifferences(a: unknown, b: unknown, limit = 4): string[] {
  const out: string[] = [];
  const isObject = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  const walk = (x: unknown, y: unknown, at: string): void => {
    if (out.length >= limit || canonical(x) === canonical(y)) return;
    if (isObject(x) && isObject(y)) {
      for (const k of [...new Set([...Object.keys(x), ...Object.keys(y)])].sort()) walk(x[k], y[k], at ? `${at}.${k}` : k);
      return;
    }
    if (Array.isArray(x) && Array.isArray(y) && x.length === y.length) {
      x.forEach((v, n) => walk(v, y[n], `${at}[${n}]`));
      return;
    }
    out.push(at || 'весь шаблон');
  };
  walk(a, b, '');
  return out;
}

/** Two templates are the same when their JSON is, whatever the order of keys. */
export function sameTemplate(a: unknown, b: unknown): boolean {
  return canonical(a) === canonical(b);
}

function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(',')}}`;
  }
  return JSON.stringify(v);
}

/** The worker's image digest from the stack's WorkerImage (`…/inrp2p-worker@sha256:…`), or null for a tag or placeholder. */
export function imageDigest(workerImage: string): string | null {
  return /@(sha256:[0-9a-f]{64})$/.exec(workerImage)?.[1] ?? null;
}

/** How long the site may build before the release gives it up; the job itself stops at 30 minutes. */
export const SITE_BUILD_MINUTES = 25;

/**
 * What `vercel deploy` never uploads, whatever `.vercelignore` says (@vercel/client's getVercelIgnore): the release
 * uploads exactly what the CLI would, so the site builds from the same files either way (ADR 0043 §2.4).
 */
export const VERCEL_UPLOAD_IGNORES = [
  '.hg', '.git', '.gitmodules', '.svn', 'CVS', '.cache', '.next', '.now', '.vercel', '.npmignore', '.dockerignore',
  '.gitignore', '.*.swp', '.DS_Store', '.wafpicke-*', '.lock-wscript', '.env.local', '.env.*.local', '.venv',
  '.yarn/cache', '.pnp*', 'npm-debug.log', 'config.gypi', 'node_modules', '__pycache__', 'venv',
] as const;

/** The upload's ignore rules, in gitignore syntax: Vercel's own, then the repository's `.vercelignore` (its `./` dropped, as Vercel does). */
export function uploadIgnoreRules(vercelignore: string): string {
  return `${VERCEL_UPLOAD_IGNORES.join('\n')}\n${vercelignore.replace(/(\n|^)\.\//g, '$1')}\n`;
}

/** The size of one part of the source archive, as the CLI cuts it (`streamToBufferChunks`, 100 MB). */
export const ARCHIVE_PART_BYTES = 100 * 1024 * 1024;

/** The gzipped tar of the source cut into the parts Vercel takes, named as `vercel deploy --archive=tgz` names them. */
export function archiveParts(archive: Uint8Array, partBytes = ARCHIVE_PART_BYTES): { file: string; data: Uint8Array }[] {
  const parts: { file: string; data: Uint8Array }[] = [];
  for (let start = 0; start < archive.length; start += partBytes) {
    parts.push({ file: `.vercel/source.tgz.part${parts.length + 1}`, data: archive.subarray(start, start + partBytes) });
  }
  return parts;
}

/** An uploaded file as a deployment names it: path, SHA-1, size, and mode (0o666 for an archive part, as the CLI sends it). */
export interface UploadedFile {
  file: string;
  sha: string;
  size: number;
  mode: number;
}

export interface StagedDeploymentInput {
  /** The project as Vercel shows it; where the site sits in the repository goes with the build, as the CLI sends it. */
  project: { id: string; name: string; rootDirectory?: string | null | undefined; sourceFilesOutsideRootDirectory?: boolean | undefined };
  /** The source archive's parts, already uploaded. */
  files: readonly UploadedFile[];
  /** `owner/repo` on GitHub, and the commit's first line: what the deployment shows as its commit. */
  repository: string;
  subject: string;
  sha: string;
  run: string;
}

/**
 * The site's staged deployment as the release asks Vercel's REST API for it (ADR 0043 §2.4), shaped as `vercel deploy
 * --prod --skip-domain --archive=tgz` asks for it: the repository's files as one uploaded archive, built for
 * production, put on no domain until go-live promotes it, and marked as this release's. Uploaded files, not a build
 * from GitHub: `git.deploymentEnabled.main: false` in apps/web/vercel.json, which keeps Vercel's own deployments of
 * main away, governs deployments from Git, never uploads.
 */
export function stagedDeploymentRequest(i: StagedDeploymentInput) {
  if (!/^[^/\s]+\/[^/\s]+$/.test(i.repository)) throw new Error(`not a GitHub repository: ${i.repository}`);
  if (i.files.length === 0) throw new Error('nothing to deploy: the source archive is empty');
  return {
    name: i.project.name,
    project: i.project.id,
    target: 'production',
    source: 'cli',
    files: i.files.map(({ file, sha, size, mode }) => ({ file, sha, size, mode })),
    projectSettings: {
      rootDirectory: i.project.rootDirectory ?? null,
      sourceFilesOutsideRootDirectory: i.project.sourceFilesOutsideRootDirectory ?? true,
    },
    gitMetadata: {
      remoteUrl: `https://github.com/${i.repository}`,
      commitRef: 'main',
      commitSha: i.sha,
      commitMessage: i.subject.slice(0, 200),
      dirty: false,
    },
    meta: { release: i.sha, run: i.run },
    autoAssignCustomDomains: false,
  };
}

export interface DeploymentState {
  readyState?: string;
  readySubstate?: string;
  target?: string | null;
  meta?: Record<string, string>;
  errorCode?: string | null;
  errorMessage?: string | null;
}

/** What the staged deployment's state means to the release: still building, staged, or why it cannot be used. */
export function stagedDeploymentState(d: DeploymentState, sha: string): { done: false } | { done: true; problem: string | null } {
  switch (d.readyState) {
    case 'READY':
      if (d.target !== 'production') return { done: true, problem: `the new deployment was built for ${d.target ?? 'preview'}, not production` };
      if (d.meta?.release !== sha) return { done: true, problem: 'the new deployment does not carry this release' };
      if (d.readySubstate === 'PROMOTED') return { done: true, problem: 'Vercel put the new deployment on the domains by itself' };
      return { done: true, problem: null };
    case 'ERROR':
    case 'CANCELED':
    case 'BLOCKED': {
      const why = [d.errorCode, d.errorMessage].filter(Boolean).join(': ').slice(0, 200);
      return { done: true, problem: `the site did not build (${d.readyState}${why ? `, ${why}` : ''})` };
    }
    default:
      return { done: false };
  }
}
