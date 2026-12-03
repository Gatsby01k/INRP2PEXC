import { describe, expect, it } from 'vitest';
import { parsePulse } from '../../packages/desk/src/github-pulse.ts';
import { REQUIRED_CI_JOBS } from '../release/plan.ts';
import { ciOf, commitLine, newestRunBySha, pullLine, releaseJobs, releasesOf } from '../ops/pulse.ts';
import type { GhPull, GhRun, Pulse } from '../ops/pulse.ts';

/** ADR 0045: what the pulse workflow makes of GitHub, and that the desk takes it as it is made. */

const REPO = 'Gatsby01k/INRP2PEXC';
const sha = (n: number) => n.toString(16).padStart(40, 'a');
const run = (id: number, over: Partial<GhRun> = {}): GhRun => ({
  id,
  html_url: `https://github.com/${REPO}/actions/runs/${id}`,
  status: 'completed',
  conclusion: 'success',
  head_sha: sha(id),
  created_at: '2026-12-03T01:00:00.000Z',
  updated_at: '2026-12-03T01:10:00.000Z',
  ...over,
});
const green = REQUIRED_CI_JOBS.map((name) => ({ name, conclusion: 'success' as string | null }));

describe('commitLine', () => {
  it('names a merge by its pull request, a squash by its number, anything else by its subject', () => {
    expect(commitLine({ sha: sha(1), commit: { message: 'Merge pull request #113 from Gatsby01k/claude/release-roll-rollback\n\nRelease: roll the worker with rollback on' } }))
      .toEqual({ sha: sha(1), title: 'Release: roll the worker with rollback on', pr: 113 });
    expect(commitLine({ sha: sha(2), commit: { message: 'Desk: the live Pult (#114)\n\nbody' } })).toEqual({ sha: sha(2), title: 'Desk: the live Pult', pr: 114 });
    expect(commitLine({ sha: sha(3), commit: { message: 'Fix a typo\n\nmore' } })).toEqual({ sha: sha(3), title: 'Fix a typo', pr: null });
  });
});

describe('ciOf', () => {
  const never = async () => { throw new Error('not asked'); };
  it('reads a run that is going, green, stopped or failed', async () => {
    expect(await ciOf(undefined, never)).toEqual({ ci: 'none', ciUrl: null, failed: [] });
    expect((await ciOf(run(1, { status: 'in_progress', conclusion: null }), never)).ci).toBe('running');
    expect((await ciOf(run(1), never)).ci).toBe('green');
    expect((await ciOf(run(1, { conclusion: 'cancelled' }), never)).ci).toBe('none');
    const red = await ciOf(run(1, { conclusion: 'failure' }), async () => green.map((j, i) => (i === 0 ? { ...j, conclusion: 'failure' } : j)));
    expect(red).toEqual({ ci: 'red', ciUrl: run(1).html_url, failed: [REQUIRED_CI_JOBS[0]] });
  });

  it('is green when only a job outside the required ones failed, as the release gate reads it', async () => {
    expect((await ciOf(run(1, { conclusion: 'failure' }), async () => [...green, { name: 'visual-pages', conclusion: 'failure' }])).ci).toBe('green');
  });
});

