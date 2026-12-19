/**
 * The release jobs' contact with the outside world (ADR 0043): processes, AWS, GitHub, Vercel, Telegram, and the job's
 * outputs. The repository is public, so its Actions logs are too: nothing here prints a secret, a command line (a
 * token may be on it), a database URL or a worker log — only what a step did and, on failure, the tool's own last line.
 */
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { uploadIgnoreRules } from './plan.ts';

export function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

export function optionalEnv(name: string): string | null {
  return process.env[name] || null;
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export interface Exec {
  code: number;
  stdout: string;
  stderr: string;
}

/** Runs a program without a shell and keeps its output to itself; the caller decides what is safe to show. */
export function exec(cmd: string, args: readonly string[], opts: { env?: NodeJS.ProcessEnv; cwd?: string } = {}): Promise<Exec> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { env: opts.env ?? process.env, cwd: opts.cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d: Buffer) => { stdout += d.toString(); });
    child.stderr.on('data', (d: Buffer) => { stderr += d.toString(); });
    child.on('error', (e) => resolve({ code: 127, stdout, stderr: `${stderr}${e.message}` }));
    child.on('close', (code) => resolve({ code: code ?? 1, stdout, stderr }));
  });
}

/** The last line a tool printed, short — enough to say why it failed, never its whole output. */
export function lastLine(text: string): string {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  return (lines.at(-1) ?? '').slice(0, 300);
}

/** Runs a program and returns its output, or throws naming the program and its first argument only. */
export async function sh(cmd: string, args: readonly string[], opts: { env?: NodeJS.ProcessEnv; cwd?: string } = {}): Promise<string> {
  const r = await exec(cmd, args, opts);
  if (r.code !== 0) throw new Error(`${cmd} ${args.slice(0, 2).join(' ')} failed (${r.code}): ${lastLine(r.stderr) || lastLine(r.stdout)}`);
  return r.stdout;
}

export const git = async (...args: string[]) => (await sh('git', args)).trim();

/** A commit this checkout has, by full id; null when it does not exist here. */
export async function commitOf(ref: string): Promise<string | null> {
  const r = await exec('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
  return r.code === 0 ? r.stdout.trim() : null;
}

export async function changedFiles(from: string, to: string): Promise<string[]> {
  return (await git('diff', '--name-only', '--no-renames', from, to)).split('\n').filter(Boolean);
}

export async function fileAt(sha: string, file: string): Promise<string | null> {
  const r = await exec('git', ['show', `${sha}:${file}`]);
  return r.code === 0 ? r.stdout : null;
}

/**
 * A checkout's files as `vercel deploy` would upload them, packed into one gzipped tar in `dir`: its tracked files, less
 * what Vercel never uploads and what `.vercelignore` leaves out (the same gitignore rules, applied by git itself).
 */
export async function packSource(dir: string, cwd = process.cwd()): Promise<{ files: string[]; archive: Buffer }> {
  const rules = path.join(dir, 'ignore');
  const vercelignore = path.join(cwd, '.vercelignore');
  writeFileSync(rules, uploadIgnoreRules(existsSync(vercelignore) ? readFileSync(vercelignore, 'utf8') : ''));
  const list = async (...args: string[]) => (await sh('git', ['ls-files', '-z', ...args], { cwd })).split('\0').filter(Boolean);
  const ignored = new Set(await list('--cached', '--ignored', `--exclude-from=${rules}`));
  const files = (await list()).filter((f) => !ignored.has(f));
  if (files.length === 0) throw new Error('nothing to upload: the checkout has no files');
  const names = path.join(dir, 'files');
  const archive = path.join(dir, 'source.tgz');
  writeFileSync(names, files.map((f) => `${f}\0`).join(''));
  await sh('tar', ['--create', '--gzip', '--file', archive, '--no-recursion', '--null', '--files-from', names], { cwd });
  return { files, archive: readFileSync(archive) };
}

export const AWS_REGION = process.env.AWS_REGION || 'us-east-1';

/** An AWS CLI call with JSON output (credentials come from the job's OIDC role). */
export async function aws<T = unknown>(...args: string[]): Promise<T> {
  const out = await sh('aws', [...args, '--region', AWS_REGION, '--output', 'json']);
  return (out.trim() ? JSON.parse(out) : null) as T;
}

/** An AWS CLI call whose failure is an answer, not an error (a waiter that ends in failure, say). */
export async function awsTry(...args: string[]): Promise<Exec> {
  return exec('aws', [...args, '--region', AWS_REGION, '--output', 'json']);
}

export async function githubApi<T = unknown>(path: string): Promise<T> {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: { authorization: `Bearer ${env('GITHUB_TOKEN')}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28' },
  });
  if (!res.ok) throw new Error(`GitHub ${path.split('?')[0]} answered ${res.status}`);
  return (await res.json()) as T;
}

export interface VercelDeployment {
  id: string;
  url: string;
  readyState?: string;
  readySubstate?: string;
  target?: string | null;
  inspectorUrl?: string | null;
  meta?: Record<string, string>;
  gitSource?: { sha?: string } | null;
  createdAt?: number;
  errorCode?: string | null;
  errorMessage?: string | null;
  /** false: Vercel puts it on no domain when it is ready (a staged production deployment). */
  autoAssignCustomDomains?: boolean;
}

/** Vercel's REST API for the team the project belongs to. */
export async function vercelApi<T = unknown>(method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown): Promise<{ status: number; data: T }> {
  const url = new URL(`https://api.vercel.com${path}`);
  url.searchParams.set('slug', env('RELEASE_VERCEL_SCOPE'));
  const init: RequestInit = { method, headers: { authorization: `Bearer ${env('VERCEL_TOKEN')}`, 'content-type': 'application/json' } };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await fetch(url, init);
  const text = await res.text();
  let data: unknown;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text.slice(0, 200) }; }
  return { status: res.status, data: data as T };
}

