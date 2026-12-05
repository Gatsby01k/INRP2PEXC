import { expect, test } from '@playwright/test';
import { appDb, deskAddsClient, expireStepUp, signIn, state, stepUp } from './support.ts';

/**
 * ADR 0046: the owner moves accounts the desk does not want — his own test accounts first — to the trash from the client
 * book: tick them, one reason for all, the authenticator. They leave the book for its Trash view, which says why and who
 * moved them; Restore brings one back as it was. The accounts are the spec's own, so the world's client stays as it is.
 */
test('the desk moves ticked accounts to the trash with a reason and its authenticator, and restores one', async ({ page }) => {
  const s = state();
  const one = await deskAddsClient('Spare Test One');
  const two = await deskAddsClient('Spare Test Two');
  await signIn(page, s.owner);
  await page.goto('/clients');

  await page.getByRole('checkbox', { name: 'Tick Spare Test One' }).check();
  await page.getByRole('checkbox', { name: 'Tick Spare Test Two' }).check();
  const bar = page.getByTestId('trash-bar');
  await expect(bar).toContainText('2 accounts ticked');
  await bar.getByRole('button', { name: 'Move all 2 to the trash' }).click();
  const move = bar.getByRole('button', { name: 'Move 2 accounts to the trash' });
  await expect(move).toBeDisabled(); // no reason yet
  await bar.getByLabel(/^Why/).fill('The owner’s own test accounts (ADR 0046)');
  await expireStepUp();
  await move.click();
  await stepUp(page, s.owner);

  // Both went: the bar is done, the book no longer lists them, and the Trash view does — with why and who.
  await expect(bar).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: 'Tick Spare Test One' })).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: 'Tick Spare Test Two' })).toHaveCount(0);
  await page.getByRole('link', { name: /^Trash/ }).click();
  const trash = page.getByTestId('trash-book');
  await expect(trash.getByRole('row').filter({ hasText: 'Spare Test One' })).toContainText('The owner’s own test accounts (ADR 0046)');
  await expect(trash.getByRole('row').filter({ hasText: 'Spare Test Two' })).toBeVisible();

  // One comes back: it leaves the trash, the other stays in it.
  await trash.getByRole('checkbox', { name: 'Tick Spare Test One' }).check();
  await bar.getByRole('button', { name: 'Restore it' }).click();
  await bar.getByLabel(/^Why they come back/).fill('Moved by mistake');
  await bar.getByRole('button', { name: 'Restore Spare Test One' }).click();
  await expect(trash.getByRole('row').filter({ hasText: 'Spare Test One' })).toHaveCount(0);
  await expect(trash.getByRole('row').filter({ hasText: 'Spare Test Two' })).toBeVisible();

  const db = appDb();
  const status = async (id: string) => (await db.selectFrom('client').select(['status', 'trash_reason']).where('id', '=', id).executeTakeFirstOrThrow());
  expect(await status(one)).toEqual({ status: 'ACTIVE', trash_reason: null });
  expect(await status(two)).toEqual({ status: 'TRASHED', trash_reason: 'The owner’s own test accounts (ADR 0046)' });
  const owner = await db.selectFrom('auth_user').select('id').where('email', '=', s.owner.email).executeTakeFirstOrThrow();
  const trail = await db.selectFrom('audit_event').select(['action', 'actor_id', 'entity_id']).where('entity_id', 'in', [one, two]).where('action', 'in', ['client.trashed', 'client.restored']).orderBy('seq').execute();
  expect(trail.map((a) => [a.entity_id === one ? 'one' : 'two', a.action]).sort()).toEqual([['one', 'client.restored'], ['one', 'client.trashed'], ['two', 'client.trashed']]);
  expect(trail.every((a) => a.actor_id === owner.id)).toBe(true);
});
