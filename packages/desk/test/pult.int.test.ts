import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'kysely';
import { isDomainError } from '@inrp2p/kernel';
import { runAs } from '@inrp2p/identity/testing';
import { setClientTestAccount } from '@inrp2p/clients';
import { openCase } from '@inrp2p/robot';
import { countingDb } from '@inrp2p/db/testing';
import { githubPulse, parsePulse, pultFacts, recordGithubPulse } from '../src/index.ts';
import type { PulseSnapshot } from '../src/index.ts';
import { applyAs, traderClient } from '../../../test/integration/traders-world.ts';
import { type RailsWorld, completeDeal, createRailsWorld, railsTrade, railsTrader } from '../../../test/integration/rails-world.ts';

/** ADR 0045: the Pult's facts — who waits, the real business with test accounts left out — and GitHub's pulse kept newest. */

let w: RailsWorld;
let trader: Awaited<ReturnType<typeof railsTrader>>;

beforeAll(async () => {
  w = await createRailsWorld('desk_pult');
  trader = await railsTrader(w, 'Malabar Desk', {
    buy: { capacity: '500000000', rate: '103.00', min: '100', max: '500000000' },
    sell: { capacity: '5000000', rate: '105.00', min: '1', max: '5000000' },
  });
});
afterAll(async () => w.close());

const mark = (clientId: string, testAccount: boolean, by = w.owner) =>
  runAs(w.app, setClientTestAccount(by.actor), by.ref, 'client.set_test_account', { clientId, testAccount, reason: testAccount ? 'the owner’s own account' : 'a real person trades on it' });

describe('pultFacts: the real business', () => {
  it('counts a real trader, a real deal and a client asking', async () => {
    const before = await pultFacts(w.app);
    const trade = await railsTrade(w, trader, { direction: 'SELL_USDT', amount: '200', clientRate: '102.000000', plannedClientRate: '102.000000' });
    await completeDeal(w, trader, trade);
    const after = await pultFacts(w.app);
    expect(after.real.traders).toBe(1);
    expect(after.real.dealsWeek).toBe(before.real.dealsWeek + 1);
    expect(after.real.dealsEver).toBe(before.real.dealsEver + 1);
    expect(after.real.askingWeek).toBeGreaterThanOrEqual(1);
    expect(after.test).toEqual({ accounts: 0, traders: 0, trashed: 0 });
  });

  it('leaves a test account out: its traders, its deals on either side, and its requests', async () => {
    const real = await pultFacts(w.app);
    await mark(trader.clientId, true);
    const traderTest = await pultFacts(w.app);
    expect(traderTest.real.traders).toBe(real.real.traders - 1);
    // The deal's client is real, but its trader is a test account: not a real deal.
    expect(traderTest.real.dealsEver).toBe(real.real.dealsEver - 1);
    expect(traderTest.test).toEqual({ accounts: 1, traders: 1, trashed: 0 });

    await mark(trader.clientId, false);
    await mark(w.clientId, true);
    const clientTest = await pultFacts(w.app);
    expect(clientTest.real.dealsEver).toBe(real.real.dealsEver - 1);
    expect(clientTest.real.askingWeek).toBe(real.real.askingWeek - 1);
    expect(clientTest.real.traders).toBe(real.real.traders);
    await mark(w.clientId, false);
    expect((await pultFacts(w.app)).real).toEqual(real.real);
  });

  it('reads in one statement', async () => {
    const counted = countingDb(w.t.appPool);
    counted.reset();
    await pultFacts(counted.db);
    expect(counted.statements).toHaveLength(1);
  });
});

describe('pultFacts: who waits', () => {
  it('names the oldest question Bhai passed on, and the oldest trader application', async () => {
    const asker = await traderClient(w, 'Kerala Exchange');
    await openCase(w.app, { userId: asker.admin.userId, clientId: asker.clientId, channel: 'APP', telegramChatId: null, question: 'Where is my money?', context: {} });
    await applyAs(w, asker.admin, { offersBuy: true, offersSell: false, typicalInr: '1000000', bankAccountId: asker.bankAccountId, walletId: asker.walletId });
    const f = await pultFacts(w.app);
    expect(f.bhai.open).toBeGreaterThanOrEqual(1);
    expect(f.bhai.oldest?.who).toBe('Kerala Exchange');
    expect(f.bhai.oldest?.ref).toMatch(/\S/);
    expect(f.applications.open).toBeGreaterThanOrEqual(1);
    expect(f.applications.oldest).toMatchObject({ who: 'Kerala Exchange', test: false });
  });

  it('says what the worker runs and when it beat', async () => {
    await sql`insert into worker_heartbeat (worker_id, started_at, beat_at, release) values ('pult-test', now() - interval '1 hour', now() + interval '1 minute', '66c0fc0')`.execute(w.t.owner);
    const f = await pultFacts(w.app);
    expect(f.worker?.release).toBe('66c0fc0');
    expect(Date.parse(f.worker!.beatAt)).toBeGreaterThan(Date.now());
  });
});

