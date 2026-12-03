import { describe, expect, it } from 'vitest';
import { HEALTH_CHECKS, type PulseSnapshot, type StoredPulse, type SystemHealth, lampsOf, parsePulse } from '@inrp2p/desk';
import type { Db } from '@inrp2p/db';
import { GITHUB_PULSE_PATH, gateFor } from '../src/server/surface.ts';
import { receivePulse } from '../src/server/github-pulse.ts';
import { githubWaiting, lampViews, notLive, pullViews, pulseStale, releaseView } from '../src/app/(operator)/_desk/pult.ts';

/** ADR 0045: the Pult's words, and the desk's door for GitHub's pulse. */

const REPO = 'Gatsby01k/INRP2PEXC';
const sha = (n: number) => n.toString(16).padStart(40, 'c');
const run = (id: number, title: string) => ({ id, url: `https://github.com/${REPO}/actions/runs/${id}`, title, sha: sha(id), at: '2026-12-03T04:00:00.000Z' });
const pull = (n: number, over: Partial<PulseSnapshot['pulls'][number]> = {}) => ({
  number: n,
  title: `Pull ${n}`,
  url: `https://github.com/${REPO}/pull/${n}`,
  branch: `claude/p-${n}`,
  draft: false,
  held: false,
  ci: 'green' as const,
  ciUrl: null,
  failed: [] as string[],
  createdAt: '2026-12-02T00:00:00.000Z',
  updatedAt: `2026-12-03T0${n % 10}:00:00.000Z`,
  ...over,
});
const stored = (over: Partial<PulseSnapshot> = {}): StoredPulse => ({
  snapshot: {
    v: 1,
    generatedAt: '2026-12-03T05:00:00.000Z',
    repo: REPO,
    main: { sha: sha(3), ci: 'green', ciUrl: null, failed: [] },
    commits: [
      { sha: sha(3), title: 'Desk: the live Pult', pr: 114 },
      { sha: sha(2), title: 'A fix on main', pr: null },
      { sha: sha(1), title: 'Release: roll the worker', pr: 113 },
    ],
    release: { waiting: null, running: null, red: null, live: null },
    pulls: [],
    ...over,
  },
  receivedAt: '2026-12-03T05:00:01.000Z',
  workflow: `${REPO}/.github/workflows/desk-pulse.yml@refs/heads/main`,
  runId: '1',
});

describe('what is live', () => {
  it('counts the commits on main above the site, and the pull requests among them', () => {
    expect(notLive(stored(), sha(1))).toEqual({ count: 2, pulls: [114] });
    expect(notLive(stored(), sha(3))).toEqual({ count: 0, pulls: [] });
    // Unknown: no pulse, no commit of its own, or a commit older than the list.
    expect(notLive(null, sha(1)).count).toBeNull();
    expect(notLive(stored(), null).count).toBeNull();
    expect(notLive(stored(), sha(9)).count).toBeNull();
  });
});

describe('the lamps', () => {
  const health = (over: Record<string, number> = {}): SystemHealth => {
    const checks = HEALTH_CHECKS.map((c) => {
      const value = over[c.id] ?? (c.id === 'scanner_lag_seconds' ? 20 : 0);
      const state = c.id in over ? ('warn' as const) : ('ok' as const);
      return { ...c, value, state };
    });
    return { state: 'ok', liquidity: 'ok', checkedAt: '2026-12-03T05:00:00.000Z', checks };
  };

  it('says how each is when all is fine', () => {
    const h = health();
    const views = lampViews(lampsOf(h), h, { liveSha: sha(1), pulse: stored(), worker: { release: '66c0fc0', beatAt: '2026-12-03T05:00:00.000Z' } });
    expect(views.map((v) => [v.name, v.state, v.reading])).toEqual([
      ['Site', 'ok', `on ${sha(1).slice(0, 7)} · 1 merged, not live yet`],
      ['Worker', 'ok', 'on 66c0fc0 · beat'],
      ['TRON', 'ok', 'scanned 20 s ago'],
      ['Money', 'ok', 'books balance, nothing late'],
    ]);
    expect(views[1]!.since).toBe('2026-12-03T05:00:00.000Z');
    const live = lampViews(lampsOf(h), h, { liveSha: sha(3), pulse: stored(), worker: null });
    expect(live[0]!.reading).toBe(`on ${sha(3).slice(0, 7)} · everything merged is live`);
    expect(lampViews(lampsOf(h), h, { liveSha: null, pulse: null, worker: null })[0]!.reading).toBe('serving');
  });

  it('says the worst signal when one is not fine', () => {
    const h = health({ worker_heartbeat_age_seconds: 400, outbox_failed: 2 });
    const worker = lampViews(lampsOf(h), h, { liveSha: null, pulse: null, worker: null })[1]!;
    expect(worker.state).toBe('warn');
    expect(worker.reading).toBe('no beat for 6 min · 1 more');
    expect(worker.since).toBeNull();
  });
});

