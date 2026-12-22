'use client';

import { useRouter } from 'next/navigation';
import type { HealthCheck } from '@inrp2p/desk';
import { Cell, DataTable, type RowGroup } from '../_desk/DataTable.tsx';
import Link from 'next/link';
import { Glyph } from '../_desk/glyphs.tsx';
import { Icon } from '../_desk/icons.tsx';
import { Chip } from '../_desk/ui.tsx';
import { reading } from './reading.ts';
import d from '../_desk/desk.module.css';
import h from './system.module.css';

/** Where the operator goes to act on a signal. Signals with nowhere on the desk to act (outbox, seal) open nothing. */
const WHERE: Record<string, { href: string; label: string }> = {
  ledger_imbalance: { href: '/pnl', label: 'Earnings · ledger check' },
  scanner_lag_seconds: { href: '/usdt', label: 'Escrow & wallets' },
  custody_outflows_unobserved: { href: '/usdt', label: 'Escrow & wallets' },
  blocking_exceptions: { href: '/exceptions', label: 'Problems' },
  reconciliation_mismatches: { href: '/exceptions', label: 'Problems' },
  overdue_route_obligations: { href: '/trader-desk', label: 'Traders' },
  p2p_market_age_seconds: { href: '/rates', label: 'Prices' },
  deposit_pool_free: { href: '/usdt', label: 'Escrow & wallets' },
  trader_orders_overdue: { href: '/trader-desk', label: 'Traders' },
  traders_ready_sell_usdt: { href: '/trader-desk', label: 'Traders' },
  traders_ready_buy_usdt: { href: '/trader-desk', label: 'Traders' },
};

/**
 * The signals in the three places they fail: money itself, the infrastructure that moves it, and liquidity — kept
 * apart because no trader online is quiet, not broken, and never makes the deployment unready (D-16).
 */
const GROUPS: readonly { key: HealthCheck['group']; title: string }[] = [
  { key: 'money', title: 'Money' },
  { key: 'infrastructure', title: 'Infrastructure' },
  { key: 'liquidity', title: 'Traders online' },
];

/** A low number is the problem when the alarm threshold sits below the warning one (capacity, the address pool). */
const lowerIsWorse = (c: HealthCheck) => c.alarm < c.warn;

function thresholds(c: HealthCheck): string {
  if (c.warn === c.alarm) return c.unit === 'count' && c.alarm === 0 ? 'must be 0' : `alarm above ${reading(c, c.alarm)}`;
  return lowerIsWorse(c) ? `warn at ${reading(c, c.warn)} · alarm at ${reading(c, c.alarm)}` : `warn above ${reading(c, c.warn)} · alarm above ${reading(c, c.alarm)}`;
}

/**
 * Where the reading sits between fine and alarm, as a 0–100 position where right is always worse — for capacity
 * and the address pool that means the scale runs downwards. It extends half again past the alarm threshold, so an
 * alarm marker sits visibly past the line rather than pinned to it.
 */
function position(c: HealthCheck): { marker: number; warnAt: number; alarmAt: number } {
  if (lowerIsWorse(c)) {
    const top = Math.max(c.warn * 1.5, 1);
    const pct = (v: number) => Math.max(0, Math.min(100, 100 - (v / top) * 100));
    return { marker: pct(c.value), warnAt: pct(c.warn), alarmAt: pct(c.alarm) };
  }
  // A must-be-zero signal (the ledger) has no warning band: fine on the left half, alarm on the right.
  if (c.alarm === 0 && c.warn === 0) return { marker: c.value > 0 ? 100 : 0, warnAt: 50, alarmAt: 50 };
  const top = c.alarm * 1.5;
  const pct = (v: number) => Math.max(0, Math.min(100, (v / top) * 100));
  return { marker: pct(c.value), warnAt: pct(c.warn), alarmAt: pct(c.alarm) };
}

function Gauge({ c }: { c: HealthCheck }) {
  const p = position(c);
  return (
    <span className={h.gauge} aria-hidden>
      <span className={h.zoneWarn} style={{ left: `${p.warnAt}%`, width: `${Math.max(p.alarmAt - p.warnAt, 0)}%` }} />
      <span className={h.zoneAlarm} style={{ left: `${p.alarmAt}%`, right: 0 }} />
      <span className={h.marker} data-state={c.state} data-check={c.id} style={{ left: `${p.marker}%` }} />
    </span>
  );
}

