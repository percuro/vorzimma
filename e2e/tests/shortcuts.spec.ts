import { expect, test, type Page } from '@playwright/test';
import { addBothApps, removeApps } from './helpers';

// What a long press on the app's icon offers (vite.config.ts)

/** The addresses as the installed app gets them in German. */
async function shortcutUrl(page: Page, name: string): Promise<string> {
  const manifest = (await (await page.request.get('/manifest.de.webmanifest')).json()) as { shortcuts: { name: string; url: string }[] };
  return manifest.shortcuts.find((entry) => entry.name === name)!.url;
}

test('the shortcut "Eintragen" asks what is to be entered', async ({ page, request }) => {
  // Without an app that takes anything there is nothing to ask
  await removeApps(request);
  await addBothApps(request);
  await page.goto(await shortcutUrl(page, 'Eintragen'));
  await expect(page.locator('dialog.sheet')).toBeVisible();
  // Asked once: whoever closes it and reloads sees the day
  await page.locator('dialog.sheet').getByRole('button', { name: 'Schließen' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.de.webmanifest');
});

test('the shortcut "Einkaufsliste" lands on the list', async ({ page }) => {
  await page.goto(await shortcutUrl(page, 'Einkaufsliste'));
  await expect(page).toHaveURL(/\/areas\/food\?show=shopping$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});
