import { randomBytes } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { type Browser, type BrowserContext, type Page, devices, expect, test } from '@playwright/test';
import { sql } from 'kysely';
import { encodeTronAddress } from '@inrp2p/kernel';
import { deskBaseUrl, surfacePorts } from '../harness/desk-server.ts';
import { NAME_CLAIM } from '../src/content/traders.ts';
import { BANK_WORDS } from '../src/content/window/bank.ts';
import { EXCHANGE_WORDS } from '../src/content/window/exchange.ts';
import { OPEN_WORDS } from '../src/content/window/open-account.ts';
import { LANG_COOKIE } from '../src/i18n/lang.ts';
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
 *
 * This is the one world whose doors offer Telegram, so the client's door is walked here too: which way in stands first, and
 * what whoever came with Telegram alone meets after it.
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

/** A phone nobody has come in on. */
async function newPhone(browser: Browser): Promise<Page> {
  const { defaultBrowserType: _ignored, ...pixel } = devices['Pixel 7'];
  const context = await browser.newContext({ ...pixel });
  contexts.push(context);
  return context.newPage();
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

/** The door's own sign-in: the address, then the code it sent. */
async function comeInByCode(page: Page, email: string): Promise<void> {
  // Everybody here is the one caller, and real people are not: its limits start again, as real time would start them.
  await sql`delete from auth_rate_limit`.execute(w.db);
  const before = (await codes(email)).length;
  const field = page.getByLabel('Email', { exact: true });
  await expect.poll(() => field.evaluate((el) => Object.keys(el).some((k) => k.startsWith('__react'))), { timeout: 20_000 }).toBe(true);
  await field.fill(email);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Check your email.' })).toBeVisible();
  await page.getByLabel('Verification code').fill(await nextCode(email, before));
}

/**
 * From here on it is a person Telegram opened an account for: no run can press Telegram's own key, so the database is
 * given what that leaves behind — a placeholder for an email, the Telegram that signs in, and a session it opened.
 */
async function onlyTelegram(email: string, telegram: { readonly id: string; readonly username: string }): Promise<void> {
  const { id } = await w.db.selectFrom('auth_user').select('id').where('email', '=', email).executeTakeFirstOrThrow();
  await w.db.insertInto('auth_account').values({ account_id: telegram.id, provider_id: 'telegram', user_id: id, telegram_username: telegram.username }).execute();
  await w.db.updateTable('auth_user').set({ email: `telegram-${telegram.id}@telegram.invalid`, email_verified: false }).where('id', '=', id).execute();
  await w.db.updateTable('auth_session').set({ sign_in_method: 'TELEGRAM' }).where('user_id', '=', id).execute();
}

/** Which way in a door asks for first. */
async function firstAtTheDoor(page: Page): Promise<'TELEGRAM' | 'EMAIL'> {
  const telegram = page.getByRole('button', { name: 'Continue with Telegram' });
  await expect(telegram).toBeVisible();
  const [t, e] = [await telegram.boundingBox(), await page.getByLabel('Email', { exact: true }).boundingBox()];
  return t!.y < e!.y ? 'TELEGRAM' : 'EMAIL';
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  w = await createHumanWorld(process.env.TEST_DATABASE_URL ?? 'postgres://postgres@127.0.0.1:5432/postgres', PORT, { telegram: true });
  // The owner's one save: each level's own limit, and no reserve to start.
  await w.startWithoutReserve();
  phone = await newPhone(browser);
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
  expect(await firstAtTheDoor(phone)).toBe('TELEGRAM');
  const steps = phone.locator('section', { has: phone.getByRole('heading', { name: 'What comes next' }) });
  await expect(steps.getByRole('listitem')).toHaveCount(4);
  await expect(steps).toContainText('no deposit to start');
  await expect(steps).not.toContainText('Security Reserve');
  await snap('become-a-trader');
});

