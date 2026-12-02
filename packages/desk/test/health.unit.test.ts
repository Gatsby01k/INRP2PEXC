import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { HEALTH_CHECKS, stateOf, isLowerWorse } from '../src/health.ts';

/**
 * The alert definitions, held to the two rules that make an alert worth having.
 *
 * **Every alert has a runbook.** An alert that fires at 3am with nowhere to send the person it woke is an alert
 * that gets silenced, and a silenced alert is worse than none — it is a signal everyone now believes is being
 * watched. So the runbook id on each check must exist as a heading in `docs/RUNBOOKS.md`.
 *
 * **Every threshold means something.** `warn` has to be reachable before `alarm`, in the right direction for
 * that signal, or the two states collapse into one.
 */
const RUNBOOKS = readFileSync(fileURLToPath(new URL('../../../docs/RUNBOOKS.md', import.meta.url)), 'utf8');
const headings = [...RUNBOOKS.matchAll(/^## ([a-z0-9-]+)/gm)].map((m) => m[1]!);

describe('every alert knows where to send the person it wakes', () => {
  it.each(HEALTH_CHECKS)('$id points at a runbook that exists', (check) => {
    expect(headings, `docs/RUNBOOKS.md has no "## ${check.runbook}" section`).toContain(check.runbook);
  });

  it('has no runbook nobody can reach from an alert', () => {
    // Deliberate exceptions: the drill and the backfill are procedures someone starts rather than alarms, and the
    // others answer a report from a person or a case on the desk rather than a threshold (the queue's failed rows: a
    // person reading the queue — live failures already surface as the signal of what failed), and the release
    // pipeline's own messages (ADR 0043) point to `release-failed`.
    const unreachable = headings.filter((h) => !HEALTH_CHECKS.some((c) => c.runbook === h));
    expect(unreachable.sort()).toEqual([
      'account-takeover', 'chain-backfill', 'client-authenticator-lost', 'custody-seed', 'desk-moderation', 'duplicate-utr', 'failed-bank-transfer', 'field-encryption-keys',
      'incident-recovery', 'inr-sender-partial', 'inr-unexpected-sender', 'operator-access', 'p2p-escrow', 'pause-new-business',
      'payout-ambiguous', 'queue-failed-rows', 'receipt-integrity', 'release-failed', 'secret-rotation',
    ]);
  });

  it('says why each signal matters, in words an operator would use', () => {
    for (const check of HEALTH_CHECKS) {
      expect(check.why.length, check.id).toBeGreaterThan(60);
      expect(check.title.length, check.id).toBeGreaterThan(10);
    }
    expect(new Set(HEALTH_CHECKS.map((c) => c.id)).size).toBe(HEALTH_CHECKS.length);
  });
});

describe('the thresholds', () => {
  it('separate warning from alarm in the direction that signal moves', () => {
    for (const check of HEALTH_CHECKS) {
      if (check.id === 'ledger_imbalance' || check.id === 'audit_archive_failures' || check.id === 'payouts_held') {
        // Signals whose correct value is zero: any row at all is an alarm.
        expect({ id: check.id, warn: check.warn, alarm: check.alarm }).toEqual({ id: check.id, warn: 0, alarm: 0 });
        continue;
      }
      if (isLowerWorse(check.id)) expect(check.alarm, check.id).toBeLessThan(check.warn);
      else expect(check.alarm, check.id).toBeGreaterThan(check.warn);
    }
  });

  it('reads a rising signal the way a person would', () => {
    const lag = HEALTH_CHECKS.find((c) => c.id === 'scanner_lag_seconds')!;
    expect(stateOf(lag, 0)).toBe('ok');
    expect(stateOf(lag, lag.warn)).toBe('ok');
    expect(stateOf(lag, lag.warn + 1)).toBe('warn');
    expect(stateOf(lag, lag.alarm)).toBe('warn');
    expect(stateOf(lag, lag.alarm + 1)).toBe('alarm');
  });

  it('reads a falling signal the other way, which is the one that gets written backwards', () => {
    const pool = HEALTH_CHECKS.find((c) => c.id === 'deposit_pool_free')!;
    expect(stateOf(pool, pool.warn + 1)).toBe('ok');
    expect(stateOf(pool, pool.warn)).toBe('warn');
    expect(stateOf(pool, pool.alarm)).toBe('alarm');
    expect(stateOf(pool, 0)).toBe('alarm');
  });

  it('treats a single imbalanced ledger row as an alarm', () => {
    const ledger = HEALTH_CHECKS.find((c) => c.id === 'ledger_imbalance')!;
    expect(stateOf(ledger, 0)).toBe('ok');
    expect(stateOf(ledger, 1)).toBe('alarm');
  });
});
