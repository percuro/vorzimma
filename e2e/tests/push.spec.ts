import { expect, test } from '@playwright/test';
import { fakePushSubscription, joinByInvite, openSetting, PUSH_DIR, pushesTo, sheet } from './helpers';

const NO_PUSH_HERE = /Home-Bildschirm|keine Mitteilungen empfangen/;

test('the profile offers the message in the morning for this device', async ({ page }) => {
  await page.goto('/profile');
  const section = await openSetting(page, /^Mitteilung am Morgen/);
  // Browsers with Web Push show the switch; iPhone outside the home-screen app explains how to get it
  await expect(section.getByLabel('Auf diesem Gerät').or(section.getByText(NO_PUSH_HERE))).toBeVisible();
  // Nobody has asked for it yet: nothing to set
  await expect(section.getByLabel('Uhrzeit')).toHaveCount(0);
});

test('a test message reaches the device that asked for it, and the hour is kept', async ({ browser, request }) => {
  test.skip(!PUSH_DIR, 'needs an instance with PUSH_DIR (E2E_PUSH_DIR)');
  const bea = await joinByInvite(browser, request, 'Bea');
  const device = fakePushSubscription('bea');
  const base = process.env.E2E_BASE_URL ?? 'http://localhost:8000';
  const headers = { 'X-App-CSRF': '1', Origin: base };
  const subscribed = await bea.context.request.post(`${base}/api/v1/account/push-subscription`, { data: device, headers });
  expect(subscribed.status(), await subscribed.text()).toBe(200);

  await bea.page.goto('/profile');
  const section = await openSetting(bea.page, /^Mitteilung am Morgen Täglich um 07:00 auf diesem Gerät/);
  const toggle = section.getByLabel('Auf diesem Gerät');
  await expect(toggle.or(section.getByText(NO_PUSH_HERE))).toBeVisible();
  if (await toggle.isVisible()) await expect(toggle).toBeChecked();
  await section.getByRole('button', { name: 'Test senden' }).click();
  await expect.poll(() => pushesTo(device.endpoint).length, { timeout: 10_000 }).toBe(1);
  expect(pushesTo(device.endpoint)[0]).toMatchObject({ title: 'Mitteilungen funktionieren', url: '/profile' });

  await section.getByLabel('Uhrzeit').selectOption('6');
  await expect(bea.page.getByText('Gespeichert', { exact: true })).toBeVisible();
  await bea.page.goto('/profile');
  await expect(bea.page.getByRole('button', { name: /^Mitteilung am Morgen Täglich um 06:00/ })).toBeVisible();
  await expect(sheet(bea.page)).toHaveCount(0);
  await bea.context.close();
});
