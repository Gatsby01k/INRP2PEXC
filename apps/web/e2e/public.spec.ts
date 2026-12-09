import { type Locator, expect, test } from '@playwright/test';
import { CLOSING, FAQ, FLOW, FOOTER, HERO, MARKET, ONBOARDING, OTC, OWN_ACCOUNTS, OWN_DESK, SITE_PAGES, SITE_PATHS, SOCIAL, TRADER_ENTRY, WHY, plainTerms, withTerms } from '../src/content/site.ts';
import { TRADERS_PAGE } from '../src/content/traders.ts';
import { dayOf } from '@inrp2p/robot/super-over';
import { CRICKET, MATCH_PAGES, matchIndexable } from '../src/content/cricket.ts';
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
  await expect(page.getByRole('heading', { level: 1, name: 'Buy & sell USDT in India' })).toBeVisible();

  // `/home` is where the page lives in the route tree. Asked for directly it redirects, permanently, to the
  // one address the page has — so nothing links to it, indexes it, or serves the same words twice.
  const direct = await page.request.get(`${linkBaseUrl()}/home`, { maxRedirects: 0 });
  expect(direct.status()).toBe(308);
  expect(new URL(direct.headers()['location']!, linkBaseUrl()).pathname).toBe('/');
});

test('the home page asks for Geist Mono only once it has loaded, then sets its figures in it', async ({ page }) => {
  // Geist Mono is used only below the home page's first screen. Fetched with the first screen, at the highest
  // priority, it cost the mobile budget seven points (DeferredMono.tsx); held back, it must still arrive.
  await page.goto(linkBaseUrl());
  await expect(page.locator('[data-story]')).toHaveAttribute('data-deferred-fonts', 'ready');
  await expect.poll(() => page.evaluate(() => performance.getEntriesByType('resource').filter((e) => e.name.includes('GeistMono')).length)).toBe(2);
  const timing = await page.evaluate(() => ({
    load: (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming).loadEventStart,
    mono: performance.getEntriesByType('resource').filter((e) => e.name.includes('GeistMono')).map((e) => e.startTime),
  }));
  for (const start of timing.mono) expect(start).toBeGreaterThanOrEqual(timing.load);
  const footerHeading = page.locator('footer h2').first();
  await expect.poll(() => footerHeading.evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^"?Geist Mono"?,/);
});

test('the home page ends with one call to action, and its footer links only to what exists', async ({ page }) => {
  await page.goto(linkBaseUrl());
  for (const heading of [MARKET.heading, FLOW.heading, WHY.heading, OTC.heading, withTerms(OWN_DESK.heading), FAQ.heading, CLOSING.heading]) {
    await expect(page.getByRole('heading', { level: 2, name: heading })).toBeVisible();
  }
  // The old reading column is gone: the home page says everything in its own sections, once.
  await expect(page.getByRole('heading', { name: 'A desk, not an order book' })).toHaveCount(0);

  // One action at the end, into the client app — not a second pair of Buy and Sell buttons — and beside it the
  // way in for someone who is not a client yet, for someone who wants to provide capacity instead, and every account
  // INRP2P runs: Telegram's two channels and the CEO, YouTube's two channels, LinkedIn.
  const closing = page.getByRole('region', { name: CLOSING.heading });
  const request = closing.getByRole('link', { name: CLOSING.cta.label });
  await expect(request).toHaveAttribute('href', `${appBaseUrl()}${CLOSING.cta.appPath}`);
  await expect(closing.getByRole('link')).toHaveCount(3 + OWN_ACCOUNTS.length);
  await expectAccounts(closing.getByRole('navigation', { name: SOCIAL.title }));
  await expect(closing.getByRole('link', { name: new RegExp(`^${ONBOARDING.label}`) })).toHaveAttribute('href', onboardingHref());
  await expect(closing.getByRole('link', { name: TRADER_ENTRY.label })).toHaveAttribute('href', `${appBaseUrl()}${TRADER_ENTRY.appPath}`);

  // Every footer and masthead link is a published page, a section of the home page that is there, the client app, or
  // one of the addresses this run configured — or one of INRP2P's own accounts, which the footer lists in full.
  const footer = page.getByRole('contentinfo');
  await expect(footer.getByRole('heading', { name: FOOTER.groups.follow })).toBeVisible();
  await expectAccounts(footer);
  const hrefs = await footer.getByRole('link').evaluateAll((links) => links.map((a) => a.getAttribute('href') ?? ''));
  expect(hrefs.length).toBeGreaterThan(SITE_PATHS.length);
  hrefs.push(...(await page.getByRole('navigation', { name: 'Pages' }).getByRole('link').evaluateAll((links) => links.map((a) => a.getAttribute('href') ?? ''))));
  const configured = Object.values(E2E_PUBLIC_CONTACTS);
  for (const href of hrefs) {
    if (href.startsWith('/#')) await expect(page.locator(href.slice(1)), href).toHaveCount(1);
    // The six pages, and the trader page (ADR 0031).
    else if (href.startsWith('/')) expect([...SITE_PATHS, '/traders'], href).toContain(href);
    else if (href.startsWith('mailto:')) expect(configured, href).toContain(href.slice('mailto:'.length).split('?')[0]);
    else if (!href.startsWith(appBaseUrl())) expect(OWN_ACCOUNTS.map((a) => a.url), href).toContain(href);
  }
  expect(hrefs).toContain(onboardingHref());
});

