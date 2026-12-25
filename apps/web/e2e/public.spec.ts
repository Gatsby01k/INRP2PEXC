import { type Locator, devices, expect, test } from '@playwright/test';
import { ABOUT_PATH, ABOUT_WORDS, APP_PATHS, FOOTER, GUIDE_FRAME, GUIDE_PAGES, ONBOARDING, OWN_ACCOUNTS, OWN_DESK, SITE_PAGES, SITE_PATHS, TELEGRAM, plainTerms, telegramUrl, withTerms } from '../src/content/site.ts';
import { HOME_WORDS } from '../src/content/window/home.ts';
import { TRADERS_PAGE } from '../src/content/traders.ts';
import { LANG_COOKIE } from '../src/i18n/lang.ts';
import { CRICKET, MATCH_PAGES } from '../src/content/cricket.ts';
import { appBaseUrl, appDb, deskSendsQuoteWithLink, linkBaseUrl, operatorBaseUrl, signIn, state } from './support.ts';
import { E2E_PUBLIC_CONTACTS } from './world.ts';
import { E2E_HEALTH_TOKEN } from '../harness/desk-server.ts';

/**
 * The public site and the headers that protect every surface (PRODUCT §7.4, SECURITY §7).
 *
 * The public host is the only origin here that a stranger can reach, so what it publishes and what it refuses
 * are both worth asserting against the built app rather than against the function that decides it. The header
 * assertions run on all three hosts, because the point of the policy is that it does not get weaker on the host
 * somebody thinks of as "just marketing".
 */
test.describe.configure({ mode: 'serial' });

/** What the home page says in English (DECISIONS D-47). */
const HOME = HOME_WORDS.en;

// This world has read no market yet, so a rate page says the title it has without one (`rate-pages.spec.ts` has the figure).
test('every route is published, each with its own words', async ({ page }) => {
  for (const site of SITE_PAGES) {
    const url = `${linkBaseUrl()}${site.path === '/' ? '' : site.path}`;
    const response = await page.goto(url);
    expect(response?.status(), site.path).toBe(200);
    await expect(page.getByRole('heading', { level: 1, name: withTerms(site.h1) })).toBeVisible();
    await expect(page).toHaveTitle(plainTerms(site.title));
    // The canonical URL is built from configuration, never from the Host header that happened to arrive.
    const canonical = page.locator('link[rel="canonical"]');
    await expect(canonical).toHaveAttribute('href', new RegExp(`${site.path === '/' ? '/?$' : site.path.replace(/\//g, '\\/')}$`));
  }
});

test('the home page is served at / and has no second address', async ({ page }) => {
  const home = await page.goto(linkBaseUrl());
  expect(home?.status()).toBe(200);
  expect(new URL(page.url()).pathname).toBe('/');
  await expect(page.getByRole('heading', { level: 1, name: HOME.hero.title.sell })).toBeVisible();

  // `/home` is where the page lives in the route tree. Asked for directly it redirects, permanently, to the
  // one address the page has — so nothing links to it, indexes it, or serves the same words twice.
  const direct = await page.request.get(`${linkBaseUrl()}/home`, { maxRedirects: 0 });
  expect(direct.status()).toBe(308);
  expect(new URL(direct.headers()['location']!, linkBaseUrl()).pathname).toBe('/');
});

test('the home page is set in the window’s own face and fetches no other', async ({ page }) => {
  // Another typeface, or a 3D engine, is not what somebody on a phone in India should wait for here.
  const asked: string[] = [];
  page.on('request', (r) => asked.push(new URL(r.url()).pathname));
  await page.goto(linkBaseUrl(), { waitUntil: 'networkidle' });
  const fonts = asked.filter((path) => path.endsWith('.woff2'));
  expect(fonts.some((path) => path.includes('AnekLatin')), fonts.join()).toBe(true);
  expect(fonts.filter((path) => /Geist/i.test(path))).toEqual([]);
  // The few Hindi words an English page prints come from the small file of those words, never from the whole script.
  expect(fonts.filter((path) => path.includes('AnekDevanagari-Variable'))).toEqual([]);
  await expect(page.locator('canvas[data-engine^="three.js"]')).toHaveCount(0);
  expect(await page.getByRole('heading', { level: 1 }).evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^"?Anek/);
});

test('the slip on the home page is the converter: it counts what is typed, turns round, and asks for that very deal', async ({ page }) => {
  await page.goto(linkBaseUrl());
  const slip = page.getByTestId('home-slip');
  const go = page.getByTestId('home-go');
  const app = appBaseUrl().replace(/[.]/g, '\\.');
  await expect(slip.getByLabel(HOME.hero.amount.sell)).toHaveValue('500');
  await expect(go).toHaveText('Sell 500 USDT');
  await expect(go).toHaveAttribute('href', new RegExp(`^${app}/exchange\\?direction=sell&amount=500$`));

  await slip.getByLabel(HOME.hero.amount.sell).fill('2500');
  await expect(go).toHaveText('Sell 2,500 USDT');
  await expect(go).toHaveAttribute('href', /direction=sell&amount=2500$/);
  // This world has read no market yet: the slip invents no figure and says who names it (`play.spec.ts` has one with).
  await expect(slip.locator('output')).toContainText(HOME.hero.noRate);
  await expect(slip.getByText(HOME.hero.noRateNote)).toBeVisible();
  await expect(slip.getByText('₹')).toHaveCount(0);

  // The key that turns it stands on the wall beside the window; in the hand, on the slip itself.
  await page.getByTestId('home-hero').getByRole('button', { name: /buy USDT/i }).filter({ visible: true }).click();
  await expect(slip.getByRole('heading', { level: 1, name: HOME.hero.title.buy })).toBeVisible();
  await expect(slip.getByLabel(HOME.hero.amount.buy)).toHaveValue('2,500');
  await expect(go).toHaveAttribute('href', /direction=buy&amount=2500$/);

  // Nothing typed is nothing to ask for: the slip says so and the field has the caret.
  await slip.getByLabel(HOME.hero.amount.buy).fill('');
  await page.getByTestId('home-hero').getByRole('link', { name: HOME.hero.turnShort.buy, exact: true }).filter({ visible: true }).click();
  await expect(slip.getByRole('alert')).toHaveText(HOME.hero.empty);
  await expect(slip.getByLabel(HOME.hero.amount.buy)).toBeFocused();
  expect(new URL(page.url()).pathname).toBe('/');
});

test('one key turns the whole page to Hindi and Hinglish, and the choice goes with the visitor into the app', async ({ page }) => {
  await page.goto(linkBaseUrl());
  await page.getByRole('banner').getByRole('button', { name: `${HOME.nav.language}: हिंदी` }).click();
  await expect(page.getByRole('heading', { level: 1, name: HOME_WORDS.hi.hero.title.sell })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: HOME_WORDS.hi.how.title.sell })).toBeVisible();
  await expect(page.getByTestId('home-go')).toHaveAttribute('href', /direction=sell&amount=500&lang=hi$/);
  // Kept for the next visit, and one page to a search engine whichever is read.
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: HOME_WORDS.hi.hero.title.sell })).toBeVisible();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /[^=]\/?$/);
  await page.getByRole('banner').getByRole('button', { name: `${HOME_WORDS.hi.nav.language}: Hinglish` }).click();
  await expect(page.getByRole('heading', { level: 1, name: HOME_WORDS.hg.hero.title.sell })).toBeVisible();
  await page.getByRole('banner').getByRole('button', { name: `${HOME_WORDS.hg.nav.language}: English` }).click();
  await expect(page.getByRole('heading', { level: 1, name: HOME.hero.title.sell })).toBeVisible();
});