describe('releasesOf', () => {
  const titleOf = async (s: string) => `title of ${s.slice(-4)}`;
  const jobs = (map: Record<number, { wentLive?: boolean; asked?: boolean }>) => async (id: number) => ({ wentLive: false, asked: false, ...map[id] });

  it('finds the one waiting for the Approve, and stops at the newest that went live', async () => {
    const r = await releasesOf([run(5, { status: 'waiting', conclusion: null }), run(4), run(3, { conclusion: 'failure' }), run(2)], titleOf, jobs({ 2: { wentLive: true }, 4: {} }));
    expect(r.waiting?.id).toBe(5);
    expect(r.running).toBeNull();
    // 4 ended quietly (nothing to release), 3 is red and newer than 2, the last that went live.
    expect(r.red?.id).toBe(3);
    expect(r.live).toMatchObject({ id: 2, title: `title of ${sha(2).slice(-4)}`, url: run(2).html_url });
  });

  it('has no red one when the newest that ended went live', async () => {
    const r = await releasesOf([run(3), run(2, { conclusion: 'failure' })], titleOf, jobs({ 3: { wentLive: true } }));
    expect(r.live?.id).toBe(3);
    expect(r.red).toBeNull();
  });

  it('takes the ask as waiting before GitHub says so, and the hints of the release itself', async () => {
    const going = run(7, { status: 'in_progress', conclusion: null });
    expect((await releasesOf([going], titleOf, jobs({ 7: { asked: true } }))).waiting?.id).toBe(7);
    expect((await releasesOf([going], titleOf, jobs({}))).running?.id).toBe(7);
    expect((await releasesOf([going], titleOf, jobs({}), { waiting: 7 })).waiting?.id).toBe(7);
    const live = await releasesOf([run(7, { status: 'waiting', conclusion: null })], titleOf, jobs({}), { goingLive: 7 });
    expect(live.running?.id).toBe(7);
    expect(live.waiting).toBeNull();
  });

  it('never takes a newer release held behind this one for the one under way', async () => {
    // Two merges close together: the newer run waits on the release group (pending), or for a runner (queued).
    const queued = run(10, { status: 'queued', conclusion: null });
    const held = run(9, { status: 'pending', conclusion: null });
    const going = run(8, { status: 'in_progress', conclusion: null });
    // From go-live's own step, and from a pulse the newer run's request woke.
    for (const hint of [{ goingLive: 8 }, {}]) {
      const r = await releasesOf([queued, held, going, run(7)], titleOf, jobs({ 7: { wentLive: true } }), hint);
      expect(r.running?.id).toBe(8);
      expect(r.waiting).toBeNull();
      expect(r.live?.id).toBe(7);
    }
    // From the ask's own step: the run asking waits, and the one behind it is neither waiting nor under way.
    const asking = await releasesOf([held, going], titleOf, jobs({}), { waiting: 8 });
    expect(asking.waiting?.id).toBe(8);
    expect(asking.running).toBeNull();
    // A run GitHub has only just been asked for is not under way either: it shows once it starts.
    expect((await releasesOf([run(11, { status: 'requested', conclusion: null })], titleOf, jobs({}))).running).toBeNull();
  });

  it('looks back only so far', async () => {
    const runs = Array.from({ length: 10 }, (_, i) => run(20 - i, { conclusion: 'success' }));
    let asked = 0;
    await releasesOf(runs, titleOf, async () => { asked += 1; return { wentLive: false, asked: false }; }, {}, 3);
    expect(asked).toBe(3);
  });
});

describe('releaseJobs', () => {
  it('reads went live, and asked but not yet going live', () => {
    expect(releaseJobs([{ name: 'go-live', status: 'completed', conclusion: 'success' }])).toEqual({ wentLive: true, asked: false });
    expect(releaseJobs([{ name: 'ask', status: 'completed', conclusion: 'success' }, { name: 'go-live', status: 'waiting', conclusion: null }]).asked).toBe(true);
    expect(releaseJobs([{ name: 'ask', status: 'completed', conclusion: 'success' }, { name: 'go-live', status: 'in_progress', conclusion: null }]).asked).toBe(false);
  });
});

describe('the pulse as the desk reads it', () => {
  const pull = (n: number, over: Partial<GhPull> = {}): GhPull => ({
    number: n,
    title: `Pull ${n}`,
    html_url: `https://github.com/${REPO}/pull/${n}`,
    draft: false,
    created_at: '2026-12-02T10:00:00.000Z',
    updated_at: '2026-12-03T00:00:00.000Z',
    head: { ref: `claude/x-${n}`, sha: sha(100 + n), repo: { full_name: REPO } },
    labels: [],
    ...over,
  });

  it('is taken whole by parsePulse', async () => {
    const pulse: Pulse = {
      v: 1,
      generatedAt: '2026-12-03T05:00:00.000Z',
      repo: REPO,
      main: { sha: sha(9), ci: 'green', ciUrl: run(9).html_url, failed: [] },
      commits: [commitLine({ sha: sha(9), commit: { message: 'Merge pull request #113 from x/y\n\nRelease: roll the worker' } })],
      release: await releasesOf([run(5, { status: 'waiting', conclusion: null }), run(2)], async () => 'Face ID on the desk (#107)', async (id) => ({ wentLive: id === 2, asked: false })),
      pulls: [pullLine(pull(114), { ci: 'running', ciUrl: run(1).html_url, failed: [] }), pullLine(pull(104, { labels: [{ name: 'hold-release' }], draft: true }), { ci: 'red', ciUrl: null, failed: ['web'] })],
    };
    const read = parsePulse(JSON.parse(JSON.stringify(pulse)));
    expect(read).toEqual(pulse);
    expect(read?.pulls[1]).toMatchObject({ held: true, draft: true, ci: 'red', failed: ['web'] });
  });

  it('newestRunBySha keeps the newest run of each commit', () => {
    const m = newestRunBySha([run(3, { head_sha: sha(1) }), run(2, { head_sha: sha(1) }), run(1, { head_sha: sha(2) })]);
    expect(m.get(sha(1))?.id).toBe(3);
    expect(m.get(sha(2))?.id).toBe(1);
  });
});
