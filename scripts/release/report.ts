/**
 * The release's last word (ADR 0043 §6): when a job failed or was cancelled without telling the owner itself, one
 * message here — saying, from the step go-live had reached, whether production could have changed.
 */
import { env, main, optionalEnv, runUrl, telegram } from './io.ts';

interface Need {
  result: string;
  outputs?: Record<string, string>;
}

/** What each job does, as the owner would say it went wrong. */
const FAILED: Readonly<Record<string, string>> = {
  gate: 'проверка CI не сработала',
  plan: 'план релиза не составился',
  'stage-web': 'сайт не собрался',
  image: 'образ воркера не собрался',
  ask: 'не смог спросить Approve',
};

/** go-live's steps after which production may differ from before the release. */
const TOUCHING = new Set(['stop-worker', 'migrate', 'switch-site', 'site-ready', 'roll-worker', 'worker-beat']);

main(async () => {
  const needs = JSON.parse(env('RELEASE_NEEDS')) as Record<string, Need>;
  if (Object.values(needs).some((n) => n.outputs?.reported === 'true')) return; // a job has told the owner already
  const failed = Object.entries(needs).filter(([, n]) => n.result === 'failure' || n.result === 'cancelled');
  if (!failed.length) return;
  const name = optionalEnv('RELEASE_NAME') ?? 'релиз';
  const goLive = needs['go-live'];
  let text: string;
  if (goLive && (goLive.result === 'failure' || goLive.result === 'cancelled')) {
    const stage = goLive.outputs?.stage;
    text = stage && TOUCHING.has(stage)
      ? `🚨 СРОЧНО: ${name}\nВыпуск оборвался на шаге ${stage}: прод мог измениться. Напиши Claude: «релиз оборвался».`
      : `⏹ Не выпущен: ${name}\nApprove не нажат, отклонён, или выпуск не начался. Прод не тронут.`;
  } else {
    const [job, n] = failed[0]!;
    text = `❌ Не выпустил: ${name}\n${FAILED[job] ?? job}${n.result === 'cancelled' ? ' (отменено)' : ''}. Прод не тронут.`;
  }
  await telegram(`${text}\n${runUrl()}`);
});