test('the home page says its few things once, ends with one call to action, and links only to what exists', async ({ page }) => {
  await page.goto(linkBaseUrl());
  for (const heading of [HOME.how.title.sell, HOME.people.title, HOME.own.title, HOME.faq.title, HOME.prices.title, HOME.large.title, HOME.app.title, HOME.last.join(' ')]) {
    await expect(page.getByRole('heading', { level: 2, name: heading })).toBeVisible();
  }

  // One action at the end, into the client app — not a second pair of Buy and Sell buttons.
  const closing = page.getByRole('region', { name: HOME.last.join(' ') });
  await expect(closing.getByRole('link')).toHaveCount(1);
  await expect(page.getByTestId('home-last')).toHaveAttribute('href', `${appBaseUrl()}/exchange?direction=sell&amount=500`);

  // The person who answers for INRP2P is on it beside the robot, and leads to the page that says who that is (D-50).
  const people = page.getByRole('region', { name: HOME.people.title });
  await expect(people.getByRole('link')).toHaveAttribute('href', ABOUT_PATH);

  // Every footer and masthead link is a published page, a section of the home page that is there, the client app, or
  // one of the addresses this run configured — or one of INRP2P's own accounts, which the footer lists in full.
  const footer = page.getByRole('contentinfo');
  await expect(footer.getByRole('heading', { name: HOME.footer.follow })).toBeVisible();
  await expectAccounts(footer, { handles: false });
  const hrefs = await footer.getByRole('link').evaluateAll((links) => links.map((a) => a.getAttribute('href') ?? ''));
  for (const path of [...SITE_PATHS, '/partners']) if (path !== '/') expect(hrefs, path).toContain(path);
  hrefs.push(...(await page.getByRole('navigation', { name: HOME.nav.label }).getByRole('link').evaluateAll((links) => links.map((a) => a.getAttribute('href') ?? ''))));
  const configured = Object.values(E2E_PUBLIC_CONTACTS);
  for (const href of hrefs) {
    if (href.startsWith('#')) await expect(page.locator(href), href).toHaveCount(1);
    // The published pages, the trader page (ADR 0031), the game's (ADR 0051) and the partner page (ADR 0052).
    else if (href.startsWith('/')) expect([...SITE_PATHS, '/traders', '/supercricket', '/partners'], href).toContain(href);
    else if (href.startsWith('mailto:')) expect(configured, href).toContain(href.slice('mailto:'.length).split('?')[0]);
    else if (!href.startsWith(appBaseUrl())) expect(OWN_ACCOUNTS.map((a) => a.url), href).toContain(href);
  }
  expect(hrefs).toContain(onboardingHref());

  // The guides, the app and old links still point at parts of this page: each is there.
  for (const id of ['how-it-works', 'why', 'rate', 'otc', 'own-desk', 'app', 'faq']) await expect(page.locator(`#${id}`), id).toHaveCount(1);
});

/**
 * INRP2P's own accounts where `scope` lists them: each by whose it is, at its own address, and opened in a tab of its own
 * that is handed neither this page nor its address. A footer with the room says the name each goes by too (`handles`).
 */
async function expectAccounts(scope: Locator, { handles = true }: { handles?: boolean } = {}): Promise<void> {
  for (const a of OWN_ACCOUNTS) {
    const link = scope.locator(`a[href="${a.url}"]`);
    await expect(link, a.url).toHaveCount(1);
    await expect(link, a.url).toContainText(a.label);
    if (handles) await expect(link, a.url).toContainText(a.handle);
    await expect(link, a.url).toHaveAttribute('target', '_blank');
    await expect(link, a.url).toHaveAttribute('rel', 'noopener noreferrer');
    // Its network's mark: named to a screen reader where the label does not say it ("Official channel" is Telegram's).
    await expect(link.locator('svg'), a.url).toHaveCount(1);
  }
}

/** Where a visitor without a client account opens one: the workspace gateway on the app host (D-17). */
const onboardingHref = (): string => `${appBaseUrl()}${ONBOARDING.appPath}`;

