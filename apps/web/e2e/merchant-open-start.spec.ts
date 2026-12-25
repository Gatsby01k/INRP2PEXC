import { randomBytes } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { type BrowserContext, type Page, devices, expect, test } from '@playwright/test';
import { encodeTronAddress } from '@inrp2p/kernel';
import { deskBaseUrl, surfacePorts } from '../harness/desk-server.ts';
import { NAME_CLAIM } from '../src/content/traders.ts';
import { HUMAN_OTP_SINK, type HumanWorld, createHumanWorld } from './human-world.ts';

/**
 * A merchant's way in under a programme that asks for no Security Reserve to start (ADR 0040), as a stranger walks it on
 * its phone: the public page says "No deposit to start" and so does the door behind it, the application names the size of
 * a first deal instead of an amount to send, the programme approves it by its rules with nothing sent, both sides are set
 * on one screen, and it is online — inside its level's own limit, with the reserve offered only as the way to a larger
 * one. Every screen can be kept (MERCHANT_SHOTS=<dir>).
 *
 * The name it types on the public page is over its window all the way in (D-52), and it is a person Telegram opened an
 * account for, with no email to write to (ADR 0026).
 */
test.describe.configure({ mode: 'serial' });

const PORT = Number.parseInt(process.env.E2E_MERCHANT_OPEN_PORT ?? '3260', 10);
const SHOTS = process.env.MERCHANT_SHOTS ? path.join(process.env.MERCHANT_SHOTS, 'open-start') : '';
const M = { email: 'kavya@kavyap2p.test', name: 'Kavya Nair', telegram: '@kavya_p2p', telegramId: '700000451', desk: 'kavya-p2p', ifsc: 'HDFC0001234', account: '50100987654321' } as const;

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
  w = await createHumanWorld(process.env.TEST_DATABASE_URL ?? 'postgres://postgres@127.0.0.1:5432/postgres', PORT, { telegram: true });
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

test('the name it types there is painted on the shutter of its door, which offers Telegram and asks for no deposit either', async () => {
  await phone.goto(`${deskBaseUrl(surfacePorts(PORT).public)}/traders`);
  const name = phone.getByRole('textbox', { name: NAME_CLAIM.field });
  await expect.poll(() => name.evaluate((el) => Object.keys(el).some((k) => k.startsWith('__react'))), { timeout: 20_000 }).toBe(true);
  await name.fill('Kavya P2P');
  await expect(phone.locator('a[data-cta="masthead"]')).toHaveAttribute('href', new RegExp(`[?&]name=${M.desk}`));
  await phone.goto((await phone.locator('a[data-cta="masthead"]').getAttribute('href'))!);

  // The address is clean, and what was typed is on the slip and on the shutter.
  await expect(phone).toHaveURL(`${w.appUrl}/become-a-trader`);
  await expect(phone.getByTestId('asked-name')).toContainText(`/${M.desk}`);
  // Telegram stands first: that is where a trader comes from, and it asks for nothing to be typed.
  const telegram = phone.getByRole('button', { name: 'Continue with Telegram' });
  await expect(telegram).toBeVisible();
  expect((await telegram.boundingBox())!.y).toBeLessThan((await phone.getByLabel('Email', { exact: true }).boundingBox())!.y);
  const steps = phone.locator('section', { has: phone.getByRole('heading', { name: 'What comes next' }) });
  await expect(steps.getByRole('listitem')).toHaveCount(4);
  await expect(steps).toContainText('no deposit to start');
  await expect(steps).not.toContainText('Security Reserve');
  await snap('become-a-trader');
});

test('a stranger signs in and is told the same before it applies', async () => {
  const before = (await codes(M.email)).length;
  const email = phone.getByLabel('Email', { exact: true });
  await expect.poll(() => email.evaluate((el) => Object.keys(el).some((k) => k.startsWith('__react'))), { timeout: 20_000 }).toBe(true);
  await email.fill(M.email);
  await phone.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(phone.getByRole('heading', { name: 'Check your email.' })).toBeVisible();
  await phone.getByLabel('Verification code').fill(await nextCode(M.email, before));
  await expect(phone.getByRole('heading', { name: 'Traders', exact: true })).toBeVisible();
  const path3 = phone.getByRole('region', { name: 'Three steps to your first order, and how your limit grows' });
  await expect(path3).toBeVisible();
  await expect(path3.getByText('No deposit: you are approved as soon as they check out.', { exact: false })).toBeVisible();
  await expect(phone.getByRole('complementary', { name: 'What to have ready' }).getByText('No deposit to start')).toBeVisible();
  await expect(path3.getByText('Your first deals go up to 300 USDT each. After 10 deals and 7 days: 1,000 USDT.', { exact: false })).toBeVisible();
  await expect(phone.getByText('Send your reserve')).toHaveCount(0);
  // Its window has the name it typed, before it is anybody here.
  await expect(phone.getByText('KAVYA P2P', { exact: true }).first()).toBeAttached();
  await snap('traders-before-applying');

  // From here on it is a person Telegram opened an account for: no run can press Telegram's own key, so the database is
  // given what that leaves behind — a placeholder for an email, the Telegram that signs in, and a session it opened.
  const { id } = await w.db.selectFrom('auth_user').select('id').where('email', '=', M.email).executeTakeFirstOrThrow();
  await w.db.insertInto('auth_account').values({ account_id: M.telegramId, provider_id: 'telegram', user_id: id, telegram_username: M.telegram.slice(1) }).execute();
  await w.db.updateTable('auth_user').set({ email: `telegram-${M.telegramId}@telegram.invalid`, email_verified: false }).where('id', '=', id).execute();
  await w.db.updateTable('auth_session').set({ sign_in_method: 'TELEGRAM' }).where('user_id', '=', id).execute();
  await phone.reload();
  await expect(phone.getByRole('heading', { name: 'Traders', exact: true })).toBeVisible();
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
  // The name it came for is still over its window, and the address by its steps.
  await expect(phone.getByText('KAVYA P2P', { exact: true }).first()).toBeAttached();
  await expect(start.getByText(new RegExp(`Your own page at \\S+/${M.desk} is still free\\. You open it as soon as you are approved`))).toBeVisible();
  await snap('traders-checking');
  // It has no email, so its Telegram is the one place it can hear that it is approved: its alerts go there by themselves.
  const alerts = await w.db.selectFrom('telegram_link as l').innerJoin('client_user as u', 'u.id', 'l.client_user_id').innerJoin('client as c', 'c.id', 'u.client_id')
    .select(['l.status', 'l.chat_id']).where('c.display_name', '=', M.name).execute();
  expect(alerts.map((l) => [l.status, String(l.chat_id)])).toEqual([['ACTIVE', M.telegramId]]);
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
  // The page it can open now is at the address it typed before it had an account.
  await start.getByRole('link', { name: 'Open it' }).click();
  await expect(phone.getByLabel('Your address')).toHaveValue(M.desk);
  await phone.goto(`${w.appUrl}/traders`);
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
