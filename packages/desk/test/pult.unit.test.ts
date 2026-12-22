import { describe, expect, it } from 'vitest';
import { HEALTH_CHECKS, LAMP_OF, type SystemHealth, type WaitInput, checkSays, hasWords, lampsOf, parsePulse, waitingFor } from '../src/index.ts';

/** ADR 0045: the Pult's lamps, what waits for the owner and in what order, and GitHub's pulse checked before it is kept. */

const health = (states: Record<string, 'ok' | 'warn' | 'alarm'>): SystemHealth => ({
  state: 'ok',
  liquidity: 'ok',
  checkedAt: '2026-12-03T05:00:00.000Z',
  checks: HEALTH_CHECKS.map((c) => ({ ...c, value: states[c.id] && states[c.id] !== 'ok' ? 7 : 0, state: states[c.id] ?? 'ok' })),
});

describe('lampsOf', () => {
  it('gives every signal but liquidity a lamp', () => {
    for (const c of HEALTH_CHECKS) {
      if (c.group === 'liquidity') expect(LAMP_OF[c.id]).toBeUndefined();
      else expect(LAMP_OF[c.id], c.id).toBeDefined();
    }
  });

  it('has plain words for every signal it shows', () => {
    for (const c of HEALTH_CHECKS) if (c.group !== 'liquidity') expect(hasWords(c.id), c.id).toBe(true);
    const check = (id: string, value: number) => ({ ...HEALTH_CHECKS.find((c) => c.id === id)!, value, state: 'alarm' as const });
    expect(checkSays(check('worker_heartbeat_age_seconds', 400))).toBe('no beat for 6 min');
    expect(checkSays(check('worker_heartbeat_age_seconds', 999_999))).toBe('no beat from it at all');
    expect(checkSays(check('restore_drill_age_days', 9999))).toBe('a backup restore was never tested');
    expect(checkSays(check('deposit_pool_free', 1))).toBe('only 1 deposit address free');
    expect(checkSays(check('ledger_imbalance', 2))).toBe('2 ledger entries do not balance');
    // ADR 0053: for three days the market rate stands on the P2P market’s last level, then it is off it.
    expect(checkSays(check('p2p_market_age_seconds', 7 * 3600))).toBe('P2P market not read for 7 h');
    expect(checkSays(check('p2p_market_age_seconds', 72 * 3600))).toBe('P2P market not read for 3 days');
    expect(checkSays(check('p2p_market_age_seconds', 96 * 3600))).toBe('the rate is off the P2P market, last read 4 days ago');
  });

  it('puts the signal that matters most first within a lamp: a worker that does not beat before an old drill', () => {
    const [, worker] = lampsOf(health({ restore_drill_age_days: 'alarm', worker_heartbeat_age_seconds: 'alarm', audit_seal_age_seconds: 'warn' }));
    expect(worker!.problems.map((c) => c.id)).toEqual(['worker_heartbeat_age_seconds', 'restore_drill_age_days', 'audit_seal_age_seconds']);
  });

  it('lights each lamp by its worst signal, and leaves liquidity out', () => {
    const lamps = lampsOf(health({ scanner_lag_seconds: 'warn', chain_providers_degraded: 'alarm', ledger_imbalance: 'warn', traders_ready_sell_usdt: 'alarm' }));
    expect(lamps.map((l) => [l.id, l.state])).toEqual([['site', 'ok'], ['worker', 'ok'], ['tron', 'alarm'], ['money', 'warn']]);
    expect(lamps[2]!.problems.map((c) => c.id)).toEqual(['chain_providers_degraded', 'scanner_lag_seconds']);
  });
});

