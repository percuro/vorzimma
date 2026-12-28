import { expect, test } from '@playwright/test';
import { addApp, addBothApps, appUrl, APPS, calendarUrl, KEYS, removeApps, switchApp } from './helpers';

// The calendar's week and month read several days from every app; e2e/local.sh starts stand-ins (e2e/stubs/apps.py)
test.skip(!APPS, 'E2E_APPS is not set: no stand-ins for the apps');

test.beforeEach(async ({ request }) => {
  await removeApps(request);
  await addBothApps(request);
  const machma = await addApp(request, { kind: 'machma', name: 'machma', public_url: appUrl(3), group_id: KEYS.machmaGroup });
  expect((await request.put(`/api/v1/admin/apps/${machma.id}/key`, { data: { key: KEYS.machma } })).status()).toBe(200);
  await addApp(request, { kind: 'calendar', name: 'Familie', address: calendarUrl() });
});

// Both pages have a form for a wide window and one for a phone; the projects bring one size each
const WIDE = { width: 1280, height: 720 };
const PHONE = { width: 390, height: 844 };

// The instance and the stand-ins run in UTC
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

test('the week: every app on its day, the numbers, and the weeks before and after', async ({ page }) => {
  await page.setViewportSize(WIDE);
  await page.goto('/');
  await page.getByRole('navigation', { name: 'Seiten' }).getByRole('link', { name: 'Kalender' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Kalender' })).toBeVisible();
  const week = page.getByRole('table', { name: /^Woche/ });
  await expect(week.locator('th[scope=col]')).toHaveCount(7);
  await expect(week.locator('th[aria-current=date]')).toHaveCount(1);
  const today = week.locator('td.now');
  await expect(today.filter({ hasText: 'Zahnarzt' })).toContainText('15:00');
  // Over several days: one strip across them
  await expect(week.locator('.run', { hasText: 'Ferien' })).toHaveCount(1);
  // An entry opens itself in its app; what is overdue says so in words
  await expect(today.getByRole('link', { name: /Bad putzen.*überfällig/ })).toHaveAttribute('href', `${appUrl(3)}/g/${KEYS.machmaGroup}/tasks/41?from=home`);
  await expect(today.getByRole('link', { name: /Gulasch/ })).toHaveAttribute('href', `${appUrl(1)}/g/${KEYS.kochmaGroup}/recipes/12?from=home`);
  await expect(today.getByRole('link', { name: /Pflanzen gießen.*erledigt/ })).toBeVisible();
  // Each area with its number; three habits a day, counted up to today
  const area = (name: string) => week.locator('th[scope=rowgroup]', { hasText: name });
  await expect(area('Aufgaben')).toContainText(/\d von \d/);
  const weekday = (new Date().getUTCDay() + 6) % 7;
  await expect(area('Gewohnheiten')).toContainText(`von ${3 * (weekday + 1)}`);

  // The week stands in the address, so the browser's back goes back a week
  await page.getByRole('button', { name: /^Woche danach/ }).click();
  await expect(page).toHaveURL(/\/calendar\?from=/);
  await expect(week.locator('th[aria-current=date]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Diese Woche' })).toBeVisible();
  await expect(week.getByText('Biomüll')).toBeVisible();
  await page.goBack();
  await expect(today.filter({ hasText: 'Zahnarzt' })).toBeVisible();
});

test('the week on a phone: a day after the other, nothing to scroll sideways', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto('/calendar');
  const days = page.locator('.agenda > li');
  await expect(days).toHaveCount(7);
  await expect(page.getByRole('table')).toHaveCount(0);
  const today = page.locator('.agenda > li[aria-current=date]');
  await expect(today.getByRole('heading', { level: 2 })).toBeVisible();
  await expect(today.getByText('Ferien')).toBeVisible();
  await expect(today.locator('.entry', { hasText: 'Zahnarzt' })).toContainText('15:00');
  await expect(today.getByRole('link', { name: /Bad putzen.*überfällig/ })).toBeVisible();
  await expect(page.locator('.week-sums')).toContainText(/Aufgaben\s*\d von \d/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('the month: a day of the month in full, and what is coming up', async ({ page }) => {
  await page.setViewportSize(WIDE);
  await page.goto('/calendar?view=month');
  const chosen = page.locator('section[aria-labelledby=chosen-title]');
  await expect(chosen.getByText('Zahnarzt')).toBeVisible();
  const pressed = page.locator('.month button[aria-pressed=true]');
  await expect(pressed).toHaveAttribute('aria-current', 'date');
  // Where there is room the days carry names, on a phone dots
  await expect(pressed).toContainText('Zahnarzt');
  await page.setViewportSize(PHONE);
  await expect(pressed.locator('.dot').first()).toBeVisible();
  await expect(pressed).not.toContainText('Zahnarzt');
  await page.setViewportSize(WIDE);

  const soon = page.getByRole('region', { name: 'Kommt bald' });
  // Of what repeats only the next time; meals are not in it
  await expect(soon.getByText('Biomüll')).toHaveCount(1);
  await expect(soon.locator('li', { hasText: 'Biomüll' })).toContainText('morgen');
  await expect(soon.getByRole('link', { name: /Fenster putzen/ })).toContainText('in 9 Tagen');
  await expect(soon.getByText('Gulasch')).toHaveCount(0);

  // Another day, by its place in the address and with the keyboard
  await page.goto(`/calendar?view=month&day=${day(9)}`);
  await expect(chosen.getByRole('link', { name: /Fenster putzen/ })).toBeVisible();
  await page.getByRole('button', { name: 'Monat danach' }).click();
  await expect(page.locator('.month button').first()).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.month button').nth(3).press('Enter');
  await expect(page.locator('.month button').nth(3)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.month button').nth(3)).toBeFocused();
});

test('week and month are one tap apart, and the old addresses still lead there', async ({ page }) => {
  await page.goto('/calendar');
  const view = page.getByRole('group', { name: 'Ansicht' });
  await expect(view.getByRole('button', { name: 'Woche' })).toHaveAttribute('aria-pressed', 'true');
  await view.getByRole('button', { name: 'Monat' }).click();
  await expect(page).toHaveURL(/\/calendar\?view=month$/);
  await expect(page.locator('.month')).toBeVisible();
  for (const [old, now] of [['/week', /\/calendar$/], ['/planner', /\/calendar\?view=month$/], ['/apps', /\/areas$/]] as const) {
    await page.goto(old);
    await expect(page).toHaveURL(now);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  }
});

test('one app down leaves the others in the week, and trying again brings it back', async ({ page, request }) => {
  await switchApp(request, 1, true);
  try {
    await page.setViewportSize(WIDE);
    await page.goto('/calendar');
    await expect(page.getByText('Fehlt hier: kochma.', { exact: false })).toBeVisible();
    await expect(page.getByRole('table').getByText('Zahnarzt')).toBeVisible();
    await switchApp(request, 1, false);
    await page.getByRole('button', { name: 'Erneut versuchen' }).click();
    await expect(page.getByRole('table').getByRole('link', { name: /Gulasch/ }).first()).toBeVisible();
    await expect(page.getByText('Fehlt hier', { exact: false })).toHaveCount(0);
  } finally {
    await switchApp(request, 1, false);
  }
});
