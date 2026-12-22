import { randomBytes } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { type BrowserContext, type Page, devices, expect, test } from '@playwright/test';
import { encodeTronAddress } from '@inrp2p/kernel';
import { deskBaseUrl, surfacePorts } from '../harness/desk-server.ts';
import { HUMAN_OTP_SINK, type HumanWorld, createHumanWorld } from './human-world.ts';

/**
 * A merchant's way in under a programme that asks for no Security Reserve to start (ADR 0040), as a stranger walks it on
 * its phone: the public page says "No deposit to start", the application names the size of a first deal instead of an
 * amount to send, the programme approves it by its rules with nothing sent, both sides are set on one screen, and it is
 * online — inside its level's own limit, with the reserve offered only as the way to a larger one. Every screen can be
 * kept (MERCHANT_SHOTS=<dir>).
 */
test.describe.configure({ mode: 'serial' });

const PORT = Number.parseInt(process.env.E2E_MERCHANT_OPEN_PORT ?? '3260', 10);
const SHOTS = process.env.MERCHANT_SHOTS ? path.join(process.env.MERCHANT_SHOTS, 'open-start') : '';
const M = { email: 'kavya@kavyap2p.test', name: 'Kavya Nair', telegram: '@kavya_p2p', ifsc: 'HDFC0001234', account: '50100987654321' } as const;

let w: HumanWorld;
let phone: Page;
const contexts: BrowserContext[] = [];
let shot = 0;
const wallet = encodeTronAddress(randomBytes(20));

async function snap(name: string, page: Page = phone): Promise<void> {
  if (!SHOTS) return;
  await mkdir(SHOTS, { recursive: true });
  shot += 1;
  await page.screenshot({ path: path.join(SHOTS, `${String(shot).padStart(2, '0')}-${name}.png`), fullPage: true });
}

async function codes(email: string): Promise<string[]> {
  const lines = (await readFile(HUMAN_OTP_SINK, 'utf8').catch(() => '')).trim().split('\n').filter(Boolean);
  return lines.map((l) => JSON.parse(l) as { email: string; otp: string }).filter((m) => m.email === email).map((m) => m.otp);
}
async function nextCode(email: string, before: number): Promise<string> {
  for (let i = 0; i < 100; i++) {
    const all = await codes(email);
    if (all.length > before) return all.at(-1)!;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`no code for ${email}`);
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  w = await createHumanWorld(process.env.TEST_DATABASE_URL ?? 'postgres://postgres@127.0.0.1:5432/postgres', PORT);
  // The owner's one save: each level's own limit, and no reserve to start.
  await w.startWithoutReserve();
  const { defaultBrowserType: _ignored, ...pixel } = devices['Pixel 7'];
  const context = await browser.newContext({ ...pixel });
  contexts.push(context);
  phone = await context.newPage();
});

test.afterAll(async () => {
  await Promise.all(contexts.map((c) => c.close()));
  await w?.stop();
});

