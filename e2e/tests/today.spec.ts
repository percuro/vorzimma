import { expect, test, type Page } from '@playwright/test';
import { addApp, addBothApps, appUrl, APPS, calendarUrl, closeSheet, connect, joinByInvite, KEYS, openSetting, removeApps, sheet, switchApp } from './helpers';

// The overview reads pomale, kochma, machma and fahrma; e2e/local.sh starts stand-ins (e2e/stubs/apps.py)
test.skip(!APPS, 'E2E_APPS is not set: no stand-ins for the apps');

// e2e/local.sh starts the instance with TOMORROW_FROM_HOUR=0, so the pane for tomorrow is there at any hour
const TOMORROW = /^Morgen: /;

test.beforeEach(async ({ request }) => {
  await removeApps(request);
});

/** The row of an app that said nothing today, in "something is missing here". */
const silent = (page: Page, title: string) =>
  page.getByRole('region', { name: 'Hier fehlt etwas' }).getByRole('listitem').filter({ has: page.getByRole('heading', { name: new RegExp(`^${title}`) }) });

/** A part of the day in "Der Tag", of what was still ahead when the page opened. */
const part = (page: Page, name: string) =>
  page.getByRole('region', { name: 'Der Tag' }).locator('> .parts > li', { has: page.getByRole('heading', { name: new RegExp(`^${name}`) }) });

/** What was over or done when the page opened waits folded at the end of the day. */
const openBehind = (page: Page) => page.getByRole('region', { name: 'Der Tag' }).locator('details.behind > summary').click();

/** Today's button in the row of days; it says for screen readers how much of the day is done. */
const todayButton = (page: Page) => page.getByRole('group', { name: 'Tag wählen' }).locator('button[aria-current=date]');

/** The whole list in a sheet, over the search: its page has the same. */
async function shoppingSheet(page: Page) {
  await page.getByRole('button', { name: 'Suchen', exact: true }).click();
  await page.getByRole('dialog', { name: 'Suchen' }).getByRole('searchbox').fill('einkaufsliste');
  await page.getByRole('dialog', { name: 'Suchen' }).getByRole('button', { name: /hier eintragen/ }).click();
  return page.getByRole('dialog', { name: 'Einkaufsliste' });
}

/** From the administration's list to the form for a new app of this kind. */
async function chooseKind(page: Page, kind: RegExp) {
  await page.getByRole('button', { name: 'App hinzufügen' }).click();
  await sheet(page).getByRole('button', { name: kind }).click();
}

/** The person's own key, in the sheet of the app in the profile: where connecting is not possible, one types it in. */
async function enterOwnKey(page: Page, app: string, key: string) {
  await page.goto('/profile');
  await openSetting(page, new RegExp(`^${app} `));
  await typeKey(page, app, key);
}

async function typeKey(page: Page, app: string, key: string) {
  await page.getByRole('button', { name: 'Schlüssel von Hand eintragen' }).click();
  await page.getByLabel(`Schlüssel aus ${app}`).fill(key);
  await page.getByLabel(`Schlüssel aus ${app}`).press('Enter');
}

