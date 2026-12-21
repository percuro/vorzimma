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
  // kochma has two tiles: what there is to eat, and the list
  const food = page.getByRole('region', { name: 'Essen', exact: true });
  await expect(food.getByText('Gulasch')).toBeVisible();
  await expect(food.getByText('Läuft ab: Joghurt morgen')).toBeVisible();
  const shopping = page.getByRole('region', { name: 'Einkauf', exact: true });
  await expect(shopping.locator('.fig')).toHaveText('5 Dinge');
  await expect(shopping.locator('.names > li')).toHaveText(['Milch', 'Brot', 'Paprika']);

  // The day in its parts: lunch in the afternoon, dinner in the evening, the habits without a time
  const theDay = page.getByRole('region', { name: 'Der Tag' });
  await expect(theDay.locator('.parts h3')).toHaveText([/^Nachmittag/, /^Abend/, /^Ohne Uhrzeit/]);
  const part = (name: string) => theDay.locator('.parts > li', { has: page.getByRole('heading', { name: new RegExp(`^${name}`) }) });
  await expect(part('Nachmittag').getByText('Linsensuppe')).toBeVisible();
  await expect(part('Abend').getByRole('link', { name: /Gulasch/ })).toHaveAttribute('href', `${appUrl(1)}/g/${KEYS.kochmaGroup}/recipes/12?from=home`);
  await expect(part('Ohne Uhrzeit').getByText('Lesen')).toBeVisible();
  await expect(part('Ohne Uhrzeit').getByText('10 von 20 Seiten')).toBeVisible();

  // The habits' pane: today's number and the seven days before as a small chart, in words for screen readers
  const habits = page.getByRole('region', { name: 'Gewohnheiten' });
  await expect(habits.locator('.fig')).toHaveText('1 von 3');
  await expect(habits.locator('.field-of-days > i')).toHaveCount(21);
  await expect(habits.locator('.sr-only')).toContainText(/^Erledigte Gewohnheiten der letzten sieben Tage: .*1 von 3\.$/);

  // Tomorrow: what kochma plans for the day after, each meal opening its recipe
  const tomorrow = page.getByRole('region', { name: TOMORROW });
  await expect(tomorrow.getByRole('link', { name: /Porridge/ })).toHaveAttribute('href', `${appUrl(1)}/g/${KEYS.kochmaGroup}/recipes/4?from=home`);
  await expect(tomorrow.getByRole('link', { name: /Reste/ })).toHaveAttribute('href', `${appUrl(1)}/g/${KEYS.kochmaGroup}/recipes/12?from=home`);
  await expect(tomorrow.getByText('Gulasch')).toHaveCount(0);
  await expect(page.locator('.board .sum')).toContainText('Heute noch offen: 2 Gewohnheiten.');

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
    await expect(page.getByRole('region', { name: 'Essen', exact: true }).getByText('Gulasch')).toBeVisible();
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
  await expect(sam.page.getByRole('region', { name: 'Essen', exact: true }).getByText('Gulasch')).toBeVisible();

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
  await expect(habits.locator('.fig')).toHaveText('1 von 3');
  await expect(sam.page.getByRole('region', { name: 'Der Tag' }).getByText('Lesen')).toBeVisible();
  await sam.context.close();
});

