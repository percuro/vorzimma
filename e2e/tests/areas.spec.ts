import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { addApp, appUrl, APPS, confirmDialog, connect, KEYS, removeApps } from './helpers';

// What is done here and arrives in the apps: food, the car, tasks, habits, shared costs, and "+"
test.skip(!APPS, 'E2E_APPS is not set: no stand-ins for the apps');

test.beforeEach(async ({ request }) => {
  await removeApps(request);
});

const PLACES = {
  pomale: { offset: 0, group: null }, kochma: { offset: 1, group: KEYS.kochmaGroup }, machma: { offset: 3, group: KEYS.machmaGroup },
  fahrma: { offset: 4, group: KEYS.fahrmaGroup }, teilma: { offset: 8, group: null },
} as const;

async function connected(request: APIRequestContext, ...kinds: (keyof typeof PLACES)[]) {
  for (const kind of kinds) {
    const { offset, group } = PLACES[kind];
    const app = await addApp(request, { kind, name: kind, public_url: appUrl(offset), ...(group && { group_id: group }) });
    await connect(request, offset, app.id);
  }
}

const said = (page: Page, text: string | RegExp) => page.getByRole('status').filter({ hasText: text });
const dialog = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });

/** "+" and one of what it offers. */
async function add(page: Page, what: string) {
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await dialog(page, 'Eintragen').getByRole('button', { name: new RegExp(`^${what}`) }).click();
}

// The instance and the stand-ins run in UTC, the browser may not: noon is the same day everywhere here
const iso = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const noon = (page: Page) => page.clock.setSystemTime(new Date(new Date().setUTCHours(10, 0, 0, 0)));

