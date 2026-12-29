import { expect, test, type Page } from '@playwright/test';
import { addApp, addBothApps, anonymousPage, APP_NAME, appUrl, APPS, axeViolations, calendarUrl, connect, KEYS, openSetting, removeApps } from './helpers';

const CONNECTED = { pomale: 0, kochma: 1, machma: 3, fahrma: 4, teilma: 8 } as const;

/**
 * The pages of the signed-in app. With the stand-ins for the apps, Today shows every kind of
 * tile: kochma, pomale, machma, fahrma, rennma, leistma and teilma with data, a second pomale whose key is missing, a
 * calendar and one that cannot be read. `connected`: the five apps that can be written to are connected,
 * so everything one can do in the areas is on the pages; without it the hint to connect them is.
 */
async function pagesOf(page: Page, connected = true) {
  await removeApps(page.request);
  if (APPS) {
    await addBothApps(page.request);
    const machma = await addApp(page.request, { kind: 'machma', name: 'machma', public_url: appUrl(3), group_id: KEYS.machmaGroup });
    expect((await page.request.put(`/api/v1/admin/apps/${machma.id}/key`, { data: { key: KEYS.machmaTick } })).status()).toBe(200);
    const fahrma = await addApp(page.request, { kind: 'fahrma', name: 'fahrma', public_url: appUrl(4), group_id: KEYS.fahrmaGroup });
    expect((await page.request.put(`/api/v1/account/keys/${fahrma.id}`, { data: { key: KEYS.fahrmaErika } })).status()).toBe(200);
    const rennma = await addApp(page.request, { kind: 'rennma', name: 'rennma', public_url: appUrl(6) });
    expect((await page.request.put(`/api/v1/account/keys/${rennma.id}`, { data: { key: KEYS.rennma } })).status()).toBe(200);
    const leistma = await addApp(page.request, { kind: 'leistma', name: 'leistma', public_url: appUrl(7) });
    expect((await page.request.put(`/api/v1/account/keys/${leistma.id}`, { data: { key: KEYS.leistma } })).status()).toBe(200);
    const teilma = await addApp(page.request, { kind: 'teilma', name: 'teilma', public_url: appUrl(8) });
    expect((await page.request.put(`/api/v1/account/keys/${teilma.id}`, { data: { key: KEYS.teilma } })).status()).toBe(200);
    await addApp(page.request, { kind: 'pomale', name: 'pomale 2', public_url: appUrl(0) });
    await addApp(page.request, { kind: 'calendar', name: 'Familie', address: calendarUrl() });
    await addApp(page.request, { kind: 'calendar', name: 'Schule', address: `${appUrl(5)}/moved.ics` });
    const all = (await (await page.request.get('/api/v1/admin/apps')).json()) as { id: number; name: string }[];
    if (connected) for (const [name, offset] of Object.entries(CONNECTED)) await connect(page.request, offset, all.find((app) => app.name === name)!.id);
  }
  return ['/', '/calendar', '/calendar?view=month', '/tasks', '/areas', ...AREAS, '/profile', '/admin', '/galaxy'];
}

const AREAS = ['/areas/food', '/areas/food?show=shopping', '/areas/car', '/areas/money', '/areas/training'];

/** What "+" offers when everything is connected, and the name of the sheet that follows. */
const ADDING = [['Mahlzeit', 'Mahlzeit planen'], ['Reservierung', 'Reservierung'], ['Aufgabe', 'Aufgabe'], ['Ausgabe', 'Ausgabe']] as const;

async function choose(page: Page, what: string, name: string) {
  await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
  await page.getByRole('dialog', { name: 'Eintragen' }).getByRole('button', { name: new RegExp(`^${what}`) }).click();
  await expect(page.getByRole('dialog', { name, exact: true })).toBeVisible();
}

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle');
}

