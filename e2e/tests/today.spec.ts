import { expect, test } from '@playwright/test';
import { addApp, addBothApps, appUrl, APPS, calendarUrl, joinByInvite, KEYS, removeApps, switchApp } from './helpers';

// The overview reads pomale, kochma, machma and fahrma; e2e/local.sh starts stand-ins (e2e/stubs/apps.py)
test.skip(!APPS, 'E2E_APPS is not set: no stand-ins for the apps');

// e2e/local.sh starts the instance with TOMORROW_FROM_HOUR=0, so the pane for tomorrow is there at any hour
const TOMORROW = /^Morgen: /;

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
  // A row opens the entry itself: the recipe, the shopping list
  await expect(kitchen.getByRole('link', { name: /Gulasch/ })).toHaveAttribute('href', `${appUrl(1)}/g/${KEYS.kochmaGroup}/recipes/12?from=home`);
  await expect(kitchen.getByRole('link', { name: /Einkaufsliste/ })).toHaveAttribute('href', `${appUrl(1)}/g/${KEYS.kochmaGroup}/shopping?from=home`);
  await expect(kitchen.getByText('Läuft ab: Joghurt morgen')).toBeVisible();

  // The day in its parts: lunch in the afternoon, dinner in the evening, the habits without a time
  const theDay = page.getByRole('region', { name: 'Der Tag' });
  await expect(theDay.locator('.dayparts h3')).toHaveText([/^Nachmittag/, /^Abend/, /^Ohne Uhrzeit/]);
  const part = (name: string) => theDay.locator('.dayparts > li', { has: page.getByRole('heading', { name: new RegExp(`^${name}`) }) });
  await expect(part('Nachmittag').getByText('Linsensuppe')).toBeVisible();
  await expect(part('Abend').getByRole('link', { name: /Gulasch/ })).toHaveAttribute('href', `${appUrl(1)}/g/${KEYS.kochmaGroup}/recipes/12?from=home`);
  await expect(part('Ohne Uhrzeit').getByText('Lesen')).toBeVisible();
  await expect(part('Ohne Uhrzeit').getByText('10 / 20 Seiten')).toBeVisible();

  // The habits' pane: today's number and the seven days before as a small chart, in words for screen readers
  const habits = page.getByRole('region', { name: 'Gewohnheiten' });
  await expect(habits.locator('.reading')).toHaveText(/1\s*von 3 heute/);
  await expect(habits.locator('.columns > li')).toHaveCount(7);
  await expect(habits.locator('figcaption')).toContainText('Erledigte Gewohnheiten der letzten sieben Tage:');
  await expect(habits.locator('figcaption')).toContainText('1 von 3.');

  // Tomorrow: what kochma plans for the day after, each meal opening its recipe
  const tomorrow = page.getByRole('region', { name: TOMORROW });
  await expect(tomorrow.getByRole('link', { name: /Porridge/ })).toHaveAttribute('href', `${appUrl(1)}/g/${KEYS.kochmaGroup}/recipes/4?from=home`);
  await expect(tomorrow.getByRole('link', { name: /Reste/ })).toHaveAttribute('href', `${appUrl(1)}/g/${KEYS.kochmaGroup}/recipes/12?from=home`);
  await expect(tomorrow.getByText('Gulasch')).toHaveCount(0);
  await expect(page.locator('.board .sum')).toContainText('Heute noch offen: 5 Dinge auf der Einkaufsliste und 2 Gewohnheiten.');

  // Everything open in one list, each row from its app
  await page.getByRole('navigation', { name: 'Seiten' }).getByRole('link', { name: 'Aufgaben' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Aufgaben' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Einkaufen 5 Dinge auf der Einkaufsliste/ })).toHaveAttribute('href', `${appUrl(1)}/g/${KEYS.kochmaGroup}/shopping?from=home`);
  await page.getByRole('group', { name: 'Nach App filtern' }).getByRole('button', { name: 'pomale' }).click();
  await expect(page.getByRole('link', { name: /Einkaufen/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /Lesen/ })).toBeVisible();

  // The Apps page opens the apps themselves, on the page the pane shows; in a browser tab with the
  // mark for the way back
  await page.getByRole('navigation', { name: 'Seiten' }).getByRole('link', { name: 'Apps' }).click();
  const dock = page.getByRole('navigation', { name: 'Apps' });
  await expect(dock.locator('a .title')).toHaveText(['kochma', 'pomale']);
  await expect(dock.getByRole('link', { name: 'kochma' })).toHaveAttribute('href', `${appUrl(1)}/g/${KEYS.kochmaGroup}/plan?from=home`);
  await expect(dock.getByRole('link', { name: 'pomale' })).toHaveAttribute('href', `${appUrl(0)}/today?from=home`);
});