test('a stranger signs in and is told the same before it applies', async () => {
  await comeInByCode(phone, M.email);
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

  // Somebody Telegram brought may have a window here already, opened by email: they are asked before they apply for one.
  const known = phone.getByRole('button', { name: OPEN_WORDS.en.known.key });
  await expect(known).toHaveCount(0);
  await onlyTelegram(M.email, { id: M.telegramId, username: M.telegram.slice(1) });
  await phone.reload();
  await expect(phone.getByRole('heading', { name: 'Traders', exact: true })).toBeVisible();
  await snap('traders-known-account', phone);
  await known.click();
  const sheet = phone.getByRole('dialog', { name: OPEN_WORDS.en.known.title });
  await expect(sheet.getByLabel('Email', { exact: true })).toBeVisible();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await expect(sheet).toHaveCount(0);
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

/** A deal written on the site, which every door on its way keeps (D-52). */
const DEAL = '/exchange?direction=sell&amount=1250';
const toTheDoor = `/sign-in?${new URLSearchParams({ next: DEAL }).toString()}`;
const toAnAccount = `/open-account?${new URLSearchParams({ next: DEAL }).toString()}`;

test('a client’s door puts Telegram first too; whoever came by email last finds the email first, and a new phone does not cost them their account', async ({ browser }) => {
  const C = { email: 'meera@meera.test', name: 'Meera Shah', telegram: { id: '700000452', username: 'meera_s' } } as const;
  const known = OPEN_WORDS.en.known;

  // The first phone: Telegram stands first for somebody new, who comes by email all the same and opens an account.
  const first = await newPhone(browser);
  await first.goto(`${w.appUrl}${toTheDoor}`);
  expect(await firstAtTheDoor(first)).toBe('TELEGRAM');
  await comeInByCode(first, C.email);
  await expect(first).toHaveURL(`${w.appUrl}${toAnAccount}`);
  await expect(first.getByRole('button', { name: known.key })).toHaveCount(0);
  await first.getByLabel('Full name').fill(C.name);
  await first.getByRole('button', { name: 'Open account' }).click();
  await expect(first).toHaveURL(new RegExp(`^${w.appUrl}/exchange`));
  await first.context().clearCookies({ name: /session/ });
  await first.goto(`${w.appUrl}/sign-in`);
  expect(await firstAtTheDoor(first)).toBe('EMAIL');

  // Another phone, and Telegram this time: it opens an account of its own, which is still empty.
  const second = await newPhone(browser);
  await second.goto(`${w.appUrl}${toTheDoor}`);
  expect(await firstAtTheDoor(second)).toBe('TELEGRAM');
  await comeInByCode(second, 'meera-second-phone@meera.test');
  await expect(second).toHaveURL(`${w.appUrl}${toAnAccount}`);
  await onlyTelegram('meera-second-phone@meera.test', C.telegram);
  await second.reload();
  await second.getByRole('button', { name: known.key }).click();
  const sheet = second.getByRole('dialog', { name: known.title });
  await expect(sheet).toBeVisible();
  await snap('client-known-account', second);
  await sheet.getByLabel('Email', { exact: true }).fill(C.email);
  const before = (await codes(C.email)).length;
  await sheet.getByRole('button', { name: 'Send a code' }).click();
  await sheet.getByLabel('Email code').fill(await nextCode(C.email, before));
  await sheet.getByRole('button', { name: 'Add email' }).click();
  await expect(sheet.getByText('Your accounts are one now')).toBeVisible();
  await snap('client-one-account', second);

  // That Telegram signs in to the account with a name in it, and the deal is still on the slip of the door it comes back to.
  const holder = await w.db.selectFrom('auth_account as a').innerJoin('auth_user as u', 'u.id', 'a.user_id').select('u.email')
    .where('a.provider_id', '=', 'telegram').where('a.account_id', '=', C.telegram.id).executeTakeFirstOrThrow();
  expect(holder.email).toBe(C.email);
  await sheet.getByRole('link', { name: 'Sign in again' }).click();
  await expect(second).toHaveURL(`${w.appUrl}${toTheDoor}`);
  await expect(second.getByTestId('asked-deal')).toContainText('1,250 USDT');
});

test('a client with nothing but Telegram gets as far as the price, and is never told to protect an account with the Telegram it came by', async ({ browser }) => {
  // The market is read, as on the site: the slip knows about what the deal comes to.
  await w.automaticPricesOn();
  const page = await newPhone(browser);
  await page.goto(`${w.appUrl}${toTheDoor}`);
  await comeInByCode(page, 'rahul@rahul.test');
  await expect(page).toHaveURL(`${w.appUrl}${toAnAccount}`);
  await onlyTelegram('rahul@rahul.test', { id: '700000453', username: 'rahul_s' });

  const steps = page.locator('section', { has: page.getByRole('heading', { name: OPEN_WORDS.en.next.title }) });
  await page.goto(`${w.appUrl}/open-account`);
  await expect(steps).toContainText(OPEN_WORDS.en.next.email[1]);
  await page.goto(`${w.appUrl}${toAnAccount}`);
  await expect(page.getByText('You run it, signed in as @rahul_s.')).toBeVisible();
  await page.getByLabel('Full name').fill('Rahul Sharma');
  await page.getByRole('button', { name: 'Open account' }).click();
  const slip = page.getByRole('form', { name: EXCHANGE_WORDS.en.page });
  await expect(slip.getByLabel('You sell, USDT')).toHaveValue('1,250');
  await expect(slip).toContainText(EXCHANGE_WORDS.en.form.secureNoteEmail);
  await expect(slip).not.toContainText('Your Telegram');
  await snap('client-telegram-only', page);

  await page.goto(`${w.appUrl}/destinations`);
  await expect(page.getByText(BANK_WORDS.en.lock.bodyEmail)).toBeVisible();

  // Its first bank needs nothing more than the sign-in it has just made, and then the slip asks for the price.
  await page.goto(`${w.appUrl}${DEAL}`);
  await slip.getByTestId('ask-price').click();
  const sheet = page.getByRole('dialog', { name: 'Add a bank account' });
  await sheet.getByLabel('IFSC').fill('HDFC0001234');
  await sheet.getByLabel('Account number', { exact: true }).fill('50100555666777');
  await sheet.getByLabel('Account number again').fill('50100555666777');
  await sheet.getByRole('button', { name: 'Review' }).click();
  await sheet.getByRole('button', { name: 'Add bank account' }).click();
  await expect(slip.getByTestId('ask-price')).toHaveText('Get my price');

  // The words beside the rupees are longer in Hindi and in Hinglish: a large sum keeps to the slip on a small phone all the same.
  await page.setViewportSize({ width: 360, height: 640 });
  for (const lang of ['hi', 'hg'] as const) {
    await page.context().addCookies([{ name: LANG_COOKIE, value: lang, url: w.appUrl }]);
    await page.goto(`${w.appUrl}/exchange?direction=sell&amount=250000`);
    const rupees = page.getByLabel(EXCHANGE_WORDS[lang].form.rupees.sell, { exact: true });
    await expect(rupees).toHaveValue('2,52,50,000');
    const [figure, key] = [await rupees.boundingBox(), await page.getByTestId('ask-price').first().boundingBox()];
    expect(figure!.x + figure!.width, `the rupees in ${lang}`).toBeLessThanOrEqual(key!.x + key!.width + 1);
  }
});
