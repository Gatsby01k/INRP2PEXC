import { type Page, devices, expect, test } from '@playwright/test';
import { dayOf } from '@inrp2p/robot/super-over';
import { BALL_EVENT, type BallDetail } from '../src/app/(client)/_play/engine.ts';
import { matchOn } from '../src/app/(client)/_play/match.ts';
import {
  appBaseUrl, appDb, askOnSlip, clientSignInCode, clientSignInCodeCount, clientWithdrawsItsRequests, deskSetsAutomaticPrices, linkBaseUrl, resetAuthThrottle, signInAsClient, state, traderSetsFirmOffer,
  workerLooksAtWaitingRequests,
} from './support.ts';

/**
 * SuperCricket with Bhai: the game a client may play while its request waits (`src/app/(client)/_play`).
 *
 * It is on a page where a deal is being looked for, so what is held here is less the cricket than its manners: it is
 * offered only while there is nothing to decide, it never hides the wait, it keeps what was scored, and the moment the
 * wait turns into something else it stops and hands the person back to the page.
 */

/**
 * Swings at each of the next `balls` balls. The game says when a ball will reach the bat (`BALL_EVENT`), and the tap is
 * stamped with that very moment — so the innings below is the same innings on a slow runner as on a fast one. A scam
 * ball (ADR 0049) is left alone, as a batter should, and is not one of the `balls`.
 */
const bat = (page: Page, balls: number) =>
  page.evaluate(
    ({ balls, event }) => {
      const stage = document.querySelector('[data-so="scene"]')?.parentElement;
      if (!stage) throw new Error('no game on the page');
      let left = balls;
      stage.addEventListener(event, (e) => {
        const { arrive, scam } = (e as CustomEvent<BallDetail>).detail;
        if (scam || left-- <= 0) return;
        window.setTimeout(() => {
          const tap = new PointerEvent('pointerdown', { bubbles: true });
          Object.defineProperty(tap, 'timeStamp', { value: arrive });
          stage.dispatchEvent(tap);
        }, Math.max(0, arrive - 60 - performance.now()));
      });
    },
    { balls, event: BALL_EVENT },
  );

