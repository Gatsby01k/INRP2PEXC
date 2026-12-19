import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { type TestDatabase, createTestDatabase } from '@inrp2p/db/testing';

/**
 * Security gate (SECURITY §7, §10): a public lookup that reads the database for anyone answers only so many times
 * before it tells the caller to wait — from one address, and from everyone together — so a scan of names cannot run
 * the database for us. The desk-name route is called as Next calls it; the request's host and address are this test's.
 */
const at = vi.hoisted(() => ({ db: null as unknown, ip: '203.0.113.7' }));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ host: 'inrp2p.test', 'x-forwarded-for': at.ip }) }));
vi.mock('../src/server/runtime.ts', () => ({ getRuntime: () => ({ hosts: { deskHost: 'desk.inrp2p.test', appHost: 'app.inrp2p.test', publicHost: 'inrp2p.test' } }) }));
vi.mock('../src/server/database.ts', () => ({ appDatabase: () => at.db }));

const { GET } = await import('../src/app/api/desk-name/route.ts');
const ask = (name: string) => GET(new Request(`https://inrp2p.test/api/desk-name?name=${name}`));
const WINDOW = 600;

/** The counts run in ten-minute windows: start a test well inside one, so its count is not cut in two. */
async function wellInsideAWindow(): Promise<void> {
  const into = (Date.now() / 1000) % WINDOW;
  if (into > WINDOW - 30) await new Promise((r) => setTimeout(r, (WINDOW - into + 1) * 1000));
}

let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase('limits');
  at.db = t.app;
}, 120_000);
afterAll(async () => t.close());

describe('security gate: public lookups that read the database', () => {
  it('one address is answered 120 times in ten minutes, then told to wait; another address is still answered', async () => {
    await wellInsideAWindow();
    at.ip = '203.0.113.7';
    for (let i = 0; i < 120; i += 1) expect((await ask(`sharma-${i}`)).status).toBe(200);
    const refused = await ask('sharma-otc');
    expect(refused.status).toBe(429);
    expect(refused.headers.get('retry-after')).toBe(String(WINDOW));
    expect(refused.headers.get('cache-control')).toBe('no-store');
    expect(await refused.json()).toMatchObject({ state: null, suggestion: null });
    at.ip = '198.51.100.9';
    expect((await ask('sharma-otc')).status).toBe(200);
  }, 90_000);

  it('everyone together is answered 3,000 times in ten minutes, then every address is told to wait', async () => {
    await wellInsideAWindow();
    const everyone = `desk_name_all:${createHash('sha256').update('all').digest('hex')}`;
    await t.ownerPool.query(
      `insert into rate_limit_counter (bucket, window_start, hits)
       values ($1, to_timestamp(floor(extract(epoch from statement_timestamp()) / $2) * $2), 3000)
       on conflict (bucket, window_start) do update set hits = 3000`,
      [everyone, WINDOW],
    );
    at.ip = '192.0.2.44';
    expect((await ask('verma-otc')).status).toBe(429);
  }, 90_000);
});