/**
 * INRP2P's own accounts where `scope` lists them: each by whose it is and the name it goes by, at its own address, and
 * opened in a tab of its own that is handed neither this page nor its address.
 */
async function expectAccounts(scope: Locator): Promise<void> {
  for (const a of OWN_ACCOUNTS) {
    const link = scope.locator(`a[href="${a.url}"]`);
    await expect(link, a.url).toHaveCount(1);
    await expect(link, a.url).toContainText(a.label);
    await expect(link, a.url).toContainText(a.handle);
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
  // Under the hero's call to action, which is for clients: the request itself still goes to the client app.
  const hero = page.getByRole('region', { name: 'Request a quote' });
  const onboarding = hero.getByRole('link', { name: ONBOARDING.label });
  await expect(onboarding).toBeVisible();
  await expect(onboarding).toHaveAttribute('href', onboardingHref());
  await expect(hero.getByRole('link', { name: HERO.quote.cta })).toHaveAttribute('href', new RegExp(`^${appBaseUrl()}/exchange`));
  // Existing clients go into the workspace from the masthead; the client app asks for a code if it needs one.
  await expect(page.getByRole('banner').getByRole('link', { name: 'Open workspace' })).toHaveAttribute('href', `${appBaseUrl()}/exchange`);
  // Traders have their own door in the masthead: the trader page, the one address every trader is sent to.
  await expect(page.getByRole('banner').getByRole('link', { name: OWN_DESK.nav })).toHaveAttribute('href', '/traders');

  // And on a page a search engine sends someone to, under its actions.
  await page.goto(`${linkBaseUrl()}/usdt-to-inr`);
  await expect(page.getByRole('main').getByRole('link', { name: ONBOARDING.label })).toHaveAttribute('href', onboardingHref());
});

test('the comparison is a table: every row names what it compares, and answers it both ways', async ({ page }) => {
  await page.goto(linkBaseUrl());
  const table = page.locator('#why').getByRole('table', { name: WHY.caption });
  for (const name of Object.values(WHY.columns)) await expect(table.getByRole('columnheader', { name })).toHaveCount(1);
  const rows = table.getByRole('row').filter({ has: page.getByRole('rowheader') });
  await expect(rows).toHaveCount(WHY.rows.length);
  for (const [i, row] of WHY.rows.entries()) {
    await expect(rows.nth(i).getByRole('rowheader')).toHaveText(row.topic);
    await expect(rows.nth(i).getByRole('cell')).toContainText([row.direct, row.ours]);
  }

  // The flow's direction switch moves the whole story with it.
  const flow = page.locator('#how-it-works').getByRole('group', { name: FLOW.direction.label });
  await flow.getByRole('button', { name: FLOW.direction.options.SELL_USDT }).click();
  await expect(page.locator('[data-story]')).toHaveAttribute('data-direction', 'SELL_USDT');
});