describe('waitingFor', () => {
  const none: WaitInput = { lamps: null, queue: { price: 0, stuck: 0, first: null }, badges: null, facts: null, github: null };

  it('is empty when nothing waits', () => {
    expect(waitingFor(none)).toEqual([]);
  });

  it('puts an alarm first, then the release, deals on hold, a price, Bhai, approvals, traders, desks, merges and red runs', () => {
    const items = waitingFor({
      lamps: lampsOf(health({ worker_heartbeat_age_seconds: 'alarm' })),
      queue: { price: 3, stuck: 1, first: { href: '/?row=request%3A1&do=quote', who: 'Ravi' } },
      badges: { approvals: 1, sendsWaiting: 2, sendsBlocked: 0, desksToReview: 1 },
      facts: {
        bhai: { open: 2, oldest: { ref: 'RC-0001', who: 'Asha', at: '2026-12-03T04:00:00.000Z' } },
        applications: { open: 1, oldest: { id: 't1', who: 'Konkan Desk', at: '2026-12-03T03:00:00.000Z', test: true } },
        traderChanges: 1,
      },
      github: {
        waiting: { title: 'Face ID on the desk (#107)', url: 'https://github.com/o/r/actions/runs/9', at: '2026-12-03T04:30:00.000Z' },
        red: { title: 'Ops (#111)', url: 'https://github.com/o/r/actions/runs/8', at: '2026-12-03T02:00:00.000Z' },
        ready: [
          { number: 114, title: 'Desk: the live Pult', url: 'https://github.com/o/r/pull/114', at: '2026-12-03T05:00:00.000Z' },
          { number: 104, title: 'Baselines', url: 'https://github.com/o/r/pull/104', at: '2026-12-02T05:00:00.000Z' },
        ],
        mainRed: { url: 'https://github.com/o/r/actions/runs/7', failed: ['verify'] },
      },
    });
    expect(items.map((i) => i.kind)).toEqual(['alarm', 'release', 'stuck', 'price', 'bhai', 'approve', 'send', 'trader', 'trader_change', 'desk', 'merge', 'release_red', 'ci_red']);
    expect(items[0]).toMatchObject({ title: 'The worker is in alarm', detail: 'no beat for 7 s', href: '/system', tone: 'alert', external: false });
    expect(items[1]).toMatchObject({ title: 'Approve the release', detail: 'Face ID on the desk (#107)', external: true });
    expect(items[3]).toMatchObject({ title: 'Price Ravi’s request', detail: '2 more requests wait after it', href: '/?row=request%3A1&do=quote' });
    expect(items[4]).toMatchObject({ title: 'Answer Asha', detail: 'Bhai passed on 2 questions', since: '2026-12-03T04:00:00.000Z' });
    expect(items[7]).toMatchObject({ title: 'Review Konkan Desk', detail: 'applied to be a trader · a test account', href: '/trader-desk/t1' });
    expect(items[10]).toMatchObject({ title: 'Merge #114', detail: 'Desk: the live Pult · 1 more is ready' });
  });

  it('names a client ending in s without a stray s', () => {
    const [price] = waitingFor({ ...none, queue: { price: 1, stuck: 0, first: { href: '/?row=request%3A2', who: 'Coastal Traders' } } });
    expect(price!.title).toBe('Price Coastal Traders’ request');
  });

  it('says a blocked send loudly', () => {
    const [send] = waitingFor({ ...none, badges: { approvals: 0, sendsWaiting: 1, sendsBlocked: 1, desksToReview: 0 } });
    expect(send).toMatchObject({ kind: 'send', title: 'A USDT send is blocked', tone: 'alert' });
  });
});

describe('parsePulse', () => {
  const sha = 'a'.repeat(40);
  const base = {
    v: 1,
    generatedAt: '2026-12-03T05:00:00Z',
    repo: 'Gatsby01k/INRP2PEXC',
    main: { sha, ci: 'green', ciUrl: 'https://github.com/Gatsby01k/INRP2PEXC/actions/runs/1', failed: [] },
    commits: [{ sha, title: 'x', pr: 1 }],
    release: { waiting: null, running: null, red: null, live: null },
    pulls: [{ number: 5, title: 'A pull', url: 'https://github.com/Gatsby01k/INRP2PEXC/pull/5', branch: 'claude/a', draft: false, held: false, ci: 'green', ciUrl: null, failed: [], createdAt: '2026-12-03T01:00:00Z', updatedAt: '2026-12-03T02:00:00Z' }],
  };

  it('takes a pulse, times made exact', () => {
    const p = parsePulse(base);
    expect(p?.generatedAt).toBe('2026-12-03T05:00:00.000Z');
    expect(p?.pulls[0]?.updatedAt).toBe('2026-12-03T02:00:00.000Z');
  });

  it('refuses what is not one', () => {
    expect(parsePulse(null)).toBeNull();
    expect(parsePulse({ ...base, v: 2 })).toBeNull();
    expect(parsePulse({ ...base, repo: 'not a repo' })).toBeNull();
    expect(parsePulse({ ...base, generatedAt: 'yesterday' })).toBeNull();
    expect(parsePulse({ ...base, main: { ...base.main, sha: 'abc' } })).toBeNull();
    expect(parsePulse({ ...base, commits: [{ sha: 'nope' }] })).toBeNull();
    expect(parsePulse({ ...base, pulls: [{ ...base.pulls[0], ci: 'purple' }] })).toBeNull();
  });

  it('keeps links only into this repository on GitHub, and a pull request without one is not shown', () => {
    expect(parsePulse({ ...base, main: { ...base.main, ciUrl: 'https://evil.example/x' } })?.main?.ciUrl).toBeNull();
    expect(parsePulse({ ...base, main: { ...base.main, ciUrl: 'https://github.com/someone/else/actions/runs/1' } })?.main?.ciUrl).toBeNull();
    expect(parsePulse({ ...base, pulls: [{ ...base.pulls[0], url: 'javascript:alert(1)' }] })).toBeNull();
    const run = { id: 3, url: 'https://github.com/Gatsby01k/INRP2PEXC/actions/runs/3', title: 'R', sha, at: '2026-12-03T05:00:00Z' };
    expect(parsePulse({ ...base, release: { ...base.release, waiting: run } })?.release.waiting?.id).toBe(3);
    expect(parsePulse({ ...base, release: { ...base.release, waiting: { ...run, url: 'https://evil.example/' } } })?.release.waiting).toBeNull();
  });

  it('cuts long text, drops control characters, and keeps at most forty of a list', () => {
    const p = parsePulse({
      ...base,
      commits: Array.from({ length: 60 }, () => ({ sha, title: `bad\u0000title\u0007 ${'x'.repeat(300)}`, pr: 1 })),
    });
    expect(p?.commits).toHaveLength(40);
    expect(p?.commits[0]?.title.startsWith('badtitle x')).toBe(true);
    expect(p?.commits[0]?.title.length).toBeLessThanOrEqual(140);
  });
});
