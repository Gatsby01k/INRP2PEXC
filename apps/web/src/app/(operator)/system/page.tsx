import { notFound } from 'next/navigation';
import { operationsStatus } from '@inrp2p/desk';
import { can, operatorPage } from '../../../server/operator.ts';
import { dateTime } from '../_desk/format.ts';
import { Chip, KpiBand, Notice, Page, PageBody, PageHeader, Section } from '../_desk/ui.tsx';
import { HealthTable } from './HealthTable.tsx';
import { NewBusinessControl } from './NewBusinessControl.tsx';
import { RestoreFenceControl } from './RestoreFenceControl.tsx';
import { duration, reading } from './reading.ts';
import d from '../_desk/desk.module.css';
import h from './system.module.css';

export const dynamic = 'force-dynamic';

/**
 * System health (launch checklist: monitoring + alerts), for the operator rather than the pager: the signals
 * `/api/health/status` serves, each against its own thresholds, grouped by what fails — money, the infrastructure that
 * moves it, and liquidity, which is reported apart and never makes the deployment unready (D-16) — with the runbook to
 * follow and the desk page to act on; whether new business is open, with the control to pause it; and each worker's
 * heartbeat; and whether outgoing payments are held after a database change (first when they are, with the
 * reconciliation and the two-person release; near the bottom when they flow). Gated like the API: capacity and
 * blocked-trade counts are `economics:view` figures.
 */
