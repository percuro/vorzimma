import { expect, test } from '@playwright/test';
import { addApp, addBothApps, appUrl, APPS, joinByInvite, KEYS, removeApps, switchApp } from './helpers';

// The overview reads pomale and kochma; e2e/local.sh starts stand-ins for both (e2e/stubs/apps.py)
test.skip(!APPS, 'E2E_APPS is not set: no stand-ins for the apps');

test.beforeEach(async ({ request }) => {
  await removeApps(request);
});

test('an admin adds the apps, enters the keys, and the day shows', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Noch sind keine Apps eingetragen.')).toBeVisible();
  await page.getByRole('link', { name: 'Apps eintragen' }).click();
  await expect(page.getByRole('tab', { name: 'Apps' })).toHaveAttribute('aria-selected', 'true');

  // kochma: address, household number, then the household's key
  await page.getByText('App hinzufügen').click();
  const add = page.locator('details', { has: page.getByRole('heading', { name: 'App hinzufügen' }) });
  await add.getByLabel('App', { exact: true }).selectOption('kochma');
  await add.getByLabel('Adresse', { exact: true }).fill(appUrl(1));
  await add.getByLabel('Nummer des Haushalts in kochma').fill(String(KEYS.kochmaGroup));
  await add.getByRole('button', { name: 'Hinzufügen' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'kochma hinzugefügt' })).toBeVisible();
  await page.getByLabel('Haushalts-Schlüssel aus kochma').fill(KEYS.kochma);
  await page.getByLabel('Haushalts-Schlüssel aus kochma').press('Enter');
  await expect(page.getByText(/Haushalts-Schlüssel endet auf …d-01/)).toBeVisible();

  // pomale: each person enters their own key in the profile
  await add.getByLabel('App', { exact: true }).selectOption('pomale');
  await add.getByLabel('Adresse', { exact: true }).fill(appUrl(0));
  await add.getByRole('button', { name: 'Hinzufügen' }).click();
  await expect(page.getByText('0 Personen haben einen Schlüssel')).toBeVisible();

  await page.goto('/');
  const pomale = page.getByRole('region', { name: 'Gewohnheiten' });
  await expect(pomale.getByText('Schlüssel fehlt')).toBeVisible();
  await pomale.getByRole('link', { name: 'Im Profil eintragen' }).click();
  await page.getByLabel('Schlüssel aus pomale').fill(KEYS.pomaleErika);
  await page.getByLabel('Schlüssel aus pomale').press('Enter');
  await expect(page.getByText('Schlüssel endet auf …0001')).toBeVisible();
  // The key itself never comes back
  await expect(page.locator(`input[value="${KEYS.pomaleErika}"]`)).toHaveCount(0);

  await page.goto('/');
  const kitchen = page.getByRole('region', { name: 'Essen und Einkauf' });
  await expect(kitchen.getByText('Gulasch')).toBeVisible();
  await expect(kitchen.getByText('Milch, Brot, Paprika, Zwiebeln, Kümmel')).toBeVisible();
  await expect(kitchen.getByText('Läuft ab: Joghurt morgen')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Gewohnheiten' }).getByText('Lesen')).toBeVisible();
  await expect(page.locator('.board .sum')).toContainText('Heute noch offen: 5 Dinge auf der Einkaufsliste und 2 Gewohnheiten.');

  // The dock opens the apps themselves
  const dock = page.getByRole('navigation', { name: 'Apps' });
  await expect(dock.getByRole('link')).toHaveText(['kochma', 'pomale']);
  await expect(dock.getByRole('link', { name: 'kochma' })).toHaveAttribute('href', appUrl(1));
});

test('one app down: the others stay, trying again brings it back', async ({ page, request }) => {
  await addBothApps(request);
  await switchApp(request, 1, true);
  try {
    await page.goto('/');
    const kitchen = page.getByRole('region', { name: 'Essen und Einkauf' });
    await expect(kitchen.getByText('kochma antwortet gerade nicht.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Gewohnheiten' }).getByText('Lesen')).toBeVisible();
    await expect(page.getByText('Eine App konnte gerade nichts sagen.')).toBeVisible();

    await switchApp(request, 1, false);
    await kitchen.getByRole('button', { name: 'Erneut versuchen' }).click();
    await expect(kitchen.getByText('Gulasch')).toBeVisible();
  } finally {
    await switchApp(request, 1, false);
  }
});

test('an app that answers too slowly is given up after a few seconds', async ({ page, request }) => {
  await addApp(request, { kind: 'pomale', name: 'pomale', public_url: appUrl(2) });
  const apps = (await (await request.get('/api/v1/account/keys')).json()) as { source_id: number }[];
  expect((await request.put(`/api/v1/account/keys/${apps[0].source_id}`, { data: { key: KEYS.pomaleErika } })).status()).toBe(200);
  await page.goto('/');
  await expect(page.getByText('pomale antwortet gerade nicht.')).toBeVisible({ timeout: 10_000 });
});

test('each person sees their own habits, with their own key', async ({ browser, request }) => {
  await addBothApps(request);
  const sam = await joinByInvite(browser, request, 'Sam');
  await sam.page.goto('/');
  const habits = sam.page.getByRole('region', { name: 'Gewohnheiten' });
  await expect(habits.getByText('Schlüssel fehlt')).toBeVisible();
  // The household's kochma needs nothing from Sam
  await expect(sam.page.getByRole('region', { name: 'Essen und Einkauf' }).getByText('Gulasch')).toBeVisible();

  // A wrong key: pomale refuses it, and the card says so
  await habits.getByRole('link', { name: 'Im Profil eintragen' }).click();
  await sam.page.getByLabel('Schlüssel aus pomale').fill('pm_not-a-key-of-sam');
  await sam.page.getByLabel('Schlüssel aus pomale').press('Enter');
  await expect(sam.page.getByText('Schlüssel endet auf …-sam')).toBeVisible();
  await sam.page.goto('/');
  await expect(habits.getByText('pomale hat deinen Schlüssel abgelehnt.', { exact: false })).toBeVisible();

  await sam.page.goto('/profile#keys');
  await sam.page.getByRole('button', { name: 'Ersetzen' }).click();
  await sam.page.getByLabel('Schlüssel aus pomale').fill(KEYS.pomaleSam);
  await sam.page.getByLabel('Schlüssel aus pomale').press('Enter');
  await sam.page.goto('/');
  await expect(habits.getByText('Lesen')).toBeVisible();
  await sam.context.close();
});
