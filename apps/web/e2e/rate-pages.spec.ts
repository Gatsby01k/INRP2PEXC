import { type APIRequestContext, expect, test } from '@playwright/test';
import { SITE_PAGES } from '../src/content/site.ts';
import { appBaseUrl, deskSetsAutomaticPrices, linkBaseUrl } from './support.ts';

/**
 * The pages people search a price on (ADR 0055). What is held here is that the market's figure is the page itself: it is in
 * the HTML a search engine is sent and in the title it shows, never put there afterwards by a script — and that the sum on
 * the slip asks the exchange for the very deal it counted.
 */

/** Google's own crawler, by the name it gives itself. */
const GOOGLEBOT =
  'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';

const sentTo = async (request: APIRequestContext, path: string): Promise<string> =>
  (await request.get(`${linkBaseUrl()}${path}`, { headers: { 'user-agent': GOOGLEBOT } })).text();

test.beforeAll(async ({ request }) => {
  test.setTimeout(120_000);
  // The market is read as the worker reads it — a seller is paid ₹101.00, a buyer pays ₹102.00 — and the switch goes back.
  await deskSetsAutomaticPrices(true);
  await deskSetsAutomaticPrices(false);
  // The site keeps an answer for up to a minute, "no market yet" among them.
  await expect.poll(() => sentTo(request, '/usdt-to-inr'), { timeout: 90_000 }).toContain('₹101.00');
});

test('a rate page is sent with its figure: in the title, in the first line, in the sum and in the table', async ({ request }) => {
  // The dollar beside it is the European Central Bank's; a run that cannot reach it has the title without the dollar.
  const pages = [
    { path: '/usdt-to-inr', title: /^USDT to INR today: (1 USDT is )?₹101 in India/, first: 'sells for ₹101.00 in India', sum: '₹10,10,000.00' },
    { path: '/inr-to-usdt', title: /^INR to USDT today: 1 USDT costs ₹102 in India/, first: 'costs ₹102.00 in India', sum: '980.39 USDT' },
    { path: '/aaj-ka-usdt-rate', title: /^Aaj ka USDT rate: India me (1 USDT )?₹101/, first: 'India me 1 USDT ₹101.00 me bik raha hai', sum: '₹10,10,000.00' },
    // Where somebody means to sell or to buy, the page's own promise comes first and the price right after it.
    { path: '/sell-usdt-in-india', title: /^Sell USDT in India: market rate ₹101, with escrow/, first: '1 USDT sells for ₹101.00', sum: '₹10,10,000.00' },
    { path: '/buy-usdt-in-india', title: /^Buy USDT in India: market rate ₹102, escrow first/, first: '1 USDT costs ₹102.00', sum: '980.39 USDT' },
  ];
  for (const { path, title, first, sum } of pages) {
    const html = (await sentTo(request, path)).replaceAll('\u00a0', ' ');
    const [head = '', body = ''] = html.split('</head>');
    // A title drawn into the body, where a streamed page would put it, is one a crawler may not read.
    expect(/<title>([^<]+)<\/title>/.exec(head)?.[1], path).toMatch(title);
    const afterTitle = body.slice(body.indexOf('</h1>'));
    expect(afterTitle.indexOf(first), path).toBeGreaterThan(-1);
    expect(afterTitle.indexOf(first), path).toBeLessThan(400);
    expect(body, path).toContain(sum);
    // One text for the page, for the search result and for the answers marked up for an assistant.
    expect(body, path).toContain('"dateModified"');
  }
});

test('the sitemap dates the pages that print the market, by the reading they print, and no other', async ({ request }) => {
  const xml = await (await request.get(`${linkBaseUrl()}/sitemap.xml`)).text();
  const dated = [...xml.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)].map(([, loc = '', at = '']) => ({ path: new URL(loc).pathname, at }));
  expect(dated.map((d) => d.path)).toEqual(SITE_PAGES.filter((p) => p.rate || p.premium).map((p) => p.path));
  for (const { path, at } of dated) expect(Math.abs(Date.now() - Date.parse(at)), path).toBeLessThan(10 * 60_000);
});

test('a page keeps to its own rate until the browser is given a later one, and then the sign, the slip and the sum move together', async ({ page }) => {
  // The edge keeps an answer for minutes: the first one a page gets is usually older than the page.
  let answer = { SELL_USDT: '99.000000', BUY_USDT: '99.500000', trail: [], premium: null, at: new Date(Date.now() - 6 * 60_000).toISOString() };
  let asked = 0;
  await page.route('**/api/market-rate', async (route) => {
    asked += 1;
    await route.fulfill({ json: answer });
  });
  const slip = page.getByRole('main');
  const lights = slip.locator('[data-own-rate] svg path').first();

  await page.goto(`${linkBaseUrl()}/usdt-to-inr`);
  await expect.poll(() => asked).toBeGreaterThan(0);
  await page.waitForLoadState('networkidle');
  await expect(slip.locator('[data-rate]')).toHaveText('₹101.00');
  await expect(slip.locator('output')).toContainText('₹1,01,000');
  const drawn = await lights.getAttribute('d');

  // Coming back to the tab asks again, and now the answer is the later one.
  answer = { ...answer, SELL_USDT: '103.500000', BUY_USDT: '104.000000', at: new Date(Date.now() + 60_000).toISOString() };
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(slip.locator('[data-rate]')).toHaveText('₹103.50');
  await expect(slip.locator('output')).toContainText('₹1,03,500');
  await expect(lights).not.toHaveAttribute('d', drawn!);
});

test('the slip counts what is typed, and its key asks the exchange for that very deal', async ({ page }) => {
  const go = page.getByTestId('rate-go');
  const sum = page.getByRole('main').locator('output');

  await page.goto(`${linkBaseUrl()}/usdt-to-inr`);
  await expect(sum).toContainText('₹1,01,000');
  await expect(go).toHaveText('Sell 1,000 USDT');
  await page.getByLabel('You sell').fill('2500');
  await expect(sum).toContainText('₹2,52,500');
  await expect(go).toHaveText('Sell 2,500 USDT');
  await expect(go).toHaveAttribute('href', `${appBaseUrl()}/exchange?direction=sell&amount=2500`);
  // Further down the page the same sum and the same key are at the foot of the phone's screen (D-52).
  const bar = page.getByTestId('deal-bar');
  await expect(bar).toBeHidden();
  await page.locator('#guide-faq').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await expect(bar).toBeVisible();
  await expect(bar).toContainText('₹2,52,500');
  await expect(bar.getByRole('link', { name: 'Sell 2,500 USDT' })).toHaveAttribute('href', (await go.getAttribute('href'))!);

  // A buyer names the rupees, as the page they searched for does.
  await page.goto(`${linkBaseUrl()}/inr-to-usdt`);
  await page.getByLabel('You pay').fill('51000');
  await expect(sum).toContainText('500.00');
  await expect(go).toHaveText('Buy USDT for ₹51,000');
  await expect(go).toHaveAttribute('href', `${appBaseUrl()}/exchange?direction=buy&amount=51000&in=inr`);

  // A Hinglish page is Hinglish to the end, and so is the app it opens.
  await page.goto(`${linkBaseUrl()}/aaj-ka-usdt-rate`);
  await expect(go).toHaveText('1,000 USDT becho');
  await expect(go).toHaveAttribute('href', `${appBaseUrl()}/exchange?direction=sell&amount=1000&lang=hg`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Aaj ka USDT rate');
});
