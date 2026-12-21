import { expect, test, type Page } from '@playwright/test';
import { addBothApps, anonymousPage, APPS, axeViolations, removeApps } from './helpers';

// design.spec.ts scans every page as it loads; this covers what appears after a click, the
// administration, the pages without an account, the English interface and the change of page.

async function heading(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle');
}

const ADMIN_TABS = ['Apps', 'Zugänge', 'Einladungen', 'Sicherheit'];

for (const scheme of ['light', 'dark'] as const) {
  test(`administration, forms and dialogs without violations in the ${scheme} scheme`, async ({ page, request }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    const found: string[] = [];
    await removeApps(request);
    if (APPS) await addBothApps(request);

    // Every tab of the administration
    await page.goto('/admin');
    await heading(page);
    for (const tab of ADMIN_TABS) {
      await page.getByRole('tab', { name: tab }).click();
      await expect(page.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true');
      await page.waitForLoadState('networkidle');
      found.push(...(await axeViolations(page, `/admin ${tab}`)));
    }

    // The apps with the forms open: adding one, changing one
    await page.getByRole('tab', { name: 'Apps' }).click();
    await page.getByText('App hinzufügen').click();
    if (APPS) await page.getByText('Ändern').first().click();
    found.push(...(await axeViolations(page, 'apps with open forms')));

    // The profile with its keys, then the confirmation dialog before logging out
    await page.goto('/profile');
    await heading(page);
    await expect(page.getByRole('heading', { name: 'Letzte Sicherheitsereignisse' })).toBeVisible();
    if (APPS) await page.getByRole('button', { name: 'Ersetzen' }).click();
    found.push(...(await axeViolations(page, '/profile with the keys and the security log')));
    // The devices above have buttons of the same name; logging out is the last one
    await page.getByRole('button', { name: 'Abmelden', exact: true }).last().click();
    const dialog = page.getByRole('dialog');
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

test('the administration and the pages without an account fit 320 px', async ({ page, browser }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const overflow = (target: Page) =>
    target.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  await page.goto('/admin');
  await heading(page);
  for (const tab of ADMIN_TABS) {
    await page.getByRole('tab', { name: tab }).click();
    await page.waitForLoadState('networkidle');
    expect(await overflow(page), tab).toBeLessThanOrEqual(0);
  }
  await page.getByRole('tab', { name: 'Apps' }).click();
  await page.getByText('App hinzufügen').click();
  expect(await overflow(page), 'apps with the form open').toBeLessThanOrEqual(0);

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
    for (const path of ['/', '/week', '/planner', '/tasks', '/apps', '/profile', '/admin']) {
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
  // The next Tab goes to the first control of the page, not back to the navigation
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.getElementById('content')?.contains(document.activeElement))).toBe(true);

  // Back to Today: announced by its short name, not the greeting
  await page.getByRole('link', { name: 'vorzimma' }).click();
  await expect(page.locator('#page-announcer')).toHaveText('Heute');
});