export default async function SystemPage() {
  const ctx = await operatorPage();
  if (!can(ctx, 'economics:view')) notFound();
  const health = await operationsStatus(ctx.db);
  const alarms = health.checks.filter((c) => c.state === 'alarm');
  const warnings = health.checks.filter((c) => c.state === 'warn');
  const tone = health.state === 'ok' ? 'success' : health.state === 'warn' ? 'warning' : 'danger';
  const find = (id: string) => health.checks.find((c) => c.id === id);
  const scanner = find('scanner_lag_seconds');
  const blocking = find('blocking_exceptions');
  const sell = find('traders_ready_sell_usdt');
  const buy = find('traders_ready_buy_usdt');

  const GROUPS = [
    { key: 'money' as const, name: 'Money' },
    { key: 'infrastructure' as const, name: 'Infrastructure' },
    { key: 'liquidity' as const, name: 'Traders online' },
  ];
  const wrong = alarms.length > 0 ? alarms : warnings;

  return (
    <Page>
      <PageHeader section="system" />
      <PageBody>
        {/* The verdict first: one sentence for a healthy exchange, the names of what is wrong for a sick one — and every
            signal as a lamp, so "29 things are watched" is something you can see. */}
        <section className={h.verdict} data-state={health.state} aria-label="Health right now">
          <div className={h.verdictMain}>
            <span className={h.verdictEyebrow}>Right now</span>
            <h2 className={h.verdictTitle}>
              {health.state === 'ok' ? 'All systems go' : health.state === 'warn' ? `${warnings.length} thing${warnings.length === 1 ? '' : 's'} to check` : `${alarms.length} alarm${alarms.length === 1 ? '' : 's'}`}
            </h2>
            {wrong.length > 0 ? (
              <ul className={h.verdictList}>
                {wrong.map((c) => (
                  <li key={c.id}>{c.title}</li>
                ))}
              </ul>
            ) : (
              <p className={h.verdictLine}>Every signal is inside its limits. Nothing here needs you.</p>
            )}
            <span className={h.verdictChecked}>
              <Chip tone={tone} glyph={health.state === 'ok' ? 'done' : health.state === 'warn' ? 'partial' : 'closed'}>
                {health.state === 'ok' ? 'All signals fine' : health.state === 'warn' ? `${warnings.length} to look at` : `${alarms.length} in alarm`}
              </Chip>
              checked {dateTime(health.checkedAt)}
            </span>
          </div>
          <div className={h.map}>
            {GROUPS.map((g) => {
              const of = health.checks.filter((c) => c.group === g.key);
              const bad = of.filter((c) => c.state !== 'ok').length;
              return (
                <div key={g.key} className={h.mapGroup}>
                  <span className={h.mapName}>{g.name}</span>
                  <span className={h.lamps}>
                    {of.map((c) => (
                      <i key={c.id} className={h.lamp} data-state={c.state} title={`${c.title}: ${reading(c, c.value)}`} />
                    ))}
                  </span>
                  <span className={h.mapCount} {...(bad > 0 ? { 'data-bad': '' } : {})}>
                    {bad > 0 ? `${bad} of ${of.length} wrong` : `${of.length} fine`}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        <KpiBand
          label="Health summary"
          items={[
            ...(scanner ? [{ key: 's', icon: 'chain' as const, label: 'Chain last read', value: `${reading(scanner, scanner.value)} ago`, sub: 'the scanner that sees every USDT transfer', href: '/usdt', ...(scanner.state !== 'ok' ? { tone: scanner.state === 'alarm' ? ('danger' as const) : ('warning' as const) } : {}) }] : []),
            ...(blocking ? [{ key: 'b', icon: 'problems' as const, label: 'Deals stuck', value: String(blocking.value), sub: 'on hold until a person rules', href: '/exceptions', ...(blocking.state !== 'ok' ? { tone: blocking.state === 'alarm' ? ('danger' as const) : ('warning' as const) } : {}) }] : []),
            ...(sell && buy
              ? [{ key: 'l', icon: 'traders' as const, label: 'Traders ready', value: `${sell.value} · ${buy.value}`, sub: 'for sellers · for buyers', href: '/trader-desk', ...(health.liquidity !== 'ok' ? { tone: 'warning' as const } : {}) }]
              : []),
            { key: 'w', icon: 'pulse' as const, label: 'Workers reporting', value: String(health.workers.filter((w) => w.ageSeconds <= 180).length), sub: health.workers.length === 0 ? 'none has ever reported' : `of ${health.workers.length} seen`, ...(health.workers.some((w) => w.ageSeconds <= 180) ? {} : { tone: 'danger' as const }) },
          ]}
        />

        <div className={d.switchGrid}>
          <NewBusinessControl state={health.newBusiness} canChange={can(ctx, 'settings:new_business')} />
          <RestoreFenceControl state={health.restoreFence} canRaise={can(ctx, 'operations:restore_fence')} canApprove={can(ctx, 'operations:approve_restore_fence_lift')} viewerId={ctx.actor.userId} />
        </div>

        <Section icon="pulse" title="Signals" count={health.checks.length} hint="Everything the exchange watches about itself. What is wrong comes first; open a signal to go where it is fixed." flush>
          <HealthTable checks={health.checks} />
        </Section>

        <Section icon="bhai" title="Workers" count={health.workers.length} hint="The background programs that read the chain, send messages and seal the audit trail. Each reports in every minute.">
          {health.workers.length === 0 ? (
            <Notice tone="danger" icon="exceptions">No worker has ever reported in: nothing scans the chain, sends notifications, issues receipts or seals the audit trail.</Notice>
          ) : (
            <ul className={h.workers} data-testid="workers">
              {health.workers.map((w) => (
                <li key={w.workerId} data-state={w.ageSeconds > 600 ? 'alarm' : w.ageSeconds > 180 ? 'warn' : 'ok'}>
                  <i className={h.lamp} data-state={w.ageSeconds > 600 ? 'alarm' : w.ageSeconds > 180 ? 'warn' : 'ok'} aria-hidden="true" />
                  <span className={h.workerName}>{w.workerId}</span>
                  <Chip tone={w.ageSeconds > 600 ? 'danger' : w.ageSeconds > 180 ? 'warning' : 'success'}>{duration(w.ageSeconds)} ago</Chip>
                  <span className={h.workerMeta}>
                    {w.release ? `release ${w.release} · ` : ''}started {dateTime(w.startedAt)} · {Object.entries(w.config).map(([k, v]) => `${k} ${v}`).join(' · ')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </PageBody>
    </Page>
  );
}