test('an admin adds the apps, enters the keys, and the day shows', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Noch sind keine Apps eingetragen.')).toBeVisible();
  await page.getByRole('link', { name: 'Apps eintragen' }).click();
  await expect(page).toHaveURL(/\/admin\?open=add$/);
  await expect(page.getByRole('dialog', { name: 'App hinzufügen' })).toBeVisible();

  // kochma: address, household number, then the household's key
  await sheet(page).getByRole('button', { name: /^kochma/ }).click();
  await sheet(page).getByLabel('Adresse', { exact: true }).fill(appUrl(1));
  await sheet(page).locator('.more-fields > summary').click();
  await sheet(page).getByLabel('Nummer des Haushalts in kochma').fill(String(KEYS.kochmaGroup));
  await sheet(page).getByRole('button', { name: 'Hinzufügen', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'kochma hinzugefügt' })).toBeVisible();
  await sheet(page).getByRole('button', { name: /^Schlüssel des Haushalts/ }).click();
  await page.getByLabel('Haushalts-Schlüssel aus kochma').fill(KEYS.kochma);
  await page.getByLabel('Haushalts-Schlüssel aus kochma').press('Enter');
  await expect(sheet(page)).toContainText('endet auf …d-01');
  await closeSheet(page);

  // pomale: each person enters their own key in the profile
  await chooseKind(page, /^pomale/);
  await sheet(page).getByLabel('Adresse', { exact: true }).fill(appUrl(0));
  await sheet(page).getByRole('button', { name: 'Hinzufügen', exact: true }).click();
  await expect(sheet(page).getByText('noch niemand')).toBeVisible();

  await page.goto('/');
  const pomale = silent(page, 'Gewohnheiten');
  await expect(pomale.getByText('nicht verbunden')).toBeVisible();
  await pomale.getByRole('link', { name: 'Im Profil verbinden' }).click();
  await typeKey(page, 'pomale', KEYS.pomaleErika);
  await expect(page.getByText('Schlüssel endet auf …0001')).toBeVisible();
  // The key itself never comes back
  await expect(page.locator(`input[value="${KEYS.pomaleErika}"]`)).toHaveCount(0);

  await page.goto('/');
  // What there is to eat stands in the day; the tile has what does not, the list and what goes off
  const shopping = page.getByRole('region', { name: 'Einkauf', exact: true });
  await expect(shopping.locator('.fig')).toHaveText('5 Dinge');
  await expect(shopping.getByText('Läuft ab: Joghurt morgen')).toBeVisible();
  await expect(shopping.locator('.names > li')).toHaveText(['Milch', 'Brot', 'Paprika']);

  // The day in its parts: dinner in the evening, the habits without a time; what is eaten or done already
  // waits folded at the end, lunch in the afternoon among it
  const theDay = page.getByRole('region', { name: 'Der Tag' });
  // What can be done at any hour stands before what only comes in the evening, and after it once it is here
  await expect(theDay.locator('> .parts h3')).toHaveText(new Date().getUTCHours() < 17 ? [/^Im Lauf des Tages/, /^Abend/] : [/^Abend/, /^Im Lauf des Tages/]);
  await expect(part(page, 'Abend').getByRole('link', { name: /Gulasch/ })).toHaveAttribute('href', `${appUrl(1)}/g/${KEYS.kochmaGroup}/recipes/12?from=home`);
  await expect(part(page, 'Im Lauf des Tages').getByText('Lesen')).toBeVisible();
  await expect(part(page, 'Im Lauf des Tages').getByText('10 von 20 Seiten')).toBeVisible();
  // A weekly goal in the words of this page, not in the language of the account over there
  await expect(part(page, 'Im Lauf des Tages').getByText('1 von 3 diese Woche')).toBeVisible();
  const behind = theDay.locator('details.behind');
  await expect(behind.locator('summary')).toHaveText('Vorbei oder erledigt (2)');
  await openBehind(page);
  await expect(behind.locator('h3')).toHaveText([/^Nachmittag/, /^Im Lauf des Tages/]);
  await expect(behind.locator('.parts > li').first().getByText('Linsensuppe')).toBeVisible();

  // Tomorrow: what kochma plans for the day after, each meal opening its recipe
  const tomorrow = page.getByRole('region', { name: TOMORROW });
  await expect(tomorrow.getByRole('link', { name: /Porridge/ })).toHaveAttribute('href', `${appUrl(1)}/g/${KEYS.kochmaGroup}/recipes/4?from=home`);
  await expect(tomorrow.getByRole('link', { name: /Reste/ })).toHaveAttribute('href', `${appUrl(1)}/g/${KEYS.kochmaGroup}/recipes/12?from=home`);
  await expect(tomorrow.getByText('Gulasch')).toHaveCount(0);
  // The board says how much is open: the two habits that are left of three
  await expect(page.locator('.board .say')).toContainText('Noch 2 Dinge offen');
  await expect(todayButton(page)).toContainText('1 von 3 erledigt');

  // The tasks and habits have a page of their own; without machma only the habits
  await page.getByRole('navigation', { name: 'Seiten' }).getByRole('link', { name: 'Aufgaben' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Aufgaben' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Gewohnheiten' }).getByText('Lesen')).toBeVisible();

  // Below the areas stand the apps themselves, each on the page that goes with today; in a browser tab
  // with the mark for the way back
  await page.getByRole('navigation', { name: 'Seiten' }).getByRole('link', { name: 'Bereiche' }).click();
  await expect(page.getByRole('navigation', { name: 'Bereiche' }).getByRole('link')).toHaveText([/^Essen.*Gulasch.*5 Dinge/]);
  const dock = page.getByRole('navigation', { name: 'Die Apps' });
  await expect(dock.locator('a .title')).toHaveText(['kochma', 'pomale']);
  await expect(dock.getByRole('link', { name: 'kochma' })).toHaveAttribute('href', `${appUrl(1)}/g/${KEYS.kochmaGroup}/plan?from=home`);
  await expect(dock.getByRole('link', { name: 'pomale' })).toHaveAttribute('href', `${appUrl(0)}/today?from=home`);
});

