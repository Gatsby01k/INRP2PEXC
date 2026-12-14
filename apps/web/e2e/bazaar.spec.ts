import { expect, test } from '@playwright/test';
import { appBaseUrl, appDb, clientWithdrawsItsRequests, deskOpensBazaar, deskSetsAutomaticPrices, resetAuthThrottle, signInAsClient, state } from './support.ts';

/**
 * Bhai ka Bazaar (ADR 0054) as a client meets it on a phone: a request nobody prices this minute is offered a seat in the
 * next session — when, who is in, the bound it keeps to — and one tap takes it; the stage then says when, and the seat can
 * be left with the request kept. Screens are kept when asked (BAZAAR_SHOTS=<dir>).
 */
const SHOTS = process.env.BAZAAR_SHOTS ?? '';

test('a waiting request is offered a seat in Bazaar; one tap takes it, and leaving keeps the request', async ({ page }) => {
  test.setTimeout(120_000);
  // The client starts with nothing open, prices are automatic and no trader holds a firm offer: the request waits.
  await clientWithdrawsItsRequests();
  await deskSetsAutomaticPrices(true);
  const closeBazaar = await deskOpensBazaar();
  try {
    await resetAuthThrottle();
    await signInAsClient(page, state().acceptorEmail);
    await page.goto(`${appBaseUrl()}/exchange`);
    const form = page.getByRole('form', { name: 'Request a quote' });
    await form.getByRole('radio', { name: 'Sell USDT' }).click();
    await form.getByLabel('You sell').fill('500');
    await form.getByRole('button', { name: 'Request firm quote' }).click();

    // Nobody prices it this minute: the stage leads with the session, and the seat keeps to the market's bid less 1%.
    await expect(page.getByRole('heading', { name: /^Bazaar (at \d\d:00 IST( tomorrow)?|is on now)$/ })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('list', { name: 'Bazaar' })).toContainText('never below ₹99.99');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/bazaar-offer.png`, fullPage: true });
    await page.getByRole('button', { name: 'Take my seat' }).click();

    // Seated: the stage says when, and the seat is the request's own — a week's wait, its bound kept.
    await expect(page.getByRole('heading', { name: /You’re in/ })).toBeVisible();
    await expect(page.getByText('Bazaar · seat taken')).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/bazaar-seated.png`, fullPage: true });
    const seat = await appDb().selectFrom('trade_request').select(['bazaar_seat_at', 'target_rate_micro', 'wait_hours'])
      .where('client_id', '=', state().clientId).where('status', '=', 'OPEN').executeTakeFirstOrThrow();
    expect(seat.wait_hours).toBe(168);
    expect(seat.target_rate_micro).toBe(99_990_000n);
    expect(seat.bazaar_seat_at).not.toBeNull();

    // Leaving keeps the request, its price and its wait: the seat is there to take again.
    await page.getByRole('button', { name: 'Leave my seat' }).click();
    await expect(page.getByRole('button', { name: 'Take my seat' })).toBeVisible();
  } finally {
    await closeBazaar();
    await deskSetsAutomaticPrices(false);
    await clientWithdrawsItsRequests();
  }
});