test('one app down: the others stay, trying again brings it back', async ({ page, request }) => {
  await addBothApps(request);
  await switchApp(request, 1, true);
  try {
    await page.goto('/');
    const kitchen = page.getByRole('region', { name: 'Essen und Einkauf' });
    await expect(kitchen.getByText('kochma antwortet gerade nicht.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Der Tag' }).getByText('Lesen')).toBeVisible();
    await expect(page.getByText('Eine App konnte gerade nichts sagen.')).toBeVisible();
    // Why kochma is silent stands on its pane once; tomorrow, with nothing else to say, is left out
    await expect(page.getByRole('region', { name: TOMORROW })).toHaveCount(0);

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
  await expect(habits.locator('.reading')).toHaveText(/1\s*von 3 heute/);
  await expect(sam.page.getByRole('region', { name: 'Der Tag' }).getByText('Lesen')).toBeVisible();
  await sam.context.close();
});

test('machma with the household key, fahrma with each person’s own key', async ({ browser, page, request }) => {
  // machma through the form: address, household number, the household's key
  await page.goto('/admin?tab=apps');
  await page.getByText('App hinzufügen').click();
  const add = page.locator('details', { has: page.getByRole('heading', { name: 'App hinzufügen' }) });
  await add.getByLabel('App', { exact: true }).selectOption('machma');
  await add.getByLabel('Adresse', { exact: true }).fill(appUrl(3));
  await add.getByLabel('Nummer des Haushalts in machma').fill(String(KEYS.machmaGroup));
  await add.getByRole('button', { name: 'Hinzufügen' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'machma hinzugefügt' })).toBeVisible();
  await page.getByLabel('Haushalts-Schlüssel aus machma').fill(KEYS.machma);
  await page.getByLabel('Haushalts-Schlüssel aus machma').press('Enter');
  await expect(page.getByText(/Haushalts-Schlüssel endet auf …s-01/)).toBeVisible();

  // fahrma: the group's number here, the key in each person's profile
  await add.getByLabel('App', { exact: true }).selectOption('fahrma');
  await add.getByLabel('Adresse', { exact: true }).fill(appUrl(4));
  await add.getByLabel('Nummer der Gruppe in fahrma').fill(String(KEYS.fahrmaGroup));
  await add.getByRole('button', { name: 'Hinzufügen' }).click();
  await expect(page.getByText('0 Personen haben einen Schlüssel')).toBeVisible();

  await page.goto('/');
  // The chores stand in the day, without a time; their pane has the number
  const theDay = page.getByRole('region', { name: 'Der Tag' });
  await expect(theDay.getByText('Bad putzen')).toBeVisible();
  await expect(theDay.getByText('Wohnung · dran: Sam')).toBeVisible();
  await expect(theDay.getByText('seit 2 Tagen')).toBeVisible();
  // The stand-in answers like a machma from before it named its tasks: the row is read, not opened
  await expect(theDay.getByRole('link', { name: /Bad putzen/ })).toHaveCount(0);
  const chores = page.getByRole('region', { name: 'Aufgaben' });
  await expect(chores.locator('.reading')).toHaveText(/2\s*offen heute, eine davon überfällig/);
  // Nor does it say how its week went: no line for the week
  await expect(chores.locator('.week-line')).toHaveCount(0);
  const car = page.getByRole('region', { name: 'Auto' });
  await expect(car.getByText('Schlüssel fehlt')).toBeVisible();
  await car.getByRole('link', { name: 'Im Profil eintragen' }).click();
  await page.getByLabel('Schlüssel aus fahrma').fill(KEYS.fahrmaErika);
  await page.getByLabel('Schlüssel aus fahrma').press('Enter');
  await expect(page.getByText('Schlüssel endet auf …a-01')).toBeVisible();

  await page.goto('/');
  await expect(car.getByText('14:00–18:00')).toBeVisible();
  // fahrma names its reservations: the row opens the reservation itself, not the group's start
  await expect(car.getByRole('link', { name: /14:00–18:00/ })).toHaveAttribute('href', `${appUrl(4)}/g/${KEYS.fahrmaGroup}/reservation/31?from=home`);
  await expect(car.getByRole('link', { name: /07:30/ })).toHaveAttribute('href', `${appUrl(4)}/g/${KEYS.fahrmaGroup}/reservation/32?from=home`);
  // Today's reservation in the afternoon of the day; tomorrow's in the pane for tomorrow. machma does
  // not know ?date= and answers for today, so tomorrow leaves it out rather than repeat today's chores
  await expect(theDay.locator('.dayparts > li', { has: page.getByRole('heading', { name: /^Nachmittag/ }) }).getByText('14:00–18:00')).toBeVisible();
  const tomorrow = page.getByRole('region', { name: TOMORROW });
  await expect(tomorrow.getByRole('link', { name: /07:30–09:00/ })).toHaveAttribute('href', `${appUrl(4)}/g/${KEYS.fahrmaGroup}/reservation/32?from=home`);
  await expect(tomorrow.getByText('Golf · Sam')).toBeVisible();
  await expect(tomorrow.getByText('Bad putzen')).toHaveCount(0);
  await expect(car.getByText(/−(€\s?)?12,40/)).toBeVisible();
  await expect(car.getByText('zahlst du noch')).toBeVisible();
  await expect(page.locator('.board .sum')).toContainText('2 Aufgaben, eine davon überfällig');
  await expect(page.locator('.board .sum')).toContainText('Das Auto ist heute ab 14:00 für dich reserviert.');

  // Sam: the household's chores without a key of their own, the car with their own key and balance
  const sam = await joinByInvite(browser, request, 'Sam');
  await sam.page.goto('/profile#keys');
  await sam.page.getByLabel('Schlüssel aus fahrma').fill(KEYS.fahrmaSam);
  await sam.page.getByLabel('Schlüssel aus fahrma').press('Enter');
  await expect(sam.page.getByText('Schlüssel endet auf …m-02')).toBeVisible();
  await sam.page.goto('/');
  await expect(sam.page.getByRole('region', { name: 'Der Tag' }).getByText('Bad putzen')).toBeVisible();
  const samsCar = sam.page.getByRole('region', { name: 'Auto' });
  await expect(samsCar.getByText(/\+(€\s?)?12,40/)).toBeVisible();
  await expect(samsCar.getByText('bekommst du noch')).toBeVisible();
  await expect(samsCar.getByText('Golf · Erika')).toBeVisible();
  await expect(samsCar.getByText('zahlst du noch')).toHaveCount(0);
  await sam.context.close();
});