test('one app down: the others stay, trying again brings it back', async ({ page, request }) => {
  await addBothApps(request);
  await switchApp(request, 1, true);
  try {
    await page.goto('/');
    const kitchen = silent(page, 'Essen und Einkauf');
    await expect(kitchen.getByText('kochma antwortet gerade nicht.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Der Tag' }).getByText('Lesen')).toBeVisible();
    await expect(page.getByText('Eine App konnte gerade nichts sagen.')).toBeVisible();
    // Why kochma is silent stands on the page once; tomorrow, with nothing else to say, is left out
    await expect(page.getByText('kochma antwortet gerade nicht.')).toHaveCount(1);
    await expect(page.getByRole('region', { name: TOMORROW })).toHaveCount(0);

    await switchApp(request, 1, false);
    await kitchen.getByRole('button', { name: 'Erneut versuchen' }).click();
    await expect(page.getByRole('region', { name: 'Der Tag' }).getByText('Gulasch')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Hier fehlt etwas' })).toHaveCount(0);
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
  const missing = silent(sam.page, 'Gewohnheiten');
  await expect(missing.getByText('nicht verbunden')).toBeVisible();
  // The household's kochma needs nothing from Sam
  await expect(sam.page.getByRole('region', { name: 'Der Tag' }).getByText('Gulasch')).toBeVisible();

  // A wrong key: pomale refuses it, and the row says so
  await missing.getByRole('link', { name: 'Im Profil verbinden' }).click();
  await typeKey(sam.page, 'pomale', 'pm_not-a-key-of-sam');
  await expect(sam.page.getByText('Schlüssel endet auf …-sam')).toBeVisible();
  await sam.page.goto('/');
  await expect(missing.getByText('pomale hat deinen Schlüssel abgelehnt.', { exact: false })).toBeVisible();

  await missing.getByRole('link', { name: 'Im Profil verbinden' }).click();
  await sam.page.getByRole('button', { name: 'Ersetzen' }).click();
  await sam.page.getByLabel('Schlüssel aus pomale').fill(KEYS.pomaleSam);
  await sam.page.getByLabel('Schlüssel aus pomale').press('Enter');
  await expect(sam.page.getByText('Schlüssel endet auf …0002')).toBeVisible();
  await sam.page.goto('/');
  await expect(todayButton(sam.page)).toContainText('1 von 3 erledigt');
  await expect(sam.page.getByRole('region', { name: 'Der Tag' }).getByText('Lesen')).toBeVisible();
  await sam.context.close();
});

test('machma with the household key, fahrma with each person’s own key', async ({ browser, page, request }) => {
  // Before the reservation at 14:00: the sentence about the car depends on the hour
  await page.clock.setSystemTime(new Date(new Date().setUTCHours(10, 0, 0, 0)));
  // machma through the form: address, household number, the household's key
  await page.goto('/admin');
  await chooseKind(page, /^machma/);
  await sheet(page).getByLabel('Adresse', { exact: true }).fill(appUrl(3));
  await sheet(page).locator('.more-fields > summary').click();
  await sheet(page).getByLabel('Nummer des Haushalts in machma').fill(String(KEYS.machmaGroup));
  await sheet(page).getByRole('button', { name: 'Hinzufügen', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'machma hinzugefügt' })).toBeVisible();
  await sheet(page).getByRole('button', { name: /^Schlüssel des Haushalts/ }).click();
  await page.getByLabel('Haushalts-Schlüssel aus machma').fill(KEYS.machma);
  await page.getByLabel('Haushalts-Schlüssel aus machma').press('Enter');
  await expect(sheet(page)).toContainText('endet auf …s-01');
  await closeSheet(page);

  // fahrma: the group's number here, the key in each person's profile
  await chooseKind(page, /^fahrma/);
  await sheet(page).getByLabel('Adresse', { exact: true }).fill(appUrl(4));
  await sheet(page).locator('.more-fields > summary').click();
  await sheet(page).getByLabel('Nummer der Gruppe in fahrma').fill(String(KEYS.fahrmaGroup));
  await sheet(page).getByRole('button', { name: 'Hinzufügen', exact: true }).click();
  await expect(sheet(page).getByText('noch niemand')).toBeVisible();

  await page.goto('/');
  // The chores stand in the day, without a time; the board has the number
  const theDay = page.getByRole('region', { name: 'Der Tag' });
  await expect(theDay.getByText('Bad putzen')).toBeVisible();
  await expect(theDay.getByText('Wohnung · dran: Sam')).toBeVisible();
  await expect(theDay.getByText('seit 2 Tagen')).toBeVisible();
  // The stand-in answers like a machma from before it named its tasks: the row is read, not opened
  await expect(theDay.getByRole('link', { name: /Bad putzen/ })).toHaveCount(0);
  await expect(page.locator('.board .next')).toHaveText('Noch 2 Dinge offen');
  await expect(page.locator('.board .when')).toHaveText('eines davon überfällig');
  const missing = silent(page, 'Auto');
  await expect(missing.getByText('nicht verbunden')).toBeVisible();
  await missing.getByRole('link', { name: 'Im Profil verbinden' }).click();
  await typeKey(page, 'fahrma', KEYS.fahrmaErika);
  await expect(page.getByText('Schlüssel endet auf …a-01')).toBeVisible();
  const car = page.getByRole('region', { name: 'Auto' });

  await page.goto('/');
  await expect(car.getByText('du, 14:00–18:00')).toBeVisible();
  await expect(car.getByText(/−(€\s?)?12,40/)).toBeVisible();
  await expect(car.getByText('zahlst du noch')).toBeVisible();
  // The tile leads to the area; fahrma names its reservations: a row opens the reservation itself, not the group's start
  await car.getByRole('link', { name: 'Auto: Einzelheiten zeigen' }).click();
  await expect(page).toHaveURL(/\/areas\/car$/);
  const details = page.getByRole('main');
  await expect(details.getByRole('link', { name: /14:00–18:00/ })).toHaveAttribute('href', `${appUrl(4)}/g/${KEYS.fahrmaGroup}/reservation/31?from=home`);
  await expect(details.getByRole('link', { name: /07:30/ })).toHaveAttribute('href', `${appUrl(4)}/g/${KEYS.fahrmaGroup}/reservation/32?from=home`);
  await page.goto('/');
  // Today's reservation in the afternoon of the day; tomorrow's in the pane for tomorrow. machma does
  // not know ?date= and answers for today, so tomorrow leaves it out rather than repeat today's chores
  await expect(part(page, 'Nachmittag').getByText('14:00–18:00')).toBeVisible();
  const tomorrow = page.getByRole('region', { name: TOMORROW });
  await expect(tomorrow.getByRole('link', { name: /07:30–09:00/ })).toHaveAttribute('href', `${appUrl(4)}/g/${KEYS.fahrmaGroup}/reservation/32?from=home`);
  await expect(tomorrow.getByText('Golf · Sam')).toBeVisible();
  await expect(tomorrow.getByText('Bad putzen')).toHaveCount(0);
  // The board: the reservation is what comes next, the two chores are what is open
  await expect(page.locator('.board p.next')).toHaveText(/^14:00\s*Golf$/);
  await expect(page.locator('.board .when')).toHaveText(/^in (4 h|3 h \d+ min)$/);
  await expect(page.locator('.board .sum')).toHaveText('Noch 2 Dinge offen, eines davon überfällig.');

  // Sam: the household's chores without a key of their own, the car with their own key and balance
  const sam = await joinByInvite(browser, request, 'Sam');
  // The same hour as above: once the reservation is over, the free car is one line without the balance
  await sam.page.clock.setSystemTime(new Date(new Date().setUTCHours(10, 0, 0, 0)));
  await enterOwnKey(sam.page, 'fahrma', KEYS.fahrmaSam);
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
  await page.goto('/admin');
  await chooseKind(page, /^Kalender/);
  // Nothing of what an app needs
  await expect(sheet(page).getByLabel('Adresse des Kalenders')).toBeVisible();
  await expect(sheet(page).getByLabel('Adresse', { exact: true })).toHaveCount(0);
  await sheet(page).getByLabel('Name', { exact: true }).fill('Familie');
  await sheet(page).getByLabel('Adresse des Kalenders').fill(calendarUrl());
  await sheet(page).getByRole('button', { name: 'Hinzufügen', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Familie hinzugefügt' })).toBeVisible();
  // Only the server it comes from
  await expect(sheet(page).locator('dt:text-is("Kommt von") + dd')).toHaveText('localhost');
  await expect(sheet(page).getByText('Erreichbar', { exact: true })).toBeVisible();
  expect(await page.content()).not.toContain(KEYS.calendar);

  const sam = await joinByInvite(browser, request, 'Sam');
  // In the morning: the appointment of the afternoon is still ahead
  await sam.page.clock.setSystemTime(new Date(new Date().setUTCHours(10, 0, 0, 0)));
  await sam.page.goto('/');
  expect(await (await sam.page.request.get('/api/v1/today')).text()).not.toContain(KEYS.calendar);
  const theDay = sam.page.getByRole('region', { name: 'Der Tag' });
  await expect(part(sam.page, 'Nachmittag').getByText('Zahnarzt')).toBeVisible();
  await expect(part(sam.page, 'Nachmittag').getByText('15:00–15:30 · Hauptplatz 1 · Familie')).toBeVisible();
  await expect(part(sam.page, 'Im Lauf des Tages').getByText('Ferien')).toBeVisible();
  await expect(theDay.getByText('Biomüll')).toHaveCount(0);
  await expect(sam.page.getByRole('region', { name: TOMORROW }).getByText('Biomüll')).toBeVisible();
  await sam.context.close();

  // Another address, which leads elsewhere: not followed, and said so
  await sheet(page).getByRole('button', { name: /^Neue Adresse eintragen/ }).click();
  await page.getByLabel('Neue Adresse für Familie').fill(`${appUrl(5)}/moved.ics`);
  await page.getByLabel('Neue Adresse für Familie').press('Enter');
  await expect(sheet(page).getByText(/die Adresse leitet auf eine andere weiter/)).toBeVisible();
  await page.goto('/');
  await expect(silent(page, 'Termine').getByText('Der Kalender „Familie“ ist umgezogen.', { exact: false })).toBeVisible();
});

test('a habit is ticked off with a tap, taken back, and pomale knows', async ({ page, request }) => {
  await addBothApps(request);
  await page.goto('/');
  const theDay = page.getByRole('region', { name: 'Der Tag' });
  const walk = theDay.getByRole('button', { name: /Spazieren gehen/ });
  await expect(walk).toHaveAttribute('aria-pressed', 'false');
  await walk.click();
  // At once: the row, the board and the day's button
  await expect(walk).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.board .say')).toContainText('Noch eine Sache offen');
  await expect(todayButton(page)).toContainText('2 von 3 erledigt');
  await expect(page.getByRole('status').filter({ hasText: 'Spazieren gehen erledigt' })).toBeVisible();
  // It is in pomale, not only on the page
  await page.waitForLoadState('networkidle');
  await page.reload();
  await openBehind(page);
  await expect(walk).toHaveAttribute('aria-pressed', 'true');

  await walk.click();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(walk).toHaveAttribute('aria-pressed', 'true');
  await walk.click();
  await expect(todayButton(page)).toContainText('1 von 3 erledigt');
  await page.waitForLoadState('networkidle');
  await page.reload();
  await expect(walk).toHaveAttribute('aria-pressed', 'false');
});

test('a task of the household is ticked off for whose turn it is, or for who did it', async ({ page, request }) => {
  const machma = await addApp(request, { kind: 'machma', name: 'machma', public_url: appUrl(3), group_id: KEYS.machmaGroup });
  expect((await request.put(`/api/v1/admin/apps/${machma.id}/key`, { data: { key: KEYS.machmaTick } })).status()).toBe(200);
  await page.goto('/');
  const theDay = page.getByRole('region', { name: 'Der Tag' });
  const count = page.locator('.board .say');
  await expect(count).toContainText('Noch 2 Dinge offen');
  // The arrow opens the task in machma
  await expect(theDay.getByRole('link', { name: /^Bad putzen/ })).toHaveAttribute('href', `${appUrl(3)}/g/${KEYS.machmaGroup}/tasks/41?from=home`);

  // It is Sam's turn: one tap, and it counts for Sam
  const bath = theDay.getByRole('button', { name: /Bad putzen/ });
  await bath.click();
  await expect(bath).toHaveAttribute('aria-pressed', 'true');
  await expect(count).toContainText('Noch eine Sache offen');
  await expect(page.getByRole('status').filter({ hasText: 'Bad putzen erledigt, zählt für Sam' })).toBeVisible();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(count).toContainText('Noch 2 Dinge offen');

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
  await expect(count).toContainText('Noch eine Sache offen');
  await expect(theDay.getByText('Müll hinaustragen')).toHaveCount(0);
  await expect(theDay.getByText('Bad putzen')).toBeVisible();
});

test('with the own connection to machma, what is somebody else’s turn waits folded', async ({ page, request }) => {
  const machma = await addApp(request, { kind: 'machma', name: 'machma', public_url: appUrl(3), group_id: KEYS.machmaGroup });
  await connect(request, 3, machma.id);
  await page.goto('/');
  const theDay = page.getByRole('region', { name: 'Der Tag' });
  await expect(part(page, 'Im Lauf des Tages').getByText('Müll hinaustragen')).toBeVisible();
  await expect(page.locator('.board .say')).toContainText('Noch eine Sache offen');
  await expect(page.locator('.board .say')).not.toContainText('überfällig');
  const others = theDay.locator('details', { hasText: 'Bei den anderen (1)' });
  await expect(others.getByText('Bad putzen')).toBeHidden();
  await others.locator('summary').click();
  // Who did it can be said here all the same
  await others.getByRole('button', { name: /Bad putzen/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Bad putzen erledigt, zählt für Sam' })).toBeVisible();
});

test.describe('with an answer made up here', () => {
  // WebKit would let the service worker fetch it, past the test
  test.use({ serviceWorkers: 'block' });

  test('training: a day without a plan, before and after the balance', async ({ page, request }) => {
    await addApp(request, { kind: 'rennma', name: 'rennma', public_url: appUrl(6) });
    await enterOwnKey(page, 'rennma', KEYS.rennma);
    await expect(page.getByText('Schlüssel endet auf …a-01')).toBeVisible();
    const without = { asks_feeling: false, advice: null, session: null, challenge: null };
    let balance: object = { ...without, asks_feeling: true };
    await page.route('**/api/v1/today', async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      const source = body.sources.find((entry: { kind: string }) => entry.kind === 'rennma');
      Object.assign(source.training, { sessions: [], minutes_planned: null, readiness: null, balance });
      await route.fulfill({ response, json: body });
    });
    const tile = page.getByRole('region', { name: 'Training' });
    await page.goto('/');
    await expect(tile.getByText('Morgenbilanz offen')).toBeVisible();
    await expect(tile.getByText('2:10 h diese Woche')).toBeVisible();
    await tile.getByRole('link', { name: 'Training: Einzelheiten zeigen' }).click();
    await expect(page).toHaveURL(/\/areas\/training$/);
    await expect(page.getByRole('main').getByRole('link', { name: /Wie fühlst du dich heute/ })).toHaveAttribute('href', `${appUrl(6)}/today?from=home`);

    balance = { ...without, advice: { level: 'steady', sport: 'run', minutes_from: 40, minutes_to: 60 }, challenge: { text: '2 Liter trinken', done: true } };
    await page.goto('/');
    await expect(tile.getByText('Heute zügig möglich')).toBeVisible();
    await expect(tile.getByText('Laufen · 40 bis 60 min')).toBeVisible();
    await expect(tile.getByText('2 Liter trinken · Geschafft')).toBeVisible();
  });
});

test('training: the tile, its area, and only for the person with the key', async ({ browser, page, request }) => {
  const rennma = await addApp(request, { kind: 'rennma', name: 'rennma', public_url: appUrl(6) });
  await enterOwnKey(page, 'rennma', KEYS.rennma);
  await expect(page.getByText('Schlüssel endet auf …a-01')).toBeVisible();
  await page.goto('/');
  const tile = page.getByRole('region', { name: 'Training' });
  await expect(tile.getByText('Laufen, locker')).toBeVisible();
  await expect(tile.getByText('45 min · heute besser leichter')).toBeVisible();
  await expect(tile.getByText('2 Liter trinken')).toBeVisible();
  await expect(tile.locator('.strokes > i')).toHaveCount(28);
  // Done already, so folded at the end of the day
  await openBehind(page);
  await expect(page.getByRole('region', { name: 'Der Tag' }).getByRole('link', { name: /Kraft/ })).toHaveAttribute('href', `${appUrl(6)}/activities/512?from=home`);
  await tile.getByRole('link', { name: 'Training: Einzelheiten zeigen' }).click();
  await expect(page).toHaveURL(/\/areas\/training$/);
  const details = page.getByRole('main');
  await expect(details.getByText('2:10 h von 5:30 h diese Woche · heute besser leichter · Noch 62 Tage bis Halbmarathon')).toBeVisible();
  await expect(details.getByRole('link', { name: /2 Liter trinken/ })).toHaveAttribute('href', `${appUrl(6)}/today?from=home`);

  await page.goto('/calendar');
  // The table on a wide window, the list of days on a phone
  await expect(page.locator('td.now, .agenda > li[aria-current=date]').getByRole('link', { name: /Laufen, locker/ })).toHaveAttribute('href', `${appUrl(6)}/plan?from=home`);

  const sam = await joinByInvite(browser, request, 'Sam');
  await sam.page.goto('/');
  await expect(silent(sam.page, 'Training').getByText('nicht verbunden')).toBeVisible();
  await expect(sam.page.getByRole('region', { name: 'Training' })).toHaveCount(0);
  expect(await (await sam.page.request.get('/api/v1/today')).text()).not.toContain('Halbmarathon');
  expect(rennma.kind).toBe('rennma');
  await sam.context.close();
});

test('money: the tile, its area, the amounts hidden, and only for the person with the key', async ({ browser, page, request }) => {
  await addApp(request, { kind: 'leistma', name: 'leistma', public_url: appUrl(7) });
  await enterOwnKey(page, 'leistma', KEYS.leistma);
  await page.goto('/');
  const tile = page.getByRole('region', { name: 'Finanzen' });
  // Where the sign stands is up to the browser's region
  await expect(tile).toContainText(/(€\s1\.240|1\.240\s€) frei bis zum Gehalt/);
  await expect(tile).toContainText('Als Nächstes: Strom morgen');
  await expect(tile.locator('.until i')).toHaveCount(13);
  await expect(tile.locator('.until .due')).toHaveCount(3);

  await tile.getByRole('link', { name: 'Finanzen: Einzelheiten zeigen' }).click();
  await expect(page).toHaveURL(/\/areas\/money$/);
  const details = page.getByRole('region', { name: 'Finanzen' });
  await expect(details.getByRole('link', { name: /Musikschule/ })).toHaveAttribute('href', `${appUrl(7)}/fixed?open=contract-8&from=home`);
  await page.getByLabel('Beträge auf „Heute“ verbergen').check();
  // Opened on purpose, the area keeps its amounts
  await expect(details.getByText('72,00')).toBeVisible();
  await page.goto('/');
  await expect(tile).toContainText('Betrag verborgen');
  await expect(tile).toContainText('Als Nächstes: Strom morgen');
  await expect(tile).not.toContainText('€');
  await page.goto('/areas');
  const row = page.getByRole('navigation', { name: 'Bereiche' }).getByRole('link', { name: /^Geld/ });
  await expect(row).toContainText('Strom morgen');
  await expect(row).not.toContainText('€');
  // Kept with the account; the profile has the same switch
  await page.goto('/profile');
  await openSetting(page, 'Beträge');
  await page.getByLabel('Beträge auf „Heute“ verbergen').uncheck();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /Beträge/ })).toContainText('Auf „Heute“ sichtbar');

  // The week has no money in it, and nobody else sees it
  const { date } = (await (await request.get('/api/v1/today')).json()) as { date: string };
  expect(await (await request.get(`/api/v1/days?from=${date}&to=${date}`)).text()).not.toContain('Strom');
  const sam = await joinByInvite(browser, request, 'Sam');
  await sam.page.goto('/');
  await expect(silent(sam.page, 'Finanzen').getByText('nicht verbunden')).toBeVisible();
  await expect(sam.page.getByRole('region', { name: 'Finanzen' })).toHaveCount(0);
  expect(await (await sam.page.request.get('/api/v1/today')).text()).not.toContain('Strom');
  await sam.context.close();
});