/**
 * One file into the team's Vercel file store (`POST /v2/files`), addressed by its SHA-1 and sent as `vercel deploy`
 * sends it. A server error or a dropped connection is tried again (three times in all); a refusal is the answer.
 */
export async function vercelUpload(sha: string, data: Uint8Array): Promise<{ status: number; message: string | null }> {
  const url = new URL('https://api.vercel.com/v2/files');
  url.searchParams.set('slug', env('RELEASE_VERCEL_SCOPE'));
  let last = { status: 0, message: null as string | null };
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${env('VERCEL_TOKEN')}`,
          'content-type': 'application/octet-stream',
          'x-now-digest': sha,
          'x-now-size': String(data.byteLength),
        },
        body: data,
        signal: AbortSignal.timeout(120_000),
      });
      const text = await res.text();
      let message: string | null = null;
      try { message = (JSON.parse(text) as { error?: { message?: string } } | null)?.error?.message ?? null; } catch { message = text.slice(0, 200) || null; }
      last = { status: res.status, message };
      if (res.status < 500) return last;
    } catch (e) {
      last = { status: 0, message: e instanceof Error ? e.message : String(e) };
    }
    if (attempt < 3) await sleep(5_000 * attempt);
  }
  return last;
}

/** The deployment a production host serves now (an alias resolves to its deployment). */
export async function servedDeployment(host: string): Promise<VercelDeployment> {
  const r = await vercelApi<VercelDeployment & { error?: { message?: string } }>('GET', `/v13/deployments/${encodeURIComponent(host)}?withGitRepoInfo=true`);
  if (r.status !== 200 || !r.data?.id) throw new Error(`Vercel did not say what ${host} serves (${r.status}${r.data?.error?.message ? `: ${r.data.error.message}` : ''})`);
  return r.data;
}

/** The commit a deployment was built from: this pipeline's own mark first, then Git's. */
export function deploymentCommit(d: VercelDeployment): string | null {
  return d.meta?.release || d.meta?.githubCommitSha || d.gitSource?.sha || null;
}

/** Whether a host answers ready (200 from /api/health/ready), trying a few times: a cold start takes seconds. */
export async function hostReady(host: string, attempts = 4, pauseMs = 5_000): Promise<boolean> {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(`https://${host}/api/health/ready`, { headers: { 'cache-control': 'no-cache', 'user-agent': 'inrp2p-release' }, signal: AbortSignal.timeout(20_000) });
      await res.body?.cancel();
      if (res.status === 200) return true;
    } catch {
      // a timeout or a reset: tried again below
    }
    if (i < attempts - 1) await sleep(pauseMs);
  }
  return false;
}

export async function allReady(hosts: readonly string[], attempts?: number): Promise<{ ok: boolean; down: string[] }> {
  const results = await Promise.all(hosts.map(async (h) => ({ h, ok: await hostReady(h, attempts) })));
  const down = results.filter((r) => !r.ok).map((r) => r.h);
  return { ok: down.length === 0, down };
}

/** A step output for later jobs (multi-line safe). */
export function setOutput(name: string, value: string | number | boolean): void {
  const file = process.env.GITHUB_OUTPUT;
  const v = String(value);
  if (!file) {
    console.log(`[output] ${name}=${v}`);
    return;
  }
  const delimiter = `EOF_${randomBytes(8).toString('hex')}`;
  appendFileSync(file, `${name}<<${delimiter}\n${v}\n${delimiter}\n`);
}

export function summary(markdown: string): void {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) appendFileSync(file, `${markdown}\n`);
  else console.log(markdown);
}

export function runUrl(): string {
  return `${process.env.GITHUB_SERVER_URL ?? 'https://github.com'}/${process.env.GITHUB_REPOSITORY ?? ''}/actions/runs/${process.env.GITHUB_RUN_ID ?? ''}`;
}

/** The event that started the workflow (workflow_run or workflow_dispatch). */
export function eventPayload<T>(): T {
  return JSON.parse(readFileSync(env('GITHUB_EVENT_PATH'), 'utf8')) as T;
}

/** A message to the owner's Telegram. Never throws: a release must not fail because a message did not go out. */
export async function telegram(text: string): Promise<boolean> {
  const token = optionalEnv('RELEASE_TELEGRAM_BOT_TOKEN');
  const chat = optionalEnv('RELEASE_TELEGRAM_CHAT_ID');
  if (!token || !chat) {
    console.log('Telegram is not set up for releases (RELEASE_TELEGRAM_BOT_TOKEN, RELEASE_TELEGRAM_CHAT_ID); the message is in the summary.');
    summary(`> ${text.replaceAll('\n', '\n> ')}`);
    return false;
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text, link_preview_options: { is_disabled: true } }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) console.log(`Telegram answered ${res.status}`);
    summary(`> ${text.replaceAll('\n', '\n> ')}`);
    return res.ok;
  } catch {
    // Not sent: the message stays where the owner is sent to look when Telegram is silent (the run's summary).
    console.log('Telegram did not answer');
    summary(`> ${text.replaceAll('\n', '\n> ')}`);
    return false;
  }
}

/** Runs a job's main and turns an uncaught failure into a failed step whose message is safe to show. */
export function main(fn: () => Promise<void>): void {
  fn().catch((e: unknown) => {
    console.error(`::error::${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  });
}
