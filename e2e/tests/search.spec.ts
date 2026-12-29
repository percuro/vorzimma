import { expect, test } from '@playwright/test';
import { addApp, APPS, appUrl, connect, KEYS, removeApps } from './helpers';

test.skip(!APPS, 'E2E_APPS is not set: no stand-ins for the apps');

test('the magnifier leads to the page of an app, to a sheet here and to a form', async ({ page, request }) => {
  await removeApps(request);
  const fahrma = await addApp(request, { kind: 'fahrma', name: 'fahrma', public_url: appUrl(4), group_id: KEYS.fahrmaGroup });
  await connect(request, 4, fahrma.id);
  await page.goto('/');
  await page.getByRole('button', { name: 'Suchen', exact: true }).click();
  const search = page.getByRole('dialog', { name: 'Suchen' });
  const field = search.getByRole('searchbox', { name: 'Seite, Funktion oder Termin' });
  await expect(field).toBeFocused();
  await expect(search.getByRole('listitem')).toHaveCount(0);

  // In the app itself, with a slip of the finger
  await field.fill('kilomterstand');
  await expect(search.getByRole('link').first()).toHaveAttribute('href', new RegExp(`^${appUrl(4)}/g/${KEYS.fahrmaGroup}/`));
  // Not of an app that nobody has here
  await field.fill('vorratskammer');
  await expect(search.getByText(/^Dazu gibt es hier nichts/)).toBeVisible();

  // What can be put in from here opens its form in place of the search
  await field.fill('reservier');
  await search.getByRole('button', { name: /hier eintragen/ }).first().click();
  await expect(page.getByRole('dialog', { name: 'Reservierung' })).toBeVisible();
  await expect(search).toHaveCount(0);
  await page.keyboard.press('Escape');

  // A sheet of the overview; Enter takes the first
  await page.goto('/calendar?open=search');
  await field.fill('dunkelmodus');
  await field.press('Enter');
  await expect(page).toHaveURL(/\/profile\?open=appearance$/);
  await expect(page.getByRole('dialog', { name: 'Darstellung' })).toBeVisible();
});
