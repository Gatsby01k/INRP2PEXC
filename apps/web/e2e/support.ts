import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { type Locator, type Page, expect } from '@playwright/test';
import { sql } from 'kysely';
import { Money, Rate } from '@inrp2p/kernel';
import { type Db, createDb, createPool } from '@inrp2p/db';
import { QuorumChainVerifier } from '@inrp2p/adapters';
import { FAKE_USDT_CONTRACT, FakeNotificationAdapter, FakeTronChain, FakeTronProvider } from '@inrp2p/adapters/testing';
import { addBankAccount, createClient } from '@inrp2p/clients';
import { executeCommand } from '@inrp2p/commands';
import type { DomainCommand, OperatorActor } from '@inrp2p/identity';
import { currentPricingPolicy, setPricingPolicy } from '@inrp2p/pricing';
import {
  acceptanceCodeHandler, createQuote, createQuoteLink, createRequest, currentPeerPolicy, deliverAcceptanceCode, runMarketReferenceRefresh, runWaitingSweep, sendQuote, setPeerPolicy, withdrawRequest,
} from '@inrp2p/quotes';
import { acceptOrder, assignRequest, submitOrderPayment, updateBlock } from '@inrp2p/traders';
import { acknowledgedSignalHandler, clientNotificationHandler } from '@inrp2p/notifications';
import { receiptHandler } from '@inrp2p/reporting';
import { dispatchOutbox } from '@inrp2p/outbox';
import { runTronConfirm, runTronScan } from '@inrp2p/scanner';
import { deskBaseUrl, surfacePorts } from '../harness/desk-server.ts';
import { OTP_SINK_FILE } from './global-setup.ts';
import { type E2EOperator, type E2EState, STATE_FILE, asClient, e2eFieldProtector, totpFor } from './world.ts';

export const state = (): E2EState => JSON.parse(readFileSync(STATE_FILE, 'utf8')) as E2EState;

let db: Db | undefined;
export function appDb(): Db {
  if (!db) db = createDb(createPool({ connectionString: state().databaseUrl, applicationName: 'inrp2p-e2e-harness' }));
  return db;
}

/**
 * A TOTP code this run has not used yet.
 *
 * An authenticator code is single-use: Better Auth remembers the last one it accepted and refuses it again, as
 * it must. A suite that verifies several times inside one 30-second window would otherwise hand over a code
 * that was already spent and read the refusal as a product failure. So the harness waits for the window to
 * roll rather than pretending the code is fresh — which is exactly what a person with a phone would do.
 */
const lastCode = new Map<string, string>();
export async function freshTotp(secret: string): Promise<string> {
  let code = await totpFor(secret);
  while (lastCode.get(secret) === code) {
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    code = await totpFor(secret);
  }
  lastCode.set(secret, code);
  return code;
}

/**
 * Clears the throttle counters of signing in: Better Auth's, and the way in's own.
 *
 * The desk rate-limits authentication hard on purpose: five TOTP verifications per five minutes, five sign-ins
 * per fifteen (SECURITY §2.1). That rule is right, and it is tested where it belongs — in the identity suite,
 * against the counter itself. What it is not built for is a harness that compresses a day of desk work into two
 * minutes: four scenarios back to back spend a real operator's whole hour of verifications in one run, and the
 * refusal that follows says nothing about the product. So the harness resets the counter between scenarios, the
 * way real time would, and changes no rule to do it.
 */
export async function resetAuthThrottle(): Promise<void> {
  // Better Auth owns this table, so it is not in the domain's schema type; a raw statement is the honest way
  // to say "this belongs to the auth library, and the harness is only clearing its clock".
  await sql`delete from auth_rate_limit`.execute(appDb());
  // The way in counts before Better Auth is reached: ten starts per caller and five per address in ten minutes
  // (`startAccess`, SECURITY §7) — and every browser of a run is the one caller. The codes themselves are counted per
  // address and per session too (`client_otp_*`, `step_up_send_session`, `add_email_send_*`), and a run reuses its people.
  await sql`delete from rate_limit_counter where bucket like 'client_access%' or bucket like 'trader_access%' or bucket like 'client_otp%' or bucket like 'step_up_send%' or bucket like 'add_email_send%'`.execute(appDb());
}

/** Signs in through the real form: password, then the authenticator code (SECURITY §2.1). */
export async function signIn(page: Page, who: E2EOperator): Promise<void> {
  await resetAuthThrottle();
  await page.goto('/sign-in');
  await page.getByLabel('Work email').fill(who.email);
  await page.getByLabel('Password').fill(who.password);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Authenticator code').fill(await freshTotp(who.totpSecret));
  await page.getByRole('button', { name: 'Verify and open the desk' }).click();
  // Exact: the sign-in page's own heading ("Sign in to the desk") contains the word, which a substring match would accept.
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible();
}

