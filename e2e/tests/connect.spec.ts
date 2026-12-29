import { expect, test, type Page } from '@playwright/test';
import {
  addApp, addBothApps, anonymousPage, appUrl, APPS, axeViolations, confirmDialog, fillAccount, KEYS, makeConnectable, makeInviting, openSetting, removeApps, sheet, uniqueUsername,
} from './helpers';

// The apps' own page to confirm it is a stand-in here (e2e/stubs/areas.py); each app tests its real one itself
test.skip(!APPS, 'E2E_APPS is not set: no stand-ins for the apps');

test.beforeEach(async ({ context, request }) => {
  // The browser goes to the app and back here: what it sends has to be what it sends by itself
  await context.setExtraHTTPHeaders({});
  await removeApps(request);
});

const said = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });

async function begin(page: Page, app: string) {
  await page.goto('/profile');
  await openSetting(page, new RegExp(`^${app} `));
  await sheet(page).getByRole('button', { name: `Mit ${app} verbinden` }).click();
}

test('an app is connected with one confirmation, and disconnected on both sides', async ({ page, request }) => {
  await addApp(request, { kind: 'teilma', name: 'teilma', public_url: appUrl(8) });
  await makeConnectable(request, 8);
  await begin(page, 'teilma');

  // Over there: what is asked for, in the app's own words
  await expect(page).toHaveURL(new RegExp(`^${appUrl(8)}/connect`));
  await expect(page.getByRole('heading', { name: 'teilma verbinden' })).toBeVisible();
  await expect(page.getByText('balance,groups')).toBeVisible();
  await page.getByRole('button', { name: 'Zulassen', exact: true }).click();

  await expect(said(page, 'teilma ist verbunden')).toBeVisible();
  await expect(page).toHaveURL(/\/profile/);
  // Neither the code nor the state stays in the address
  expect(new URL(page.url()).hash).toBe('');
  await openSetting(page, /^teilma /);
  await expect(sheet(page).getByText(/^Verbunden als Erika seit /)).toBeVisible();
  expect(await axeViolations(page, 'connected')).toEqual([]);

  // It works at once: what the area can do now is there
  await page.goto('/areas/money');
  await expect(page.getByRole('button', { name: 'Ausgabe eintragen' })).toBeVisible();

  await page.goto('/profile');
  await openSetting(page, /^teilma /);
  await sheet(page).getByRole('button', { name: 'Trennen' }).click();
  await expect(page.locator('dialog.dialog')).toContainText('teilma trennen? Was du in teilma eingetragen hast, bleibt dort.');
  await confirmDialog(page, 'Trennen');
  await expect(said(page, 'teilma ist getrennt')).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: 'Mit teilma verbinden' })).toBeVisible();
});

test('not confirmed there: nothing is connected, and the profile says so', async ({ page, request }) => {
  await addApp(request, { kind: 'fahrma', name: 'fahrma', public_url: appUrl(4), group_id: KEYS.fahrmaGroup });
  await makeConnectable(request, 4);
  await begin(page, 'fahrma');
  await page.getByRole('button', { name: 'Nicht zulassen' }).click();
  await expect(said(page, 'Es wurde nichts verbunden.')).toBeVisible();
  await openSetting(page, /^fahrma /);
  await expect(sheet(page).getByRole('button', { name: 'Mit fahrma verbinden' })).toBeVisible();
});

