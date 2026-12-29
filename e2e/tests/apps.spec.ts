import { expect, test, type Page } from '@playwright/test';
import { addApp, addBothApps, appUrl, APPS, axeViolations, closeSheet, confirmDialog, KEYS, openSetting, removeApps, sheet } from './helpers';

/** The row of an app in the administration. */
const row = (page: Page, name: string) => page.getByRole('main').getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) });

const toast = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });

test('the administration says whether each app answers, and in which version', async ({ page, request }) => {
  test.skip(!APPS, 'needs the stand-ins for the apps');
  await removeApps(request);
  const provider = ((await (await request.get('/api/v1/meta')).json()) as { oidc: { label: string } | null }).oidc;
  await addApp(request, { kind: 'kochma', name: 'kochma', public_url: appUrl(1), group_id: KEYS.kochmaGroup });
  // The stand-in for machma reports a version from before it could log in at the provider
  const machma = await addApp(request, { kind: 'machma', name: 'machma', public_url: appUrl(3), group_id: KEYS.machmaGroup, pass_login: !!provider });
  // With its key, the row has nothing else to ask for
  expect((await request.put(`/api/v1/admin/apps/${machma.id}/key`, { data: { key: KEYS.machma } })).status()).toBe(200);
  await addApp(request, { kind: 'pomale', name: 'langsam', public_url: appUrl(2) });
  // Nothing listens there
  await addApp(request, { kind: 'fahrma', name: 'abgeschaltet', public_url: 'https://fahrma.example.org', internal_url: 'http://127.0.0.1:5699' });

  await page.goto('/admin');
  await expect(row(page, 'kochma')).toContainText('Erreichbar · Version 1.5.0');
  await expect(row(page, 'machma')).toContainText('Erreichbar · Version 0.1.0-rc.1');
  await expect(row(page, 'abgeschaltet')).toContainText('Nicht erreichbar');
  // The slow one is given three seconds; the others did not wait for it
  await expect(row(page, 'langsam')).toContainText('Nicht erreichbar', { timeout: 10_000 });
  if (provider) {
    await expect(row(page, 'machma')).toContainText('Update nötig');
    await expect(row(page, 'kochma')).not.toContainText('Update nötig');
  }
  expect(await axeViolations(page, 'the apps with their state')).toEqual([]);
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await axeViolations(page, 'the apps with their state, dark')).toEqual([]);
  await page.emulateMedia({ colorScheme: 'light' });

  // Why, in a whole sentence, is behind the row
  await openSetting(page, /^abgeschaltet/);
  await expect(sheet(page).getByRole('alert')).toContainText('Nicht erreichbar: keine Verbindung, oder die App meldet einen Fehler.');
  expect(await axeViolations(page, 'an app that does not answer')).toEqual([]);
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await axeViolations(page, 'an app that does not answer, dark')).toEqual([]);
  await closeSheet(page);
  await openSetting(page, /^langsam/);
  await expect(sheet(page).getByRole('alert')).toContainText('Nicht erreichbar: keine Antwort in drei Sekunden.');
  await closeSheet(page);
  if (provider) {
    await openSetting(page, /^machma/);
    await expect(sheet(page)).toContainText(`machma 0.1.0-rc.1 kann die Anmeldung über ${provider.label} noch nicht übernehmen; das geht ab Version 0.1.0-rc.2.`);
    await closeSheet(page);
    await openSetting(page, /^kochma/);
    await expect(sheet(page)).toContainText('Erreichbar · Version 1.5.0');
    await expect(sheet(page)).not.toContainText('noch nicht übernehmen');
    await closeSheet(page);
  }
  await removeApps(request);
});