test('a visitor without a client account is offered one way in, wherever the question comes up', async ({ page }) => {
  await page.goto(linkBaseUrl());
  // The slip's key goes straight to the client app, which opens an account for whoever has none.
  await expect(page.getByTestId('home-go')).toHaveAttribute('href', new RegExp(`^${appBaseUrl()}/exchange`));
  // Existing clients go into the workspace from the masthead; the client app asks for a code if it needs one.
  await expect(page.getByRole('banner').getByRole('link', { name: HOME.nav.signIn })).toHaveAttribute('href', `${appBaseUrl()}/exchange`);
  // Whoever would rather have a window of their own is led to the trader page, the one address every trader is sent to.
  await expect(page.getByRole('main').getByRole('link', { name: HOME.own.key })).toHaveAttribute('href', '/traders');
  await expect(page.getByRole('contentinfo').getByRole('link', { name: ONBOARDING.label })).toHaveAttribute('href', onboardingHref());

  // And on a page a search engine sends someone to, under its actions and in its masthead.
  await page.goto(`${linkBaseUrl()}/usdt-to-inr`);
  await expect(page.getByRole('main').getByRole('link', { name: ONBOARDING.label })).toHaveAttribute('href', onboardingHref());
  await expect(page.getByRole('banner').getByRole('link', { name: 'Sign in', exact: true })).toHaveAttribute('href', `${appBaseUrl()}/exchange`);
  await expect(page.getByRole('banner').getByRole('link', { name: OWN_DESK.nav })).toHaveAttribute('href', '/traders');
});

test('the questions open one at a time, the rest on asking, and a person is one link away', async ({ page }) => {
  await page.goto(linkBaseUrl());
  const faq = page.locator('#faq');
  const question = (i: number) => faq.locator('details[name="ask"]').nth(i);
  const answer = (i: number) => faq.getByText(withTerms(HOME.faq.items[i]![1]), { exact: true });
  await expect(faq.locator('details[name="ask"]')).toHaveCount(HOME.faq.items.length);
  await expect(faq.locator('details[open]')).toHaveCount(0);

  await question(0).locator('summary').click();
  await expect(answer(0)).toBeVisible();
  // Opening another closes the first: the answers are one group.
  await question(1).locator('summary').click();
  await expect(answer(1)).toBeVisible();
  await expect(answer(0)).toBeHidden();

  // Beside the prices there is room for every question; in the hand, the first ones, and the rest on asking.
  const last = HOME.faq.items.length - 1;
  await expect(question(last)).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(question(last)).toBeHidden();
  await faq.getByText(HOME.faq.all, { exact: true }).click();
  await question(last).locator('summary').click();
  await expect(answer(last)).toBeVisible();
  await expect(faq.getByRole('link', { name: HOME.faq.ask })).toHaveAttribute('href', telegramUrl(TELEGRAM.ceo.handle));
});

test('in the hand the small parts are lines that open, and an address that points at one finds it open', async ({ page }) => {
  const app = page.locator('#app');
  const android = app.getByRole('link', { name: HOME.app.android });
  await page.goto(linkBaseUrl());
  await expect(android).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(android).toBeHidden();
  await app.getByText(HOME.app.title, { exact: true }).click();
  await expect(android).toHaveAttribute('href', APP_PATHS.apk);
  await expect(android).toBeVisible();
  // `inrp2p.com/app`, printed in a chat, is the same part of the same page.
  await page.goto('about:blank');
  await page.goto(`${linkBaseUrl()}${APP_PATHS.short}`);
  await expect(page).toHaveURL(new RegExp(`${APP_PATHS.section}$`));
  await expect(android).toBeInViewport();
});

test('in the hand the deal is one: typed at the window, it keeps at the foot of the screen, turns the steps round, and is what the last key asks for (D-52)', async ({ browser }) => {
  const phone = await browser.newContext({ ...devices['iPhone 14'] });
  const page = await phone.newPage();
  const slip = page.getByTestId('home-slip');
  const bar = page.getByTestId('deal-bar');

  // The key is on the first screen of a phone, so there is nothing to keep at its foot yet.
  await page.goto(linkBaseUrl());
  await expect(page.getByTestId('home-go')).toBeInViewport({ ratio: 1 });
  await expect(bar).toBeAttached();
  await expect(bar).toBeHidden();
  await expect(page.getByRole('heading', { level: 2, name: HOME.how.title.sell })).toBeVisible();

  await slip.getByLabel(HOME.hero.amount.sell).fill('1200');
  await page.locator('#faq').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await expect(bar).toBeVisible();
  await expect(bar.getByRole('link')).toHaveText('Sell 1,200 USDT');
  await expect(bar.getByRole('link')).toHaveAttribute('href', `${appBaseUrl()}/exchange?direction=sell&amount=1200`);

  // Back at the window the page's own key is in reach again; a buyer is told a buyer's steps.
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(bar).toBeHidden();
  await page.getByTestId('home-hero').getByRole('button', { name: /buy USDT/i }).filter({ visible: true }).tap();
  await expect(page.getByRole('heading', { level: 2, name: HOME.how.title.buy })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: HOME.how.title.sell })).toHaveCount(0);

  // The last key asks for the same deal, and where it is on the screen the bar is not.
  const last = page.getByTestId('home-last');
  await last.scrollIntoViewIfNeeded();
  await expect(last).toHaveText('Buy 1,200 USDT');
  await expect(last).toHaveAttribute('href', `${appBaseUrl()}/exchange?direction=buy&amount=1200`);
  await expect(bar).toBeHidden();

  // A trader's guide keeps the trader's own key there; the page about INRP2P asks nobody for a deal.
  const guide = GUIDE_PAGES.find((g) => g.audience === 'trader')!;
  await page.goto(`${linkBaseUrl()}${guide.path}`);
  await page.locator('#guide-faq').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await expect(bar.getByRole('link')).toHaveAttribute('href', new RegExp(`^${appBaseUrl()}/`));
  await expect(bar).toBeVisible();
  await page.goto(`${linkBaseUrl()}${ABOUT_PATH}`);
  await expect(bar).toHaveCount(0);
  await phone.close();
});

