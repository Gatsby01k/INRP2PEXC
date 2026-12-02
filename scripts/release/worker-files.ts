/**
 * What the worker loads, traced from its entry point through relative imports and workspace packages' `exports`
 * (ADR 0043 §3). A package is a unit to the dependency graph, but not to the worker: it reaches @inrp2p/ui only for
 * number formatting (through reporting), so a change to a button must not stop the worker and ask the owner to
 * approve. Where the trace cannot tell which file a package resolves to, the whole package counts — it errs towards
 * rolling the worker, never towards missing a change.
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import type { WorkerFiles } from './plan.ts';

/** A repository-relative POSIX path to its contents, or null when no such file exists. */
export type ReadFile = (file: string) => string | null;

const SPECIFIERS: readonly RegExp[] = [
  /\bfrom\s*['"]([^'"\n]+)['"]/g,
  /\bimport\s*['"]([^'"\n]+)['"]/g,
  /\bimport\(\s*['"]([^'"\n]+)['"]\s*\)/g,
];
/** Files read beside the code at run time: `new URL('../sql/x.sql', import.meta.url)`. */
const FILE_URL = /new URL\(\s*['"]([^'"\n]+)['"]\s*,\s*import\.meta\.url\s*\)/g;

interface Manifest {
  dir: string;
  exports: unknown;
  main: string | undefined;
}

export const WORKER_ENTRY = 'apps/worker/src/main.ts';

export function traceWorker(read: ReadFile, workspaceDirs: readonly string[], entries: readonly string[] = [WORKER_ENTRY]): WorkerFiles {
  const packages = new Map<string, Manifest>();
  for (const dir of workspaceDirs) {
    const raw = read(`${dir}/package.json`);
    if (raw === null) continue;
    const pkg = JSON.parse(raw) as { name?: string; exports?: unknown; main?: string };
    if (pkg.name) packages.set(pkg.name, { dir, exports: pkg.exports, main: pkg.main });
  }

  const files = new Set<string>();
  const dirs = new Set<string>();
  const seen = new Set<string>();
  const queue = [...entries];

  const resolveFile = (p: string): string => {
    for (const candidate of [p, `${p}.ts`, `${p}.tsx`, `${p}/index.ts`]) if (read(candidate) !== null) return candidate;
    return p;
  };
  const visit = (spec: string, from: string) => {
    if (spec.startsWith('node:')) return;
    if (spec.startsWith('.')) {
      queue.push(resolveFile(path.posix.normalize(path.posix.join(path.posix.dirname(from), spec))));
      return;
    }
    const parts = spec.split('/');
    const name = spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]!;
    const pkg = packages.get(name);
    if (!pkg) return; // a third-party package: its version is in the lockfile, which always counts
    files.add(`${pkg.dir}/package.json`);
    const target = exportTarget(pkg, spec === name ? '.' : `.${spec.slice(name.length)}`);
    if (target) queue.push(resolveFile(path.posix.normalize(path.posix.join(pkg.dir, target))));
    else dirs.add(`${pkg.dir}/`);
  };

  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const source = read(file);
    if (source === null) continue;
    files.add(file);
    if (!/\.(ts|tsx|mts|js|mjs)$/.test(file)) continue;
    for (const re of SPECIFIERS) for (const m of source.matchAll(re)) visit(m[1]!, file);
    for (const m of source.matchAll(FILE_URL)) {
      const p = path.posix.normalize(path.posix.join(path.posix.dirname(file), m[1]!));
      if (p.endsWith('/')) dirs.add(p);
      else files.add(p);
    }
  }
  return { files, dirs: [...dirs].sort() };
}

/** The file a package's `exports` (or `main`) maps a subpath to, or null when it cannot be told. */
function exportTarget(m: Manifest, key: string): string | null {
  const ex = m.exports;
  if (ex === undefined) return key === '.' ? (m.main ?? 'src/index.ts') : key.slice(2);
  if (typeof ex === 'string') return key === '.' ? ex : null;
  if (ex && typeof ex === 'object' && !Array.isArray(ex)) return conditionTarget((ex as Record<string, unknown>)[key]);
  return null;
}

function conditionTarget(v: unknown): string | null {
  if (typeof v === 'string') return v;
  if (v && typeof v === 'object') {
    for (const k of ['node', 'import', 'default']) {
      const t = conditionTarget((v as Record<string, unknown>)[k]);
      if (t) return t;
    }
  }
  return null;
}

/** The trace over a checkout on disk. */
export function traceWorkerAt(root: string): WorkerFiles {
  const read: ReadFile = (file) => {
    const p = path.join(root, file);
    return existsSync(p) && statSync(p).isFile() ? readFileSync(p, 'utf8') : null;
  };
  const workspaceDirs = ['packages', 'apps'].flatMap((d) =>
    existsSync(path.join(root, d)) ? readdirSync(path.join(root, d)).map((p) => `${d}/${p}`) : []);
  return traceWorker(read, workspaceDirs);
}