test('an app is added in sheets, up to its household key', async ({ page, request }) => {
  test.skip(!APPS, 'needs the stand-ins for the apps');
  await removeApps(request);
  await page.goto('/admin');
  await page.getByRole('button', { name: 'App hinzufügen' }).click();
  await sheet(page).getByRole('button', { name: /^kochma/ }).click();
  await expect(page).toHaveURL(/\/admin\?open=add-kochma$/);
  // Each step starts at its first field
  await expect(sheet(page).getByLabel('Name', { exact: true })).toBeFocused();
  await expect(sheet(page).getByLabel('Name', { exact: true })).toHaveValue('kochma');
  await sheet(page).getByLabel('Adresse', { exact: true }).fill(appUrl(1));
  await sheet(page).locator('.more-fields > summary').click();
  await sheet(page).getByLabel('Nummer des Haushalts in kochma').fill(String(KEYS.kochmaGroup));
  await sheet(page).getByRole('button', { name: 'Hinzufügen', exact: true }).click();
  await expect(toast(page, 'kochma hinzugefügt')).toBeVisible();

  // Connecting comes first, the household's key is for those who do not
  await expect(page).toHaveURL(/\/admin\?open=app-\d+$/);
  await expect(sheet(page).getByRole('link', { name: /^Selbst verbinden/ })).toHaveAttribute('href', /\/profile\?open=app-\d+$/);
  await sheet(page).getByRole('button', { name: /^Schlüssel des Haushalts/ }).click();
  await expect(page).toHaveURL(/\/admin\?open=app-\d+-key$/);
  await expect(sheet(page).getByLabel('Haushalts-Schlüssel aus kochma')).toBeFocused();
  await sheet(page).getByLabel('Haushalts-Schlüssel aus kochma').fill(KEYS.kochma);
  await page.keyboard.press('Enter');
  await expect(toast(page, 'Schlüssel für kochma gespeichert')).toBeVisible();
  await expect(page).toHaveURL(/\/admin\?open=app-\d+$/);
  // Only its end comes back
  await expect(sheet(page)).toContainText('endet auf …d-01');
  expect(await page.content()).not.toContain(KEYS.kochma);

  // Changing it starts at the first field as well
  await sheet(page).getByRole('button', { name: /^Angaben ändern/ }).click();
  await expect(page).toHaveURL(/\/admin\?open=app-\d+-edit$/);
  await expect(sheet(page).getByLabel('Name', { exact: true })).toBeFocused();
  await sheet(page).getByRole('button', { name: 'Abbrechen' }).click();
  await expect(page).toHaveURL(/\/admin\?open=app-\d+$/);
  await closeSheet(page);
  await expect(row(page, 'kochma')).toContainText('Erreichbar · Version 1.5.0');
  await expect(row(page, 'kochma')).not.toContainText('nicht verbunden');
  await removeApps(request);
});

test('apps are put in order, hidden and removed', async ({ page, request }) => {
  test.skip(!APPS, 'needs the stand-ins for the apps');
  await removeApps(request);
  await addBothApps(request);
  const dock = page.getByRole('navigation', { name: 'Die Apps' }).locator('a .title');

  await page.goto('/admin');
  await openSetting(page, /^Reihenfolge/);
  await expect(sheet(page).getByRole('button', { name: 'kochma nach oben' })).toHaveAttribute('aria-disabled', 'true');
  await sheet(page).getByRole('button', { name: 'pomale nach oben' }).click();
  await expect(toast(page, 'pomale ist jetzt an Stelle 1 von 2')).toHaveCount(1);
  await expect(sheet(page).getByRole('listitem')).toContainText(['pomale', 'kochma']);
  await closeSheet(page);
  await page.goto('/areas');
  await expect(dock).toHaveText(['pomale', 'kochma']);

  // Hidden for everybody, but still there for the administration
  await page.goto('/admin');
  await openSetting(page, /^pomale/);
  await sheet(page).getByRole('button', { name: /^Ausblenden/ }).click();
  await expect(toast(page, 'Gespeichert')).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: /^Wieder zeigen/ })).toBeVisible();
  await closeSheet(page);
  await expect(row(page, 'pomale')).toContainText('Ausgeblendet');
  await page.goto('/areas');
  await expect(dock).toHaveText(['kochma']);

  // Removing asks first
  await page.goto('/admin');
  await openSetting(page, /^pomale/);
  await sheet(page).getByRole('button', { name: /^Entfernen/ }).click();
  await expect(page.locator('dialog.dialog')).toContainText('pomale entfernen? Auch die eingetragenen Schlüssel dafür werden gelöscht.');
  await confirmDialog(page, 'Entfernen');
  await expect(toast(page, 'pomale entfernt')).toBeVisible();
  await expect(sheet(page)).toHaveCount(0);
  await expect(row(page, 'kochma')).toHaveCount(1);
  await expect(row(page, 'pomale')).toHaveCount(0);
  await removeApps(request);
});