test('the public page says there is no deposit to start, and asks for none among what to have ready', async () => {
  const pub = deskBaseUrl(surfacePorts(PORT).public);
  await phone.goto(`${pub}/traders`);
  await expect(phone.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(phone.getByText('No deposit to start').first()).toBeVisible();
  const start = phone.locator('#start');
  await expect(start.getByRole('heading', { name: 'Grow your limit' })).toBeVisible();
  await expect(start.getByText('Send your Security Reserve')).toHaveCount(0);
  await expect(start.getByText('USDT for your Security Reserve')).toHaveCount(0);
  await expect(phone.getByText('Do I need a deposit to start?')).toBeVisible();
  await start.scrollIntoViewIfNeeded();
  await snap('public-traders-start');
});

test('a stranger signs in and is told the same before it applies', async () => {
  await phone.goto(`${w.appUrl}/become-a-trader`);
  const before = (await codes(M.email)).length;
  const email = phone.getByLabel('Email', { exact: true });
  await expect.poll(() => email.evaluate((el) => Object.keys(el).some((k) => k.startsWith('__react'))), { timeout: 20_000 }).toBe(true);
  await email.fill(M.email);
  await phone.getByRole('button', { name: 'Continue' }).click();
  await expect(phone.getByRole('heading', { name: 'Check your email.' })).toBeVisible();
  await phone.getByLabel('Verification code').fill(await nextCode(M.email, before));
  await expect(phone.getByRole('heading', { name: 'Traders', exact: true })).toBeVisible();
  const path3 = phone.getByRole('region', { name: 'Three steps to your first order, and how your limit grows' });
  await expect(path3).toBeVisible();
  await expect(path3.getByText('No deposit: you are approved as soon as they check out.', { exact: false })).toBeVisible();
  await expect(phone.getByRole('complementary', { name: 'What to have ready' }).getByText('No deposit to start')).toBeVisible();
  await expect(path3.getByText('Your first deals go up to 300 USDT each. After 10 deals and 7 days: 1,000 USDT.', { exact: false })).toBeVisible();
  await expect(phone.getByText('Send your reserve')).toHaveCount(0);
  await snap('traders-before-applying');
});

test('it applies in three steps; the last names the size of a first deal, not an amount to send', async () => {
  await phone.getByRole('link', { name: 'Apply now' }).click();
  await expect(phone.getByRole('form', { name: 'Trader application' })).toBeVisible();
  await phone.getByLabel(/^Full name/).fill(M.name);
  await phone.locator('label', { hasText: 'Individual' }).click();
  await phone.getByLabel('Telegram').fill(M.telegram);
  await phone.locator('label', { hasText: 'Binance' }).click();
  await phone.getByRole('button', { name: 'Continue' }).click();
  await phone.locator('label', { hasText: 'You buy and sell.' }).click();
  await phone.getByLabel('Typical order, INR').fill('20000');
  await phone.getByLabel('INR you can provide in a day').fill('200000');
  await phone.getByLabel('Typical order, USDT').fill('200');
  await phone.getByLabel('USDT you can provide in a day').fill('2000');
  await phone.getByRole('button', { name: 'Continue' }).click();
  await expect(phone.getByLabel('Account holder')).toHaveValue(M.name);
  await phone.getByLabel('Account number').fill(M.account);
  await phone.getByLabel('IFSC').fill(M.ifsc);
  await phone.getByLabel('TRC20 wallet address').fill(wallet);
  await expect(phone.getByText('Next: your Security Reserve')).toHaveCount(0);
  await expect(phone.getByText('Deals up to 300 USDT')).toBeVisible();
  await phone.getByRole('checkbox', { name: /belong to me or my company/ }).click();
  await snap('apply-3-settle');
  await phone.getByRole('button', { name: 'Submit application' }).click();
  await expect(phone).toHaveURL(/\/traders$/);
  // Nothing to send, nobody to wait for: the rules are reading it.
  await expect(phone.getByRole('heading', { name: 'Checking your details' })).toBeVisible();
  const start = phone.getByRole('region', { name: 'Your way to the first order' });
  await expect(start.getByText('Being checked now', { exact: false })).toBeVisible();
  await expect(start.getByText('Security Reserve', { exact: false })).toHaveCount(0);
  await expect(phone.getByRole('link', { name: 'Send the reserve' })).toHaveCount(0);
  await snap('traders-checking');
});

test('the programme approves it by its rules with nothing sent, and the next step is its prices', async () => {
  const decided = await w.reviewApplications();
  expect(decided).toEqual([expect.objectContaining({ outcome: 'APPROVED', flags: [] })]);
  await w.automaticPricesOn();
  await phone.goto(`${w.appUrl}/traders`);
  const start = phone.getByRole('region', { name: 'Start taking orders' });
  await expect(start.getByText('of 3 done')).toBeVisible();
  await expect(start.getByRole('link', { name: 'Set your prices' })).toBeVisible();
  await expect(start.getByText('One deal up to 300 USDT now; more after 10 deals and 7 days.', { exact: false })).toBeVisible();
  await expect(start.getByRole('link', { name: 'add a reserve' })).toBeVisible();
  await snap('traders-approved');
  const row = await w.db.selectFrom('trader_profile as t').innerJoin('client as c', 'c.id', 't.client_id').select(['t.status', 't.required_reserve_minor', 't.reviewed_by'])
    .where('c.display_name', '=', M.name).executeTakeFirstOrThrow();
  expect(row).toEqual({ status: 'APPROVED', required_reserve_minor: 0n, reviewed_by: 'SYSTEM' });
});

test('it sets both sides, goes online, and its limit is what the page shows', async () => {
  await phone.getByRole('link', { name: 'Set your prices' }).click();
  const form = phone.getByRole('form', { name: 'Set your prices' });
  await expect(form).toBeVisible();
  await expect(form.getByText('One deal up to 300 USDT for now', { exact: false })).toBeVisible();
  await snap('setup');
  await form.getByRole('button', { name: 'Start taking orders' }).click();
  await expect(phone).toHaveURL(/\/traders$/);
  await expect(phone.getByRole('region', { name: /Start taking orders|Your way to the first order/ })).toHaveCount(0);
  const tile = phone.getByRole('region', { name: 'One deal up to' });
  await expect(tile.getByText('300')).toBeVisible();
  await expect(tile.getByText('No deposit. More after 10 deals and 7 days, or with a reserve.')).toBeVisible();
  await snap('traders-online');
  const t = await w.db.selectFrom('trader_profile as t').innerJoin('client as c', 'c.id', 't.client_id').select(['t.available']).where('c.display_name', '=', M.name).executeTakeFirstOrThrow();
  expect(t.available).toBe(true);
});

test('the reserve is offered as the way to a larger limit, beside the ladder', async () => {
  await phone.getByRole('link', { name: 'Raise it' }).click();
  await expect(phone).toHaveURL(/\/traders\/reserve$/);
  await expect(phone.getByText('Optional: raises your limit')).toBeVisible();
  const ladder = phone.getByRole('region', { name: 'How your limit grows' });
  await expect(ladder.getByText('New · you are here')).toBeVisible();
  await expect(ladder.getByText('300 USDT + reserve × 2')).toBeVisible();
  await expect(ladder.getByText('Proven · after 10 deals and 7 days')).toBeVisible();
  await expect(ladder.getByText('1,000 USDT + reserve × 5')).toBeVisible();
  await expect(phone.getByRole('heading', { name: 'Add to your reserve' })).toBeVisible();
  await snap('reserve-optional');
});
