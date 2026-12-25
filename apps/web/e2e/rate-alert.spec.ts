import { type Page, devices, expect, test } from '@playwright/test';
import { readRateAlertPayload } from '@inrp2p/kernel';
import { rateDealPath } from '@inrp2p/robot';
import { ALERT_WORDS } from '../src/content/window/alert.ts';
import { HOME_WORDS } from '../src/content/window/home.ts';
import { type Lang, say } from '../src/i18n/lang.ts';
import { deskBaseUrl, startDesk, surfacePorts } from '../harness/desk-server.ts';
import { appBaseUrl, deskSetsAutomaticPrices, linkBaseUrl, state } from './support.ts';
import { CLIENT_AUTH_SECRET, E2E_CUSTODY_PROVIDER, E2E_FIELD_KEYS, OPERATOR_AUTH_SECRET } from './world.ts';

/**
 * The way from a price somebody only came to look at into Bhai's chat (ADR 0056): the slip names one a little better than
 * today's, two steps change it, and the link carries all the bot needs — the side, the price, the amount, the language —
 * with no account and no form. What the bot and the worker do with it is held against the database
 * (`test/integration/telegram-bot.int.test.ts`, `rate-alert.int.test.ts`).
 *
 * The suite's own site has no bot, as a deployment may have none. This is a second one on the same world, with a bot
 * that does not exist: its link is read here and never opened.
 */
const PORT = Number.parseInt(process.env.E2E_RATE_ALERT_PORT ?? '3270', 10);
const SITE = deskBaseUrl(surfacePorts(PORT).public);
const HOME = HOME_WORDS.en.hero;

let stop: (() => Promise<void>) | undefined;

test.beforeAll(async ({ request }) => {
  test.setTimeout(150_000);
  // The market as the worker reads it: a seller is paid ₹101.00, a buyer pays ₹102.00. The switch goes back.
  await deskSetsAutomaticPrices(true);
  await deskSetsAutomaticPrices(false);
  stop = await startDesk({
    port: PORT, databaseUrl: state().databaseUrl, operatorAuthSecret: OPERATOR_AUTH_SECRET, clientAuthSecret: CLIENT_AUTH_SECRET,
    surfaces: ['public'], fieldKeys: E2E_FIELD_KEYS, custodyProvider: E2E_CUSTODY_PROVIDER, telegram: true, label: 'e2e-alert',
  });
  await expect.poll(async () => (await request.get(`${SITE}/usdt-to-inr`)).text(), { timeout: 90_000 }).toContain('₹101.00');
});
test.afterAll(async () => stop?.());

/** The one on the page that is drawn: the home page has it on its slip in the hand and on its wall on a computer. */
const alertOn = (page: Page) => page.getByTestId('rate-alert').filter({ visible: true });

/** What the link would tell the bot, read the way the bot reads it. */
async function asked(page: Page) {
  const link = new URL((await alertOn(page).getByRole('link').getAttribute('href'))!);
  expect(link.origin + link.pathname).toBe('https://t.me/inrp2p_e2e_bot');
  expect([...link.searchParams.keys()]).toEqual(['start']);
  return readRateAlertPayload(link.searchParams.get('start')!);
}

const tell = (lang: Lang, rate: string): string => say(ALERT_WORDS[lang].tell, { rate });

test('from the slip to Bhai’s chat: the side on it, a price a little better than today’s, the amount typed', async ({ page }) => {
  await page.goto(SITE);
  const alert = alertOn(page);
  const link = alert.getByRole('link');
  await expect(link).toHaveText(tell('en', '₹101.50'));
  await expect(alert).toContainText(ALERT_WORDS.en.how);
  expect(await asked(page)).toEqual({ direction: 'SELL_USDT', priceMicro: 101_500_000n, lang: 'en', amount: { currency: 'USDT', minor: 500_000_000n } });

  // It stands under the key that asks for the deal now, and that key is what it was.
  const go = page.getByTestId('home-go');
  await expect(go).toHaveText('Sell 500 USDT');
  await expect(go).toBeInViewport({ ratio: 1 });
  expect((await alert.boundingBox())!.y).toBeGreaterThan((await go.boundingBox())!.y + (await go.boundingBox())!.height);

  // The amount goes with it as it is typed, and an amount that is not one yet leaves only the price.
  await page.getByTestId('home-slip').getByLabel(HOME.amount.sell).fill('2500.5');
  await expect.poll(async () => (await asked(page))?.amount).toEqual({ currency: 'USDT', minor: 2_500_500_000n });
  await page.getByTestId('home-slip').getByLabel(HOME.amount.sell).fill('');
  await expect.poll(async () => (await asked(page))?.amount).toBeNull();
  await page.getByTestId('home-slip').getByLabel(HOME.amount.sell).fill('800');

  // Half a rupee a step, and never down to a price the market already gives.
  const more = alert.getByRole('button', { name: ALERT_WORDS.en.more });
  const less = alert.getByRole('button', { name: ALERT_WORDS.en.less });
  await expect(less).toHaveAttribute('aria-disabled', 'true');
  await more.tap();
  await expect(link).toHaveText(tell('en', '₹102'));
  await more.tap();
  await expect(link).toHaveText(tell('en', '₹102.50'));
  await less.tap();
  await expect(link).toHaveText(tell('en', '₹102'));
  const ask = await asked(page);
  expect(ask).toEqual({ direction: 'SELL_USDT', priceMicro: 102_000_000n, lang: 'en', amount: { currency: 'USDT', minor: 800_000_000n } });

  // Turned round, it waits for a buyer's price: lower than today's.
  await page.getByTestId('home-hero').getByRole('button', { name: /buy USDT/i }).filter({ visible: true }).tap();
  await expect(link).toHaveText(tell('en', '₹101.50'));
  expect(await asked(page)).toEqual({ direction: 'BUY_USDT', priceMicro: 101_500_000n, lang: 'en', amount: { currency: 'USDT', minor: 800_000_000n } });

  // The key under Bhai's message is the deal that stood on the slip: the app's door has it written out.
  await page.goto(`${appBaseUrl()}${rateDealPath(ask!)}`);
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(page.getByText('800 USDT').first()).toBeVisible();
});

