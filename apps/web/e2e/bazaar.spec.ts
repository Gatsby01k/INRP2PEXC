import { expect, test } from '@playwright/test';
import { appBaseUrl, appDb, askOnSlip, clientWithdrawsItsRequests, deskOpensBazaar, deskSetsAutomaticPrices, resetAuthThrottle, signInAsClient, state } from './support.ts';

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
    await askOnSlip(page, 'sell', '500');

    // Nobody prices it this minute: the slip leads with the hour they meet, and the seat keeps to the market's bid less 1%.
    const slip = page.getByTestId('wait-slip');
    await expect(slip).toHaveAttribute('data-kind', 'offer', { timeout: 20_000 });
    await expect(slip.getByRole('heading', { name: /^Buyers and sellers (meet at |are meeting now$)/ })).toBeVisible();
    await expect(slip).toContainText('never below ₹99.99');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/bazaar-offer.png`, fullPage: true });
    await page.getByTestId('take-seat').click();

    // Seated: the slip says when, and the seat is the request's own — a week's wait, its bound kept.
    await expect(slip).toHaveAttribute('data-kind', 'seated');
    await expect(slip.getByRole('heading', { name: /(You are in for |It is on, and you are in)/ })).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/bazaar-seated.png`, fullPage: true });
    const seat = await appDb().selectFrom('trade_request').select(['bazaar_seat_at', 'target_rate_micro', 'wait_hours'])
      .where('client_id', '=', state().clientId).where('status', '=', 'OPEN').executeTakeFirstOrThrow();
    expect(seat.wait_hours).toBe(168);
    expect(seat.target_rate_micro).toBe(99_990_000n);
    expect(seat.bazaar_seat_at).not.toBeNull();

    // Leaving keeps the request, its price and its wait: the seat is there to take again.
    await slip.getByRole('button', { name: 'Give up my place' }).click();
    await expect(page.getByTestId('take-seat')).toBeVisible();

    // The hour can be chosen on the slip as it is written: one key asks for the price and keeps the place.
    await clientWithdrawsItsRequests();
    await page.goto(`${appBaseUrl()}/exchange`);
    await expect(page.getByRole('radiogroup', { name: 'When' }).getByRole('radio')).toHaveCount(3);
    await askOnSlip(page, 'sell', '700', { when: 1 });
    await expect(slip).toHaveAttribute('data-kind', 'seated', { timeout: 20_000 });
  } finally {
    await closeBazaar();
    await deskSetsAutomaticPrices(false);
    await clientWithdrawsItsRequests();
  }
});