// The colours of all eight skies (four by four hours, light and dark) are computed in
// frontend/src/styles/light.test.ts; here two of them are looked at with everything on the pages
for (const [sky, scheme] of [['day', 'light'], ['night', 'dark']] as const) {
  test(`no accessibility violations under the ${scheme} sky of the ${sky} (WCAG 2.2 AA)`, async ({ page, browser }) => {
    // Some thirty pages and sheets, each looked at by axe
    test.setTimeout(150_000);
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.clock.setFixedTime(new Date(`2026-12-16T${sky === 'day' ? 13 : 23}:00:00Z`));
    const found: string[] = [];
    for (const path of await pagesOf(page)) {
      await open(page, path);
      expect(await page.evaluate(() => document.documentElement.dataset.sky)).toBe(sky);
      found.push(...(await axeViolations(page, path)));
      if (path === '/' && APPS) {
        // What is somebody else's and what is over or done wait folded at the end of the day
        for (const folded of await page.locator('details.behind > summary').all()) await folded.click();
        found.push(...(await axeViolations(page, '/ with the day unfolded')));
      }
    }
    if (APPS) {
      await open(page, '/');
      await page.getByRole('button', { name: 'Eintragen', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'Eintragen' })).toBeVisible();
      found.push(...(await axeViolations(page, 'the choice')));
      await page.keyboard.press('Escape');
      for (const [what, name] of ADDING) {
        await choose(page, what, name);
        found.push(...(await axeViolations(page, what)));
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }
      await page.getByRole('button', { name: 'Suchen', exact: true }).click();
      const search = page.getByRole('dialog', { name: 'Suchen' });
      await search.getByRole('searchbox').fill('einkauf');
      await expect(search.getByRole('listitem').first()).toBeVisible();
      found.push(...(await axeViolations(page, 'the search')));
      await search.getByRole('button', { name: /hier eintragen/ }).first().click();
      await expect(page.getByRole('dialog', { name: 'Einkaufsliste' })).toBeVisible();
      found.push(...(await axeViolations(page, 'the shopping list')));
      await page.keyboard.press('Escape');
      await open(page, '/profile?open=notifications');
      await expect(page.locator('dialog[open]')).toBeVisible();
      found.push(...(await axeViolations(page, 'the message in the morning')));
      // With keys typed in by hand the areas only show, and say how to do more
      await pagesOf(page, false);
      for (const path of ['/tasks', ...AREAS]) {
        await open(page, path);
        found.push(...(await axeViolations(page, `${path}, not connected`)));
      }
    }
    const anonymous = await anonymousPage(browser);
    await anonymous.page.emulateMedia({ colorScheme: scheme });
    await open(anonymous.page, '/');
    found.push(...(await axeViolations(anonymous.page, 'login')));
    await anonymous.context.close();
    expect(found).toEqual([]);
  });
}

test('every page fits a window 320 px wide without scrolling sideways', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of await pagesOf(page)) {
    await open(page, path);
    // With everything unfolded, too
    if (path === '/' && APPS) for (const folded of await page.locator('details.behind > summary').all()) await folded.click();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
    // light.css clips what sticks out at the sides; nothing that matters may be among it.
    // The galaxy's filters are a row that a finger pushes along
    const cut = await page.evaluate(() => Array.from(document.querySelectorAll('main :is(p, h1, h2, h3, a, button, input, li)')).filter((element) => !element.closest('.gx-chips') && element.getBoundingClientRect().right > window.innerWidth + 1).map((element) => element.outerHTML.slice(0, 80)));
    expect(cut, path).toEqual([]);
  }
});

test('light or dark is chosen in the profile, for this device', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await open(page, '/profile');
  const lightness = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--text').trim());
  const dark = await lightness();
  await (await openSetting(page, 'Darstellung Wie das Gerät')).getByRole('radio', { name: 'Hell' }).click();
  const light = await lightness();
  expect(light).not.toBe(dark);
  // It is kept, whatever the device prefers
  await open(page, '/profile');
  const choice = await openSetting(page, 'Darstellung Hell');
  await expect(choice.getByRole('radio', { name: 'Hell' })).toBeChecked();
  expect(await lightness()).toBe(light);
  await choice.getByRole('radio', { name: 'Wie das Gerät' }).click();
  expect(await lightness()).toBe(dark);
});