test('the questions open one at a time, and the desk question leads to the desk programme', async ({ page }) => {
  await page.goto(linkBaseUrl());
  const faq = page.locator('#faq');
  const question = (q: string) => faq.locator('details').filter({ has: page.locator('summary', { hasText: q }) });
  const [first, second] = [FAQ.items[0]!, FAQ.items[1]!];

  await expect(faq.locator('details')).toHaveCount(FAQ.items.length);
  await expect(question(first.question)).toHaveAttribute('open', '');
  await expect(faq.getByText(first.answer)).toBeVisible();
  await expect(faq.getByText(second.answer)).toBeHidden();

  // Opening another closes the first: the answers are one group.
  await question(second.question).locator('summary').click();
  await expect(faq.getByText(second.answer)).toBeVisible();
  await expect(question(first.question)).not.toHaveAttribute('open');

  // An answer told at length elsewhere says where: a section of this page that is there, or a guide that is published.
  const pointed = FAQ.items.filter((item) => item.more);
  expect(pointed.map((item) => ('anchor' in item.more! ? item.more.anchor : item.more!.path))).toEqual(['/p2p-bank-account-freeze', 'otc', 'own-desk']);
  for (const item of pointed) {
    const more = item.more!;
    await question(item.question).locator('summary').click();
    const link = faq.getByRole('link', { name: more.label });
    if ('anchor' in more) {
      await expect(link).toHaveAttribute('href', `#${more.anchor}`);
      await expect(page.locator(`#${more.anchor}`)).toHaveCount(1);
    } else {
      await expect(link).toHaveAttribute('href', more.path);
      expect(SITE_PATHS).toContain(more.path);
    }
  }
});

/**
 * The home page's way into the workspace is a real navigation to the client host, and the gateway it lands on is
 * drawn as the same room: the access surface where the quote module was, at its size, and the robot where the
 * hero stands it. Measured, because "it looks the same" is exactly the claim that drifts unnoticed.
 */