test('an amount: one more with each tap, one less or all of it with the habits', async ({ page, request }) => {
  await addBothApps(request);
  await page.goto('/');
  const reading = page.getByRole('region', { name: 'Der Tag' }).getByRole('button', { name: /Lesen/ });
  // Quick taps count one by one
  await reading.click();
  await reading.click();
  await reading.click();
  await expect(reading).toContainText('13 von 20 Seiten');
  await page.waitForLoadState('networkidle');
  await page.getByRole('navigation', { name: 'Seiten' }).getByRole('link', { name: 'Aufgaben' }).click();
  const details = page.getByRole('region', { name: 'Gewohnheiten' });
  await details.getByRole('button', { name: 'Lesen: eins weniger' }).click();
  await expect(details.locator('.row').getByText('12 von 20 Seiten')).toBeVisible();
  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(details.locator('.row').getByText('13 von 20 Seiten')).toBeVisible();
  await details.getByRole('button', { name: 'Lesen: ganz erledigt' }).click();
  await expect(details.locator('.day-strip button[aria-current=date]')).toHaveAccessibleName(/, 2 von 3 erledigt$/);
  await page.waitForLoadState('networkidle');
  await page.goto('/');
  await openBehind(page);
  await expect(reading).toHaveAttribute('aria-pressed', 'true');
});

