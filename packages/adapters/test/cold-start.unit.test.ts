import { expect, it, vi } from 'vitest';

/**
 * What a process loads when it imports the adapters (ADR 0021 §7). The web app's proxy and every one of its pages import
 * this package — the proxy through the production start-up check — and a cold process evaluates all of it before its
 * first answer. Playwright (only a receipt's PDF uses it) and the model's SDK (only a question to the model) used to be
 * loaded with it, on every cold start. Each mock below records whether anything imported its package.
 */
const loaded = vi.hoisted(() => new Set<string>());

vi.mock('playwright-core', () => {
  loaded.add('playwright-core');
  return { chromium: { executablePath: () => '', launch: async () => ({}) } };
});
vi.mock('@anthropic-ai/sdk', () => {
  loaded.add('@anthropic-ai/sdk');
  return { default: class {} };
});

it('the adapters and the production contract load neither Playwright nor the model SDK', async () => {
  await import('../src/index.ts');
  await import('../src/production.ts');
  expect([...loaded]).toEqual([]);
});

it('the Chromium printer loads Playwright from its own entry', async () => {
  await import('../src/chromium-pdf.ts');
  expect(loaded.has('playwright-core')).toBe(true);
});