describe('the pull requests and the release', () => {
  it('lists the ones that need the owner first', () => {
    const p = stored({
      pulls: [pull(1, { ci: 'running' }), pull(2, { draft: true }), pull(3), pull(4, { ci: 'red', failed: ['verify', 'images', 'upgrade'] }), pull(5, { held: true }), pull(6, { ci: 'none', branch: 'someone/else' })],
    });
    const views = pullViews(p);
    expect(views.map((v) => [v.number, v.state])).toEqual([[3, 'ready'], [4, 'red'], [1, 'running'], [5, 'held'], [6, 'quiet'], [2, 'draft']]);
    expect(views[1]!.note).toBe('checks failed: verify, images');
    expect(views.find((v) => v.number === 6)!.claude).toBe(false);
    expect(githubWaiting(p)?.ready.map((r) => r.number)).toEqual([3]);
  });

  it('shows the waiting release first, then one under way, one that stopped, the last live', () => {
    expect(releaseView(null).state).toBe('none');
    expect(releaseView(stored({ release: { waiting: run(9, 'W'), running: run(8, 'R'), red: run(7, 'X'), live: run(6, 'L') } })).state).toBe('waiting');
    expect(releaseView(stored({ release: { waiting: null, running: run(8, 'R'), red: run(7, 'X'), live: null } })).state).toBe('running');
    expect(releaseView(stored({ release: { waiting: null, running: null, red: run(7, 'X'), live: run(6, 'L') } }))).toMatchObject({ state: 'red', title: 'X' });
    expect(releaseView(stored({ release: { waiting: null, running: null, red: null, live: run(6, 'L') } })).state).toBe('live');
  });

  it('asks about a stopped release only while nothing newer is under way, and about a red main', () => {
    expect(githubWaiting(stored({ release: { waiting: null, running: null, red: run(7, 'X'), live: null } }))?.red?.title).toBe('X');
    expect(githubWaiting(stored({ release: { waiting: null, running: run(8, 'R'), red: run(7, 'X'), live: null } }))?.red).toBeNull();
    expect(githubWaiting(stored({ main: { sha: sha(3), ci: 'red', ciUrl: null, failed: ['verify'] } }))?.mainRed).toEqual({ url: null, failed: ['verify'] });
    expect(githubWaiting(null)).toBeNull();
  });

  it('calls GitHub’s word old after a day, never after a quiet evening', () => {
    const p = stored();
    expect(pulseStale(p, Date.parse('2026-12-03T17:00:00.000Z'))).toBe(false);
    expect(pulseStale(p, Date.parse('2026-12-04T04:59:00.000Z'))).toBe(false);
    expect(pulseStale(p, Date.parse('2026-12-04T05:01:00.000Z'))).toBe(true);
    expect(pulseStale(null, Date.now())).toBe(false);
  });
});

describe('the door for GitHub’s pulse', () => {
  it('is open without a session on the desk host only', () => {
    expect(GITHUB_PULSE_PATH).toBe('/api/ops/pulse');
    expect(gateFor('OPERATOR', GITHUB_PULSE_PATH)).toBe('PUBLIC');
    expect(gateFor('CLIENT', GITHUB_PULSE_PATH)).toBe('CLIENT_SESSION');
    expect(gateFor('PUBLIC', GITHUB_PULSE_PATH)).toBe('CLIENT_SESSION');
  });

  const db = {} as Db;
  const body = JSON.stringify({ ...stored().snapshot, generatedAt: new Date(Date.now() - 1000).toISOString() });
  const token = 'aaa.bbb.ccc';
  const req = (init: { auth?: string | null; body?: string; length?: string } = {}) =>
    new Request('https://desk.inrp2p.com/api/ops/pulse', {
      method: 'POST',
      headers: { ...(init.auth === null ? {} : { authorization: init.auth ?? `Bearer ${token}` }), 'content-type': 'application/json', ...(init.length ? { 'content-length': init.length } : {}) },
      body: init.body ?? body,
    });
  const verified = async (t: string) => (t === token ? { workflow: `${REPO}/.github/workflows/desk-pulse.yml@refs/heads/main`, runId: '42', event: 'schedule' } : null);

  it('takes a pulse from a workflow GitHub vouches for, and keeps it', async () => {
    const kept: unknown[] = [];
    const res = await receivePulse(req(), { db, audience: 'https://desk.inrp2p.com', verify: verified, record: async (x) => { kept.push(x); return true; } });
    expect(res.status).toBe(201);
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ workflow: `${REPO}/.github/workflows/desk-pulse.yml@refs/heads/main`, runId: '42' });
    const older = await receivePulse(req(), { db, audience: 'x', verify: verified, record: async () => false });
    expect(older.status).toBe(200);
  });

  it('refuses without GitHub’s word, and what is not a pulse', async () => {
    const never = async () => { throw new Error('not kept'); };
    const deps = { db, audience: 'https://desk.inrp2p.com', verify: verified, record: never };
    expect((await receivePulse(req({ auth: null }), deps)).status).toBe(401);
    expect((await receivePulse(req({ auth: 'Bearer nope' }), deps)).status).toBe(401);
    expect((await receivePulse(req({ auth: 'Bearer x.y.z' }), deps)).status).toBe(401);
    expect((await receivePulse(req({ length: '999999' }), deps)).status).toBe(413);
    expect((await receivePulse(req({ body: 'x'.repeat(70_000) }), deps)).status).toBe(413);
    expect((await receivePulse(req({ body: '{' }), deps)).status).toBe(400);
    expect((await receivePulse(req({ body: '{"v":1}' }), deps)).status).toBe(422);
    const future = JSON.stringify({ ...stored().snapshot, generatedAt: new Date(Date.now() + 3_600_000).toISOString() });
    expect((await receivePulse(req({ body: future }), deps)).status).toBe(422);
    expect(parsePulse(JSON.parse(body))).not.toBeNull();
  });
});