test('on a phone the app is offered on a slip once the page has been read, in the page’s own language, and put away it stays away', async ({ browser }) => {
  const phone = await browser.newContext({ ...devices['iPhone 14'] });
  await phone.addCookies([{ name: LANG_COOKIE, value: 'hi', url: linkBaseUrl() }]);
  const page = await phone.newPage();
  const words = HOME_WORDS.hi.app;
  const offer = page.getByRole('region', { name: words.offer.line });
  const toTheEnd = () => page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

  // While the page is read, the foot of the screen is the deal's (D-52); at the end of its paper it is the app's.
  await page.goto(linkBaseUrl());
  await expect(page.getByTestId('app-banner')).toBeAttached();
  await expect(offer).toBeHidden();
  await page.evaluate(() => window.scrollTo(0, window.innerHeight));
  await expect(page.getByTestId('deal-bar')).toBeVisible();
  await expect(offer).toBeHidden();
  await toTheEnd();
  await expect(offer).toContainText(words.offer.line);
  await expect(page.getByTestId('deal-bar')).toBeHidden();

  // An iPhone has no file to fetch: it is shown the three steps, and the first one keeps the language.
  await offer.getByRole('button', { name: words.offer.get }).tap();
  const steps = page.getByRole('dialog', { name: words.steps.title });
  await expect(steps.getByRole('listitem')).toHaveText([...words.steps.lines]);
  await expect(steps.getByRole('link', { name: words.steps.open })).toHaveAttribute('href', `${appBaseUrl()}/?lang=hi`);
  await steps.getByRole('button', { name: words.steps.close }).tap();
  await expect(steps).toBeHidden();

  await offer.getByRole('button', { name: words.offer.later }).tap();
  await expect(offer).toHaveCount(0);
  await page.reload({ waitUntil: 'networkidle' });
  await toTheEnd();
  await expect(page.getByTestId('app-banner')).toHaveCount(0);
  await phone.close();
});

/** The home page's way into the workspace is a real navigation to the client host, and the way back is the home page. */
test('the way into the workspace: sign-in on the client host, its own validation, and back', async ({ page }) => {
  await page.goto(linkBaseUrl());
  await page.getByRole('banner').getByRole('link', { name: HOME.nav.signIn }).click();
  // Signed out, the workspace's gate sends the visitor to its sign-in: the gateway, on the client host.
  await expect(page).toHaveURL(`${appBaseUrl()}/sign-in`);
  await expect(page).toHaveTitle('Workspace access — INRP2P Exchange');
  await expect(page.getByRole('heading', { level: 1, name: 'One email. No password.' })).toBeVisible();
  await expect(page.getByText('We send a code to your email. New here? The same code opens your account.')).toBeVisible();

  // Validation is the surface's own, beside the field; the browser's bubble is never used.
  // The field is where the page puts focus on arrival. (Asked of the document rather than with `toBeFocused`,
  // which also wants the window focused — and headless Chromium never focuses one after a cross-origin click.)
  const email = page.getByLabel('Email', { exact: true });
  await expect.poll(() => email.evaluate((el) => document.activeElement === el)).toBe(true);
  await expect(page.getByRole('button', { name: 'Continue' })).toBeDisabled();
  await email.fill('treasury@acmepay');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Enter your full email, like name@example.com.' })).toBeVisible();
  await expect(email).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('form').first()).toHaveAttribute('novalidate', '');

  // A new client opens their account right here (D-17); a trader is shown the other door, to their own exchange;
  // the way back is the home page.
  await expect(page.getByRole('link', { name: /Open your exchange/ })).toHaveAttribute('href', '/become-a-trader');
  await page.getByRole('banner').getByRole('link', { name: 'Back to exchange' }).click();
  await expect(page.getByRole('heading', { level: 1, name: HOME.hero.title.sell })).toBeVisible();
});

test('the public host still refuses everything it does not publish', async ({ page }) => {
  for (const path of ['/exchange', '/orders', '/pnl', '/sign-in', '/api/receipts/IX-000000-0000']) {
    const res = await page.request.get(`${linkBaseUrl()}${path}`, { maxRedirects: 0 });
    expect(res.status(), path).toBe(401);
  }
});

test('crawlers are told the truth on every host', async ({ page }) => {
  const publicRobots = await page.request.get(`${linkBaseUrl()}/robots.txt`);
  expect(publicRobots.status()).toBe(200);
  const robots = await publicRobots.text();
  expect(robots).toContain('Allow: /');
  // A quote link is private to whoever was sent it.
  expect(robots).toContain('Disallow: /q/');
  // Deal links are private too, and the endpoints are not pages — except the market rate the pages draw with.
  expect(robots).toContain('Disallow: /d/');
  expect(robots).toContain('Disallow: /api/');
  expect(robots).toContain('Allow: /api/market-rate');
  expect(robots).toMatch(/Sitemap: https?:\/\/[^\s]+\/sitemap\.xml/);

  const sitemap = await page.request.get(`${linkBaseUrl()}/sitemap.xml`);
  expect(sitemap.status()).toBe(200);
  expect(sitemap.headers()['content-type']).toContain('application/xml');
  const xml = await sitemap.text();
  for (const path of SITE_PATHS) {
    const suffix = path === '/' ? '/' : path;
    expect(xml, path).toContain(`<loc>`);
    expect(xml, path).toContain(suffix);
  }
  // The site's pages, the trader page every trader campaign links to, and the partner page (ADR 0052).
  expect(xml).toContain('/traders</loc>');
  expect(xml).toContain('/partners</loc>');
  // A match's page is for a link in a chat and asks not to be indexed, so none is listed (ADR 0051 §2.2).
  expect(MATCH_PAGES.filter((m) => xml.includes(m.path)).map((m) => m.path)).toEqual([]);
  expect((xml.match(/<url>/g) ?? []).length).toBe(SITE_PATHS.length + 2);
  // A page is dated only by the market's reading it prints, and this world has none yet (`rate-pages.spec.ts`).
  expect(xml).not.toContain('<lastmod>');

  // The site as an assistant reads it: every guide, by its own address, in the words the pages say.
  const llms = await page.request.get(`${linkBaseUrl()}/llms.txt`);
  expect(llms.status()).toBe(200);
  const text = await llms.text();
  for (const site of SITE_PAGES.filter((p) => p.path !== '/')) expect(text, site.path).toContain(`${site.path}): `);

  // India's USDT premium, day by day, for anyone to cite — or a plain 503 when there is no dollar or no day to measure
  // (this world records no market history), never an empty file that would read as a quiet market.
  const premium = await page.request.get(`${linkBaseUrl()}/usdt-premium-india.csv`);
  expect([200, 503]).toContain(premium.status());
  if (premium.status() === 200) {
    expect(premium.headers()['content-type']).toContain('text/csv');
    expect((await premium.text()).split('\n')[0]).toBe('date_ist,p2p_usdt_inr,exchanges_usdt_inr,ecb_usd_inr,ecb_date,p2p_premium_percent,exchanges_premium_percent');
  }

  // The private surfaces ask not to be crawled at all, and publish no sitemap or llms.txt of their own pages.
  for (const base of [operatorBaseUrl(), appBaseUrl()]) {
    const res = await page.request.get(`${base}/robots.txt`);
    expect(await res.text(), base).toContain('Disallow: /');
    expect((await page.request.get(`${base}/sitemap.xml`)).status(), base).toBe(404);
    expect((await page.request.get(`${base}/llms.txt`)).status(), base).toBe(404);
    // The premium's days are the public site's: there, a private host sends the request to sign in instead.
    const csv = await page.request.get(`${base}/usdt-premium-india.csv`);
    expect(csv.headers()['content-type'] ?? '', base).not.toContain('text/csv');
  }
  // ADR 0048: the app host lets a messenger read the card of a friend's SuperCricket link, and nothing else; the desk, nothing.
  expect(await (await page.request.get(`${appBaseUrl()}/robots.txt`)).text()).toBe('User-agent: *\nAllow: /supercricket\nDisallow: /\n');
  expect(await (await page.request.get(`${operatorBaseUrl()}/robots.txt`)).text()).toBe('User-agent: *\nDisallow: /\n');
});