test('the window title follows the page, the navigation follows the width', async ({ page }) => {
  await pagesOf(page);
  await open(page, '/');
  await expect(page).toHaveTitle(`Heute · ${APP_NAME}`);
  await open(page, '/profile');
  await expect(page).toHaveTitle(`Profil · ${APP_NAME}`);

  await open(page, '/tasks');
  await expect(page).toHaveTitle(`Aufgaben · ${APP_NAME}`);

  const places = page.getByRole('navigation', { name: 'Seiten' });
  const position = () => places.evaluate((element) => getComputedStyle(element).position);
  // Phone and tablet: at the bottom, within reach of the thumb; wide window: in the top bar
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page, '/');
  expect(await position()).toBe('fixed');
  // Fixed alone is not enough: inside an element with a filter it would hang from that one
  expect((await places.boundingBox())!.y).toBeGreaterThan(600);
  await expect(places.getByRole('link')).toHaveText(['Heute', 'Kalender', 'Aufgaben', 'Bereiche']);
  await expect(places.getByRole('link', { name: 'Heute' })).toHaveAttribute('aria-current', 'page');
  await page.setViewportSize({ width: 1000, height: 800 });
  expect(await position()).toBe('static');

  // The apps stand below the areas, in the order the admin gave them
  if (APPS) {
    await places.getByRole('link', { name: 'Bereiche' }).click();
    await expect(page.getByRole('navigation', { name: 'Bereiche' }).locator('a .title')).toHaveText(['Essen', 'Auto', 'Geld', 'Training']);
    await expect(page.getByRole('navigation', { name: 'Die Apps' }).locator('a .title')).toHaveText(['kochma', 'pomale', 'machma', 'fahrma', 'rennma', 'leistma', 'teilma', 'pomale 2']);
  }
});

// E2E_SHOTS=<folder>: pictures of every place, light and dark, at several hours, wide and on a phone, to look at by hand
test('pictures of Today', async ({ page }) => {
  const folder = process.env.E2E_SHOTS;
  test.skip(!folder || !APPS, 'E2E_SHOTS is not set');
  test.setTimeout(600_000);
  await pagesOf(page);
  for (const [name, width, hour, colorScheme] of [
    ['wide-day-light', 1100, 13, 'light'], ['phone-day-light', 390, 13, 'light'], ['phone-morning-light', 390, 7, 'light'], ['phone-evening-light', 390, 19, 'light'],
    ['phone-night-light', 390, 22, 'light'], ['phone-day-dark', 390, 13, 'dark'], ['phone-evening-dark', 390, 19, 'dark'],
  ] as const) {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setSystemTime(new Date(new Date().setUTCHours(hour, 10)));
    for (const [path, place] of [
      ['/', 'today'], ['/calendar', 'week'], ['/calendar?view=month', 'month'], ['/tasks', 'tasks'], ['/areas', 'areas'], ['/areas/food', 'food'],
      ['/areas/food?show=shopping', 'shopping'], ['/areas/car', 'car'], ['/areas/money', 'money'], ['/areas/training', 'training'], ['/profile', 'profile'], ['/galaxy', 'galaxy'],
    ] as const) {
      await open(page, path);
      await page.waitForTimeout(1200);
      await page.screenshot({ path: `${folder}/${test.info().project.name}-${place}-${name}.png`, fullPage: true });
      if (place !== 'today') continue;
      for (const [what, title] of ADDING) {
        await choose(page, what, title);
        await page.waitForTimeout(700);
        await page.screenshot({ path: `${folder}/${test.info().project.name}-sheet-${what}-${name}.png` });
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
      }
      await page.getByRole('group', { name: 'Tag wählen' }).getByRole('button').nth(1).click();
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${folder}/${test.info().project.name}-yesterday-${name}.png` });
    }
  }
});
