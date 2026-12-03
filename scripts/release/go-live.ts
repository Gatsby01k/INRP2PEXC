/**
 * Go-live (ADR 0043 §5): production in the order DEPLOYMENT §2 sets, with no hand on a console.
 *
 *   checks → [stop the worker → migrate] → switch the site → [start the new worker → its heartbeat]
 *
 * Every process checks the schema strictly (packages/db/src/deployment.ts), so a migration is the point of no return:
 * before it, any failure leaves production as it was (the worker started again if it was stopped); after it, the site
 * and the worker are each brought to the new release whatever happens to the other, and what did not work is reported
 * as urgent. A release without a migration puts back whatever does not come up: the previous deployment of the site,
 * the previous image of the worker.
 *
 * The database is reached only in the `release-approval` environment, which holds the migrator's URL and opens only
 * on the owner's Approve; the site alone needs only Vercel.
 */
import type { Pool } from 'pg';
import { PRODUCTION_HOSTS, STACK, changeSetParameters, changeSetProblems, releaseParts, stackIsStable, workersToRun } from './plan.ts';
import type { ChangeSetChange, ReleasePlan, StackStep } from './plan.ts';
import { allReady, aws, awsTry, env, exec, main, optionalEnv, runUrl, servedDeployment, setOutput, sleep, summary, telegram, vercelApi } from './io.ts';

type Level = 'warn' | 'urgent';

interface Stack {
  StackStatus: string;
  Parameters?: { ParameterKey?: string; ParameterValue?: string }[];
}

/** A change set that ran and did not end in UPDATE_COMPLETE; `status` says whether AWS put the stack back. */
class StackFailure extends Error {
  readonly status: string;
  constructor(message: string, status: string) {
    super(message);
    this.status = status;
  }
}

/** A change set that never ran: AWS could not prepare it, or it would have done more than its step. */
class StackRefused extends Error {}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e)).replace(/postgres(?:ql)?:\/\/\S+/g, '<database>');