test('the way into the workspace keeps the room: the gateway stands where the hero stood', async ({ page }) => {
  const box = (selector: string) =>
    page.locator(selector).first().evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
    });
  const near = (a: { x: number; y: number; width: number; height: number }, b: typeof a, what: string) => {
    for (const k of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(a[k] - b[k]), `${what} ${k}`).toBeLessThanOrEqual(2);
  };

  await page.goto(linkBaseUrl());
  // Measured at rest: the module rises into place as the page opens.
  await expect.poll(() => page.locator('[data-robot-target="panel"]').evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el.parentElement!).transform).isIdentity)).toBe(true);
  const module = await box('[data-robot-target="panel"]');
  const robot = await box('img[srcset*="robot-"]');

  await page.getByRole('banner').getByRole('link', { name: 'Open workspace' }).click();
  // Signed out, the workspace's gate sends the visitor to its sign-in: the gateway, on the client host.
  await expect(page).toHaveURL(`${appBaseUrl()}/sign-in`);
  await expect(page).toHaveTitle('Workspace access — INRP2P Exchange');
  await expect(page.getByRole('heading', { level: 1, name: 'One email. No password.' })).toBeVisible();
  await expect(page.getByText('We send a code to your email. New here? The same code opens your account.')).toBeVisible();
  near(await box('[data-robot-target="panel"]'), module, 'access surface against the quote module');
  near(await box('img[srcset*="robot-"]'), robot, 'robot against the hero robot');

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
  await expect(page.getByRole('heading', { name: 'Sign in or open an account.' })).toBeVisible();

  // A new client opens their account right here (D-17); a trader is shown the other door, to their own exchange;
  // the way back is the home page.
  await expect(page.getByRole('link', { name: /Open your exchange/ })).toHaveAttribute('href', '/become-a-trader');
  await page.getByRole('banner').getByRole('link', { name: 'Back to exchange' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Buy & sell USDT in India' })).toBeVisible();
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

  // The matches listed depend on India's day (ADR 0051 §2.2), read on both sides of the request: a run across midnight in
  // India accepts either day's list.
  const indexableBefore = MATCH_PAGES.filter((m) => matchIndexable(m, dayOf(Date.now())));
  const sitemap = await page.request.get(`${linkBaseUrl()}/sitemap.xml`);
  const indexableAfter = MATCH_PAGES.filter((m) => matchIndexable(m, dayOf(Date.now())));
  expect(sitemap.status()).toBe(200);
  expect(sitemap.headers()['content-type']).toContain('application/xml');
  const xml = await sitemap.text();
  for (const path of SITE_PATHS) {
    const suffix = path === '/' ? '/' : path;
    expect(xml, path).toContain(`<loc>`);
    expect(xml, path).toContain(suffix);
  }
  // The six pages, the trader page every trader campaign links to, and the partner page (ADR 0052).
  expect(xml).toContain('/traders</loc>');
  expect(xml).toContain('/partners</loc>');
  // Under the game's page, the matches whose pages ask to be indexed: from a week before each match (ADR 0051 §2.2).
  const listed = MATCH_PAGES.filter((m) => xml.includes(`${m.path}</loc>`)).map((m) => m.path).join();
  expect([indexableBefore, indexableAfter].map((day) => day.map((m) => m.path).join())).toContain(listed);
  expect((xml.match(/<url>/g) ?? []).length).toBe(SITE_PATHS.length + 2 + listed.split(',').filter(Boolean).length);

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
    expect((await premium.text()).split('\n')[0]).toBe('date_ist,usdt_inr_market_day_average,usd_inr_ecb_reference,ecb_reference_date,premium_percent');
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
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /^index, follow$/);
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
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /^index, follow$/);
  await expect(page.getByText(CRICKET.notLive)).toBeVisible();
  const trail = (await graphOf()).nodes.find((n) => n['@type'] === 'BreadcrumbList')?.itemListElement?.map((step) => step.name);
  expect(trail?.slice(1)).toEqual(['SuperCricket', `India v ${match.rival}`]);
  // Its series, each match a link, this one marked as the page being read.
  const series = page.getByRole('navigation', { name: CRICKET.series.title });
  await expect(series.locator('a[aria-current="page"]')).toHaveAttribute('href', match.path);
  await expect(series.locator(`a[href="${MATCH_PAGES[1]!.path}"]`)).toHaveCount(1);
  await expect(page.locator('[data-play="supercricket"]').first()).toBeVisible();

  // A match more than a week away is there to open, and asks not to be indexed yet; its links are still followed.
  const far = MATCH_PAGES.findLast((m) => !matchIndexable(m, dayOf(Date.now())));
  if (far) {
    await page.goto(`${linkBaseUrl()}${far.path}`);
    await expect(page.getByRole('heading', { level: 1, name: `India v ${far.rival}` })).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /^noindex, follow$/);
  }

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
  await expect(page.getByLabel('Firm quote')).toBeVisible();
  // The client sign-in page is the strongest check available without a session: it is a React island that only
  // works if the framework's own scripts ran, which under `strict-dynamic` means they were nonced correctly.
  // The client sign-in page is the strongest check available without a session: its button is disabled until
  // React sees what was typed. If `strict-dynamic` had blocked the framework's scripts the page would still
  // render — server-rendered HTML always does — and the button would stay disabled forever.
  await page.goto(`${appBaseUrl()}/sign-in`);
  const submit = page.getByRole('button').first();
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
  // Its footer lists every account INRP2P runs, as the site's own does.
  await expectAccounts(page.getByRole('contentinfo'));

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