test('it is in the page itself: the link works before any script does, in each language Bhai writes in', async ({ browser }) => {
  const { defaultBrowserType: _ignored, ...pixel } = devices['Pixel 7'];
  const plain = await browser.newContext({ ...pixel, javaScriptEnabled: false });
  const page = await plain.newPage();
  for (const lang of ['en', 'hi', 'hg'] as const) {
    await page.goto(`${SITE}/?lang=${lang}`);
    await expect(alertOn(page).getByRole('link')).toHaveText(tell(lang, '₹101.50'));
    expect(await asked(page)).toEqual({ direction: 'SELL_USDT', priceMicro: 101_500_000n, lang, amount: { currency: 'USDT', minor: 500_000_000n } });
  }
  await plain.close();
});

test('every page with the rate offers it under its key, with the sum on that page: a seller’s USDT, a buyer’s rupees', async ({ page }) => {
  const sell = { direction: 'SELL_USDT', priceMicro: 101_500_000n, amount: { currency: 'USDT', minor: 1_000_000_000n } } as const;
  const buy = { direction: 'BUY_USDT', priceMicro: 101_500_000n, amount: { currency: 'INR', minor: 1_000_000n } } as const;
  const pages = [
    ['/usdt-to-inr', 'en', sell], ['/aaj-ka-usdt-rate', 'hg', sell], ['/sell-usdt-in-india', 'en', sell], ['/usdt-kaise-beche', 'hg', sell],
    ['/inr-to-usdt', 'en', buy], ['/buy-usdt-in-india', 'en', buy], ['/usdt-kaise-kharide', 'hg', buy],
  ] as const;
  for (const [path, lang, deal] of pages) {
    await page.goto(`${SITE}${path}`);
    await expect(alertOn(page).getByRole('link'), path).toHaveText(tell(lang, '₹101.50'));
    expect(await asked(page), path).toEqual({ ...deal, lang });
    const go = (await page.getByTestId('rate-go').boundingBox())!;
    expect((await alertOn(page).boundingBox())!.y, path).toBeGreaterThan(go.y + go.height);
  }
  // What is typed goes with it, on a buyer's page too.
  await page.goto(`${SITE}/buy-usdt-in-india`);
  await page.getByLabel('You pay').fill('51000.50');
  await expect.poll(async () => (await asked(page))?.amount).toEqual({ currency: 'INR', minor: 5_100_050n });
});

test('the price it waits for keeps ahead of a market that moves, and one the visitor chose stays until the market has it', async ({ page }) => {
  let answer = { SELL_USDT: '101.000000', BUY_USDT: '102.000000', trail: [], premium: null, at: new Date(Date.now() + 60_000).toISOString() };
  await page.route('**/api/market-rate', (route) => route.fulfill({ json: answer }));
  const moves = async (to: string, minutes: number) => {
    answer = { ...answer, SELL_USDT: to, at: new Date(Date.now() + minutes * 60_000).toISOString() };
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(page.locator('[data-rate]')).toHaveText(`₹${to.slice(0, -4)}`);
  };
  await page.goto(`${SITE}/usdt-to-inr`);
  await page.waitForLoadState('networkidle');
  const link = alertOn(page).getByRole('link');
  await moves('101.700000', 2);
  await expect(link).toHaveText(tell('en', '₹102.50'));
  await alertOn(page).getByRole('button', { name: ALERT_WORDS.en.more }).tap();
  await expect(link).toHaveText(tell('en', '₹103'));
  await moves('102.300000', 3);
  await expect(link).toHaveText(tell('en', '₹103'));
  await moves('103.100000', 4);
  await expect(link).toHaveText(tell('en', '₹104'));
});

test('on a computer it is one line on the wall, and a step stays under the pointer as the price changes', async ({ browser }) => {
  const desk = await browser.newContext({ viewport: { width: 1366, height: 641 } });
  const page = await desk.newPage();
  await page.goto(SITE);
  const more = alertOn(page).getByRole('button', { name: ALERT_WORDS.en.more });
  const before = (await more.boundingBox())!;
  await more.click();
  await expect(alertOn(page).getByRole('link')).toHaveText(tell('en', '₹102'));
  expect(await more.boundingBox()).toEqual(before);
  // All of it is on a small laptop's first screen, the ways to be paid under it included.
  await expect(alertOn(page)).toBeInViewport({ ratio: 1 });
  await expect(page.getByText('RTGS').filter({ visible: true }).first()).toBeInViewport({ ratio: 1 });
  await desk.close();
});

test('a site without a bot offers nothing it cannot keep', async ({ page }) => {
  for (const path of ['/', '/usdt-to-inr']) {
    await page.goto(`${linkBaseUrl()}${path}`);
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByTestId('rate-alert')).toHaveCount(0);
  }
});
