import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { addBothApps, anonymousPage, APPS, axeViolations, closeSheet, invitation, joinByInvite, MAIL_DIR, openSetting, removeApps, sheet, uniqueName } from './helpers';

// design.spec.ts scans every page as it loads; this covers what appears after a click, the
// administration, the pages without an account, the English interface and the change of page.

async function heading(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle');
}

/** The sheets of the profile; e-mail and the provider only where the instance has them. */
const SETTINGS = ['name', 'language', 'appearance', 'backdrop', 'password', 'devices', 'log', 'data', 'delete', ...(MAIL_DIR ? ['email'] : []), ...(process.env.E2E_OIDC ? ['signin'] : [])];

/** Starts with both stand-ins, where they run; the sheets about apps in the administration and the profile. */
async function appSheets(request: APIRequestContext) {
  await removeApps(request);
  const apps = APPS ? await addBothApps(request) : undefined;
  const admin = ['add', 'add-kochma', 'add-calendar', ...(apps ? [`app-${apps.kochma.id}`, `app-${apps.kochma.id}-edit`, `app-${apps.kochma.id}-key`, 'order'] : [])];
  return { admin, profile: apps ? [`app-${apps.kochma.id}`, `app-${apps.pomale.id}`] : [], own: apps && `app-${apps.pomale.id}` };
}

for (const scheme of ['light', 'dark'] as const) {
  test(`administration, forms and dialogs without violations in the ${scheme} scheme`, async ({ browser, page, request }) => {
    // Some twenty scans
    test.setTimeout(150_000);
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    const found: string[] = [];
    const apps = await appSheets(request);

    // The administration and its sheets: a person with a new link, the invitation, the log, the apps
    const other = await joinByInvite(browser, request, 'Mika');
    await other.context.close();
    await page.goto('/admin');
    await heading(page);
    found.push(...(await axeViolations(page, '/admin')));
    const person = await openSetting(page, new RegExp(`@${other.username} `));
    await person.getByRole('button', { name: 'Link zum Zurücksetzen' }).click();
    await expect(person.getByLabel('Link', { exact: true })).toBeVisible();
    found.push(...(await axeViolations(page, '/admin person')));
    await closeSheet(page);
    await openSetting(page, `Neues Passwort für @${other.username}`);
    found.push(...(await axeViolations(page, '/admin invitation')));
    for (const name of ['invite', 'log', ...apps.admin]) {
      await page.goto(`/admin?open=${name}`);
      await expect(sheet(page)).toBeVisible();
      await page.waitForLoadState('networkidle');
      found.push(...(await axeViolations(page, `/admin ${name}`)));
    }

    // The profile and every setting of it, then the confirmation dialog before logging out
    await page.goto('/profile');
    await heading(page);
    found.push(...(await axeViolations(page, '/profile')));
    for (const name of [...SETTINGS, ...apps.profile]) {
      await page.goto(`/profile?open=${name}`);
      await expect(sheet(page)).toBeVisible();
      await page.waitForLoadState('networkidle');
      // A new key in place of the stored one: the field is open
      if (name === apps.own) await sheet(page).getByRole('button', { name: 'Ersetzen' }).click();
      found.push(...(await axeViolations(page, `/profile ${name}`)));
    }
    await page.goto('/profile');
    await page.getByRole('button', { name: 'Abmelden', exact: true }).click();
    const dialog = page.locator('dialog.dialog');
    await expect(dialog).toBeVisible();
    found.push(...(await axeViolations(page, 'confirmation dialog')));
    await dialog.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(dialog).toBeHidden();
    expect(found).toEqual([]);
  });

  test(`pages without an account without violations in the ${scheme} scheme`, async ({ browser }) => {
    const { context, page } = await anonymousPage(browser);
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    const found: string[] = [];
    for (const path of ['/register', '/forgot-password', '/invite']) {
      await page.goto(path);
      await heading(page);
      found.push(...(await axeViolations(page, path)));
    }
    await context.close();
    expect(found).toEqual([]);
  });
}

test('the administration and the pages without an account fit 320 px', async ({ page, browser, request }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const overflow = (target: Page) =>
    target.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  // The sheet scrolls by itself: its own width counts too
  const sheetOverflow = () => sheet(page).locator('.panel').evaluate((panel) => panel.scrollWidth - panel.clientWidth);
  const apps = await appSheets(request);
  const note = uniqueName('für');
  await invitation(request, note);
  for (const path of ['/admin', '/profile']) {
    await page.goto(path);
    await heading(page);
    expect(await overflow(page), path).toBeLessThanOrEqual(0);
  }
  await page.goto('/admin');
  for (const row of [/@e2e /, note]) {
    await openSetting(page, row);
    expect(await sheetOverflow(), String(row)).toBeLessThanOrEqual(0);
    await closeSheet(page);
  }
  for (const path of [...['invite', 'log', ...apps.admin].map((name) => `/admin?open=${name}`), ...[...SETTINGS, ...apps.profile].map((name) => `/profile?open=${name}`)]) {
    await page.goto(path);
    await expect(sheet(page)).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(await sheetOverflow(), path).toBeLessThanOrEqual(0);
  }

  const { context, page: anonymous } = await anonymousPage(browser);
  await anonymous.setViewportSize({ width: 320, height: 640 });
  for (const path of ['/register', '/forgot-password', '/invite']) {
    await anonymous.goto(path);
    await heading(anonymous);
    expect(await overflow(anonymous), path).toBeLessThanOrEqual(0);
  }
  await context.close();
});

test('the English interface without violations', async ({ page, request }) => {
  await removeApps(request);
  if (APPS) await addBothApps(request);
  expect((await request.patch('/api/v1/auth/me', { data: { locale: 'en' } })).status()).toBe(200);
  try {
    const found: string[] = [];
    for (const path of ['/', '/calendar', '/calendar?view=month', '/tasks', '/areas', '/areas/food', '/areas/food?show=shopping', '/profile', '/admin']) {
      await page.goto(path);
      await heading(page);
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      found.push(...(await axeViolations(page, `en ${path}`)));
    }
    expect(found).toEqual([]);
  } finally {
    await request.patch('/api/v1/auth/me', { data: { locale: null } });
  }
});

test('after a change of page the focus is at the content and the page is announced', async ({ page }) => {
  await page.goto('/');
  await heading(page);
  // Not on the first load: the browser announces the page itself
  await expect(page.locator('#page-announcer')).toHaveText('');

  await page.getByRole('link', { name: 'Profil', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Profil', exact: true })).toBeVisible();
  await expect(page.locator('main#content')).toBeFocused();
  await expect(page.locator('#page-announcer')).toHaveText('Profil');

  // A page loaded on first use (its own chunk) is announced too
  await page.getByRole('link', { name: 'Verwaltung der Instanz' }).click();
  await expect(page.locator('#page-announcer')).toHaveText('Verwaltung der Instanz');
  await expect(page.locator('main#content')).toBeFocused();
  // The next Tab goes to the first control of the page (there once the people are loaded), not back to the navigation
  await expect(page.getByRole('button', { name: 'Einladen' })).toBeVisible();
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.getElementById('content')?.contains(document.activeElement))).toBe(true);

  // Back to Today: announced by its short name, not the greeting
  await page.getByRole('link', { name: 'vorzimma' }).click();
  await expect(page.locator('#page-announcer')).toHaveText('Heute');
});