test('a calendar: an admin enters its address, everybody sees its events, nobody the address', async ({ browser, page, request }) => {
  await page.goto('/admin?tab=apps');
  await page.getByText('App hinzufügen').click();
  const add = page.locator('details', { has: page.getByRole('heading', { name: 'App hinzufügen' }) });
  await add.getByLabel('App', { exact: true }).selectOption('calendar');
  // Nothing of what an app needs
  await expect(add.getByLabel('Adresse', { exact: true })).toHaveCount(0);
  await add.getByLabel('Name', { exact: true }).fill('Familie');
  await add.getByLabel('Adresse des Kalenders').fill(calendarUrl());
  await add.getByRole('button', { name: 'Hinzufügen' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Familie hinzugefügt' })).toBeVisible();
  await expect(page.getByText('liest von localhost')).toBeVisible();
  await expect(page.getByText('Erreichbar', { exact: true })).toBeVisible();
  expect(await page.content()).not.toContain(KEYS.calendar);

  const sam = await joinByInvite(browser, request, 'Sam');
  await sam.page.goto('/');
  expect(await (await sam.page.request.get('/api/v1/today')).text()).not.toContain(KEYS.calendar);
  const theDay = sam.page.getByRole('region', { name: 'Der Tag' });
  const part = (name: string) => theDay.locator('.dayparts > li', { has: sam.page.getByRole('heading', { name: new RegExp(`^${name}`) }) });
  await expect(part('Nachmittag').getByText('Zahnarzt')).toBeVisible();
  await expect(part('Nachmittag').getByText('15:00–15:30 · Hauptplatz 1 · Familie')).toBeVisible();
  await expect(part('Ohne Uhrzeit').getByText('Ferien')).toBeVisible();
  await expect(theDay.getByText('Biomüll')).toHaveCount(0);
  await expect(sam.page.getByRole('region', { name: 'Termine' }).getByText('Biomüll')).toBeVisible();
  await expect(sam.page.getByRole('region', { name: TOMORROW }).getByText('Biomüll')).toBeVisible();
  await sam.context.close();

  // Another address, which leads elsewhere: not followed, and said so
  await page.getByLabel('Neue Adresse für Familie').fill(`${appUrl(5)}/moved.ics`);
  await page.getByLabel('Neue Adresse für Familie').press('Enter');
  await expect(page.getByText(/die Adresse leitet auf eine andere weiter/)).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Termine' }).getByText('Der Kalender „Familie“ ist umgezogen.', { exact: false })).toBeVisible();
});