test('SuperCricket is a page of the site: indexed, played in place, with a page for every match of the season (ADR 0051)', async ({ page }) => {
  type Graph = { '@graph': { '@type': string; '@id'?: string; itemListElement?: { name: string }[]; isAccessibleForFree?: boolean }[] };
  const graphOf = async (): Promise<{ raw: string; nodes: Graph['@graph'] }> => {
    const raw = await page.locator('script[type="application/ld+json"]').innerText();
    return { raw, nodes: (JSON.parse(raw) as Graph)['@graph'] };
  };

  // The game's own page, at the address the app's host uses for the game itself — here a page of the site.
  const game = await page.goto(`${linkBaseUrl()}/supercricket`);
  expect(game?.status()).toBe(200);
  expect(new URL(page.url()).pathname).toBe('/supercricket');
  await expect(page.getByRole('heading', { level: 1, name: 'SuperCricket with Bhai' })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /^index, follow, max-image-preview:large$/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/supercricket$/);
  // The table is read after the ground is sent, and arrives in the same response.
  await expect(page.getByTestId('day-table')).toBeVisible();
  // Search is told it is a free game in a browser — one node — and nothing about a rating, a price or a sporting event.
  const told = await graphOf();
  expect(told.nodes.filter((n) => n['@type'] === 'VideoGame')).toHaveLength(1);
  expect(told.nodes.find((n) => n['@type'] === 'VideoGame')).toMatchObject({ '@id': expect.stringMatching(/\/supercricket#game$/), isAccessibleForFree: true });
  for (const forbidden of ['aggregateRating', 'review', 'offers', 'price', 'SportsEvent', 'startDate']) expect(told.raw, forbidden).not.toContain(`"${forbidden}`);
  // Every match of the season is a link to its own page, and the page's own questions and the other guides follow.
  const season = page.getByRole('navigation', { name: CRICKET.series.all });
  for (const match of MATCH_PAGES) await expect(season.locator(`a[href="${match.path}"]`), match.path).toHaveCount(1);
  await expect(page.getByRole('heading', { level: 2, name: 'Questions people ask' }).or(page.locator('#guide-faq'))).toBeVisible();
  await expect(page.locator('#guide-more')).toBeVisible();
  // The way in plays the game in place: its code comes on the tap.
  await page.locator('[data-play="supercricket"]').first().click();
  await expect(page.getByRole('dialog', { name: 'SuperCricket with Bhai' })).toBeVisible();

  // The inside of the rewrite is not a second address, and the app's host keeps its own page out of every index.
  const inside = await page.request.get(`${linkBaseUrl()}/lp/supercricket`, { maxRedirects: 0 });
  expect(inside.status()).toBe(308);
  expect(new URL(inside.headers()['location']!, linkBaseUrl()).pathname).toBe('/supercricket');
  expect(await (await page.request.get(`${appBaseUrl()}/supercricket`)).text()).toContain('noindex');
  expect((await page.request.get(`${appBaseUrl()}/lp/supercricket`, { maxRedirects: 0 })).status()).not.toBe(200);

  // A match's page: its own heading and words, under the game's page in the trail, saying it is not the live score.
  const match = MATCH_PAGES[0]!;
  const opened = await page.goto(`${linkBaseUrl()}${match.path}`);
  expect(opened?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1, name: `India v ${match.rival}` })).toBeVisible();
  await expect(page).toHaveTitle(new RegExp(`^India vs ${match.rival}, ${match.match}: play it yourself, free`));
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', new RegExp(`${match.path}$`));
  // Every match's page is in the same words: a link in a chat opens it, a search never shows it, and its links are followed.
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /^noindex, follow$/);
  await expect(page.getByText(CRICKET.notLive)).toBeVisible();
  const trail = (await graphOf()).nodes.find((n) => n['@type'] === 'BreadcrumbList')?.itemListElement?.map((step) => step.name);
  expect(trail?.slice(1)).toEqual(['SuperCricket', `India v ${match.rival}`]);
  // Its series, each match a link, this one marked as the page being read.
  const series = page.getByRole('navigation', { name: CRICKET.series.title });
  await expect(series.locator('a[aria-current="page"]')).toHaveAttribute('href', match.path);
  await expect(series.locator(`a[href="${MATCH_PAGES[1]!.path}"]`)).toHaveCount(1);
  await expect(page.locator('[data-play="supercricket"]').first()).toBeVisible();

  // A match the fixtures do not list is the site's page-not-found, not a trip to the app's sign-in.
  const missing = await page.request.get(`${linkBaseUrl()}/supercricket/india-vs-nobody-1st-odi-delhi-2026`, { maxRedirects: 0, headers: { accept: 'text/html' } });
  expect(missing.status()).toBe(404);

  // The Hinglish guide: its first action is to play, on this site.
  await page.goto(`${linkBaseUrl()}/cricket-game-khelo`);
  const lede = page.locator('#content');
  await expect(lede.getByRole('link', { name: CRICKET.guide.play['hi-Latn'], exact: true })).toHaveAttribute('href', '/supercricket');
  await expect(lede.getByRole('link', { name: CRICKET.guide.sell['hi-Latn'], exact: true })).toHaveAttribute('href', '/usdt-kaise-beche');

  // Opened from Telegram's Play button, the pass in the address is kept for the tab and taken off it, and the game opens.
  await page.goto(`${linkBaseUrl()}/supercricket#tg=${'a'.repeat(40)}.${'b'.repeat(43)}`);
  await expect(page.getByRole('dialog', { name: 'SuperCricket with Bhai' })).toBeVisible();
  expect(new URL(page.url()).hash).toBe('');
  expect(await page.evaluate(() => window.sessionStorage.getItem('inrp2p.play.telegram'))).toBe(`${'a'.repeat(40)}.${'b'.repeat(43)}`);
});

