import { expect, test, type Page } from '@playwright/test';
import { addApp, addBothApps, anonymousPage, APP_NAME, appUrl, APPS, axeViolations, calendarUrl, KEYS, removeApps } from './helpers';

/**
 * The pages of the signed-in app. With the stand-ins for the apps, Today shows every kind of
 * pane: kochma, pomale, machma and fahrma with data, a second pomale whose key is missing, a calendar
 * and one that cannot be read.
 */
async function pagesOf(page: Page) {
  await removeApps(page.request);
  if (APPS) {
    await addBothApps(page.request);
    const machma = await addApp(page.request, { kind: 'machma', name: 'machma', public_url: appUrl(3), group_id: KEYS.machmaGroup });
    expect((await page.request.put(`/api/v1/admin/apps/${machma.id}/key`, { data: { key: KEYS.machma } })).status()).toBe(200);
    const fahrma = await addApp(page.request, { kind: 'fahrma', name: 'fahrma', public_url: appUrl(4), group_id: KEYS.fahrmaGroup });
    expect((await page.request.put(`/api/v1/account/keys/${fahrma.id}`, { data: { key: KEYS.fahrmaErika } })).status()).toBe(200);
    await addApp(page.request, { kind: 'pomale', name: 'pomale 2', public_url: appUrl(0) });
    await addApp(page.request, { kind: 'calendar', name: 'Familie', address: calendarUrl() });
    await addApp(page.request, { kind: 'calendar', name: 'Schule', address: `${appUrl(5)}/moved.ics` });
  }
  return ['/', '/week', '/planner', '/tasks', '/apps', '/profile', '/admin'];
}

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle');
}

for (const scheme of ['light', 'dark'] as const) {
  test(`no accessibility violations in the ${scheme} scheme (WCAG 2.2 AA)`, async ({ page, browser }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const found: string[] = [];
    for (const path of await pagesOf(page)) {
      await open(page, path);
      found.push(...(await axeViolations(page, path)));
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
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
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
  await expect(places.getByRole('link')).toHaveText(['Heute', 'Woche', 'Planer', 'Aufgaben', 'Apps']);
  await expect(places.getByRole('link', { name: 'Heute' })).toHaveAttribute('aria-current', 'page');
  await page.setViewportSize({ width: 1000, height: 800 });
  expect(await position()).toBe('static');

  // The apps have a place of their own, in the order the admin gave them
  if (APPS) {
    await places.getByRole('link', { name: 'Apps' }).click();
    await expect(page.getByRole('navigation', { name: 'Apps' }).locator('a .title')).toHaveText(['kochma', 'pomale', 'machma', 'fahrma', 'pomale 2']);
  }
});

// E2E_SHOTS=<folder>: pictures of every place, light, dark and on a phone, to look at by hand
test('pictures of Today', async ({ page }) => {
  const folder = process.env.E2E_SHOTS;
  test.skip(!folder || !APPS, 'E2E_SHOTS is not set');
  await pagesOf(page);
  for (const [name, width, scheme] of [['wide-light', 1100, 'light'], ['wide-dark', 1100, 'dark'], ['phone-light', 390, 'light'], ['phone-dark', 390, 'dark']] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ colorScheme: scheme });
    for (const [path, place] of [['/', 'today'], ['/week', 'week'], ['/planner', 'planner'], ['/tasks', 'tasks'], ['/apps', 'apps']] as const) {
      await open(page, path);
      await page.screenshot({ path: `${folder}/${test.info().project.name}-${place}-${name}.png`, fullPage: true });
    }
  }
});