test('a household app: everyone connects it for themselves, the household’s key goes on for the others', async ({ page, request }) => {
  await addBothApps(request);
  await makeConnectable(request, 1);
  await page.goto('/areas/food');
  await expect(page.getByText('Verbinde kochma, dann planst und tauschst du Mahlzeiten gleich hier.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Mahlzeit planen/ })).toHaveCount(0);
  await begin(page, 'kochma');
  await page.getByRole('button', { name: 'Zulassen', exact: true }).click();
  await expect(said(page, 'kochma ist verbunden')).toBeVisible();
  await page.goto('/areas/food');
  await expect(page.getByRole('button', { name: /^Mahlzeit planen/ })).toHaveCount(7);
});

test('an app that is too old says which version it needs', async ({ page, request }) => {
  await addApp(request, { kind: 'machma', name: 'machma', public_url: appUrl(3), group_id: KEYS.machmaGroup });
  await begin(page, 'machma');
  await expect(sheet(page).getByRole('alert')).toHaveText('machma braucht zuerst ein Update: Dort läuft 0.1.0-rc.1, nötig ist mindestens 0.1.0-rc.12.');
  await expect(page).toHaveURL(/\/profile/);
});

test('a way back that nobody began, or one with an error, connects nothing', async ({ page, request }) => {
  await addApp(request, { kind: 'teilma', name: 'teilma', public_url: appUrl(8) });
  await page.goto(`/connected#code=${'a'.repeat(32)}&state=${'b'.repeat(32)}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Das hat nicht geklappt' })).toBeVisible();
  await expect(page.getByRole('alert')).toBeVisible();
  expect(await axeViolations(page, 'not connected')).toEqual([]);
  await page.getByRole('link', { name: 'Zum Profil' }).click();
  await expect(page).toHaveURL(/\/profile/);
  await openSetting(page, /^teilma /);
  await expect(sheet(page).getByRole('button', { name: 'Mit teilma verbinden' })).toBeVisible();
});

test('one invitation for the overview and its apps', async ({ browser, page, request }) => {
  await addApp(request, { kind: 'kochma', name: 'kochma', public_url: appUrl(1), group_id: KEYS.kochmaGroup });
  await addApp(request, { kind: 'teilma', name: 'teilma', public_url: appUrl(8) });
  await makeInviting(request, 1);
  await makeInviting(request, 8);

  // The admin allows it once in each app, one after the other, and is back where they were
  await page.goto('/admin?open=invite');
  await sheet(page).getByRole('button', { name: '2 Apps erlauben' }).click();
  await expect(page.getByRole('heading', { name: 'kochma verbinden' })).toBeVisible();
  await expect(page.getByText('read,shopping,kitchen,invite')).toBeVisible();
  await page.getByRole('button', { name: 'Zulassen', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'teilma verbinden' })).toBeVisible();
  await page.getByRole('button', { name: 'Zulassen', exact: true }).click();
  await expect(sheet(page).getByRole('checkbox', { name: 'kochma' })).toBeChecked();
  await expect(sheet(page).getByRole('checkbox', { name: 'teilma' })).toBeChecked();
  expect(await axeViolations(page, 'invitation with apps')).toEqual([]);
  await sheet(page).getByRole('button', { name: 'Einladungslink erstellen' }).click();
  const url = await sheet(page).getByRole('textbox', { name: 'Link' }).inputValue();

  // The new person: one account, then every app with one confirmation there
  const { context, page: anna } = await anonymousPage(browser);
  await context.setExtraHTTPHeaders({});
  await anna.goto(url);
  await expect(anna.getByText('danach geht es weiter mit kochma und teilma')).toBeVisible();
  const username = uniqueUsername();
  await fillAccount(anna, 'Anna', username);
  await anna.getByRole('button', { name: 'Zugang anlegen' }).click();
  await expect(anna.getByRole('heading', { level: 1, name: 'Erste Schritte' })).toBeVisible();
  await expect(anna.getByText(/hat dich auch zu diesen Apps eingeladen/)).toBeVisible();
  expect(await axeViolations(anna, 'first steps')).toEqual([]);
  await anna.getByRole('button', { name: '2 Apps verbinden' }).click();
  await expect(anna.getByRole('heading', { name: 'kochma verbinden' })).toBeVisible();
  await expect(anna.getByText(`Neuer Zugang für Anna (@${username})`)).toBeVisible();
  // Letting others in is the admin's business
  await expect(anna.getByText('read,shopping,kitchen', { exact: true })).toBeVisible();
  await anna.getByRole('button', { name: 'Zulassen', exact: true }).click();

  // One that is declined does not stop the rest; it stays open
  await expect(anna.getByRole('heading', { name: 'teilma verbinden' })).toBeVisible();
  await anna.getByRole('button', { name: 'Nicht zulassen' }).click();
  await expect(anna).toHaveURL(/\/steps$/);
  await expect(anna.getByRole('listitem').filter({ hasText: 'kochma' })).toContainText('Verbunden');
  await anna.getByRole('button', { name: 'teilma verbinden' }).click();
  await anna.getByRole('button', { name: 'Zulassen', exact: true }).click();
  await expect(anna.getByText('Alles ist verbunden.')).toBeVisible();
  await anna.getByRole('link', { name: 'Zu „Heute“' }).click();
  await expect(anna).toHaveURL((address) => address.pathname === '/');
  await context.close();
});

test('an app that cannot be asked for an invitation yet says so, the others go on', async ({ page, request }) => {
  await addApp(request, { kind: 'kochma', name: 'kochma', public_url: appUrl(1), group_id: KEYS.kochmaGroup });
  await addApp(request, { kind: 'teilma', name: 'teilma', public_url: appUrl(8) });
  await makeConnectable(request, 1);
  await makeInviting(request, 8);
  await page.goto('/admin?open=invite');
  await sheet(page).getByRole('button', { name: '2 Apps erlauben' }).click();
  await expect(page.getByRole('heading', { name: 'teilma verbinden' })).toBeVisible();
  await page.getByRole('button', { name: 'Zulassen', exact: true }).click();
  await expect(sheet(page).getByRole('checkbox', { name: 'teilma' })).toBeChecked();
  await expect(sheet(page).getByRole('alert')).toHaveText('kochma braucht zuerst ein Update: Dort läuft 1.8.0, nötig ist mindestens 1.9.0-rc.1.');
  await expect(sheet(page).getByRole('button', { name: 'Auch kochma erlauben' })).toBeVisible();
});