test('a waiting request offers a game with Bhai; the game keeps the score and gives way the moment a price comes', async ({ page, browser }) => {
  test.setTimeout(240_000);
  // What a challenge sends, kept where the spec can read it: no share sheet in a test browser, and the clipboard as a note.
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'share', { value: undefined, configurable: true });
    Object.defineProperty(Navigator.prototype, 'clipboard', {
      value: { writeText: async (text: string) => void ((window as unknown as { copied?: string }).copied = text) },
      configurable: true,
    });
  });
  // The client starts with nothing open: a quote an earlier spec left it would stand where the request form does.
  await clientWithdrawsItsRequests();
  // Automatic prices, as the exchange runs (ADR 0028), and no trader holding a firm offer yet: the request waits, and
  // nothing on its stage asks for a decision.
  await deskSetsAutomaticPrices(true);
  try {
    await resetAuthThrottle();
    await signInAsClient(page, state().acceptorEmail);
    await page.goto(`${appBaseUrl()}/exchange`);
    await askOnSlip(page, 'sell', '1000');
    await expect(page.getByTestId('wait-slip')).toHaveAttribute('data-kind', 'looking', { timeout: 20_000 });

    // The way in is a labelled button under the slip, and it is the whole of the game's cost to the page until pressed.
    const strip = page.locator('[data-play="supercricket"]');
    await expect(strip).toContainText('SuperCricket');
    await expect(strip).toContainText('While you wait');
    const game = page.getByRole('dialog', { name: 'SuperCricket with Bhai' });
    await expect(game).toHaveCount(0);

    await strip.click();
    const stage = game.locator('[data-phase]');
    await expect(game).toBeVisible();
    await expect(stage).toHaveAttribute('data-phase', 'intro');
    // The wait stays in sight, and Bhai says what will stop the game.
    await expect(game).toContainText(/Searching · \d+:\d\d/);
    await expect(game).toContainText('I keep looking. The moment a buyer comes, the game stops.');

    // An over of six balls met on time, then three left alone: nine balls, three wickets, all out.
    await bat(page, 6);
    await game.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(stage).toHaveAttribute('data-phase', 'play');
    await expect(stage).toHaveAttribute('data-phase', 'done', { timeout: 90_000 });
    await expect(game).toContainText(/All out in over 2/i);
    const runs = Number(await game.locator('[data-so="total"]').innerText());
    expect(runs).toBeGreaterThanOrEqual(36);
    await expect(game.locator('[data-so="side"]')).toHaveText(/New best/i);

    // The day's balls are everybody's (ADR 0048), and the innings goes on today's table. The client has no name on it
    // yet: the card says where the innings stands and asks for one. Named, it is the first on the table, and the cap's.
    const card = game.locator('[data-sheet="done"]');
    await expect(card).toContainText('#1 of 1 today');
    await card.getByRole('textbox', { name: 'Your name on the table' }).fill('Acme Bat');
    await card.getByRole('button', { name: 'Save' }).click();
    await expect(card).toContainText(/Orange Cap/);
    await expect(card).toContainText('First on today’s table');

    // A posted innings is sent to a friend to beat, in Done's place: the runs, and a link to the very same balls.
    await expect(card.getByRole('button', { name: 'Done' })).toHaveCount(0);
    await card.getByRole('button', { name: 'Challenge' }).click();
    await expect(card.getByRole('button', { name: 'Link copied' })).toBeVisible();
    const sent = await page.evaluate(() => (window as unknown as { copied?: string }).copied ?? '');
    expect(sent).toContain(`I made ${runs} on today’s balls in SuperCricket with Bhai. Beat it.`);
    const link = /https?:\/\/\S+\/supercricket\/c\/[a-z0-9]{8}/.exec(sent)?.[0] ?? '';
    expect(link.startsWith(appBaseUrl())).toBe(true);

    // Leaving keeps the best score, on the button that opens the game again; Escape leaves too, and focus goes back.
    await game.getByRole('button', { name: 'Close the game' }).click();
    await expect(game).toBeHidden();
    await expect(strip).toContainText(`Your best ${runs}`);
    await strip.click();
    // Its first line is the match on India's match day, and this person's best on any other.
    const today = matchOn(dayOf(Date.now()));
    await expect(game).toContainText(today ? /India v / : `Your best ${runs}`);
    await page.keyboard.press('Escape');
    await expect(game).toBeHidden();
    await expect(strip).toBeFocused();

    // What the game is for is the wait, and what the wait is for is the price. A trader makes its offer firm and the
    // worker's next look prices the request, while the client is batting: the game stops by itself the next time the
    // page looks, says what came, and its one button is the way to it.
    await strip.click();
    await bat(page, 100);
    await game.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(stage).toHaveAttribute('data-phase', 'play');
    await traderSetsFirmOffer(true);
    expect(await workerLooksAtWaitingRequests()).toBe(1);
    await expect(stage).toHaveAttribute('data-phase', 'away', { timeout: 60_000 });
    await expect(game.getByRole('alert')).toHaveText('Your price is here');
    await game.getByRole('button', { name: 'See the price' }).click();
    await expect(game).toBeHidden();
    await expect(page.getByTestId('take-price')).toHaveText('Sell 1,000 USDT');
    await expect(page.locator('[data-play]')).toHaveCount(0);

    // The friend opens the link on a phone with no account: whose runs, the target on the scoreboard, the same balls.
    // Three let through are three wickets; the card says how it went against the client's and where it would stand.
    const friend = await browser.newContext({ ...devices['Pixel 7'] });
    try {
      const theirs = await friend.newPage();
      await theirs.goto(link);
      await expect(theirs.getByRole('heading', { level: 1 })).toContainText(`Acme Bat made ${runs}.`);
      await expect(theirs.getByText('One more than Acme Bat')).toBeVisible();
      await theirs.locator('[data-play="supercricket"]').click();
      const again = theirs.getByRole('dialog', { name: 'SuperCricket with Bhai' });
      await again.getByRole('button', { name: 'Play', exact: true }).click();
      await expect(again.locator('[data-phase]')).toHaveAttribute('data-phase', 'done', { timeout: 60_000 });
      const answer = again.locator('[data-sheet="done"]');
      await expect(answer).toContainText(`${runs} short of Acme Bat’s ${runs}`);
      await expect(answer).toContainText('#2 of 2 today');
      await expect(answer.getByRole('link', { name: 'Sign in' })).toBeVisible();
    } finally {
      await friend.close();
    }
  } finally {
    // The world as it was: nothing of the client's open, the trader asked before each order, a person pricing.
    await clientWithdrawsItsRequests();
    await traderSetsFirmOffer(false);
    await deskSetsAutomaticPrices(false);
  }
});