test('who runs INRP2P: people to write to, a robot stamped a robot, every account of ours, and a way there from every guide', async ({ page }) => {
  await page.goto(`${linkBaseUrl()}${ABOUT_PATH}`);
  const { answers, accounts, slip } = ABOUT_WORDS;
  const cards = page.getByRole('region', { name: answers.title }).getByRole('listitem');
  await expect(cards).toHaveCount(3);
  // The people first, each with a way to write to them, and the robot after.
  for (const [i, who, contact] of [[0, answers.arjun, TELEGRAM.director], [1, answers.ceo, TELEGRAM.ceo]] as const) {
    await expect(cards.nth(i).getByRole('heading', { name: who.name })).toBeVisible();
    await expect(cards.nth(i)).toContainText(who.stamp);
    await expect(cards.nth(i).getByRole('link')).toHaveAttribute('href', telegramUrl(contact.handle));
  }
  await expect(cards.nth(2).getByRole('heading', { name: answers.bhai.name })).toBeVisible();
  await expect(cards.nth(2)).toContainText(answers.bhai.stamp);
  // A person is shown by their own photograph or not at all (D-50): Arjun's, none for the CEO, and the robot's own face.
  await expect(cards.nth(0).getByRole('img', { name: answers.arjun.photo })).toBeVisible();
  await expect(cards.nth(1).locator('img')).toHaveCount(0);
  await expect(cards.locator('img')).toHaveCount(2);

  // The list a stranger's message is checked against: every account of ours, each with the address to compare.
  const ours = page.getByRole('region', { name: accounts.title });
  await expectAccounts(ours);
  await expect(ours.getByRole('link', { name: `@${TELEGRAM.director.handle}` })).toHaveAttribute('href', telegramUrl(TELEGRAM.director.handle));
  await expect(page.getByText(accounts.unsure.body)).toBeVisible();

  // The slip leads to a person first, and to a deal after.
  const main = page.getByRole('main');
  await expect(main.getByRole('link', { name: slip.key, exact: true })).toHaveAttribute('href', telegramUrl(TELEGRAM.ceo.handle));
  await expect(main.getByRole('link', { name: 'Sell USDT', exact: true })).toHaveAttribute('href', new RegExp(`^${appBaseUrl()}/exchange`));

  // A search engine is told that the page is about the organization every page of the site is written by.
  const graph = (JSON.parse(await page.locator('script[type="application/ld+json"]').innerText()) as { '@graph': { '@type': string; '@id'?: string; author?: { '@id': string }; mainEntity?: { '@id': string } }[] })['@graph'];
  const inrp2p = graph.find((n) => n['@type'] === 'Organization')?.['@id'];
  const about = graph.find((n) => n['@type'] === 'AboutPage');
  expect(inrp2p).toBeTruthy();
  expect(about?.mainEntity?.['@id']).toBe(inrp2p);
  expect(about?.author?.['@id']).toBe(inrp2p);
  // And who works for it, in the words of the card.
  const person = graph.find((n) => n['@type'] === 'Person');
  expect(person).toMatchObject({ name: answers.arjun.name, jobTitle: answers.arjun.role, worksFor: { '@id': inrp2p }, sameAs: [telegramUrl(TELEGRAM.director.handle)] });

  // Every guide says whose words it is and leads here; the page itself and the game's have no such line.
  for (const site of SITE_PAGES.filter((p) => p.path !== '/')) {
    const by = GUIDE_FRAME[site.lang ?? 'en'].by;
    await page.goto(`${linkBaseUrl()}${site.path}`);
    const line = page.getByRole('main').locator('p').filter({ hasText: by.line });
    if (site.about || site.game) await expect(line, site.path).toHaveCount(0);
    else await expect(line.getByRole('link', { name: by.who }), site.path).toHaveAttribute('href', ABOUT_PATH);
    await expect(page.getByRole('contentinfo').getByRole('link', { name: FOOTER.links.about }), site.path).toHaveAttribute('href', ABOUT_PATH);
  }
  expect(GUIDE_PAGES.map((p) => p.path)).not.toContain(ABOUT_PATH);
});

test('the structured data describes the page and invents no figure', async ({ page }) => {
  await page.goto(linkBaseUrl());
  const raw = await page.locator('script[type="application/ld+json"]').innerText();
  const data = JSON.parse(raw) as { '@graph': { '@type': string; sameAs?: string[] }[] };
  const types = data['@graph'].map((n) => n['@type']);
  expect(types).toContain('Organization');
  expect(types).toContain('WebSite');
  expect(types).toContain('WebPage');
  // The organisation is the one behind every account the site lists as its own, and behind no other.
  expect(data['@graph'].find((n) => n['@type'] === 'Organization')?.sameAs).toEqual(OWN_ACCOUNTS.map((a) => a.url));
  // The markup a landing page reaches for when it wants to look established, and cannot have here. Matched as
  // JSON keys rather than as words: the page's own prose says "price" often, and should.
  for (const forbidden of ['aggregateRating', 'review', 'ratingValue', 'reviewCount', 'offers', 'price', 'priceRange']) {
    expect(raw, forbidden).not.toContain(`"${forbidden}":`);
  }
  // It is served inline, so it must carry the nonce of the very response that delivered it. Read from the raw
  // HTML rather than the DOM: browsers deliberately hide the nonce attribute after parsing, so a DOM assertion
  // would pass on a page whose nonce was wrong and fail on one whose nonce was right.
  const served = await page.request.get(linkBaseUrl());
  const html = await served.text();
  const cspNonce = served.headers()['content-security-policy']!.match(/'nonce-([^']+)'/)![1]!;
  const tag = html.match(/<script type="application\/ld\+json" nonce="([^"]+)"/);
  expect(tag, 'the structured data is served with a nonce').not.toBeNull();
  expect(tag![1]).toBe(cspNonce);
});