test('food: a meal is planned, swapped and cancelled', async ({ page, request }) => {
  await connected(request, 'kochma');
  await page.goto('/areas/food');
  const today = page.locator('.meals > li[aria-current=date]');
  await expect(page.locator('.meals > li')).toHaveCount(7);
  await expect(today.getByRole('button', { name: /Gulasch/ })).toBeVisible();

  // A recipe is planned with a tap on it
  await today.getByRole('button', { name: /^Mahlzeit planen/ }).click();
  const form = dialog(page, 'Mahlzeit planen');
  const search = form.getByRole('searchbox');
  await expect(search).toBeFocused();
  await search.fill('press');
  await expect(form.getByRole('button', { name: /Kaspressknödel.*noch nie gekocht/ })).toBeVisible();
  await form.getByRole('button', { name: /Kaspressknödel/ }).click();
  await expect(form).toHaveCount(0);
  await expect(said(page, /^Kaspressknödel ist .* eingeplant/)).toBeVisible();
  await expect(today.getByRole('button', { name: /Kaspressknödel/ })).toBeVisible();

  // Something else instead: words of one's own, without a recipe
  await today.getByRole('button', { name: /Kaspressknödel/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Anderes Gericht' }).click();
  const swap = dialog(page, 'Anderes Gericht');
  await swap.getByRole('searchbox').fill('Reste vom Sonntag');
  await swap.getByRole('button', { name: /Reste vom Sonntag.* ohne Rezept eintragen/ }).click();
  await expect(today.getByRole('button', { name: /Reste vom Sonntag/ })).toBeVisible();
  await expect(today.getByText('Kaspressknödel')).toHaveCount(0);

  await today.getByRole('button', { name: /Reste vom Sonntag/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Streichen' }).click();
  await confirmDialog(page, 'Streichen');
  await expect(said(page, 'Reste vom Sonntag ist gestrichen')).toBeVisible();
  await expect(today.getByText('Reste vom Sonntag')).toHaveCount(0);
  // It is in kochma, not only on the page
  await page.reload();
  await expect(today.getByRole('button', { name: /Gulasch/ })).toBeVisible();
  await expect(today.getByText('Reste vom Sonntag')).toHaveCount(0);
});

test('the whole shopping list: ticked off, changed and cleared', async ({ page, request }) => {
  await connected(request, 'kochma');
  await page.goto('/areas/food');
  await page.getByRole('group', { name: 'Ansicht' }).getByRole('button', { name: 'Einkauf' }).click();
  await expect(page).toHaveURL(/show=shopping/);
  await expect(page.getByText('5 Dinge auf der Liste')).toBeVisible();
  const milk = page.getByRole('button', { name: 'Milch', exact: true });
  await milk.click();
  await expect(milk).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('4 Dinge auf der Liste')).toBeVisible();

  await page.getByRole('button', { name: 'Brot ändern' }).click();
  await dialog(page, 'Einkaufsliste').getByLabel('Eintrag').fill('Vollkornbrot');
  await dialog(page, 'Einkaufsliste').getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('button', { name: 'Vollkornbrot', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Vollkornbrot ändern' }).click();
  await dialog(page, 'Einkaufsliste').getByRole('button', { name: 'Löschen' }).click();
  await expect(said(page, 'Vollkornbrot ist gelöscht')).toBeVisible();
  await expect(page.getByText('3 Dinge auf der Liste')).toBeVisible();

  // The next look: what is bought waits folded below
  await page.waitForLoadState('networkidle');
  await page.reload();
  await expect(milk).toBeHidden();
  await page.locator('details.behind > summary', { hasText: 'Im Korb' }).click();
  await expect(milk).toHaveAttribute('aria-pressed', 'true');
});

test('the car: reserved, changed and cancelled, and a time that is taken', async ({ page, request }) => {
  await connected(request, 'fahrma');
  await noon(page);
  await page.goto('/areas/car');
  const list = page.getByRole('region', { name: 'Reservierungen' });
  await expect(list.getByRole('button', { name: /14:00–18:00/ })).toBeVisible();

  await list.getByRole('button', { name: 'Reservieren' }).click();
  const form = dialog(page, 'Reservierung');
  const fill = async (from: string, to: string) => {
    await form.getByLabel('Von, Uhrzeit').fill(from);
    await form.getByLabel('Bis, Uhrzeit').fill(to);
  };
  await form.getByLabel('Von, Tag').fill(iso(1));
  await form.getByLabel('Bis, Tag').fill(iso(1));
  // Sam has it from 7:30 to 9:00
  await fill('08:00', '10:00');
  await form.getByRole('button', { name: 'Reservieren' }).click();
  await expect(page.getByText(/schon reserviert|bereits reserviert|vergeben/)).toBeVisible();
  await expect(form).toBeVisible();
  await fill('16:00', '15:00');
  await expect(form.getByRole('alert')).toHaveText('Das Ende muss nach dem Beginn liegen.');
  await fill('16:00', '18:30');
  await form.getByRole('button', { name: 'Reservieren' }).click();
  await expect(said(page, 'Golf ist reserviert')).toBeVisible();
  await expect(form).toHaveCount(0);

  await list.getByRole('button', { name: /16:00–18:30/ }).click();
  await fill('16:00', '19:00');
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(form).toHaveCount(0);
  await list.getByRole('button', { name: /16:00–19:00/ }).click();
  await form.getByRole('button', { name: 'Stornieren' }).click();
  await confirmDialog(page, 'Stornieren');
  await expect(said(page, 'Die Reservierung ist storniert')).toBeVisible();
  await expect(list.getByText('16:00–19:00')).toHaveCount(0);
  // Sam's is not for this person to change
  await expect(list.getByText(/07:30–09:00/)).toBeVisible();
  await expect(list.getByRole('button', { name: /07:30–09:00/ })).toHaveCount(0);
});

test('the car: a trip is started, and ended with the kilometres', async ({ page, request }) => {
  await connected(request, 'fahrma');
  await noon(page);
  await page.goto('/areas/car');
  await page.getByRole('button', { name: 'Losfahren mit Golf' }).click();
  const start = dialog(page, 'Losfahren');
  // From where the last trip ended
  await expect(start.getByLabel('Kilometerstand am Anfang')).toHaveValue('48210');
  await start.getByRole('button', { name: 'Losfahren' }).click();
  await expect(said(page, 'Gute Fahrt!')).toBeVisible();

  await page.getByRole('button', { name: 'Fahrt beenden' }).click();
  const end = dialog(page, 'Fahrt beenden');
  await end.getByLabel('Kilometerstand am Ende').fill('48200');
  await expect(end.getByText(/^Mindestens 48.210 km/)).toBeVisible();
  await end.getByLabel('Kilometerstand am Ende').fill('48262');
  await expect(end.getByText('Gefahren: 52 km')).toBeVisible();
  await end.getByRole('button', { name: 'Fahrt beenden' }).click();
  await expect(said(page, 'Die Fahrt mit Golf ist eingetragen')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Losfahren mit Golf' })).toBeVisible();
});

test('tasks: a new one, put off, handed over, left out this time, and ticked off', async ({ page, request }) => {
  await connected(request, 'machma');
  await page.goto('/tasks');
  const tasks = page.getByRole('region', { name: 'Aufgaben', exact: true });
  await expect(tasks.getByRole('heading', { level: 3, name: /^Überfällig/ })).toBeVisible();

  await tasks.getByRole('button', { name: 'Neue Aufgabe' }).click();
  const form = dialog(page, 'Aufgabe');
  await form.getByLabel('Was ist zu tun?').fill('Fenster putzen');
  await form.getByRole('button', { name: 'Speichern' }).click();
  await expect(said(page, 'Fenster putzen ist angelegt')).toBeVisible();
  await expect(tasks.getByRole('button', { name: /^Fenster putzen/ }).first()).toBeVisible();

  const more = async (title: string) => {
    await tasks.getByRole('button', { name: `${title}: mehr` }).click();
    return page.getByRole('dialog');
  };
  let task = await more('Fenster putzen');
  await task.getByLabel('Verschieben auf').fill(iso(3));
  await task.getByRole('button', { name: 'Verschieben' }).click();
  await expect(said(page, /^Fenster putzen ist jetzt .* fällig/)).toBeVisible();

  // In a rotation only its people are offered
  task = await more('Bad putzen');
  const over = task.getByRole('group', { name: 'Übergeben an' });
  await expect(over.getByRole('button', { name: 'Alle' })).toHaveCount(0);
  await over.getByRole('button', { name: 'Erika' }).click();
  await expect(said(page, 'Bad putzen: jetzt ist Erika dran')).toBeVisible();
  task = await more('Bad putzen');
  await task.getByRole('button', { name: 'Diesmal auslassen' }).click();
  await expect(said(page, 'Bad putzen ist diesmal ausgelassen')).toBeVisible();
  await expect(tasks.getByRole('heading', { level: 3, name: /^Überfällig/ })).toHaveCount(0);

  const refuse = tasks.getByRole('button', { name: /^Müll hinaustragen/ }).first();
  await refuse.click();
  await expect(said(page, 'Müll hinaustragen erledigt')).toBeVisible();
  // It stays in its place, and a second tap takes it back
  await expect(refuse).toHaveAttribute('aria-pressed', 'true');
  await refuse.click();
  await expect(said(page, 'Müll hinaustragen ist wieder offen')).toBeVisible();
  await expect(refuse).toHaveAttribute('aria-pressed', 'false');
});

test('habits: a day that has passed is filled in later', async ({ page, request }) => {
  await connected(request, 'pomale');
  await page.goto('/tasks');
  const habits = page.getByRole('region', { name: 'Gewohnheiten' });
  const days = habits.getByRole('group', { name: 'Tage' }).getByRole('button');
  await expect(days).toHaveCount(7);
  await expect(days.last()).toHaveAttribute('aria-pressed', 'true');
  // The stand-in has read on two days of three
  const missed = days.nth(6 - [1, 2, 3, 4, 5, 6].find((back) => Number(iso(-back).slice(8)) % 3 === 1)!);
  await missed.click();
  await expect(missed).toHaveAttribute('aria-pressed', 'true');
  const reading = habits.getByRole('listitem').filter({ hasText: 'Lesen' });
  await reading.getByRole('button', { name: 'Lesen: ganz erledigt' }).click();
  await expect(reading.getByText('20 von 20 Seiten')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.reload();
  await missed.click();
  await expect(reading.getByText('20 von 20 Seiten')).toBeVisible();
});

test('habits: a limit is counted up and down, and is nothing to be done', async ({ page, request }) => {
  await connected(request, 'pomale');
  await page.goto('/tasks');
  const coffee = page.getByRole('region', { name: 'Gewohnheiten' }).getByRole('listitem').filter({ hasText: 'Kaffee' });
  await expect(coffee).toContainText('Höchstens 2 Tassen, bisher 1');
  const more = coffee.getByRole('button', { name: 'Kaffee: eins mehr' });
  await more.click();
  await expect(coffee).toContainText('bisher 2');
  await more.click();
  await expect(coffee).toContainText('bisher 3');
  await coffee.getByRole('button', { name: /^Kaffee: / }).first().click();
  await expect(coffee).toContainText('bisher 2');
  await page.goto('/');
  // Of the three others one is done
  await expect(page.getByRole('button', { name: /^Heute .*1 von 3 erledigt$/ })).toBeVisible();
});

test('shared costs: an expense is entered, and the balance follows', async ({ page, request }) => {
  await connected(request, 'teilma');
  await page.goto('/areas/money');
  const shared = page.getByRole('region', { name: 'Geteilte Kosten' });
  await expect(shared.getByRole('listitem').filter({ hasText: 'Sam' }).first()).toContainText(/schuldet dir.*12,50/);
  await shared.getByRole('button', { name: 'Ausgabe eintragen' }).click();
  const form = dialog(page, 'Ausgabe');
  await form.getByLabel('Wofür?').fill('Wocheneinkauf');
  await form.getByLabel('Betrag (EUR)').fill('viel');
  await form.getByRole('button', { name: 'Ausgabe eintragen' }).click();
  await expect(form.getByRole('alert')).toHaveText('Bitte einen Betrag wie 23,50 eingeben.');
  await form.getByLabel('Betrag (EUR)').fill('47,00');
  await expect(form.getByText(/^Je .*23,50/)).toBeVisible();
  await form.getByRole('button', { name: 'Ausgabe eintragen' }).click();
  await expect(said(page, 'Wocheneinkauf ist eingetragen')).toBeVisible();
  await expect(shared.getByRole('listitem').filter({ hasText: 'Sam' }).first()).toContainText(/schuldet dir.*36,00/);
});

test('"+" offers what the connected apps take, from every page', async ({ page, request }) => {
  await connected(request, 'kochma', 'machma', 'fahrma', 'teilma');
  await page.goto('/profile');
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  const choice = dialog(page, 'Eintragen');
  // The shopping list has its line right there; everything else has a form
  await expect(choice.getByRole('textbox', { name: 'Auf die Einkaufsliste setzen' })).toBeVisible();
  await expect(choice.getByRole('listitem')).toHaveText([/^Mahlzeit/, /^Reservierung/, /^Aufgabe/, /^Ausgabe/]);
  await page.keyboard.press('Escape');
  await add(page, 'Aufgabe');
  const form = dialog(page, 'Aufgabe');
  // It can be saved once machma has named its lists
  await expect(form.getByLabel('Liste')).toBeVisible();
  await form.getByLabel('Was ist zu tun?').fill('Keller aufräumen');
  await page.keyboard.press('Enter');
  await expect(said(page, 'Keller aufräumen ist angelegt')).toBeVisible();
  await expect(page).toHaveURL(/\/profile$/);
  await page.goto('/tasks');
  await expect(page.getByRole('region', { name: 'Aufgaben', exact: true }).getByText('Keller aufräumen')).toBeVisible();
});