/**
 * Tabs forward until the given control has focus. A keyboard-only run must not teleport focus with `.focus()`:
 * if the desk's tab order cannot reach a control, the operator cannot either, and the run should fail.
 */
export async function pressUntilFocused(page: Page, target: Locator, maxPresses = 40): Promise<void> {
  await expect(target).toBeVisible();
  for (let i = 0; i < maxPresses; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

/** Answers the step-up dialog the desk raises for a ⧗ action, and fails if it was never raised. */
export async function stepUp(page: Page, who: E2EOperator, opts: { keyboard?: boolean } = {}): Promise<void> {
  const dialog = page.getByRole('dialog', { name: 'Verify to continue' });
  await expect(dialog).toBeVisible();
  const code = await freshTotp(who.totpSecret);
  if (opts.keyboard) {
    await pressUntilFocused(page, dialog.getByLabel('Authenticator code'));
    await page.keyboard.type(code);
    await pressUntilFocused(page, dialog.getByRole('button', { name: 'Verify and confirm' }));
    await page.keyboard.press('Enter');
  } else {
    await dialog.getByLabel('Authenticator code').fill(code);
    await dialog.getByRole('button', { name: 'Verify and confirm' }).click();
  }
  await expect(dialog).toBeHidden();
}

/**
 * Ages every step-up verification past its window (SECURITY §2.1, `STEP_UP_MAX_AGE_SECONDS`). Signing in
 * verifies TOTP, so without this the whole demo would sit inside one ten-minute window and never exercise the
 * re-verification path. Moving the clock is the harness's job; the desk's own rule is left untouched.
 */
export async function expireStepUp(): Promise<void> {
  await appDb()
    .updateTable('step_up_verification')
    .set({ verified_at: new Date(Date.now() - 3_600_000) })
    .execute();
}

/** The client sends the USDT, and the scanner does what it does in production: detect, then confirm. */
export async function clientSendsUsdt(tradeId: string, amount: string): Promise<void> {
  const chain = new FakeTronChain({ tokenContract: FAKE_USDT_CONTRACT });
  const primary = new FakeTronProvider('e2e-node-a', chain);
  const secondary = new FakeTronProvider('e2e-node-b', chain);
  const deps = {
    chain: new QuorumChainVerifier({ providers: [primary, secondary], tokenContract: FAKE_USDT_CONTRACT }),
    providers: [primary, secondary],
    scanner: { scanner: `e2e_${Date.now()}` },
  };
  const address = await appDb()
    .selectFrom('deposit_assignment as a')
    .innerJoin('deposit_address as d', 'd.id', 'a.deposit_address_id')
    .select('d.address')
    .where('a.trade_id', '=', tradeId)
    .executeTakeFirstOrThrow();
  chain.add({ to: address.address, amountMinor: Money.parse(amount, 'USDT').minor });
  chain.solidifyAll();
  await runTronScan(appDb(), deps);
  await runTronConfirm(appDb(), deps);
}

export async function tradeState(tradeId: string): Promise<string> {
  const r = await appDb().selectFrom('trade').select('lifecycle_state').where('id', '=', tradeId).executeTakeFirstOrThrow();
  return r.lifecycle_state;
}

/* ------------------------------------------------------------------ *
 * Phase 7: the client product                                         *
 * ------------------------------------------------------------------ */

/** The three origins the run browses. One address, three ports, three surfaces (see `harness/desk-server.ts`). */
const PORTS = surfacePorts(Number.parseInt(process.env.E2E_PORT ?? '3210', 10));
export const appBaseUrl = (): string => deskBaseUrl(PORTS.app);
export const linkBaseUrl = (): string => deskBaseUrl(PORTS.public);
/** The desk's own origin, for the specs that check all three surfaces rather than working inside one. */
export const operatorBaseUrl = (): string => deskBaseUrl(PORTS.desk);

/** A server-side operator session with a fresh step-up, for the desk-side steps a client journey depends on. */
async function operatorSession(who: E2EOperator): Promise<{ actor: OperatorActor; ref: { type: 'USER'; id: string; surface: 'OPERATOR'; sessionId: string } }> {
  const user = await appDb().selectFrom('auth_user').select('id').where('email', '=', who.email).executeTakeFirstOrThrow();
  const session = await appDb()
    .insertInto('auth_session')
    .values({ expires_at: new Date(Date.now() + 3_600_000), token: randomUUID(), created_at: new Date(), updated_at: new Date(), user_id: user.id, surface: 'OPERATOR' })
    .returning('id')
    .executeTakeFirstOrThrow();
  await sql`insert into step_up_verification (user_id, session_id, method, verified_at) values (${user.id}, ${session.id}, 'TOTP', statement_timestamp())`.execute(appDb());
  return {
    actor: { kind: 'OPERATOR', userId: user.id, sessionId: session.id, roles: [...who.roles], grants: [] },
    ref: { type: 'USER', id: user.id, surface: 'OPERATOR', sessionId: session.id },
  };
}

async function asOperator<P, R>(who: E2EOperator, def: (o: Awaited<ReturnType<typeof operatorSession>>) => DomainCommand<P, R>, name: string, payload: P): Promise<R> {
  const o = await operatorSession(who);
  const out = await executeCommand(appDb(), def(o), { name, actor: o.ref, payload, idempotencyKey: randomUUID(), financial: true });
  return out.result;
}

/** A client of a spec's own, added by the desk's owner through the real command, so the world's client stays as it is. */
export async function deskAddsClient(displayName: string): Promise<string> {
  const out = await asOperator(state().owner, (o) => createClient(o.actor), 'client.create', {
    legalName: `${displayName} Private Limited`, displayName, type: 'COMPANY' as const, typicalDirection: 'BUY_USDT' as const,
  });
  return out.clientId;
}

/** Another bank account for the world's client, added by the desk's owner through the real command. Returns its id. */
export async function deskAddsBankAccount(accountNumber: string): Promise<string> {
  const s = state();
  const out = await asOperator(s.owner, (o) => addBankAccount(o.actor, e2eFieldProtector()), 'client_bank.add', {
    clientId: s.clientId, holderName: 'Acme Pay Private Limited', bankName: 'ICICI Bank', ifsc: 'ICIC0001234', accountNumber, railPreferences: ['IMPS'] as const,
  });
  return out.bankAccountId;
}

/**
 * ADR 0025, 0028: the desk's owner switches automatic prices on, or off again — the real command, so the next request is
 * handled by it. On reads the market first, the way the worker does: automatic prices are refused while
 * there is nothing to bound them by. The reading stays in the world for as long as the policy calls it fresh, so a spec
 * that does this runs after the ones that read that world as it was seeded (`playwright.config.ts`).
 */
export async function deskSetsAutomaticPrices(on: boolean): Promise<void> {
  const micro = (rate: string) => Rate.parse(rate, 'ROUTE').micro;
  if (on) await runMarketReferenceRefresh(appDb(), async () => ({ bidMicro: micro('101.00'), askMicro: micro('102.00'), source: 'market: e2e books' }));
  const policy = await currentPricingPolicy(appDb());
  await asOperator(state().owner, (o) => setPricingPolicy(o.actor), 'pricing.set_policy', {
    expectedPolicyId: policy.id, autoQuote: on, reason: on ? 'automatic prices on for this test' : 'automatic prices off again after the test',
  });
}

/**
 * ADR 0054: the owner opens Bhai ka Bazaar — and clients meeting clients, which it needs — through the real command.
 * Returns how to put both back as they were.
 */
export async function deskOpensBazaar(): Promise<() => Promise<void>> {
  const before = await currentPeerPolicy(appDb());
  await asOperator(state().owner, (o) => setPeerPolicy(o.actor), 'peer_policy.set', { enabled: true, bazaar: true, reason: 'Bazaar open for this test' });
  return async () => {
    await asOperator(state().owner, (o) => setPeerPolicy(o.actor), 'peer_policy.set', { enabled: before.enabled, bazaar: before.bazaar, reason: 'Bazaar back as it was before the test' });
  };
}

/**
 * ADR 0025: the world's trader makes its buying side firm for an hour — from then on INRP2P fills a client's USDT at its
 * rate without asking it — or ends that. Its own switch, through the real command.
 */
export async function traderSetsFirmOffer(on: boolean): Promise<void> {
  const s = state();
  const block = await appDb().selectFrom('trader_block').select('version').where('trader_id', '=', s.trader.traderId).where('side', '=', 'BUY_USDT').executeTakeFirstOrThrow();
  await asClient(appDb(), s.trader.userId, (actor) => updateBlock(actor), 'trader.update_block', { side: 'BUY_USDT' as const, expectedVersion: block.version, firmHours: on ? 1 : 0 });
}

/** ADR 0032: the worker's look at every waiting request, which it takes each minute — once, now. Returns how many it priced. */
export async function workerLooksAtWaitingRequests(): Promise<number> {
  const out = await runWaitingSweep(appDb());
  if (out.failures.length > 0) throw new Error(`waiting requests not looked at: ${out.failures.map((f) => `${f.code}: ${f.message}`).join('; ')}`);
  return out.PRICED;
}

/**
 * The world's client withdraws whatever it has open, priced or not — as that person, from somewhere else. It is how a spec
 * clears the stage before it asks for something of its own, and how it leaves it; with nothing open it does nothing.
 */
export async function clientWithdrawsItsRequests(): Promise<void> {
  const s = state();
  const open = await appDb().selectFrom('trade_request').select('id').where('client_id', '=', s.clientId).where('status', 'in', ['OPEN', 'QUOTED']).execute();
  for (const r of open) await asClient(appDb(), s.acceptorUserId, (actor) => withdrawRequest(actor), 'request.withdraw', { requestId: r.id });
}

/**
 * The desk side of a client journey: a request, a price, a sent quote and a shareable link — through the real
 * commands, with the real authorization. The client spec is about the client product, so the desk's own screens
 * are exercised by the operator specs; what matters here is that what the client opens is a real quote.
 */
export async function deskSendsQuoteWithLink(input: { amount: string; clientRate: string; validitySeconds?: number }): Promise<{ quoteRef: string; token: string; quoteId: string }> {
  const s = state();
  const request = await asOperator(s.owner, (o) => createRequest(o.actor, {}), 'request.create', {
    clientId: s.clientId, direction: 'SELL_USDT' as const, fixedSide: 'BASE' as const, amount: input.amount, bankAccountId: s.bankAccountId,
  });
  const assigned = await asOperator(s.owner, (o) => assignRequest(o.actor), 'trader_order.assign', { requestId: request.requestId, plannedClientRate: input.clientRate });
  await asClient(appDb(), s.trader.userId, (actor) => acceptOrder(actor), 'trader_order.accept', { ref: assigned.ref });
  const order = await appDb().selectFrom('trader_order').select('route_id').where('ref', '=', assigned.ref).executeTakeFirstOrThrow();
  const quote = await asOperator(s.owner, (o) => createQuote(o.actor, {}), 'quote.create', {
    requestId: request.requestId, routeId: order.route_id, clientRate: input.clientRate, validitySeconds: input.validitySeconds ?? 600,
  });
  await asOperator(s.owner, (o) => sendQuote(o.actor, {}), 'quote.send', { quoteId: quote.quoteId });
  let token = '';
  await asOperator(s.owner, (o) => createQuoteLink(o.actor, {}, (t) => { token = t; }), 'quote_link.create', { quoteId: quote.quoteId });
  const row = await appDb().selectFrom('quote').select('ref').where('id', '=', quote.quoteId).executeTakeFirstOrThrow();
  return { quoteRef: row.ref, token, quoteId: quote.quoteId };
}

/**
 * Plays the email provider for an acceptance code, through the product's own delivery path: the code lives only
 * sealed in `otp_delivery`, and `deliverAcceptanceCode` is what opens it, hands it over and erases it. Reading
 * the column directly would prove less and would also leave the code behind.
 */
export async function acceptanceCodeFor(quoteId: string): Promise<string> {
  const delivery = await appDb()
    .selectFrom('otp_delivery as d')
    .innerJoin('acceptance_challenge as c', 'c.id', 'd.challenge_id')
    .select('d.id')
    .where('c.quote_id', '=', quoteId)
    .where('d.code_sealed', 'is not', null)
    .orderBy('d.created_at', 'desc')
    .executeTakeFirstOrThrow();
  const mailbox = new FakeNotificationAdapter();
  await deliverAcceptanceCode(appDb(), { protector: e2eFieldProtector() }, mailbox, { deliveryId: delivery.id });
  const code = mailbox.sent.at(-1)?.code;
  if (!code) throw new Error('no acceptance code was delivered');
  return code;
}

/** Every sign-in code written for an address so far, oldest first. */
async function signInCodes(email: string): Promise<string[]> {
  const lines = (await readFile(OTP_SINK_FILE, 'utf8').catch(() => '')).trim().split('\n').filter(Boolean);
  return lines.map((l) => JSON.parse(l) as { email: string; otp: string }).filter((m) => m.email === email).map((m) => m.otp);
}

/**
 * The next sign-in code for an address, from the run's own sink file (test-only; the runtime refuses it in
 * production). `after` is how many codes that address had **before** this request, so a second sign-in in the
 * same run cannot pick up the first one's code and fail on a stale six digits.
 */
export async function clientSignInCode(email: string, after = 0): Promise<string> {
  for (let i = 0; i < 50; i++) {
    const codes = await signInCodes(email);
    if (codes.length > after) return codes.at(-1)!;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`no new sign-in code was written for ${email}`);
}

/** How many sign-in codes have been written for an address so far — the `after` for `clientSignInCode`. */
export async function clientSignInCodeCount(email: string): Promise<number> {
  return (await signInCodes(email)).length;
}

/**
 * Signs a client in through the real gateway: an address the desk knows, then the code sent to it. A complete code
 * is checked as soon as it is in the field, so there is nothing to press after it.
 */
export async function signInAsClient(page: Page, email: string): Promise<void> {
  const before = await clientSignInCodeCount(email);
  await page.goto(`${appBaseUrl()}/sign-in`);
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Verification code').fill(await clientSignInCode(email, before));
  await expect(page.getByRole('heading', { name: 'Sell and buy', exact: true })).toBeVisible();
}

/** The page has its scripts: what is typed or pressed from here on is heard. */
const running = (field: Locator) => expect.poll(() => field.evaluate((el) => Object.keys(el).some((k) => k.startsWith('__react'))), { timeout: 20_000 }).toBe(true);

/**
 * Writes the slip at Bhai's window and asks for its price, as a person does: which side, when, how much. In the hand the
 * amount is typed on the window's own keys, which come up as the field is touched. `when` is the place on the row — now,
 * the hour buyers and sellers meet where there is one, and last a price of one's own.
 */
export async function askOnSlip(page: Page, side: 'sell' | 'buy', amount: string, { when = 0 }: { when?: number } = {}): Promise<void> {
  const slip = page.getByRole('form', { name: 'Sell and buy' });
  const sideKey = slip.getByRole('button', { name: side === 'sell' ? 'Sell' : 'Buy', exact: true });
  await running(sideKey);
  await sideKey.click();
  await slip.getByRole('radiogroup', { name: 'When' }).getByRole('radio').nth(when).click();
  const field = slip.getByLabel(side === 'sell' ? 'You sell, USDT' : 'You buy, USDT');
  await field.click();
  if (await page.evaluate(() => window.matchMedia('(pointer: coarse) and (max-width: 639px)').matches)) {
    const keys = page.getByRole('group', { name: 'Number keys' });
    for (const digit of amount) await keys.getByRole('button', { name: digit, exact: true }).click();
  } else {
    await page.keyboard.type(amount);
  }
  await expect(field).toHaveValue(amount.replace(/\B(?=(\d{3})+$)/g, ','));
  await page.getByTestId('ask-price').filter({ visible: true }).click();
}

/** Tears the end off the slip, left to right, which is what lets the USDT go: a press on the stub, and a drag across it. */
export async function tearSlip(page: Page): Promise<void> {
  const stub = page.getByTestId('tear');
  await stub.scrollIntoViewIfNeeded();
  const box = (await stub.boundingBox())!;
  const [from, y] = [box.x + 24, box.y + box.height / 2];
  await page.mouse.move(from, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(from + ((box.width - 40) * i) / 8, y);
  await page.mouse.up();
}

/** The trader pays the client's rupees from its own account and says so with the bank's reference. */
export async function traderPaysClient(tradeId: string): Promise<void> {
  const s = state();
  const order = await appDb().selectFrom('trader_order').select('ref').where('trade_id', '=', tradeId).executeTakeFirstOrThrow();
  const utr = String(100000000000 + Math.floor(Math.random() * 899999999999));
  await asClient(appDb(), s.trader.userId, (actor) => submitOrderPayment(actor), 'trader_order.submit_payment', { ref: order.ref, rail: 'IMPS' as const, utr });
}

export async function tradeIdForRef(ref: string): Promise<string> {
  const r = await appDb().selectFrom('trade').select('id').where('ref', '=', ref).executeTakeFirstOrThrow();
  return r.id;
}

/**
 * Runs the outbox the way the worker does, so the client's inbox exists for the same reason it does in
 * production: a command wrote a state change and enqueued an event, and a handler turned that event into a
 * message. Nothing here writes a notification directly.
 */
export async function deliverNotifications(): Promise<void> {
  await dispatchOutbox(appDb(), [
    clientNotificationHandler(appDb()),
    receiptHandler(appDb()),
    acknowledgedSignalHandler(),
    acceptanceCodeHandler(appDb(), { protector: e2eFieldProtector() }, new FakeNotificationAdapter()),
  ]);
}
