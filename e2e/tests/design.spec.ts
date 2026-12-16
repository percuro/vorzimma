import { expect, test, type Page } from '@playwright/test';
import { addApp, addBothApps, anonymousPage, APP_NAME, appUrl, APPS, axeViolations, removeApps } from './helpers';

/**
 * The pages of the signed-in app. With the stand-ins for the apps, Today shows every kind of
 * card: kochma and pomale with data, machma without a preview, and a second pomale whose key
 * is missing.
 */
async function pagesOf(page: Page) {
  await removeApps(page.request);
  if (APPS) {
    await addBothApps(page.request);
    await addApp(page.request, { kind: 'machma', name: 'machma', public_url: 'https://chores.example.org' });
    await addApp(page.request, { kind: 'pomale', name: 'pomale 2', public_url: appUrl(0) });
  }
  return ['/', '/profile', '/admin'];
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

test('the window title follows the page, the dock follows the width', async ({ page }) => {
  test.skip(!APPS, 'E2E_APPS is not set: no apps for the dock');
  await pagesOf(page);
  await open(page, '/');
  await expect(page).toHaveTitle(`Heute · ${APP_NAME}`);
  await open(page, '/profile');
  await expect(page).toHaveTitle(`Profil · ${APP_NAME}`);

  const dock = page.getByRole('navigation', { name: 'Apps' });
  const position = () => dock.evaluate((element) => getComputedStyle(element).position);
  // Phone and tablet: at the bottom, within reach of the thumb; wide window: in the top bar
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page, '/');
  expect(await position()).toBe('fixed');
  await expect(dock.getByRole('link')).toHaveText(['kochma', 'pomale', 'machma', 'pomale 2']);
  await page.setViewportSize({ width: 1000, height: 800 });
  expect(await position()).toBe('static');
});