test('machma with the household key, fahrma with each person’s own key', async ({ browser, page, request }) => {
  // Before the reservation at 14:00: the sentence about the car depends on the hour
  await page.clock.setSystemTime(new Date(new Date().setUTCHours(10, 0)));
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
  await expect(chores.locator('.fig')).toHaveText('2 offen');
  await expect(chores.getByText('eine davon überfällig')).toBeVisible();
  const car = page.getByRole('region', { name: 'Auto' });
  await expect(car.getByText('Schlüssel fehlt')).toBeVisible();
  await car.getByRole('link', { name: 'Im Profil eintragen' }).click();
  await page.getByLabel('Schlüssel aus fahrma').fill(KEYS.fahrmaErika);
  await page.getByLabel('Schlüssel aus fahrma').press('Enter');
  await expect(page.getByText('Schlüssel endet auf …a-01')).toBeVisible();

  await page.goto('/');
  await expect(car.getByText('du, 14:00–18:00')).toBeVisible();
  await expect(car.getByText(/−(€\s?)?12,40/)).toBeVisible();
  await expect(car.getByText('zahlst du noch')).toBeVisible();
  // fahrma names its reservations: a row of the sheet opens the reservation itself, not the group's start
  await page.getByRole('button', { name: 'Auto: Einzelheiten zeigen' }).click();
  const sheet = page.getByRole('dialog', { name: 'Auto' });
  await expect(sheet.getByRole('link', { name: /14:00–18:00/ })).toHaveAttribute('href', `${appUrl(4)}/g/${KEYS.fahrmaGroup}/reservation/31?from=home`);
  await expect(sheet.getByRole('link', { name: /07:30/ })).toHaveAttribute('href', `${appUrl(4)}/g/${KEYS.fahrmaGroup}/reservation/32?from=home`);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  // Today's reservation in the afternoon of the day; tomorrow's in the pane for tomorrow. machma does
  // not know ?date= and answers for today, so tomorrow leaves it out rather than repeat today's chores
  await expect(theDay.locator('.parts > li', { has: page.getByRole('heading', { name: /^Nachmittag/ }) }).getByText('14:00–18:00')).toBeVisible();
  const tomorrow = page.getByRole('region', { name: TOMORROW });
  await expect(tomorrow.getByRole('link', { name: /07:30–09:00/ })).toHaveAttribute('href', `${appUrl(4)}/g/${KEYS.fahrmaGroup}/reservation/32?from=home`);
  await expect(tomorrow.getByText('Golf · Sam')).toBeVisible();
  await expect(tomorrow.getByText('Bad putzen')).toHaveCount(0);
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
  await expect(samsCar.getByText('Erika, 14:00–18:00')).toBeVisible();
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
  const part = (name: string) => theDay.locator('.parts > li', { has: sam.page.getByRole('heading', { name: new RegExp(`^${name}`) }) });
  await expect(part('Nachmittag').getByText('Zahnarzt')).toBeVisible();
  await expect(part('Nachmittag').getByText('15:00–15:30 · Hauptplatz 1 · Familie')).toBeVisible();
  await expect(part('Ohne Uhrzeit').getByText('Ferien')).toBeVisible();
  await expect(theDay.getByText('Biomüll')).toHaveCount(0);
  await expect(sam.page.getByRole('region', { name: TOMORROW }).getByText('Biomüll')).toBeVisible();
  await sam.context.close();

  // Another address, which leads elsewhere: not followed, and said so
  await page.getByLabel('Neue Adresse für Familie').fill(`${appUrl(5)}/moved.ics`);
  await page.getByLabel('Neue Adresse für Familie').press('Enter');
  await expect(page.getByText(/die Adresse leitet auf eine andere weiter/)).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Termine' }).getByText('Der Kalender „Familie“ ist umgezogen.', { exact: false })).toBeVisible();
});

test('a habit is ticked off with a tap, taken back, and pomale knows', async ({ page, request }) => {
  await addBothApps(request);
  await page.goto('/');
  const theDay = page.getByRole('region', { name: 'Der Tag' });
  const walk = theDay.getByRole('button', { name: /Spazieren gehen/ });
  const count = page.getByRole('region', { name: 'Gewohnheiten' }).locator('.fig');
  await expect(walk).toHaveAttribute('aria-pressed', 'false');
  await walk.click();
  // At once: the row, the tile, the dial
  await expect(walk).toHaveAttribute('aria-pressed', 'true');
  await expect(count).toHaveText('2 von 3');
  await expect(page.locator('.ring p')).toContainText('2 von 3 erledigt');
  await expect(page.getByRole('status').filter({ hasText: 'Spazieren gehen erledigt' })).toBeVisible();
  // It is in pomale, not only on the page
  await page.waitForLoadState('networkidle');
  await page.reload();
  await expect(walk).toHaveAttribute('aria-pressed', 'true');

  await walk.click();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(walk).toHaveAttribute('aria-pressed', 'true');
  await walk.click();
  await expect(count).toHaveText('1 von 3');
  await page.waitForLoadState('networkidle');
  await page.reload();
  await expect(walk).toHaveAttribute('aria-pressed', 'false');
});

