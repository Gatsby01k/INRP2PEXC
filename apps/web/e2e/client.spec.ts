import { randomBytes, randomUUID } from 'node:crypto';
import { type Page, expect, test } from '@playwright/test';
import { encodeTronAddress } from '@inrp2p/kernel';
import { executeCommand } from '@inrp2p/commands';
import { applyAsTrader } from '@inrp2p/traders';
import { e2eFieldProtector } from './world.ts';
import { maskEmail } from '../src/app/sign-in/access.ts';
import { ANDROID_APP_VERSION, APP_VERSION_COOKIE } from '../src/components/app-runtime.ts';
import { ASKED_WORDS } from '../src/content/window/asked.ts';
import { HOME_WORDS } from '../src/content/window/home.ts';
import { OFFLINE_WORDS } from '../src/content/window/offline.ts';
import { LANG_COOKIE } from '../src/i18n/lang.ts';
import {
  acceptanceCodeFor,
  appBaseUrl,
  clientSignInCode,
  clientSignInCodeCount,
  clientSendsUsdt,
  deliverNotifications,
  deskSendsQuoteWithLink,
  linkBaseUrl,
  resetAuthThrottle,
  signInAsClient,
  state,
  tradeIdForRef,
  tradeState,
  traderPaysClient,
} from './support.ts';

/**
 * Phase 7 exit: one client, one phone, from the link arriving to the trade settled.
 *
 * The whole point of the client product is that a person with a phone and a message can act on a price and then
 * watch their money arrive. So this runs on a mobile device profile, against the built app, across all three
 * surfaces the product actually has — the link on the public host, the trade on the client host — and it never
 * takes a short cut through a command the browser would not have run.
 */
test.describe.configure({ mode: 'serial' });

/** The one Security Reserve address every trader sends to (migration 0035, D-17). */
const RESERVE_ADDRESS = 'TJNzB4sUGBo8fv7UdeeKQKQUffpfLSXbPP';

let tradeRef = '';