test('the shopping list: ticked off in its sheet, added to from every page', async ({ page, request }) => {
  await addBothApps(request);
  await page.goto('/calendar');
  // Behind the "+" the list has its line right there, without taking the focus from the rest
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  const line = page.getByRole('dialog', { name: 'Eintragen' }).getByRole('textbox', { name: 'Auf die Einkaufsliste setzen' });
  await expect(line).not.toBeFocused();
  await line.fill('Eier');
  await line.press('Enter');
  await expect(line).toHaveValue('');
  await closeSheet(page);
  const details = await shoppingSheet(page);
  await expect(details.getByRole('textbox', { name: 'Auf die Einkaufsliste setzen' })).toBeFocused();
  await expect(details.getByRole('button', { name: 'Eier' })).toBeVisible();
  await expect(details.getByText('6 Dinge')).toBeVisible();
  const milk = details.getByRole('button', { name: 'Milch' });
  await milk.click();
  await expect(milk).toHaveAttribute('aria-pressed', 'true');
  await expect(details.getByText('5 Dinge')).toBeVisible();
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
  await expect(todayButton(page)).toContainText('1 von 3 erledigt');

  const details = await shoppingSheet(page);
  await details.getByRole('button', { name: 'Milch' }).click();
  await expect(details.getByText('Es braucht einen mit dem Recht „Einkaufsliste schreiben“.', { exact: false })).toBeVisible();
  await expect(details.getByRole('button', { name: 'Milch' })).toHaveAttribute('aria-pressed', 'false');
  // The message leads to where the key is entered, and the sheet does not stay in the way
  await details.getByRole('button', { name: 'Zum Schlüssel' }).click();
  await expect(page).toHaveURL(new RegExp(`/admin\\?open=app-${kochma.id}-key$`));
  await expect(page.getByRole('dialog', { name: 'Einkaufsliste' })).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(sheet(page).getByLabel('Haushalts-Schlüssel aus kochma')).toBeVisible();
});