test('a task of the household is ticked off for whose turn it is, or for who did it', async ({ page, request }) => {
  const machma = await addApp(request, { kind: 'machma', name: 'machma', public_url: appUrl(3), group_id: KEYS.machmaGroup });
  expect((await request.put(`/api/v1/admin/apps/${machma.id}/key`, { data: { key: KEYS.machmaTick } })).status()).toBe(200);
  await page.goto('/');
  const theDay = page.getByRole('region', { name: 'Der Tag' });
  const count = page.getByRole('region', { name: 'Aufgaben' }).locator('.fig');
  await expect(count).toHaveText('2 offen');
  // The arrow opens the task in machma
  await expect(theDay.getByRole('link', { name: /^Bad putzen/ })).toHaveAttribute('href', `${appUrl(3)}/g/${KEYS.machmaGroup}/tasks/41?from=home`);

  // It is Sam's turn: one tap, and it counts for Sam
  const bath = theDay.getByRole('button', { name: /Bad putzen/ });
  await bath.click();
  await expect(bath).toHaveAttribute('aria-pressed', 'true');
  await expect(count).toHaveText('1 offen');
  await expect(page.getByRole('status').filter({ hasText: 'Bad putzen erledigt, zählt für Sam' })).toBeVisible();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(count).toHaveText('2 offen');

  // Open to anyone: who did it is asked first, oneself at the front
  const refuse = theDay.getByRole('button', { name: /Müll hinaustragen/ });
  await refuse.click();
  await expect(refuse).toHaveAttribute('aria-expanded', 'true');
  const who = theDay.getByRole('group', { name: /Müll hinaustragen/ });
  await expect(who.getByRole('button')).toHaveText(['Erika', 'Emma', 'Sam']);
  await who.getByRole('button', { name: 'Emma' }).click();
  await expect(who).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Müll hinaustragen erledigt, zählt für Emma' })).toBeVisible();
  // It is in machma, not only on the page: the next look leaves it out
  await page.waitForLoadState('networkidle');
  await page.reload();
  await expect(count).toHaveText('1 offen');
  await expect(theDay.getByText('Müll hinaustragen')).toHaveCount(0);
  await expect(theDay.getByText('Bad putzen')).toBeVisible();
});

