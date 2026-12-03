import { sql } from 'kysely';
import type { Executor } from '@inrp2p/db';

/**
 * GitHub's pulse (ADR 0045): what the repository says about itself — a release waiting for the owner's Approve, the pull
 * requests and their checks, the head of main and the commits under it — as `scripts/ops/desk-pulse.ts` reads it in a
 * workflow on main and sends it to the desk with GitHub's OIDC token. The desk keeps only the newest reading.
 *
 * Nothing here is taken on trust because a token was good: every field is checked for its shape and cut to its length
 * before it is stored or shown. The repository is public, so none of it is a secret either.
 */
export type PulseCi = 'green' | 'red' | 'running' | 'none';

export interface PulseCommit {
  readonly sha: string;
  /** The pull request's title for a merge, else the commit's subject. */
  readonly title: string;
  readonly pr: number | null;
}

export interface PulseRun {
  readonly id: number;
  readonly url: string;
  /** What the release carries: the title of main's head when it started. */
  readonly title: string;
  readonly sha: string;
  /** When it started waiting, began, or ended. */
  readonly at: string;
}

export interface PulsePull {
  readonly number: number;
  readonly title: string;
  readonly url: string;
  readonly branch: string;
  readonly draft: boolean;
  /** Labelled to stay out of the next release. */
  readonly held: boolean;
  readonly ci: PulseCi;
  readonly ciUrl: string | null;
  /** The required checks that failed, when `ci` is red. */
  readonly failed: readonly string[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PulseSnapshot {
  readonly v: 1;
  /** When the workflow read GitHub. */
  readonly generatedAt: string;
  readonly repo: string;
  readonly main: { readonly sha: string; readonly ci: PulseCi; readonly ciUrl: string | null; readonly failed: readonly string[] } | null;
  /** main's latest commits, newest first: what is live and what is not yet is read against them. */
  readonly commits: readonly PulseCommit[];
  readonly release: {
    /** Waiting for the owner's Approve. */
    readonly waiting: PulseRun | null;
    /** Started and not yet ended (going live, or the steps before the Approve). */
    readonly running: PulseRun | null;
    /** The newest release that ended red after the last one that went live. */
    readonly red: PulseRun | null;
    /** The newest release that went live. */
    readonly live: PulseRun | null;
  };
  readonly pulls: readonly PulsePull[];
}

const MAX_COMMITS = 40;
const MAX_PULLS = 40;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** A line of text as shown: control characters dropped, whitespace folded, cut. */
const line = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const s = [...v].filter((c) => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127).join('').replace(/\s+/g, ' ').trim();
  return s ? (s.length > max ? `${s.slice(0, max - 1)}…` : s) : null;
};
const sha = (v: unknown): string | null => (typeof v === 'string' && /^[0-9a-f]{40}$/.test(v) ? v : null);
const time = (v: unknown): string | null => (typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
const count = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) && v > 0 ? v : null);
/** Only a link into this repository on GitHub. */
const link = (v: unknown, repo: string): string | null =>
  typeof v === 'string' && v.length <= 300 && v.startsWith(`https://github.com/${repo}/`) && !/[\s"'<>]/.test(v) ? v : null;
const ci = (v: unknown): PulseCi | null => (v === 'green' || v === 'red' || v === 'running' || v === 'none' ? v : null);
const names = (v: unknown): string[] => (Array.isArray(v) ? v.slice(0, 12).map((x) => line(x, 80)).filter((x): x is string => x !== null) : []);

function run(v: unknown, repo: string): PulseRun | null {
  if (!isObject(v)) return null;
  const id = count(v.id);
  const url = link(v.url, repo);
  const s = sha(v.sha);
  const at = time(v.at);
  if (id === null || !url || !s || !at) return null;
  return { id, url, title: line(v.title, 140) ?? s.slice(0, 7), sha: s, at };
}

/** The snapshot as the desk keeps it, or null when it is not one. Unknown fields are dropped. */
export function parsePulse(input: unknown): PulseSnapshot | null {
  if (!isObject(input) || input.v !== 1) return null;
  const repo = typeof input.repo === 'string' && /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(input.repo) ? input.repo : null;
  const generatedAt = time(input.generatedAt);
  if (!repo || !generatedAt || !Array.isArray(input.commits) || !Array.isArray(input.pulls) || !isObject(input.release)) return null;

  let main: PulseSnapshot['main'] = null;
  if (isObject(input.main)) {
    const s = sha(input.main.sha);
    const state = ci(input.main.ci);
    if (!s || !state) return null;
    main = { sha: s, ci: state, ciUrl: link(input.main.ciUrl, repo), failed: names(input.main.failed) };
  } else if (input.main !== null) return null;

  const commits: PulseCommit[] = [];
  for (const c of input.commits.slice(0, MAX_COMMITS)) {
    if (!isObject(c)) return null;
    const s = sha(c.sha);
    if (!s) return null;
    commits.push({ sha: s, title: line(c.title, 140) ?? s.slice(0, 7), pr: count(c.pr) });
  }

  const pulls: PulsePull[] = [];
  for (const p of input.pulls.slice(0, MAX_PULLS)) {
    if (!isObject(p)) return null;
    const number = count(p.number);
    const url = link(p.url, repo);
    const state = ci(p.ci);
    const createdAt = time(p.createdAt);
    const updatedAt = time(p.updatedAt);
    if (number === null || !url || !state || !createdAt || !updatedAt) return null;
    pulls.push({
      number,
      title: line(p.title, 140) ?? `#${number}`,
      url,
      branch: line(p.branch, 120) ?? '',
      draft: p.draft === true,
      held: p.held === true,
      ci: state,
      ciUrl: link(p.ciUrl, repo),
      failed: names(p.failed),
      createdAt,
      updatedAt,
    });
  }

  const r = input.release;
  return {
    v: 1,
    generatedAt,
    repo,
    main,
    commits,
    release: { waiting: run(r.waiting, repo), running: run(r.running, repo), red: run(r.red, repo), live: run(r.live, repo) },
    pulls,
  };
}

export interface StoredPulse {
  readonly snapshot: PulseSnapshot;
  readonly receivedAt: string;
  readonly workflow: string;
  readonly runId: string;
}

/**
 * Keeps a reading unless the desk already holds a newer one: two runs may answer in either order, and the one that read
 * GitHub later is the truth. `false` when it was older and nothing changed.
 */
export async function recordGithubPulse(ex: Executor, input: { snapshot: PulseSnapshot; workflow: string; runId: string }): Promise<boolean> {
  const r = await sql<{ id: number }>`
    insert into github_pulse (id, snapshot, generated_at, workflow, run_id)
    values (1, ${JSON.stringify(input.snapshot)}::jsonb, ${input.snapshot.generatedAt}::timestamptz, ${input.workflow.slice(0, 300)}, ${input.runId}::bigint)
    on conflict (id) do update
       set snapshot = excluded.snapshot, generated_at = excluded.generated_at, received_at = statement_timestamp(),
           workflow = excluded.workflow, run_id = excluded.run_id
     where github_pulse.generated_at < excluded.generated_at
    returning id`.execute(ex);
  return r.rows.length > 0;
}

/** The newest reading, checked again as it is read (a stored row from an older shape reads as none). */
export async function githubPulse(ex: Executor): Promise<StoredPulse | null> {
  const row = await ex.selectFrom('github_pulse').select(['snapshot', 'received_at', 'workflow', 'run_id']).where('id', '=', 1).executeTakeFirst();
  if (!row) return null;
  const snapshot = parsePulse(row.snapshot);
  return snapshot ? { snapshot, receivedAt: row.received_at.toISOString(), workflow: row.workflow, runId: String(row.run_id) } : null;
}