test('the USDT premium is published as a dataset with its licence, stated the same way everywhere', async ({ page }) => {
  await page.goto(`${linkBaseUrl()}/usdt-premium-india`);
  const data = JSON.parse(await page.locator('script[type="application/ld+json"]').innerText()) as { '@graph': Record<string, unknown>[] };
  const dataset = data['@graph'].find((n) => n['@type'] === 'Dataset')!;
  // Search Console asks a dataset for its licence; the page states it in words and links it as Creative Commons asks.
  expect(dataset.license).toBe('https://creativecommons.org/licenses/by/4.0/');
  expect(dataset.creator).toMatchObject({ '@type': 'Organization', name: 'INRP2P Exchange' });
  expect(dataset.distribution).toEqual([expect.objectContaining({ encodingFormat: 'text/csv', contentUrl: expect.stringMatching(/\/usdt-premium-india\.csv$/) })]);
  // The figures, and the licence line under them, are drawn only when there is a premium to show.
  const licence = page.locator('a[rel="license"]');
  if ((await licence.count()) > 0) await expect(licence).toHaveAttribute('href', dataset.license as string);
});

test('every surface sends the same policy, and a fresh nonce each time', async ({ page }) => {
  const targets = [
    { name: 'public', url: `${linkBaseUrl()}/usdt-otc-india` },
    { name: 'client', url: `${appBaseUrl()}/sign-in` },
    { name: 'desk', url: `${operatorBaseUrl()}/sign-in` },
  ];
  const nonces = new Set<string>();
  for (const target of targets) {
    const res = await page.request.get(target.url, { maxRedirects: 0 });
    const csp = res.headers()['content-security-policy'];
    expect(csp, target.name).toBeTruthy();
    expect(csp, target.name).toContain("frame-ancestors 'none'");
    expect(csp, target.name).toContain("object-src 'none'");
    expect(csp, target.name).toContain("base-uri 'none'");
    expect(csp, target.name).toContain("'strict-dynamic'");
    const script = csp!.split(';').map((d) => d.trim()).find((d) => d.startsWith('script-src'))!;
    expect(script, target.name).not.toContain("'unsafe-inline'");
    expect(script, target.name).not.toContain("'unsafe-eval'");
    nonces.add(script.match(/'nonce-([^']+)'/)![1]!);

    expect(res.headers()['x-frame-options'], target.name).toBe('DENY');
    expect(res.headers()['x-content-type-options'], target.name).toBe('nosniff');
    expect(res.headers()['referrer-policy'], target.name).toBe('no-referrer');
    expect(res.headers()['permissions-policy'], target.name).toContain('camera=()');
    // This harness is plain http, so the one header that must never be sent over http is not sent.
    expect(res.headers()['strict-transport-security'], target.name).toBeUndefined();
  }
  expect(nonces.size, 'every request gets its own nonce').toBe(targets.length);
});

test('the probes answer on every host, and the one with figures in it does not', async ({ page }) => {
  for (const base of [linkBaseUrl(), appBaseUrl(), operatorBaseUrl()]) {
    const live = await page.request.get(`${base}/api/health/live`);
    expect(live.status(), `${base} live`).toBe(200);
    expect(await live.json()).toEqual({ status: 'live' });

    const ready = await page.request.get(`${base}/api/health/ready`);
    expect(ready.status(), `${base} ready`).toBe(200);
    expect(await ready.json()).toEqual({ status: 'ready' });
    // Neither probe says anything about the business — that is what lets them be open.
    expect(JSON.stringify(await ready.json()).length).toBeLessThan(40);

    // The full picture carries capacity, holds and scanner lag, so it is refused without a token or a session.
    const status = await page.request.get(`${base}/api/health/status`, { maxRedirects: 0 });
    expect(status.status(), `${base} status`).toBe(401);
    expect((await page.request.get(`${base}/api/health/metrics`, { maxRedirects: 0 })).status(), `${base} metrics`).toBe(401);
  }
  // A monitoring system has a token, not a session: on the desk host it reads the picture and the metrics with it.
  const headers = { 'x-inrp2p-health-token': E2E_HEALTH_TOKEN };
  const status = await page.request.get(`${operatorBaseUrl()}/api/health/status`, { headers, maxRedirects: 0 });
  expect([200, 503]).toContain(status.status());
  const body = (await status.json()) as { checks: { id: string; group: string }[]; liquidity: string; newBusiness: { paused: boolean } };
  expect(body.checks.map((c) => c.id)).toContain('worker_heartbeat_age_seconds');
  expect(body.newBusiness.paused).toBe(false);
  const metrics = await page.request.get(`${operatorBaseUrl()}/api/health/metrics`, { headers, maxRedirects: 0 });
  expect(metrics.status()).toBe(200);
  expect(await metrics.text()).toMatch(/^inrp2p_ready [0-2]$/m);
  // A wrong token is no token.
  expect((await page.request.get(`${operatorBaseUrl()}/api/health/status`, { headers: { 'x-inrp2p-health-token': `${E2E_HEALTH_TOKEN}x` }, maxRedirects: 0 })).status()).toBe(401);
});