describe('client.set_test_account', () => {
  it('marks and clears, with an audit event each way, and says when nothing changed', async () => {
    const c = await traderClient(w, 'Goa Rupee House');
    expect(await mark(c.clientId, true)).toEqual({ changed: true });
    expect(await mark(c.clientId, true)).toEqual({ changed: false });
    expect(await mark(c.clientId, false)).toEqual({ changed: true });
    const audit = await w.app.selectFrom('audit_event').select(['action', 'after']).where('entity_id', '=', c.clientId).where('action', 'in', ['client.marked_test', 'client.marked_real']).orderBy('seq').execute();
    expect(audit.map((a) => a.action)).toEqual(['client.marked_test', 'client.marked_real']);
    expect(JSON.stringify(audit[0]!.after)).toContain('the owner’s own account');
  });

  it('needs client:manage and a reason', async () => {
    const c = await traderClient(w, 'Pune Forex');
    const refused = await runAs(w.app, setClientTestAccount(w.settlementOp.actor), w.settlementOp.ref, 'client.set_test_account', { clientId: c.clientId, testAccount: true, reason: 'test' }).catch((e: unknown) => e);
    expect(isDomainError(refused) && refused.code).toBe('FORBIDDEN');
    const noReason = await runAs(w.app, setClientTestAccount(w.owner.actor), w.owner.ref, 'client.set_test_account', { clientId: c.clientId, testAccount: true, reason: ' ' }).catch((e: unknown) => e);
    expect(isDomainError(noReason) && noReason.code).toBe('INVALID_ARGUMENT');
  });
});

describe("GitHub's pulse", () => {
  const sha = (n: number) => n.toString(16).padStart(40, 'b');
  const pulse = (at: string, title: string): PulseSnapshot => parsePulse({
    v: 1,
    generatedAt: at,
    repo: 'Gatsby01k/INRP2PEXC',
    main: { sha: sha(1), ci: 'green', ciUrl: 'https://github.com/Gatsby01k/INRP2PEXC/actions/runs/1', failed: [] },
    commits: [{ sha: sha(1), title, pr: 113 }],
    release: { waiting: null, running: null, red: null, live: null },
    pulls: [],
  })!;

  it('keeps the newest reading, whichever arrives last', async () => {
    expect(await githubPulse(w.app)).toBeNull();
    expect(await recordGithubPulse(w.app, { snapshot: pulse('2026-12-03T05:00:00.000Z', 'second'), workflow: 'Gatsby01k/INRP2PEXC/.github/workflows/desk-pulse.yml@refs/heads/main', runId: '2' })).toBe(true);
    expect(await recordGithubPulse(w.app, { snapshot: pulse('2026-12-03T04:59:00.000Z', 'first'), workflow: 'x', runId: '1' })).toBe(false);
    const read = await githubPulse(w.app);
    expect(read?.snapshot.commits[0]?.title).toBe('second');
    expect(read?.runId).toBe('2');
    expect(await recordGithubPulse(w.app, { snapshot: pulse('2026-12-03T05:01:00.000Z', 'third'), workflow: 'Gatsby01k/INRP2PEXC/.github/workflows/release.yml@refs/heads/main', runId: '3' })).toBe(true);
    expect((await githubPulse(w.app))?.snapshot.commits[0]?.title).toBe('third');
  });

  it('is one row, and only that row', async () => {
    const insert = sql`insert into github_pulse (id, snapshot, generated_at, workflow, run_id) values (2, '{}'::jsonb, now(), 'x', 1)`.execute(w.app);
    await expect(insert).rejects.toThrow();
  });
});
