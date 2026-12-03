import { type HealthState, type Lamp, type LampId, type PultFacts, type PulseCi, type StoredPulse, type SystemHealth, type WaitInput, checkSays } from '@inrp2p/desk';
import { duration } from '../system/reading.ts';

/**
 * The Pult's words (ADR 0045), from what the desk read: plain module, so the page composes it on the server and a test
 * reads it without a browser. Nothing is fetched here.
 */

/**
 * GitHub's pulse older than this is shown as old. It comes with every CI and release run; GitHub's hourly schedule is
 * only a backstop and seldom fires in this repository (prod-watch: three runs in three days). A quiet evening is not a
 * fault, a day without a word is: the sending has stopped.
 */
export const PULSE_STALE_MS = 24 * 3600_000;

const short = (sha: string) => sha.slice(0, 7);

export interface LampView {
  readonly id: LampId;
  readonly name: string;
  readonly state: HealthState;
  /** What it says now: the worst signal behind it, or how it is when all is fine. */
  readonly reading: string;
  /** A moment to show as an age after the reading ("beat 8 s ago"), when that is what fine means. */
  readonly since: string | null;
}

const LAMP_NAME: Record<LampId, string> = { site: 'Site', worker: 'Worker', tron: 'TRON', money: 'Money' };

/** Where main stands against what the site serves: the commits on main above the site's, as GitHub listed them. */
export function notLive(pulse: StoredPulse | null, liveSha: string | null): { count: number | null; pulls: number[] } {
  if (!pulse || !liveSha || pulse.snapshot.commits.length === 0) return { count: null, pulls: [] };
  const at = pulse.snapshot.commits.findIndex((c) => c.sha === liveSha);
  if (at < 0) return { count: null, pulls: [] };
  const above = pulse.snapshot.commits.slice(0, at);
  return { count: above.length, pulls: above.map((c) => c.pr).filter((n): n is number => n !== null) };
}

export function lampViews(lamps: readonly Lamp[], health: SystemHealth, ctx: { liveSha: string | null; pulse: StoredPulse | null; worker: PultFacts['worker'] }): LampView[] {
  const value = (id: string) => health.checks.find((c) => c.id === id)?.value;
  return lamps.map((l) => {
    const worst = l.problems[0];
    if (worst) {
      return { id: l.id, name: LAMP_NAME[l.id], state: l.state, reading: `${checkSays(worst)}${l.problems.length > 1 ? ` · ${l.problems.length - 1} more` : ''}`, since: null };
    }
    if (l.id === 'site') {
      const behind = notLive(ctx.pulse, ctx.liveSha);
      const on = ctx.liveSha ? `on ${short(ctx.liveSha)}` : 'serving';
      const rest = behind.count === null ? '' : behind.pulls.length > 0 ? ` · ${behind.pulls.length} merged, not live yet` : ' · everything merged is live';
      return { id: l.id, name: LAMP_NAME[l.id], state: 'ok', reading: `${on}${rest}`, since: null };
    }
    if (l.id === 'worker') {
      const w = ctx.worker;
      return { id: l.id, name: LAMP_NAME[l.id], state: 'ok', reading: w?.release ? `on ${w.release.length > 12 ? short(w.release) : w.release} · beat` : 'beat', since: w?.beatAt ?? null };
    }
    if (l.id === 'tron') {
      const lag = value('scanner_lag_seconds');
      return { id: l.id, name: LAMP_NAME[l.id], state: 'ok', reading: lag === undefined ? 'scanning' : lag < 10 ? 'scanned just now' : `scanned ${duration(lag)} ago`, since: null };
    }
    return { id: l.id, name: LAMP_NAME[l.id], state: 'ok', reading: 'books balance, nothing late', since: null };
  });
}

export type PullState = 'ready' | 'running' | 'red' | 'draft' | 'held' | 'quiet';

export interface PullView {
  readonly number: number;
  readonly title: string;
  readonly url: string;
  readonly state: PullState;
  /** The state in a few words. */
  readonly note: string;
  readonly at: string;
  /** Opened by Claude (a `claude/` branch). */
  readonly claude: boolean;
}

const pullState = (p: { draft: boolean; held: boolean; ci: PulseCi }): PullState =>
  p.draft ? 'draft' : p.ci === 'red' ? 'red' : p.ci === 'running' ? 'running' : p.held ? 'held' : p.ci === 'green' ? 'ready' : 'quiet';
const ORDER: Record<PullState, number> = { ready: 0, red: 1, running: 2, held: 3, quiet: 4, draft: 5 };

/** The open pull requests, the ones that need the owner first: ready to merge, then red, then still checking. */
export function pullViews(pulse: StoredPulse | null): PullView[] {
  if (!pulse) return [];
  return pulse.snapshot.pulls
    .map((p): PullView => {
      const state = pullState(p);
      const note = state === 'ready' ? 'ready to merge' : state === 'red' ? `checks failed${p.failed.length ? `: ${p.failed.slice(0, 2).join(', ')}` : ''}` : state === 'running' ? 'checks running' : state === 'held' ? 'held from release' : state === 'draft' ? 'draft' : 'no checks yet';
      return { number: p.number, title: p.title, url: p.url, state, note, at: p.updatedAt, claude: p.branch.startsWith('claude/') };
    })
    .sort((a, b) => ORDER[a.state] - ORDER[b.state] || Date.parse(b.at) - Date.parse(a.at));
}

export interface ReleaseView {
  readonly state: 'waiting' | 'running' | 'red' | 'live' | 'none';
  readonly title: string;
  readonly url: string | null;
  readonly at: string | null;
}

/** The release line: one waiting for the Approve, one under way, one that stopped, or the last that went live. */
export function releaseView(pulse: StoredPulse | null): ReleaseView {
  const r = pulse?.snapshot.release;
  if (r?.waiting) return { state: 'waiting', title: r.waiting.title, url: r.waiting.url, at: r.waiting.at };
  if (r?.running) return { state: 'running', title: r.running.title, url: r.running.url, at: r.running.at };
  if (r?.red) return { state: 'red', title: r.red.title, url: r.red.url, at: r.red.at };
  if (r?.live) return { state: 'live', title: r.live.title, url: r.live.url, at: r.live.at };
  return { state: 'none', title: '', url: null, at: null };
}

/** GitHub's half of what waits for the owner. */
export function githubWaiting(pulse: StoredPulse | null): WaitInput['github'] {
  if (!pulse) return null;
  const s = pulse.snapshot;
  const ready = pullViews(pulse).filter((p) => p.state === 'ready').map((p) => ({ number: p.number, title: p.title, url: p.url, at: p.at }));
  return {
    waiting: s.release.waiting ? { title: s.release.waiting.title, url: s.release.waiting.url, at: s.release.waiting.at } : null,
    // A release that stopped matters while nothing newer is under way: a running or waiting one is the next word.
    red: s.release.red && !s.release.running && !s.release.waiting ? { title: s.release.red.title, url: s.release.red.url, at: s.release.red.at } : null,
    ready,
    mainRed: s.main?.ci === 'red' ? { url: s.main.ciUrl, failed: s.main.failed } : null,
  };
}

/** Whether GitHub's word is old enough to say so. */
export const pulseStale = (pulse: StoredPulse | null, nowMs: number): boolean => pulse !== null && nowMs - Date.parse(pulse.snapshot.generatedAt) > PULSE_STALE_MS;