test('a page under the policy loads without the browser refusing anything', async ({ page }) => {
  const violations: string[] = [];
  const errors: string[] = [];
  page.on('console', (message) => {
    const text = message.text();
    if (/Content Security Policy|Refused to (execute|load|apply)/i.test(text)) violations.push(text);
    else if (message.type() === 'error') errors.push(text);
  });
  await page.goto(linkBaseUrl());
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  // The quote link is the one public page that runs JavaScript of its own — a countdown against a firm price.
  // If the policy blocked its scripts the countdown would simply never move, which is not something a person
  // notices until a client says the price expired while they were reading it.
  const quote = await deskSendsQuoteWithLink({ amount: '1000', clientRate: '102.000000' });
  await page.goto(`${linkBaseUrl()}/q/${quote.token}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Bhai holds this price' })).toBeVisible();
  // The client sign-in page is the strongest check available without a session: it is a React island that only
  // works if the framework's own scripts ran, which under `strict-dynamic` means they were nonced correctly.
  // The client sign-in page is the strongest check available without a session: its button is disabled until
  // React sees what was typed. If `strict-dynamic` had blocked the framework's scripts the page would still
  // render — server-rendered HTML always does — and the button would stay disabled forever.
  await page.goto(`${appBaseUrl()}/sign-in`);
  const submit = page.getByRole('button', { name: 'Continue' });
  await expect(submit).toBeDisabled();
  await page.getByRole('textbox').first().fill('someone@example.test');
  await expect(submit).toBeEnabled();
  expect(violations, violations.join('\n')).toEqual([]);
  // Any console error at all on a public page is worth failing for: it is what Lighthouse reports as a
  // best-practices failure, and on these pages there is nothing that should be logging one.
  expect(errors, errors.join('\n')).toEqual([]);
});

/**
 * `inrp2p.com/traders` — the one page every trader campaign links to (migration 0053). It is the page itself, not a door
 * into the workspace; everything under it still is. Every way in carries where the visitor came from to the trader
 * sign-in, the side they chose goes with it, and the desk sees the campaign's row.
 */
test('the trader page: one address, every way in carries the campaign, and the desk sees where traders come from', async ({ page }) => {
  const { hero, masthead, meta } = TRADERS_PAGE;
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const response = await page.goto(`${linkBaseUrl()}/traders?utm_source=telegram&utm_medium=post&utm_campaign=e2e-launch&ref=partner-7&for=inr`);
  expect(response?.status()).toBe(200);
  expect(new URL(page.url()).pathname).toBe('/traders');
  await expect(page).toHaveTitle(plainTerms(meta.title));
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${hero.title.lead} ${hero.title.accent}`);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/traders$/);

  // The side the link named is the one shown, and the application starts on it.
  await expect(page.getByRole('radio', { name: hero.segments.inr.tab })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText(withTerms(hero.segments.inr.lede))).toBeVisible();
  const cta = page.locator('a[data-cta="hero"]');
  await expect(cta).toHaveAttribute('href', new RegExp(`^${appBaseUrl()}/become-a-trader\\?t=[A-Za-z0-9_-]+&for=inr$`));
  // Choosing another side is said everywhere at once: the words, every way in, the page's own address.
  await page.getByRole('radio', { name: hero.segments.otc.tab }).click();
  await expect(page.getByText(withTerms(hero.segments.otc.lede))).toBeVisible();
  await expect(cta).toHaveAttribute('href', /&for=otc$/);
  await expect(page).toHaveURL(/for=otc/);
  for (const placement of ['masthead', 'start', 'product', 'closing']) await expect(page.locator(`a[data-cta="${placement}"]`), placement).toHaveAttribute('href', /become-a-trader\?t=.+&for=otc$/);

  // A trader who already has an exchange signs in to their Traders screen, where this address used to send everyone.
  await expect(page.getByRole('banner').getByRole('link', { name: masthead.signInLong })).toHaveAttribute('href', `${appBaseUrl()}/traders`);
  // Its footer lists every account INRP2P runs and leads to who runs it, as the site's own does; so does the partners'.
  await expectAccounts(page.getByRole('contentinfo'));
  await expect(page.getByRole('contentinfo').getByRole('link', { name: FOOTER.links.about })).toHaveAttribute('href', ABOUT_PATH);
  expect(await (await page.request.get(`${linkBaseUrl()}/partners`)).text()).toMatch(new RegExp(`<footer[\\s\\S]*href="${ABOUT_PATH}"[\\s\\S]*</footer>`));

  // One address; and the workspace's own sections under it still go to the workspace.
  const inside = await page.request.get(`${linkBaseUrl()}/lp/traders`, { maxRedirects: 0 });
  expect(inside.status()).toBe(308);
  expect(new URL(inside.headers()['location']!, linkBaseUrl()).pathname).toBe('/traders');
  const orders = await page.request.get(`${linkBaseUrl()}/traders/orders`, { maxRedirects: 0, headers: { accept: 'text/html' } });
  expect(orders.status()).toBe(307);
  expect(orders.headers()['location']).toBe(`${appBaseUrl()}/traders/orders`);

  // The way in: the trader sign-in, its address cleaned of the attribution, the side kept.
  await cta.click();
  await expect(page).toHaveURL(`${appBaseUrl()}/become-a-trader?for=otc`);
  await expect(page.getByRole('heading', { level: 1, name: 'Open your exchange.' })).toBeVisible();
  expect(errors, errors.join('\n')).toEqual([]);

  // What was recorded: the visit and its campaign, and each step — never anything the visitor typed.
  await expect
    .poll(async () => (await appDb().selectFrom('acquisition_visitor').select(['source', 'medium', 'ref']).where('campaign', '=', 'e2e-launch').executeTakeFirst()) ?? null)
    .toEqual({ source: 'telegram', medium: 'post', ref: 'partner-7' });
  await expect
    .poll(async () => (await appDb().selectFrom('acquisition_event').select('kind').where('campaign', '=', 'e2e-launch').orderBy('at').execute()).map((e) => e.kind))
    .toEqual(expect.arrayContaining(['VIEW', 'SEGMENT', 'CTA', 'ENTRY']));

  // The desk sees the campaign's row on the Traders page.
  await signIn(page, state().owner);
  await page.goto(`${operatorBaseUrl()}/trader-desk?view=acquisition`);
  const row = page.getByRole('row').filter({ hasText: 'e2e-launch' });
  await expect(row).toContainText('telegram');
  await expect(row).toContainText('post');
  // `TRADERS_SHOTS=<dir>` keeps a picture of the desk's view, for a person to look at.
  if (process.env.TRADERS_SHOTS) await page.screenshot({ path: `${process.env.TRADERS_SHOTS}/desk-acquisition.png`, fullPage: true });
});
