import { expect, test } from '@playwright/test';

test('switch the interface to English and back', async ({ page, request }) => {
  await page.goto('/profile');
  // The keys for the apps have their own buttons of the same name
  const own = page.locator('form', { has: page.getByLabel('Sprache') });
  await page.getByLabel('Sprache').selectOption('en');
  await own.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Profile' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: /, Erika$/ })).toBeVisible();
  await expect(page).toHaveTitle(/^Today · /);

  await page.goto('/profile');
  await page.getByLabel('Language').selectOption('');
  await page.locator('form', { has: page.getByLabel('Language') }).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Profil', exact: true })).toBeVisible();
  // Saved on the server, not only shown: the tests after this one read German
  await expect.poll(async () => ((await (await request.get('/api/v1/auth/me')).json()) as { locale: string | null }).locale).toBeNull();
});

test('administration tabs work with the keyboard', async ({ page }) => {
  await page.goto('/admin');
  const apps = page.getByRole('tab', { name: 'Apps' });
  await expect(apps).toHaveAttribute('aria-selected', 'true');
  await apps.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Zugänge' })).toBeFocused();
  await expect(page.getByRole('tab', { name: 'Zugänge' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'Sicherheit' })).toHaveAttribute('aria-selected', 'true');
});