test('the site bats today’s balls without an account, and signing in carries the innings to the app', async ({ page }) => {
  test.setTimeout(180_000);
  const s = state();
  // The game's page on the public host, which never has a session: it opens in place, and what is played there is posted
  // as nobody's yet (ADR 0050). The home page leads to it, every day from its footer and on a match day with a key.
  await page.goto(`${linkBaseUrl()}/`);
  await expect(page.getByRole('contentinfo').getByRole('link', { name: 'SuperCricket', exact: true })).toHaveAttribute('href', '/supercricket');
  // The market has been read by now: the home page's slip counts at it, in figures and in words, the way India writes them.
  const slip = page.getByTestId('home-slip');
  await slip.locator('input').fill('2500');
  await expect(slip.locator('output')).toContainText('₹2,52,500');
  await expect(slip.locator('output')).toContainText('two lakh fifty-two thousand five hundred');
  await page.goto(`${linkBaseUrl()}/supercricket`);
  const game = page.getByRole('dialog', { name: 'SuperCricket with Bhai' });
  await expect(game).toHaveCount(0);
  // On India's match day the way in is India or its rival; on any other, one button.
  await page.locator('[data-play="supercricket"]').first().click();
  await expect(game).toBeVisible({ timeout: 30_000 });
  await bat(page, 6);
  await game.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(game.locator('[data-phase]')).toHaveAttribute('data-phase', 'done', { timeout: 90_000 });
  const signIn = game.locator('[data-sheet="done"]').getByRole('link', { name: 'Sign in' });
  await expect(signIn).toBeVisible();

  // Kept under a secret this browser holds, for the side it was batted for, and nobody's.
  const kept = await page.evaluate(() => JSON.parse(window.localStorage.getItem('inrp2p.superover.claims') ?? '[]') as { ref: string }[]);
  const ref = kept.at(-1)?.ref ?? '';
  const innings = async () => (await appDb().selectFrom('play_innings').select(['user_id', 'claim_hash', 'side']).where('ref', '=', ref).executeTakeFirst()) ?? null;
  await expect.poll(innings).toMatchObject({ user_id: null, claim_hash: expect.any(String), side: expect.any(String) });

  // Signing in: the innings travels to the app's host in the address's fragment; the app's game page keeps it, cleans the
  // address and opens the sign-in, which comes back to the game; there the innings becomes the person's.
  await resetAuthThrottle();
  const before = await clientSignInCodeCount(s.acceptorEmail);
  await signIn.click();
  await page.waitForURL((u) => u.origin === new URL(appBaseUrl()).origin && u.pathname === '/sign-in');
  expect(new URL(page.url()).hash).toBe('');
  expect(await page.evaluate(() => window.localStorage.getItem('inrp2p.superover.claims') ?? '')).toContain(ref);
  await page.getByLabel('Email', { exact: true }).fill(s.acceptorEmail);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Verification code').fill(await clientSignInCode(s.acceptorEmail, before));
  await page.waitForURL((u) => u.pathname === '/supercricket', { timeout: 30_000 });
  await expect.poll(async () => (await innings())?.user_id ?? null, { timeout: 20_000 }).toBe(s.acceptorUserId);
  await expect.poll(() => page.evaluate(() => window.localStorage.getItem('inrp2p.superover.claims') ?? '')).not.toContain(ref);
});
