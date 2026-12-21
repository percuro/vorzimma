import { expect, test } from '@playwright/test';
import { addApp, addBothApps, appUrl, APPS, calendarUrl, KEYS, removeApps, switchApp } from './helpers';

// The week and the planner read several days from every app; e2e/local.sh starts stand-ins (e2e/stubs/apps.py)
test.skip(!APPS, 'E2E_APPS is not set: no stand-ins for the apps');

test.beforeEach(async ({ request }) => {
  await removeApps(request);
  await addBothApps(request);
  const machma = await addApp(request, { kind: 'machma', name: 'machma', public_url: appUrl(3), group_id: KEYS.machmaGroup });
  expect((await request.put(`/api/v1/admin/apps/${machma.id}/key`, { data: { key: KEYS.machma } })).status()).toBe(200);
  await addApp(request, { kind: 'calendar', name: 'Familie', address: calendarUrl() });
});

// The instance and the stand-ins run in UTC
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

test('the week: every app on its day, the numbers, and the weeks before and after', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Seiten' }).getByRole('link', { name: 'Woche' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Woche' })).toBeVisible();
  const strip = page.locator('.weekstrip');
  await expect(strip.locator('> li')).toHaveCount(7);
  const today = strip.locator('> li[aria-current=date]');
  await expect(today.getByText('15:00 Zahnarzt')).toBeVisible();
  await expect(today.getByText('Ferien')).toBeVisible();
  // A row opens the entry itself; what is overdue says so in words
  await expect(today.getByRole('link', { name: /Bad putzen.*überfällig/ })).toHaveAttribute('href', `${appUrl(3)}/g/${KEYS.machmaGroup}/tasks/41?from=home`);
  await expect(today.getByRole('link', { name: /Gulasch/ })).toHaveAttribute('href', `${appUrl(1)}/g/${KEYS.kochmaGroup}/recipes/12?from=home`);
  await expect(today.getByRole('link', { name: /Pflanzen gießen.*erledigt/ })).toBeVisible();
  await expect(page.locator('.stat', { hasText: 'Aufgaben' })).toContainText(/\d von \d/);
  // Three habits a day, counted up to today
  const weekday = (new Date().getUTCDay() + 6) % 7;
  await expect(page.locator('.stat', { hasText: 'Gewohnheiten' })).toContainText(`von ${3 * (weekday + 1)}`);

  // The week stands in the address, so the browser's back goes back a week
  await page.getByRole('button', { name: /^Woche danach/ }).click();
  await expect(page).toHaveURL(/\/week\?from=/);
  await expect(page.locator('.weekstrip > li[aria-current=date]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Diese Woche' })).toBeVisible();
  await expect(strip.getByText('Biomüll')).toBeVisible();
  await page.goBack();
  await expect(today.getByText('15:00 Zahnarzt')).toBeVisible();
});

test('the planner: a day of the month in full, and what is coming up', async ({ page }) => {
  await page.goto('/planner');
  const chosen = page.locator('section[aria-labelledby=chosen-title]');
  await expect(chosen.getByText('Zahnarzt')).toBeVisible();
  await expect(page.locator('.month button[aria-pressed=true]')).toHaveAttribute('aria-current', 'date');

  const soon = page.getByRole('region', { name: 'Kommt bald' });
  // Of what repeats only the next time; meals are not in it
  await expect(soon.getByText('Biomüll')).toHaveCount(1);
  await expect(soon.locator('li', { hasText: 'Biomüll' })).toContainText('morgen');
  await expect(soon.getByRole('link', { name: /Fenster putzen/ })).toContainText('in 9 Tagen');
  await expect(soon.getByText('Gulasch')).toHaveCount(0);

  // Another day, by its place in the address and with the keyboard
  await page.goto(`/planner?day=${day(9)}`);
  await expect(chosen.getByRole('link', { name: /Fenster putzen/ })).toBeVisible();
  await page.getByRole('button', { name: 'Monat danach' }).click();
  await expect(page.locator('.month button').first()).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.month button').nth(3).press('Enter');
  await expect(page.locator('.month button').nth(3)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.month button').nth(3)).toBeFocused();
});

test('one app down leaves the others in the week, and trying again brings it back', async ({ page, request }) => {
  await switchApp(request, 1, true);
  try {
    await page.goto('/week');
    await expect(page.getByText('Fehlt hier: kochma.', { exact: false })).toBeVisible();
    await expect(page.locator('.weekstrip').getByText('15:00 Zahnarzt')).toBeVisible();
    await switchApp(request, 1, false);
    await page.getByRole('button', { name: 'Erneut versuchen' }).click();
    await expect(page.locator('.weekstrip').getByText('Gulasch')).toBeVisible();
    await expect(page.getByText('Fehlt hier', { exact: false })).toHaveCount(0);
  } finally {
    await switchApp(request, 1, false);
  }
});