test('a sheet is pulled down by its head, a day is changed by a swipe or a tap', async ({ page, request }) => {
  await addBothApps(request);
  await page.setViewportSize({ width: 390, height: 780 });
  // Around noon the sun stands right below the days: its light must not take their taps
  const noon = new Date();
  noon.setUTCHours(11, 45, 0, 0);
  await page.clock.setFixedTime(noon);
  await page.goto('/');
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  const details = page.getByRole('dialog', { name: 'Eintragen' });
  await expect(details.getByRole('link', { name: 'Mehr Apps verbinden' })).toBeVisible();
  // Let it arrive first
  await page.waitForTimeout(600);
  const head = (await details.locator('.grab').boundingBox())!;
  await page.mouse.move(head.x + 120, head.y + 30);
  await page.mouse.down();
  await page.mouse.move(head.x + 120, head.y + 60, { steps: 3 });
  await page.mouse.move(head.x + 120, head.y + 260, { steps: 6 });
  await page.mouse.up();
  await expect(details).toHaveCount(0);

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

test('shared costs: the tile, its area, the amounts hidden, and only for the person with the key', async ({ browser, page, request }) => {
  await addApp(request, { kind: 'teilma', name: 'teilma', public_url: appUrl(8) });
  await enterOwnKey(page, 'teilma', KEYS.teilma);
  await page.goto('/');
  const tile = page.getByRole('region', { name: 'Geteilte Kosten' });
  await expect(tile).toContainText(/125,50.* bekommst du/);
  await expect(tile).toContainText(/Du schuldest .*4,00.* und ein weiterer Betrag/);

  await tile.getByRole('link', { name: 'Geteilte Kosten: Einzelheiten zeigen' }).click();
  await expect(page).toHaveURL(/\/areas\/money$/);
  const details = page.getByRole('region', { name: 'Geteilte Kosten' });
  await expect(details.getByRole('listitem')).toHaveText([/Du bekommst.*125,50/, /Du schuldest.*4,00/, /Du schuldest.*30,00/]);
  await expect(details.getByRole('link', { name: 'teilma öffnen' })).toHaveAttribute('href', `${appUrl(8)}/?from=home`);
  await page.getByLabel('Beträge auf „Heute“ verbergen').check();
  // Opened on purpose, the area keeps its amounts
  await expect(details.getByText('30,00')).toBeVisible();
  await page.goto('/');
  // Neither how much nor which way
  await expect(tile).toContainText('Betrag verborgen, offen');
  await expect(tile).not.toContainText(/€|bekommst|schuldest/);
  await page.goto('/areas');
  const row = page.getByRole('navigation', { name: 'Bereiche' }).getByRole('link', { name: /^Geld/ });
  await expect(row).toContainText('Etwas ist offen');
  await page.goto('/profile');
  await openSetting(page, 'Beträge');
  await page.getByLabel('Beträge auf „Heute“ verbergen').uncheck();
  await expect(page.getByRole('button', { name: /Beträge/ })).toContainText('Auf „Heute“ sichtbar');

  // Nobody else sees it
  const sam = await joinByInvite(browser, request, 'Sam');
  await sam.page.goto('/');
  await expect(silent(sam.page, 'Geteilte Kosten').getByText('nicht verbunden')).toBeVisible();
  await expect(sam.page.getByRole('region', { name: 'Geteilte Kosten' })).toHaveCount(0);
  expect(await (await sam.page.request.get('/api/v1/today')).text()).not.toContain('12550');
  await sam.context.close();
});