test('a quote link is a price and a challenge, never an authorization', async ({ page }) => {
  const quote = await deskSendsQuoteWithLink({ amount: '1000', clientRate: '100.000000' });

  await page.goto(`${linkBaseUrl()}/q/${quote.token}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Bhai holds this price' })).toBeVisible();
  await expect(page.getByText(quote.quoteRef, { exact: true }).last()).toBeVisible();
  // The figures the desk committed to, and not one figure more: no route rate, no margin, no provider.
  await expect(page.getByText('₹1,00,000', { exact: false }).first()).toBeVisible();
  await assertNothingOfTheDesk(page);

  // Opening the link changed nothing.
  expect(await quoteStatus(quote.quoteId)).toBe('SENT');

  await page.getByRole('button', { name: 'Sell 1,000 USDT', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Is it you?' })).toBeVisible();

  // A wrong code is refused, and the message says nothing about which half was wrong.
  await page.getByRole('button', { name: 'Send the code' }).click();
  await expect(page.getByLabel('Code')).toBeVisible();
  await page.getByLabel('Code').fill('000000');
  await page.getByRole('button', { name: 'Yes, sell 1,000 USDT' }).click();
  await expect(page.getByText('The code is invalid or has expired.')).toBeVisible();
  expect(await quoteStatus(quote.quoteId)).toBe('SENT');

  // The real code, from the product's own delivery path.
  const code = await acceptanceCodeFor(quote.quoteId);
  await page.getByLabel('Code').fill(code);
  await page.getByRole('button', { name: 'Yes, sell 1,000 USDT' }).click();
  await expect(page.getByRole('heading', { name: 'It’s a deal' })).toBeVisible();

  expect(await quoteStatus(quote.quoteId)).toBe('ACCEPTED');
  tradeRef = (await page.getByText(/IX-\d{6}-\d{4}/).first().textContent())?.match(/IX-\d{6}-\d{4}/)?.[0] ?? '';
  expect(tradeRef).toMatch(/^IX-\d{6}-\d{4}$/);
});

test('“Not now” on the link is a local dismissal and nothing else (D-15)', async ({ page }) => {
  const quote = await deskSendsQuoteWithLink({ amount: '250', clientRate: '100.000000' });
  await page.goto(`${linkBaseUrl()}/q/${quote.token}`);
  await page.getByRole('button', { name: 'Not now' }).click();

  await expect(page.getByRole('heading', { name: 'Put aside' })).toBeVisible();
  await expect(page.getByText('Nothing was sent to anyone.', { exact: false })).toBeVisible();
  // The quote is untouched, which is the whole point: a client who thinks they declined, and has not, is a
  // client the desk will chase.
  expect(await quoteStatus(quote.quoteId)).toBe('SENT');

  // And the link still works afterwards — the dismissal was in the browser, not in the exchange.
  await page.getByRole('button', { name: 'Back to the price' }).click();
  await expect(page.getByRole('button', { name: 'Sell 250 USDT', exact: true })).toBeVisible();
});

/**
 * The entrance, on the phone the client product is built for: one question on Bhai's slip, and the code step on the same
 * slip (DECISIONS D-47). Real codes from the product's own delivery path, and a refusal that says the same thing whatever
 * was wrong.
 */
test('a client signs in on their phone: one question on the slip, and the code on the same slip', async ({ page }) => {
  const email = state().acceptorEmail;
  const before = await clientSignInCodeCount(email);
  await page.goto(`${appBaseUrl()}/sign-in`);
  await expect(page.getByRole('heading', { level: 1, name: 'One email. No password.' })).toBeVisible();

  // The field and its action are in the upper half of the screen, clear of where the keyboard opens.
  const field = page.getByLabel('Email', { exact: true });
  const continueButton = page.getByRole('button', { name: 'Continue' });
  const height = page.viewportSize()!.height;
  expect((await continueButton.boundingBox())!.y + 52, 'the action above the keyboard').toBeLessThan(height * 0.7);
  await expect(field).toHaveAttribute('autocomplete', 'username');
  await expect(field).toHaveAttribute('inputmode', 'email');

  await field.fill('treasury');
  await continueButton.click();
  await expect(page.getByRole('alert').filter({ hasText: 'Enter your full email' })).toBeVisible();
  await expect(field).toHaveAttribute('aria-invalid', 'true');

  await field.fill(email);
  await continueButton.click();
  await expect(page.getByRole('heading', { name: 'Check your email.' })).toBeVisible();
  await expect(page.getByText(maskEmail(email), { exact: true })).toBeVisible();
  await expect(page.getByText(/^Resend in 00:\d\d$/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use another email' })).toBeVisible();

  // One field under the six cells: the keyboard's own code suggestion, a paste and a screen reader all use it.
  const code = page.getByLabel('Verification code');
  await expect(code).toBeFocused();
  await expect(code).toHaveAttribute('autocomplete', 'one-time-code');
  await expect(code).toHaveAttribute('inputmode', 'numeric');

  // A complete code is checked at once. A wrong one is refused next to the cells and nowhere else.
  const real = await clientSignInCode(email, before);
  await code.fill(real === '000000' ? '111111' : '000000');
  await expect(page.getByRole('alert').filter({ hasText: /That code wasn.t accepted/ })).toBeVisible();
  await expect(code).toHaveAttribute('aria-invalid', 'true');

  // The real one, entered in one go with the space an email puts in it, is taken whole.
  await code.fill(`${real.slice(0, 3)} ${real.slice(3)}`);
  await expect(page.getByRole('heading', { name: 'Sell and buy', exact: true })).toBeVisible();
});

test('the client follows that trade to completion on their phone', async ({ page }) => {
  const s = state();
  await signInAsClient(page, s.acceptorEmail);

  await page.goto(`${appBaseUrl()}/trades/${tradeRef}`);
  await expect(page.getByText(tradeRef).first()).toBeVisible();
  // Before the USDT arrives the slip's job is to say exactly where to send it, by when, and that nothing is pressed after.
  await expect(page.getByRole('heading', { name: /^Send by \d{1,2}:\d\d/ })).toBeVisible();
  await expect(page.locator('code').filter({ hasText: /^T[1-9A-HJ-NP-Za-km-z]{33}$/ })).toBeVisible();
  await expect(page.getByTestId('copy-address')).toHaveText('Copy the address');
  await expect(page.getByText('Nothing to press after that')).toBeVisible();

  const tradeId = await tradeIdForRef(tradeRef);
  await clientSendsUsdt(tradeId, '1000');
  await page.reload();
  await expect(page.getByRole('heading', { name: /^Rupees by / })).toBeVisible();
  await expect(page.getByText('Bhai locked your 1,000 USDT')).toBeVisible();
  await expect(page.getByText('Don’t tear yet')).toBeVisible();

  // The trader's rupees come straight to the client's bank; the client's word on them is what releases the USDT.
  await traderPaysClient(tradeId);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Is it in your bank?' })).toBeVisible();
  await expect(page.getByText('₹1,00,000', { exact: false }).first()).toBeVisible();
  // The moment P2P money is lost: the slip sends the seller to its bank app, not to a screenshot (ADR 0034 addendum).
  await expect(page.getByText('Open your bank app and look.')).toBeVisible();
  await expect(page.getByText('A screenshot is not money.', { exact: false })).toBeVisible();
  // "Ask Bhai" opens his conversation about this very deal (ADR 0041): what he says is the deal's own step, and the
  // lines offered are what a seller asked "did it arrive?" says — one of them leads to the deal's own control, never past it.
  await page.getByRole('main').getByRole('button', { name: 'Ask Bhai' }).filter({ visible: true }).click();
  const bhai = page.getByRole('dialog', { name: 'Bhai' });
  await expect(bhai).toBeVisible();
  await expect(bhai.getByText('Selling 1,000 USDT', { exact: true })).toBeVisible();
  // On a phone the box is there but not focused: a keyboard would cover the lines the person came to tap.
  await expect(bhai.getByRole('textbox', { name: 'Ask Bhai' })).not.toBeFocused();
  await bhai.getByRole('button', { name: 'It came from a different name' }).click();
  await expect(bhai.getByText('Don’t treat it as paid.')).toBeVisible();
  await expect(bhai.getByRole('link', { name: 'Back to the deal' })).toBeVisible();
  // A person is one tap away wherever the conversation stands — here, into this deal's chat.
  await expect(bhai.getByRole('button', { name: 'Bring a person in' })).toBeVisible();
  // His own words, in Hinglish, are heard as the same line.
  await bhai.getByRole('textbox', { name: 'Ask Bhai' }).fill('paise nahi aaye abhi tak');
  await bhai.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(bhai.getByRole('link', { name: 'Say it on the deal' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(bhai).toBeHidden();

  // The chat with the buyer is one key away and has the whole screen; the way back is the phone's own.
  await page.getByTestId('open-chat').click();
  const chat = page.getByRole('region', { name: 'Chat with the buyer' });
  await expect(chat.getByLabel('Write to the buyer')).toBeVisible();
  await expect(chat.getByText('CHECK YOUR BANK')).toBeVisible();
  await page.goBack();
  await expect(chat.getByLabel('Write to the buyer')).toBeHidden();

  const name = page.getByLabel('Sender’s name, as your bank shows it');
  const other = page.getByRole('button', { name: 'Release without tearing' });
  await expect(page.getByTestId('tear').getByText('First write who it came from')).toBeVisible();
  await expect(other, 'nothing releases before the client has looked at the bank').toBeDisabled();
  // ADR 0036 §2.3: an SMS in the address that no watch on this phone asked for — a link from the other side of the deal —
  // is not the bank's word: no "received" card, no name filled in for the client, a warning instead.
  await page.evaluate((from) => {
    window.location.hash = `bank-sms=${encodeURIComponent(`Rs.1,00,000.00 credited to your A/c by IMPS from ${from}`)}`;
  }, s.trader.holderName);
  await expect(page.getByText('Bhai can’t vouch for this SMS')).toBeVisible();
  await expect(page.getByText(/^Your bank’s SMS:/)).toHaveCount(0);
  await expect(name).toHaveValue('');
  await expect(other).toBeDisabled();
  await name.fill(s.trader.holderName);
  // The other way in takes two taps, and the second says what it does.
  await other.click();
  await page.getByRole('button', { name: 'Tap again: 1,000 USDT goes to the buyer' }).click();
  await expect.poll(() => tradeState(tradeId)).toBe('COMPLETED');
  await page.reload();
  await expect(page.getByRole('heading', { name: /^Done/ })).toBeVisible();
  await expect(page.getByText('You tore the slip')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Send the slip on WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/\?text=/);
});

test('the client sees it in their history and their inbox, and nothing of the desk’s', async ({ page }) => {
  await signInAsClient(page, state().acceptorEmail);

  await page.goto(`${appBaseUrl()}/history`);
  await expect(page.getByText(tradeRef)).toBeVisible();
  // The passbook is also a file to keep or hand to an accountant: the finished deals, in figures a spreadsheet adds up.
  const file = await page.request.get(`${appBaseUrl()}/api/passbook`);
  expect(file.headers()['content-disposition']).toBe('attachment; filename="INRP2P-passbook.csv"');
  const lines = (await file.text()).trim().split(/\r?\n/);
  expect(lines[0]).toContain('Finished (IST),Number,Deal,USDT,Rupees per USDT,Rupees');
  expect(lines.find((line) => line.includes(tradeRef))).toMatch(/,Sold USDT,1000(\.0+)?,100\.00,100000\.00$/);

  await deliverNotifications();
  await page.goto(`${appBaseUrl()}/notifications`);
  await expect(page.getByRole('listitem').filter({ hasText: tradeRef }).filter({ hasText: 'Trade complete' })).toBeVisible();
  await assertNothingOfTheDesk(page);

  // A deal that never was, or is somebody else's: Bhai at the workspace's own window, and one way back.
  await page.goto(`${appBaseUrl()}/trades/IX-000000-0000`);
  await expect(page.getByRole('heading', { name: 'This page isn’t here.' })).toBeAttached();
  await expect(page.getByRole('navigation', { name: 'Sections' })).toBeVisible();
  await page.getByRole('link', { name: 'Back to the start' }).tap();
  await expect(page.getByRole('heading', { name: 'Sell and buy', exact: true })).toBeAttached();
});

test('on a slow line the next slip is waited for at the window, never behind the workspace’s grey placeholders (D-47)', async ({ page }) => {
  await resetAuthThrottle();
  await signInAsClient(page, state().acceptorEmail);
  await page.goto(`${appBaseUrl()}/history`);
  await expect(page.getByText(tradeRef)).toBeVisible();

  // The page's own answer is held back. What the browser asked for ahead of the tap is not: that is what it has to show.
  let answer = (): void => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route(
    (url) => url.pathname === '/exchange',
    async (route) => {
      const asked = route.request().headers();
      if (!asked['next-router-prefetch'] && !asked['next-router-segment-prefetch']) await held;
      await route.continue();
    },
  );
  await page.evaluate(() => {
    const seen = { grey: false };
    Object.assign(window, { seen });
    new MutationObserver(() => {
      seen.grey ||= document.querySelector('main[aria-busy="true"]:not([data-window])') !== null;
    }).observe(document.body, { childList: true, subtree: true });
  });

  const waiting = page.locator('main[data-window][aria-busy="true"]');
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Sell and buy' }).tap();
  await expect(waiting).toBeVisible();
  answer();
  // The slip that comes is whichever this client is on; the page's own name says it has come.
  await expect(page.getByRole('heading', { name: 'Sell and buy', exact: true })).toBeAttached();
  await expect(waiting).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { seen: { grey: boolean } }).seen.grey)).toBe(false);

  // A short screen lifts the window, and the visit still starts at the top of the page: Bhai is not half out of it.
  for (const size of [{ width: 360, height: 560 }, { width: 1280, height: 700 }]) {
    await page.setViewportSize(size);
    await page.goto(`${appBaseUrl()}/history`);
    await expect(page.getByText(tradeRef)).toBeVisible();
    await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Sell and buy' }).click();
    await expect(page.getByRole('heading', { name: 'Sell and buy', exact: true })).toBeAttached();
    await expect(waiting).toHaveCount(0);
    expect(await page.evaluate(() => window.scrollY), `${size.width}×${size.height}`).toBe(0);
  }
});

/**
 * What a client page may not say.
 *
 * Asserted against what the page **shows**, not its HTML: a framework's own payload is full of words like
 * "parallelRouterKey", and a check that trips over those would be abandoned within a week. The sharper half is the
 * figure: the rate the trader deals at is a fact about how the desk sourced the other side of the trade, and a client
 * must never be able to read it off their own screen (SECURITY §5).
 */
async function assertNothingOfTheDesk(page: Page): Promise<void> {
  const shown = await page.locator('body').innerText();
  expect(shown, 'desk vocabulary on a client screen').not.toMatch(/\b(route|margin|spread|provider|custody|dealer|obligation|liquidity|suspense)\b/i);
  expect(shown, "the trader's rate on a client screen").not.toMatch(/104[.,]2/);
}

test('Bhai says what matters, answers a line or the person’s own words, passes the rest to a person, and asks before he writes (ADR 0034, ADR 0041)', async ({ page }) => {
  await resetAuthThrottle();
  await signInAsClient(page, state().acceptorEmail);
  // Under the price it holds, a key with his name on it: the way in is said in words, never an icon to guess at.
  const robot = page.getByRole('main').getByRole('button', { name: 'Ask Bhai' }).filter({ visible: true });
  await expect(robot).toBeVisible();
  await robot.click();
  const sheet = page.getByRole('dialog', { name: 'Bhai' });
  await expect(sheet).toBeVisible();
  // A price waits for this client's yes, so that is what he speaks of — its own clock on his glass — and the lines
  // offered are what someone looking at a price asks, not a list of general questions.
  await expect(sheet.getByText('Your price is ready.')).toBeVisible();
  await expect(sheet.getByText('Held until')).toBeVisible();
  await sheet.getByRole('button', { name: 'What happens after I accept?' }).click();
  await expect(sheet.getByText('You send the USDT to the deal’s own escrow address.')).toBeVisible();
  // A general question, typed, is still answered from the product's own words.
  await sheet.getByLabel('Ask Bhai').fill('is it safe');
  await sheet.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(sheet.getByText(/locked in INRP2P.s escrow before any rupees move/)).toBeVisible();
  // What people say to somebody he answers as himself.
  await sheet.getByLabel('Ask Bhai').fill('who are you');
  await sheet.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(sheet.getByText('I’m Bhai — INRP2P’s robot, and your man in the middle of every deal.')).toBeVisible();
  // What he does not know he says — in his own words, and nobody is sent for behind the asker's back: a person is
  // one tap away, and after that tap the door says someone has it.
  await sheet.getByLabel('Ask Bhai').fill('Do you work on Sundays?');
  await sheet.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(sheet.getByText(/That one I don’t know|you’ve got me there|Not something I know yet/)).toBeVisible();
  await expect(sheet.getByText(/^A person has your question/)).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Ask a person' }).first().click();
  await expect(sheet.getByText(/A person at INRP2P has it \(RC-\d+\)/).first()).toBeVisible();
  await expect(sheet.getByText(/^A person has your question · RC-\d+/)).toBeVisible();
  // What he may send outside the app is the person's own choice, made in the conversation and saved as it is made.
  await sheet.getByLabel('Ask Bhai').fill('stop messaging me');
  await sheet.getByRole('button', { name: 'Ask', exact: true }).click();
  await sheet.getByRole('button', { name: 'Nothing outside the app' }).click();
  await expect(sheet.getByText('Done. Nothing from me outside the app.')).toBeVisible();
  await sheet.getByLabel('Ask Bhai').fill('what do you send me');
  await sheet.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(sheet.getByText('Right now I send you nothing outside the app.')).toBeVisible();
  await sheet.getByRole('button', { name: 'Only what I started' }).click();
  await expect(sheet.getByText('Done. Only about what you started.')).toBeVisible();

  // A release while the page is open: he reloads the page himself and comes back — once, never in a loop. (In this
  // test, not one of its own: one more sign-in of this client would use up the codes the next suite signs in with.)
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  // What a page left behind by a release meets: its calls no longer exist on the server, and Next says so.
  let behind = true;
  await page.route('**/*', async (route) => {
    const request = route.request();
    if (behind && request.method() === 'POST' && request.headers()['next-action']) {
      await route.fulfill({ status: 404, headers: { 'x-nextjs-action-not-found': '1', 'content-type': 'text/plain' }, body: 'Server action not found.' });
      return;
    }
    await route.fallback();
  });
  await page.evaluate(() => {
    (window as unknown as { __before?: boolean }).__before = true;
  });
  await robot.click();
  // He reloaded the page by himself and opened again. It still does not match (the release is still going out), so
  // this time he says so, with the one thing that helps — and does not reload again on his own.
  await expect(sheet.getByText('INRP2P was just updated.')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __before?: boolean }).__before), 'the page was reloaded').toBeUndefined();
  await expect(sheet.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  // The new page is there: one tap, and he is back in the conversation, about what is true now.
  behind = false;
  await sheet.getByRole('button', { name: 'Reload' }).click();
  await expect(sheet.getByRole('textbox', { name: 'Ask Bhai' })).toBeVisible();
  await expect(sheet.getByText('INRP2P was just updated.')).toHaveCount(0);
  // A release in the middle of a conversation: what he is asked cannot be answered, and he says why — not "try again".
  behind = true;
  await sheet.getByLabel('Ask Bhai').fill('what does it cost');
  await sheet.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(sheet.getByText('INRP2P was just updated.')).toBeVisible();
  behind = false;

  // Where there is room for it, his box stands beside the slip, the way in a new person finds by themselves: what is
  // typed there opens the conversation already answering it.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.reload();
  const box = page.getByRole('main').getByRole('textbox', { name: 'Ask Bhai' });
  await box.fill('is it safe');
  await box.press('Enter');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText('is it safe', { exact: true })).toBeVisible();
  await expect(sheet.getByText(/locked in INRP2P.s escrow before any rupees move/)).toBeVisible();
});

test('the client host refuses what belongs to the desk, and the public host refuses the client product', async ({ page }) => {
  // The desk's own pages are not served to a client session; the app host has no desk on it.
  const desk = await page.request.get(`${appBaseUrl()}/orders`, { maxRedirects: 0 });
  expect([307, 308, 401, 404]).toContain(desk.status());
  // A passbook is whose session asks for it: with none, there is no file.
  expect((await page.request.get(`${appBaseUrl()}/api/passbook`, { maxRedirects: 0 })).status()).toBe(401);

  // The public host publishes the quote link and nothing else — not even the sign-in page.
  const signIn = await page.request.get(`${linkBaseUrl()}/sign-in`, { maxRedirects: 0 });
  expect(signIn.status()).toBe(401);
});

test('a stranger opens their exchange with an email and a code, and gets Traders — never the Exchange', async ({ page }) => {
  const email = `new-trader-${Date.now()}@trader.test`;
  // The earlier scenarios spent this address's code allowance on the same IP; real time would have reset it.
  await resetAuthThrottle();
  await page.goto(`${appBaseUrl()}/become-a-trader`);
  await expect(page.getByRole('heading', { level: 1, name: 'Open your exchange.' })).toBeVisible();
  // The other door, for whoever came to buy or sell USDT.
  await expect(page.getByRole('link', { name: /Sign in or open an account/ })).toHaveAttribute('href', '/sign-in');

  // Nobody provisioned this address: the entry makes the bare identity, and the ordinary code signs it in.
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email.' })).toBeVisible();
  await page.getByLabel('Verification code').fill(await clientSignInCode(email));

  await expect(page.getByRole('heading', { name: 'Traders', exact: true })).toBeVisible();
  const sections = page.getByRole('navigation', { name: 'Sections' }).getByRole('link');
  await expect(sections).toHaveText(['Open account', 'Traders']);
  await expect(page.getByRole('link', { name: /Apply now/ })).toHaveAttribute('href', '/traders/apply');

  // Verifying an email opened no Exchange: its pages send this person to open an account first (D-17).
  for (const path of ['/exchange', '/history', '/destinations']) {
    await page.goto(`${appBaseUrl()}${path}`);
    await expect(page).toHaveURL(`${appBaseUrl()}/open-account`);
  }
});

test('a stranger opens their own account with an email and a code, and is in the Exchange — no operator admits them', async ({ page }) => {
  const email = `self-client-${Date.now()}@client.test`;
  await resetAuthThrottle();
  await page.goto(`${appBaseUrl()}/sign-in`);
  await expect(page.getByText('New here? The same code opens your account.', { exact: false })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Verification code').fill(await clientSignInCode(email));

  // Someone new lands on opening their account, not in an Exchange they do not have yet.
  await expect(page).toHaveURL(`${appBaseUrl()}/open-account`);
  await expect(page.getByRole('heading', { level: 1, name: 'Open your account' })).toBeVisible();
  await expect(page.getByText('Name it, and you’re in.')).toBeVisible();
  await page.getByLabel('Full name').fill('Self Made Client');
  await page.getByRole('button', { name: 'Open account' }).click();

  await expect(page.getByRole('heading', { name: 'Sell and buy', exact: true })).toBeVisible();
  // A first visit: an empty slip that asks for one thing at a time, a second way to confirm before anywhere to be paid.
  const slip = page.getByRole('form', { name: 'Sell and buy' });
  await expect(slip.getByLabel('You sell, USDT')).toBeVisible();
  await expect(slip.getByRole('button', { name: /First, protect your account/ })).toBeVisible();
  await expect(slip.getByRole('button', { name: /Add the bank your rupees go to/ })).toBeVisible();
  // Bhai says hello on a slip of his own under it, with the box to ask him.
  const bhai = page.getByRole('region', { name: 'Bhai' });
  await expect(bhai.getByText('Tell me an amount and I get you one price.', { exact: false })).toBeVisible();
  await expect(bhai.getByRole('textbox', { name: 'Ask Bhai' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Sections' }).getByRole('link')).toHaveText(['Sell and buy', 'Passbook', 'Bank and wallet', 'Traders']);
  const { appDb } = await import('./support.ts');
  const opened = await appDb()
    .selectFrom('auth_user as u')
    .innerJoin('client_user as cu', 'cu.user_id', 'u.id')
    .innerJoin('client as c', 'c.id', 'cu.client_id')
    .select(['c.display_name', 'c.exchange_access', 'cu.role', 'cu.can_accept_quotes'])
    .where('u.email', '=', email)
    .executeTakeFirstOrThrow();
  expect(opened).toEqual({ display_name: 'Self Made Client', exchange_access: true, role: 'CLIENT_ADMIN', can_accept_quotes: true });
  // The page that opened it now sends them where their account lives.
  await page.goto(`${appBaseUrl()}/open-account`);
  await expect(page).toHaveURL(`${appBaseUrl()}/exchange`);
});

test('the deal somebody wrote on the site is on every slip up to its price: at the door, where the account opens, and in the Exchange (D-52)', async ({ page }) => {
  const email = `asked-deal-${Date.now()}@client.test`;
  const words = ASKED_WORDS.en;
  const slip = page.getByTestId('asked-deal');
  await resetAuthThrottle();
  // However long the sum, the slip keeps to its paper, and the key under it to the screen.
  await page.goto(`${appBaseUrl()}/sign-in?next=${encodeURIComponent('/exchange?direction=sell&amount=999999999999999.999999')}`);
  await expect(slip).toContainText('999,999,999,999,999.999999 USDT');
  const key = (await page.getByRole('button', { name: 'Continue' }).boundingBox())!;
  expect(key.x + key.width).toBeLessThanOrEqual(page.viewportSize()!.width);

  // The key of the home page's own slip, pressed by somebody who has never been here.
  await page.goto(`${linkBaseUrl()}`);
  await page.getByTestId('home-slip').getByLabel(HOME_WORDS.en.hero.amount.sell).fill('750');
  await page.getByTestId('home-go').click();
  await expect(page).toHaveURL(`${appBaseUrl()}/sign-in?next=${encodeURIComponent('/exchange?direction=sell&amount=750')}`);
  await expect(page.getByRole('heading', { level: 1, name: words.title })).toBeVisible();
  await expect(slip).toContainText(`${words.sell.usdt}750 USDT`);

  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Verification code').fill(await clientSignInCode(email));
  await expect(page).toHaveURL(`${appBaseUrl()}/open-account?next=${encodeURIComponent('/exchange?direction=sell&amount=750')}`);
  await expect(slip).toContainText(`${words.sell.usdt}750 USDT`);

  await page.getByLabel('Full name').fill('Came With A Deal');
  await page.getByRole('button', { name: 'Open account' }).click();
  await expect(page).toHaveURL(new RegExp(`^${appBaseUrl()}/exchange`));
  await expect(page.getByRole('form', { name: 'Sell and buy' }).getByLabel('You sell, USDT')).toHaveValue('750');
});

test('the Android app’s own window offers its newer version, a browser tab never does, and “Not now” holds (ADR 0035 §2.7)', async ({ page, context }) => {
  const older = ANDROID_APP_VERSION - 1;
  // The app opens a page with its version, and Android names the app as the referrer of that one request: the proxy
  // keeps the version for the host. (A desktop browser sends no `android-app:` referrer, so this request is the API's.)
  const opened = await context.request.get(`${appBaseUrl()}/?app-version=${older}`, {
    headers: { referer: 'android-app://com.inrp2p.app/' },
    maxRedirects: 0,
  });
  expect(opened.status()).toBe(307);
  // Next gives a redirect on the same host as a path.
  expect(new URL(opened.headers().location!, appBaseUrl()).pathname).toBe('/exchange');
  expect((await context.cookies(appBaseUrl())).find((c) => c.name === APP_VERSION_COOKIE)?.value).toBe(String(older));

  // The app's own window: full-screen, as Chrome runs a Trusted Web Activity.
  await page.addInitScript(() => {
    const media = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => {
      const list = media(query);
      if (query !== '(display-mode: standalone)') return list;
      return new Proxy(list, {
        get: (target, key) => {
          if (key === 'matches') return true;
          const value: unknown = Reflect.get(target, key, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    };
  });
  const email = `app-window-${Date.now()}@client.test`;
  await resetAuthThrottle();
  await page.goto(`${appBaseUrl()}/sign-in`);
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Verification code').fill(await clientSignInCode(email));
  await expect(page).toHaveURL(`${appBaseUrl()}/open-account`);
  await page.getByLabel('Full name').fill('App Window Client');
  await page.getByRole('button', { name: 'Open account' }).click();
  await expect(page.getByRole('heading', { name: 'Sell and buy', exact: true })).toBeVisible();

  // Every page the app opens carries its version; the page takes it out of its address, and offers the newer app.
  await page.goto(`${appBaseUrl()}/exchange?app-version=${older}`);
  await expect(page).toHaveURL(`${appBaseUrl()}/exchange`);
  const update = page.getByTestId('app-update');
  await expect(update.getByText('A new version of the app is here')).toBeVisible();
  await expect(update.getByRole('link', { name: 'Update' })).toHaveAttribute('href', /\/download\/inrp2p\.apk$/);

  // Chrome's own tab shares the app's cookie, and is offered nothing. (The address tidied is the page running.)
  const tab = await context.newPage();
  await tab.goto(`${appBaseUrl()}/exchange?app-version=${older}`);
  await expect(tab).toHaveURL(`${appBaseUrl()}/exchange`);
  await expect(tab.getByRole('heading', { name: 'Sell and buy', exact: true })).toBeVisible();
  await expect(tab.getByTestId('app-update')).toHaveCount(0);
  await tab.close();

  // "Not now" puts it off, and the next page the app opens keeps it off.
  await update.getByRole('button', { name: 'Not now' }).click();
  await expect(update).toHaveCount(0);
  await page.goto(`${appBaseUrl()}/exchange?app-version=${older}`);
  await expect(page).toHaveURL(`${appBaseUrl()}/exchange`);
  await expect(page.getByRole('heading', { name: 'Sell and buy', exact: true })).toBeVisible();
  await expect(page.getByTestId('app-update')).toHaveCount(0);
});

test('with no connection the app shows its own window, in the person’s language and the site’s letters, and comes back by itself (ADR 0035 §2.7)', async ({ page, context }) => {
  await context.addCookies([{ name: LANG_COOKIE, value: 'hi', url: appBaseUrl() }]);
  await page.goto(`${appBaseUrl()}/sign-in`);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const letters = await page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name).filter((name) => name.endsWith('.woff2')));

  await context.setOffline(true);
  await page.goto(`${appBaseUrl()}/history`);
  await expect(page.getByRole('heading', { level: 1, name: OFFLINE_WORDS.hi.heading, exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  await expect(page.getByRole('button', { name: OFFLINE_WORDS.hi.key, exact: true })).toBeVisible();
  // The letters the page before it was set in, by the same addresses, so the phone has them without asking anybody.
  const worker = await (await context.request.get(`${appBaseUrl()}/sw.js`)).text();
  const asked = [...worker.matchAll(/url\((\/[^)]+\.woff2)\)/g)].map((m) => `${appBaseUrl()}${m[1]!}`);
  expect(asked).toHaveLength(2);
  for (const address of asked) expect(letters).toContain(address);
  await expect.poll(() => page.evaluate(() => [...document.fonts].map((f) => f.status))).toEqual(['loaded', 'loaded']);

  // The connection is back: nobody has to ask for the page again.
  await context.setOffline(false);
  await expect(page).toHaveURL(new RegExp(`^${appBaseUrl()}/sign-in`));
  await expect(page.getByRole('heading', { level: 1, name: OFFLINE_WORDS.hi.heading, exact: true })).toHaveCount(0);
});

test('a trader still under review sees the one reserve address, its QR and where to hand in a transaction hash', async ({ page }) => {
  const email = `reserve-applicant-${Date.now()}@trader.test`;
  await resetAuthThrottle();
  await page.goto(`${appBaseUrl()}/become-a-trader`);
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Verification code').fill(await clientSignInCode(email));
  await expect(page.getByRole('heading', { name: 'Traders', exact: true })).toBeVisible();

  // The application itself, as this person, through the command the six-step form submits.
  const { appDb } = await import('./support.ts');
  const user = await appDb().selectFrom('auth_user').select('id').where('email', '=', email).executeTakeFirstOrThrow();
  const session = await appDb().selectFrom('auth_session').select('id').where('user_id', '=', user.id).orderBy('created_at', 'desc').executeTakeFirstOrThrow();
  const wallet = encodeTronAddress(randomBytes(20));
  await executeCommand(appDb(), applyAsTrader({ kind: 'CLIENT', userId: user.id, sessionId: session.id }, { protector: e2eFieldProtector() }), {
    name: 'trader.apply', actor: { type: 'USER', id: user.id, surface: 'CLIENT', sessionId: session.id }, idempotencyKey: randomUUID(), financial: true,
    payload: {
      fullName: 'Reserve Applicant', entityType: 'INDIVIDUAL' as const, telegram: '@reserve_applicant', experience: 'BINANCE' as const, confirmOwnership: true,
      offersBuy: true, offersSell: false, typicalInr: '200000', dailyInr: '1000000',
      bank: { holderName: 'Reserve Applicant', bankName: 'HDFC Bank', accountNumber: String(630000000000 + (Date.now() % 1e9)), ifsc: 'HDFC0001234', rails: ['IMPS'] as const },
      wallet: { address: wallet, label: 'My wallet' },
    },
  });

  await page.goto(`${appBaseUrl()}/traders/reserve`);
  await expect(page.getByRole('heading', { name: 'Security Reserve' }).first()).toBeVisible();
  await expect(page.getByText(RESERVE_ADDRESS, { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('img', { name: `QR code for deposit address ${RESERVE_ADDRESS}` })).toBeVisible();
  // Send from the registered wallet: the page names it in full, because it is what makes the deposit theirs.
  await expect(page.getByText(wallet).first()).toBeVisible();
  await expect(page.getByLabel('Transaction hash (TxID)')).toBeVisible();
  await page.getByLabel('Transaction hash (TxID)').fill(randomBytes(32).toString('hex'));
  await page.getByRole('button', { name: 'Check my transfer' }).click();
  // Nothing is credited on the strength of a hash: it is read from the network (none is configured for this run, which
  // the page says in words) and never taken as given.
  await expect(page.getByRole('alert').filter({ hasText: /network cannot be read right now|does not show this transaction/ })).toBeVisible();
});

async function quoteStatus(quoteId: string): Promise<string> {
  const { appDb } = await import('./support.ts');
  const row = await appDb().selectFrom('quote').select('status').where('id', '=', quoteId).executeTakeFirstOrThrow();
  return row.status;
}
