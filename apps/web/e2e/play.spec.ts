import { type Page, expect, test } from '@playwright/test';
import { BALL_EVENT } from '../src/app/(client)/_play/engine.ts';
import { appBaseUrl, clientWithdrawsItsRequests, deskSetsAutomaticPrices, resetAuthThrottle, signInAsClient, state, traderSetsFirmOffer, workerLooksAtWaitingRequests } from './support.ts';

/**
 * Super Over with Bhai: the game a client may play while its request waits (`src/app/(client)/_play`).
 *
 * It is on a page where a deal is being looked for, so what is held here is less the cricket than its manners: it is
 * offered only while there is nothing to decide, it never hides the wait, it keeps what was scored, and the moment the
 * wait turns into something else it stops and hands the person back to the page.
 */

/**
 * Swings at each of the next `balls` balls. The game says when a ball will reach the bat (`BALL_EVENT`), and the tap is
 * stamped with that very moment — so the innings below is the same innings on a slow runner as on a fast one.
 */
const bat = (page: Page, balls: number) =>
  page.evaluate(
    ({ balls, event }) => {
      const stage = document.querySelector('[data-so="scene"]')?.parentElement;
      if (!stage) throw new Error('no game on the page');
      let left = balls;
      stage.addEventListener(event, (e) => {
        if (left-- <= 0) return;
        const arrive = (e as CustomEvent<{ arrive: number }>).detail.arrive;
        window.setTimeout(() => {
          const tap = new PointerEvent('pointerdown', { bubbles: true });
          Object.defineProperty(tap, 'timeStamp', { value: arrive });
          stage.dispatchEvent(tap);
        }, Math.max(0, arrive - 60 - performance.now()));
      });
    },
    { balls, event: BALL_EVENT },
  );

test('a waiting request offers a game with Bhai; the game keeps the score and gives way the moment a price comes', async ({ page }) => {
  test.setTimeout(180_000);
  // The client starts with nothing open: a quote an earlier spec left it would stand where the request form does.
  await clientWithdrawsItsRequests();
  // Automatic prices, as the exchange runs (ADR 0028), and no trader holding a firm offer yet: the request waits, and
  // nothing on its stage asks for a decision.
  await deskSetsAutomaticPrices(true);
  try {
    await resetAuthThrottle();
    await signInAsClient(page, state().acceptorEmail);
    await page.goto(`${appBaseUrl()}/exchange`);
    const form = page.getByRole('form', { name: 'Request a quote' });
    await form.getByRole('radio', { name: 'Sell USDT' }).click();
    await form.getByLabel('You sell').fill('1000');
    await form.getByRole('button', { name: 'Request firm quote' }).click();
    await expect(page.getByRole('heading', { name: 'Finding you a price' })).toBeVisible({ timeout: 20_000 });

    // The way in is a labelled button on the stage, and it is the whole of the game's cost to the page until pressed.
    const strip = page.locator('[data-play="super-over"]');
    await expect(strip).toContainText('Super Over');
    await expect(strip).toContainText('While you wait');
    const game = page.getByRole('dialog', { name: 'Super Over with Bhai' });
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

    // Leaving keeps the best score, on the button that opens the game again; Escape leaves too, and focus goes back.
    await game.getByRole('button', { name: 'Done' }).click();
    await expect(game).toBeHidden();
    await expect(strip).toContainText(`Your best ${runs}`);
    await strip.click();
    await expect(game).toContainText(`Your best ${runs}`);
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
    await expect(page.getByRole('button', { name: /^Accept quote at/ })).toBeVisible();
    await expect(page.locator('[data-play]')).toHaveCount(0);
  } finally {
    // The world as it was: nothing of the client's open, the trader asked before each order, a person pricing.
    await clientWithdrawsItsRequests();
    await traderSetsFirmOffer(false);
    await deskSetsAutomaticPrices(false);
  }
});