test('training: the tile, its sheet, and only for the person with the key', async ({ browser, page, request }) => {
  const rennma = await addApp(request, { kind: 'rennma', name: 'rennma', public_url: appUrl(6) });
  await page.goto('/profile#keys');
  await page.getByLabel('Schlüssel aus rennma').fill(KEYS.rennma);
  await page.getByLabel('Schlüssel aus rennma').press('Enter');
  await expect(page.getByText('Schlüssel endet auf …a-01')).toBeVisible();
  await page.goto('/');
  const tile = page.getByRole('region', { name: 'Training' });
  await expect(tile.getByText('Laufen, locker')).toBeVisible();
  await expect(tile.locator('.strokes > i')).toHaveCount(28);
  await expect(page.getByRole('region', { name: 'Der Tag' }).getByRole('link', { name: /Kraft/ })).toHaveAttribute('href', `${appUrl(6)}/activities/512?from=home`);
  await page.getByRole('button', { name: 'Training: Einzelheiten zeigen' }).click();
  const sheet = page.getByRole('dialog', { name: 'Training' });
  await expect(sheet.getByText('2:10 h von 5:30 h diese Woche · Erholung: gut · Noch 62 Tage bis Halbmarathon')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.goto('/week');
  await expect(page.locator('.weekstrip > li[aria-current=date]').getByRole('link', { name: /Laufen, locker/ })).toHaveAttribute('href', `${appUrl(6)}/plan?from=home`);

  const sam = await joinByInvite(browser, request, 'Sam');
  await sam.page.goto('/');
  await expect(sam.page.getByRole('region', { name: 'Training' }).getByText('Schlüssel fehlt')).toBeVisible();
  expect(await (await sam.page.request.get('/api/v1/today')).text()).not.toContain('Halbmarathon');
  expect(rennma.kind).toBe('rennma');
  await sam.context.close();
});

test('an amount: one more with each tap, one less or all of it in the sheet', async ({ page, request }) => {
  await addBothApps(request);
  await page.goto('/');
  const reading = page.getByRole('region', { name: 'Der Tag' }).getByRole('button', { name: /Lesen/ });
  // Quick taps count one by one
  await reading.click();
  await reading.click();
  await reading.click();
  await expect(reading).toContainText('13 von 20 Seiten');
  await page.getByRole('button', { name: 'Gewohnheiten: Einzelheiten zeigen' }).click();
  const sheet = page.getByRole('dialog', { name: 'Gewohnheiten' });
  await sheet.getByRole('button', { name: 'Lesen: eins weniger' }).click();
  await expect(sheet.locator('.row').getByText('12 von 20 Seiten')).toBeVisible();
  // The message stands on the sheet, so its button can be reached
  await sheet.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(sheet.locator('.row').getByText('13 von 20 Seiten')).toBeVisible();
  await sheet.getByRole('button', { name: 'Lesen: ganz erledigt' }).click();
  await expect(sheet.getByText('2 von 3 erledigt')).toBeVisible();
  await sheet.getByRole('button', { name: 'Schließen' }).click();
  await expect(sheet).toHaveCount(0);
  await page.waitForLoadState('networkidle');
  await page.reload();
  await expect(reading).toHaveAttribute('aria-pressed', 'true');
});

test('the shopping list: ticked off in its sheet, added to from every page', async ({ page, request }) => {
  await addBothApps(request);
  await page.goto('/week');
  await page.getByRole('button', { name: 'Auf die Einkaufsliste setzen' }).click();
  const sheet = page.getByRole('dialog', { name: 'Einkaufsliste' });
  const field = sheet.getByRole('textbox', { name: 'Auf die Einkaufsliste setzen' });
  await expect(field).toBeFocused();
  await field.fill('Eier');
  await field.press('Enter');
  await expect(sheet.getByRole('button', { name: 'Eier' })).toBeVisible();
  await expect(field).toHaveValue('');
  await expect(sheet.getByText('6 Dinge')).toBeVisible();
  const milk = sheet.getByRole('button', { name: 'Milch' });
  await milk.click();
  await expect(milk).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet.getByText('5 Dinge')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Einkauf', exact: true }).locator('.names > li')).toHaveText(['Brot', 'Paprika', 'Zwiebeln']);
});

test('a tick that cannot be saved springs back and says why', async ({ page, request }) => {
  const { pomale, kochma } = await addBothApps(request);
  // Keys that may only read, as they were entered before there was anything to tick off
  expect((await request.put(`/api/v1/account/keys/${pomale.id}`, { data: { key: KEYS.pomaleRead } })).status()).toBe(200);
  expect((await request.put(`/api/v1/admin/apps/${kochma.id}/key`, { data: { key: KEYS.kochmaRead } })).status()).toBe(200);
  await page.goto('/');
  const walk = page.getByRole('region', { name: 'Der Tag' }).getByRole('button', { name: /Spazieren gehen/ });
  await walk.click();
  await expect(page.getByText('Der Schlüssel für pomale darf nur lesen. Es braucht einen mit dem Recht „Abhaken“.')).toBeVisible();
  await expect(walk).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('region', { name: 'Gewohnheiten' }).locator('.fig')).toHaveText('1 von 3');

  await page.getByRole('button', { name: 'Einkauf: Einzelheiten zeigen' }).click();
  const sheet = page.getByRole('dialog', { name: 'Einkaufsliste' });
  await sheet.getByRole('button', { name: 'Milch' }).click();
  await expect(sheet.getByText('Es braucht einen mit dem Recht „Einkaufsliste schreiben“.', { exact: false })).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Milch' })).toHaveAttribute('aria-pressed', 'false');
  // The message leads to where the key is entered, and the sheet does not stay in the way
  await sheet.getByRole('button', { name: 'Zum Schlüssel' }).click();
  await expect(page).toHaveURL(/\/admin\?tab=apps/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a sheet is pulled down by its head, a day is changed by a swipe or a tap', async ({ page, request }) => {
  await addBothApps(request);
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Essen: Einzelheiten zeigen' }).click();
  const sheet = page.getByRole('dialog', { name: 'Essen' });
  await expect(sheet.getByRole('link', { name: 'kochma öffnen', exact: true })).toBeVisible();
  // Let it arrive first
  await page.waitForTimeout(600);
  const head = (await sheet.locator('.grab').boundingBox())!;
  await page.mouse.move(head.x + 120, head.y + 30);
  await page.mouse.down();
  await page.mouse.move(head.x + 120, head.y + 60, { steps: 3 });
  await page.mouse.move(head.x + 120, head.y + 260, { steps: 6 });
  await page.mouse.up();
  await expect(sheet).toHaveCount(0);

  // A finger, as the browser reports it; a mouse would select text
  const swipe = (way: number) => page.locator('.board').evaluate((board, dx) => {
    const send = (type: string, x: number) => board.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, isPrimary: true, pointerType: 'touch', clientX: x, clientY: 300 }));
    const page = board.closest('.leaf') as HTMLElement;
    // Only a real pointer can be captured
    page.setPointerCapture = () => undefined;
    send('pointerdown', 200);
    for (let step = 1; step <= 5; step += 1) send('pointermove', 200 + (dx * step) / 5);
    send('pointerup', 200 + dx);
  }, way);
  const days = page.getByRole('group', { name: 'Tag wählen' }).getByRole('button');
  await swipe(-150);
  await expect(page).toHaveURL(/\?day=/);
  await expect(days.nth(3)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Bisher ist nichts fällig.')).toBeVisible();
  await swipe(150);
  await expect(page).toHaveURL(/\/$/);
  await days.nth(1).click();
  await expect(days.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.board .sum')).toContainText(/\d von 3 Gewohnheiten/);
});
