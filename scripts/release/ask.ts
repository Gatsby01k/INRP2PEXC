/**
 * The owner's Approve, asked where he reads (ADR 0043 §5): the release is built and staged, and go-live waits in the
 * `release-approval` environment until he taps Approve in GitHub (the mobile app notifies him too).
 */
import { releaseParts } from './plan.ts';
import type { ReleasePlan } from './plan.ts';
import { env, main, runUrl, telegram } from './io.ts';

main(async () => {
  const p = JSON.parse(env('RELEASE_PLAN')) as ReleasePlan;
  await telegram([
    `🟠 Нужен твой Approve: ${env('RELEASE_NAME')}`,
    `Что выйдет: ${releaseParts(p)}`,
    `Почему спрашиваю: ${p.asks.join('; ')}`,
    ...p.notes,
    'Всё собрано: после нажатия выпуск займёт около 10 минут. Пока не решишь, следующие релизы ждут в очереди.',
    `${runUrl()} → Review deployments → Approve (или Reject — тогда выпустит следующий merge)`,
  ].join('\n'));
});