main(async () => {
  const p = JSON.parse(env('RELEASE_PLAN')) as ReleasePlan;
  const name = env('RELEASE_NAME');
  const sha7 = p.sha.slice(0, 7);
  const staged = optionalEnv('RELEASE_DEPLOYMENT');
  const inspector = optionalEnv('RELEASE_INSPECTOR');
  const image = optionalEnv('RELEASE_IMAGE');
  const problems: { level: Level; text: string }[] = [];
  const notes: string[] = [];

  let stage = 'checks';
  const at = (s: string) => {
    stage = s;
    setOutput('stage', s);
    console.log(`— ${s}`);
  };
  let db: Pool | null = null;
  let stackDesired = 0;
  let dbBefore: number | null = null;
  let workerStopped = false;
  let migrated = false;
  let changeSets = 0;

  // ——— AWS: one change set to the worker's stack, with the template it has, checked before it runs ———
  const describeStack = async (): Promise<Stack> => {
    const [s] = (await aws<{ Stacks: Stack[] }>('cloudformation', 'describe-stacks', '--stack-name', STACK)).Stacks;
    if (!s) throw new Error(`no stack ${STACK}`);
    return s;
  };
  const param = (s: Stack, k: string) => s.Parameters?.find((x) => x.ParameterKey === k)?.ParameterValue ?? '';
  const firstFailure = async (since: Date): Promise<string> => {
    const r = await awsTry('cloudformation', 'describe-stack-events', '--stack-name', STACK, '--max-items', '60');
    if (r.code !== 0) return '';
    const events = (JSON.parse(r.stdout) as { StackEvents: { Timestamp: string; LogicalResourceId?: string; ResourceStatus?: string; ResourceStatusReason?: string }[] }).StackEvents;
    // Newest first: the last failure in the list is the first that happened, the cause rather than the rollback.
    const failed = events.filter((e) => new Date(e.Timestamp) >= since && /FAILED$/.test(e.ResourceStatus ?? '') && e.ResourceStatusReason).at(-1);
    return failed ? ` (${failed.LogicalResourceId}: ${failed.ResourceStatusReason!.slice(0, 240)})` : '';
  };
  // Never with --disable-rollback: CloudFormation refuses to replace a resource under it, and the roll replaces the task
  // definition ("Replacement type updates not supported on stack with disable-rollback", the first release with a
  // migration, 2026-12-03). A rollback after the stop only puts back the stopped worker, never an old one running.
  const stackStep = async (step: StackStep, set: Record<string, string>): Promise<boolean> => {
    const before = await describeStack();
    if (!stackIsStable(before.StackStatus)) throw new StackRefused(`стек воркера занят (${before.StackStatus})`);
    const cs = `inrp2p-release-${env('GITHUB_RUN_ID')}-${process.env.GITHUB_RUN_ATTEMPT ?? '1'}-${++changeSets}-${step}`;
    await aws('cloudformation', 'create-change-set', '--stack-name', STACK, '--change-set-name', cs, '--use-previous-template',
      '--capabilities', 'CAPABILITY_NAMED_IAM', '--description', `release ${sha7}: ${step}`,
      '--parameters', JSON.stringify(changeSetParameters(before.Parameters ?? [], set)));
    let d: { Status?: string; StatusReason?: string; Changes?: ChangeSetChange[] } = {};
    for (let i = 0; i < 60; i++) {
      d = await aws('cloudformation', 'describe-change-set', '--stack-name', STACK, '--change-set-name', cs);
      if (d.Status === 'CREATE_COMPLETE' || d.Status === 'FAILED') break;
      await sleep(5_000);
    }
    if (d.Status === 'FAILED' && /didn't contain changes|No updates are to be performed/i.test(d.StatusReason ?? '')) {
      await awsTry('cloudformation', 'delete-change-set', '--stack-name', STACK, '--change-set-name', cs);
      console.log(`${step}: nothing to change`);
      return false;
    }
    if (d.Status !== 'CREATE_COMPLETE') throw new StackRefused(`AWS не подготовил изменение (${step}): ${d.StatusReason ?? d.Status ?? 'нет ответа'}`);
    const extra = changeSetProblems(step, d.Changes ?? []);
    if (extra.length) {
      await awsTry('cloudformation', 'delete-change-set', '--stack-name', STACK, '--change-set-name', cs);
      throw new StackRefused(`изменение в AWS делает лишнее, не запускаю: ${extra.join('; ')}`);
    }
    const started = new Date(Date.now() - 60_000);
    await aws('cloudformation', 'execute-change-set', '--stack-name', STACK, '--change-set-name', cs);
    let status = '';
    for (let i = 0; i < 180; i++) {
      await sleep(15_000);
      status = (await describeStack()).StackStatus;
      if (!status.endsWith('_IN_PROGRESS')) break;
    }
    if (status !== 'UPDATE_COMPLETE') throw new StackFailure(`AWS: ${step} закончился ${status || 'ничем за 45 минут'}${await firstFailure(started)}`, status);
    console.log(`${step}: done`);
    return true;
  };

  // ——— the database: the migrator's login, in the approval environment only ———
  const schemaVersion = async (): Promise<number> => {
    const r = await db!.query<{ version: number | null }>('select inrp2p_schema_version() as version');
    return r.rows[0]?.version ?? 0;
  };
  const runMigrations = async (): Promise<void> => {
    const r = await exec('node', ['scripts/migrate.ts']);
    const lines = `${r.stdout}\n${r.stderr}`.split('\n').map((l) => l.trim());
    for (const l of lines.filter((x) => /^applied \d+_[\w-]+$|^schema up to date$|^queue schema/.test(x))) console.log(l);
    const why = lines.find((l) => /failed:|Error:|error:/.test(l)) ?? `migrate exited ${r.code}`;
    if (r.code !== 0) throw new Error(message(why.replace(/^(Error|error): /, '')).slice(0, 300));
  };
  const workerBeats = async (timeoutMs: number): Promise<boolean> => {
    const until = Date.now() + timeoutMs;
    while (Date.now() < until) {
      const r = await db!.query<{ n: number }>(
        `select count(*)::int as n from worker_heartbeat
          where (release = $1::text or release like $1::text || '-%') and beat_at > now() - interval '3 minutes'`, [sha7]);
      if ((r.rows[0]?.n ?? 0) > 0) return true;
      await sleep(20_000);
    }
    return false;
  };

  // ——— the site: switching domains to a deployment that is built already ———
  const promote = async (id: string): Promise<void> => {
    const r = await vercelApi<{ error?: { message?: string } }>('POST', `/v10/projects/${env('RELEASE_VERCEL_PROJECT')}/promote/${id}`);
    if (r.status >= 300 && r.status !== 409) throw new Error(`Vercel answered ${r.status}${r.data?.error?.message ? `: ${r.data.error.message}` : ''}`);
    for (let i = 0; i < 36; i++) {
      const served = await servedDeployment(PRODUCTION_HOSTS[0]).catch(() => null);
      if (served?.id === id) return;
      await sleep(5_000);
    }
    throw new Error(`${PRODUCTION_HOSTS[0]} still serves another deployment 3 minutes after the switch`);
  };

  try {
    // ——— checks: nothing has changed yet ———
    if (p.web && !staged) throw new Error('нет собранного сайта');
    if (p.worker && !image) throw new Error('нет образа воркера');
    if (p.migrate || p.worker) {
      if (!optionalEnv('DATABASE_MIGRATOR_URL')) throw new Error('нет DATABASE_MIGRATOR_URL в окружении release-approval (DEPLOYMENT §37.3)');
      const { createPool } = await import('@inrp2p/db');
      db = createPool({ connectionString: env('DATABASE_MIGRATOR_URL'), applicationName: 'inrp2p-release', max: 1 });
      dbBefore = await schemaVersion();
    }
    if (p.webDeployment && (await servedDeployment(PRODUCTION_HOSTS[0])).id !== p.webDeployment) {
      throw new Error('сайт переключили после плана (руками?): выпусти ещё раз');
    }
    const stack = p.migrate || p.worker ? await describeStack() : null;
    if (stack && !stackIsStable(stack.StackStatus)) throw new Error(`стек воркера занят (${stack.StackStatus})`);
    stackDesired = stack ? Number.parseInt(param(stack, 'DesiredCount') || '0', 10) : 0;
    const run = workersToRun(stackDesired, p.workerSchema ?? null, dbBefore);
    const desired = p.worker ? run.desired : stackDesired;
    if (p.worker && run.leftStopped) notes.push('воркер стоял после незаконченного релиза — запускаю новый');
    // The image the worker had can run again only if it fits the database: not after a migration, nor when it is the
    // one a release left stopped because the schema moved past it.
    const previousFits = !run.leftStopped;
    const previousImage = stack ? param(stack, 'WorkerImage') : '';
    if (dbBefore !== null && dbBefore > p.toSchema) throw new Error(`база на ${dbBefore}, новее релиза (${p.toSchema})`);
    const migrate = dbBefore !== null && dbBefore < p.toSchema;
    if (migrate && p.fromSchema !== null && dbBefore !== p.fromSchema) throw new Error(`база на ${dbBefore}, а сайт на ${p.fromSchema}: так не бывает, проверить руками`);
    if (migrate && !p.worker) throw new Error('миграция без нового воркера: не выпускаю');

    // ——— the point of no return: the worker stops, the schema moves ———
    if (migrate) {
      if (stackDesired > 0) {
        at('stop-worker');
        workerStopped = await stackStep('stop', { DesiredCount: '0' });
      }
      at('migrate');
      await runMigrations();
      migrated = true;
      const now = await schemaVersion();
      if (now !== p.toSchema) throw new Error(`после миграции база на ${now}, ожидал ${p.toSchema}`);
    }

    // ——— the site ———
    if (p.web && staged) {
      at('switch-site');
      let switched = false;
      try {
        await promote(staged);
        switched = true;
      } catch (e) {
        problems.push({ level: migrated ? 'urgent' : 'warn', text: `сайт не переключился: ${message(e)}${inspector ? `. Одно действие: ${inspector} → Promote` : ''}` });
      }
      if (switched) {
        at('site-ready');
        const ready = await allReady(PRODUCTION_HOSTS, 12);
        if (!ready.ok && !migrated && p.webDeployment) {
          try {
            await promote(p.webDeployment);
            problems.push({ level: 'warn', text: `новый сайт не ответил «готов» (${ready.down.join(', ')}) — вернул прежний` });
          } catch (e) {
            problems.push({ level: 'urgent', text: `новый сайт не отвечает (${ready.down.join(', ')}), и прежний не вернулся: ${message(e)}` });
          }
        } else if (!ready.ok) {
          problems.push({ level: migrated ? 'urgent' : 'warn', text: `сайт не отвечает «готов»: ${ready.down.join(', ')}` });
        }
      }
    }

    // ——— the worker ———
    if (p.worker && image) {
      at('roll-worker');
      try {
        await stackStep('roll', { WorkerImage: image, DesiredCount: String(desired) });
        workerStopped = false;
        if (desired === 0) notes.push('воркер остановлен тобой (в стеке 0) — новый образ на месте, сам не запускаю');
        if (desired > 0) {
          at('worker-beat');
          if (!(await workerBeats(6 * 60_000))) {
            if (!migrated && previousFits && previousImage) {
              try {
                await stackStep('roll', { WorkerImage: previousImage, DesiredCount: String(desired) });
                problems.push({ level: 'warn', text: 'новый воркер не отметился за 6 минут — вернул прежний' });
              } catch (e) {
                problems.push({ level: 'urgent', text: `новый воркер не отметился за 6 минут, и вернуть прежний не вышло: ${message(e)}` });
              }
            } else {
              problems.push({ level: 'urgent', text: 'новый воркер не отметился за 6 минут, а база уже новая: деньги не двигаются' });
            }
          }
        }
      } catch (e) {
        // Without a migration the old worker still fits the schema: a change set that never ran, or one AWS rolled
        // back, leaves it running. Anything else — or any failure after a migration — leaves no worker that can run.
        const oldOneRuns = e instanceof StackRefused || (e instanceof StackFailure && e.status === 'UPDATE_ROLLBACK_COMPLETE');
        problems.push(oldOneRuns && !migrated && previousFits
          ? { level: 'warn', text: `воркер не обновился, работает прежний: ${message(e)}` }
          : { level: 'urgent', text: `воркер не поднялся: ${message(e)}. Деньги не двигаются: напиши Claude. Когда причина устранена, Actions → release → Run workflow запустит воркер` });
      }
    }
    at('done');
  } catch (e) {
    // Before the point of no return, or the migration itself failed.
    const why = message(e);
    let text: string;
    if (stage === 'migrate') {
      const now = db ? await schemaVersion().catch(() => null) : null;
      if (now !== null && now === dbBefore) {
        let back = '';
        if (workerStopped) {
          back = await stackStep('start', { DesiredCount: String(stackDesired) })
            .then(() => ', воркер запущен обратно')
            .catch((err: unknown) => `, а воркер НЕ запустился обратно (${message(err)}) — напиши Claude`);
        }
        text = `❌ Миграция не прошла: ${name}\n${why}\nБаза не изменилась${back}.${back.includes('НЕ') ? '' : ' Прод не тронут.'}`;
      } else {
        text = `🚨 СРОЧНО: ${name}\nМиграция прошла не до конца (база на ${now ?? '?'}): ${why}\nСтарый сайт и воркер с этой схемой не работают. Напиши Claude: «релиз упал на миграции».`;
      }
    } else if (stage === 'stop-worker') {
      text = `❌ Не выпустил: ${name}\nНе смог остановить воркер: ${why}\nAWS вернул как было. Прод не тронут.`;
    } else {
      text = `❌ Не выпустил: ${name}\nПричина: ${why}\nПрод не тронут.`;
    }
    setOutput('reported', 'true');
    await telegram(`${text}\n${runUrl()}`);
    await db?.end().catch(() => undefined);
    throw e;
  }
  await db?.end().catch(() => undefined);

  const urgent = problems.some((x) => x.level === 'urgent');
  const parts = releaseParts({ web: p.web, worker: p.worker, migrate: migrated, fromSchema: dbBefore, toSchema: p.toSchema });
  const head = problems.length === 0 ? `✅ Выпущено: ${name}` : urgent ? `🚨 СРОЧНО: ${name}` : `⚠️ Выпущено с проблемой: ${name}`;
  const ciNote = optionalEnv('RELEASE_CI_NOTE');
  const text = [head, problems.length ? parts : `${parts} ✓`, ...problems.map((x) => `• ${x.text}`), ...notes, ...(ciNote ? [ciNote] : []), ...p.notes, runUrl()].join('\n');
  setOutput('reported', 'true');
  await telegram(text);
  summary(problems.length ? `**${head}**\n\n${problems.map((x) => `- ${x.text}`).join('\n')}` : `**${head}** — ${parts}`);
  if (problems.length) process.exitCode = 1;
});
