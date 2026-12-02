import { expect, it, vi } from 'vitest';

/**
 * Enqueueing is a row in a transaction; it needs nothing of graphile-worker's own library, which brings the TypeScript
 * compiler with it (cosmiconfig). Every process that enqueues imports this package — the web app's pages among them — so
 * the installer, the migrator's alone, lives at '@inrp2p/outbox/install' (ADR 0021 §7).
 */
const loaded = vi.hoisted(() => new Set<string>());

vi.mock('graphile-worker', () => {
  loaded.add('graphile-worker');
  return { runMigrations: async () => {} };
});

it('enqueueing loads no part of graphile-worker', async () => {
  const outbox = await import('../src/index.ts');
  expect(typeof outbox.enqueueOutbox).toBe('function');
  expect([...loaded]).toEqual([]);
});

it('the installer does, from its own entry', async () => {
  const install = await import('../src/install.ts');
  expect(typeof install.installQueue).toBe('function');
  expect(loaded.has('graphile-worker')).toBe(true);
});
