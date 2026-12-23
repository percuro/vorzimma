import { expect, test } from '@playwright/test';
import { closeSheet, openSetting, sheet } from './helpers';

test('switch the interface to English and back', async ({ page, request }) => {
  await page.goto('/profile');
  const language = await openSetting(page, /^Sprache/);
  // A choice is saved at once
  await language.getByRole('radio', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await language.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Profile' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: /, Erika$/ })).toBeVisible();
  await expect(page).toHaveTitle(/^Today · /);

  await page.goto('/profile');
  const english = await openSetting(page, /^Language/);
  // The first choice follows the browser
  await english.getByRole('radio').first().click();
  await closeSheet(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Profil', exact: true })).toBeVisible();
  // Saved on the server, not only shown: the tests after this one read German
  await expect.poll(async () => ((await (await request.get('/api/v1/auth/me')).json()) as { locale: string | null }).locale).toBeNull();
});

test('the background is chosen in the profile, applies at once and stays', async ({ page, request }) => {
  const stored = async () => ((await (await request.get('/api/v1/auth/me')).json()) as { backdrop: string }).backdrop;
  await page.goto('/profile');
  await (await openSetting(page, /^Hintergrund/)).getByRole('radio', { name: 'Wald' }).click();
  await expect.poll(stored).toBe('forest');
  await closeSheet(page);
  // At once: the way to „Heute“ within the app, without loading anything again
  await page.getByRole('link', { name: 'Heute', exact: true }).click();
  await expect(page.locator('.sky.over-forest')).toBeVisible();
  await page.reload();
  await expect(page.locator('.sky.over-forest')).toBeVisible();

  await page.goto('/profile?open=backdrop');
  await sheet(page).getByRole('radio', { name: 'Berge' }).click();
  await expect.poll(stored).toBe('mountains');
  await page.goto('/');
  await expect(page.locator('.sky.over-mountains')).toBeVisible();
});

test('a setting opens and closes with the keyboard, and has an address', async ({ page }) => {
  await page.goto('/profile');
  const row = page.getByRole('button', { name: /^Geräte/ });
  await row.focus();
  await page.keyboard.press('Enter');
  await expect(sheet(page)).toContainText('dieses Gerät');
  await expect(page).toHaveURL(/\/profile\?open=devices$/);
  // Reloading keeps it open, Escape closes it
  await page.reload();
  await expect(sheet(page)).toContainText('dieses Gerät');
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/profile$/);
  // An address of a sheet that is not there opens nothing
  await page.goto('/profile?open=nothing');
  await expect(page.getByRole('heading', { level: 1, name: 'Profil' })).toBeVisible();
  await expect(sheet(page)).toHaveCount(0);
});