const STATE: Record<HealthCheck['state'], { word: string; tone: 'success' | 'warning' | 'danger'; glyph: 'done' | 'partial' | 'closed' }> = {
  ok: { word: 'OK', tone: 'success', glyph: 'done' },
  warn: { word: 'Look', tone: 'warning', glyph: 'partial' },
  alarm: { word: 'Alarm', tone: 'danger', glyph: 'closed' },
};

/**
 * Every signal, the ones that want someone first. A signal in alarm or worth a look is a card that says what it is,
 * why it matters, where it stands against its limits and where to act; the ones that are fine fold into one line, so
 * a healthy exchange reads as one sentence and a sick one shows only what is wrong.
 */
export function HealthTable({ checks }: { checks: readonly HealthCheck[] }) {
  const router = useRouter();
  const attention = [...checks.filter((c) => c.state === 'alarm'), ...checks.filter((c) => c.state === 'warn')];
  const fine = checks.filter((c) => c.state === 'ok');
  const groups: RowGroup<HealthCheck>[] = GROUPS.map((g) => ({ key: g.key, title: g.title, rows: fine.filter((c) => c.group === g.key) })).filter((g) => g.rows.length > 0);

  return (
    <div className={h.signals} data-testid="health-checks">
      {attention.length > 0 ? (
        <ul className={h.attention} aria-label="Signals that want someone">
          {attention.map((c) => {
            const where = WHERE[c.id];
            return (
              <li key={c.id} className={h.card} data-state={c.state}>
                <span className={h.cardTile} aria-hidden="true">
                  <Glyph name={c.state === 'alarm' ? 'problems' : 'clock'} size={22} />
                </span>
                <div className={h.cardWords}>
                  <span className={h.cardState}>{c.state === 'alarm' ? 'Alarm' : 'Worth a look'}</span>
                  <h3 className={h.cardTitle}>{c.title}</h3>
                  <p className={h.why}>{c.why.replace(/\*\*/g, '')}</p>
                </div>
                <div className={h.cardReading}>
                  <span className={h.reading} data-state={c.state} data-check={c.id}>
                    {reading(c, c.value)}
                  </span>
                  <span className={h.scale}>
                    <Gauge c={c} />
                    <span className={d.muted}>{thresholds(c)}</span>
                  </span>
                </div>
                <div className={h.cardAct}>
                  {where ? (
                    <Link href={where.href} className={h.cardGo}>
                      Act in {where.label}
                      <Icon name="arrowRight" size={14} />
                    </Link>
                  ) : (
                    <span className={h.cardOutside}>Fixed outside the console</span>
                  )}
                  <span className={h.runbook}>runbook · {c.runbook}</span>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      <details className={h.fine} {...(attention.length === 0 ? { open: true } : {})}>
        <summary className={h.fineSummary}>
          <span className={h.fineTile} aria-hidden="true">
            <Glyph name="check" size={20} />
          </span>
          <span className={h.fineWords}>
            <strong>
              {fine.length} signal{fine.length === 1 ? ' is' : 's are'} fine
            </strong>
            <span>money, infrastructure and traders online, each inside its own limits</span>
          </span>
          <span className={h.fineToggle}>
            <Icon name="chevronDown" size={14} />
          </span>
        </summary>
        <DataTable
          caption="Signals that are fine"
          groups={groups}
          rowKey={(c) => c.id}
          onOpen={(c) => {
            const where = WHERE[c.id];
            if (where) router.push(where.href);
          }}
          columns={[
            {
              key: 'state',
              header: 'State',
              width: 96,
              render: (c) => (
                <Chip tone={STATE[c.state].tone} glyph={STATE[c.state].glyph}>
                  {STATE[c.state].word}
                </Chip>
              ),
            },
            { key: 'signal', header: 'Signal', wrap: true, render: (c) => <Cell main={c.title} sub={<span className={h.why}>{c.why.replace(/\*\*/g, '')}</span>} /> },
            {
              key: 'now',
              header: 'Now',
              align: 'right',
              width: 140,
              render: (c) => (
                <span className={h.reading} data-state={c.state} data-check={c.id}>
                  {reading(c, c.value)}
                </span>
              ),
            },
            {
              key: 'scale',
              header: 'Against its limits',
              width: 220,
              render: (c) => (
                <span className={h.scale}>
                  <Gauge c={c} />
                  <span className={d.muted}>{thresholds(c)}</span>
                </span>
              ),
            },
            {
              key: 'runbook',
              header: 'Where to act',
              width: 220,
              render: (c) => <Cell main={WHERE[c.id] ? WHERE[c.id]!.label : 'Outside the console'} sub={<span className={d.mono}>runbook · {c.runbook}</span>} />,
            },
          ]}
        />
      </details>
    </div>
  );
}
