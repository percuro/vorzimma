import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { addApp, addBothApps, anonymousPage, appUrl, APPS, axeViolations, calendarUrl, confirmDialog, KEYS, openSetting, removeApps, sheet, uniqueName } from './helpers';

// The screen on the wall: a link for one device, no account, food, tasks and appointments in large type

interface Code { display: { id: number; name: string }; url: string; code: string }

/** Everything the wall can show, and an app it leaves out: habits are for one person alone. */
async function household(request: APIRequestContext) {
  await removeApps(request);
  if (!APPS) return;
  await addBothApps(request);
  const machma = await addApp(request, { kind: 'machma', name: 'machma', public_url: appUrl(3), group_id: KEYS.machmaGroup });
  expect((await request.put(`/api/v1/admin/apps/${machma.id}/key`, { data: { key: KEYS.machmaTick } })).status()).toBe(200);
  await addApp(request, { kind: 'calendar', name: 'Familie', address: calendarUrl() });
}

async function addDisplay(request: APIRequestContext): Promise<Code> {
  const response = await request.post('/api/v1/admin/displays', { data: { name: uniqueName('Wand') } });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()) as Code;
}

/** Path and fragment of the link: the tests' browser knows the instance by its own address. */
const pathOf = (url: string) => new URL(url).pathname + new URL(url).hash;

async function letIn(page: Page, code: Code) {
  await page.goto(pathOf(code.url));
  await page.getByRole('button', { name: 'Auf diesem Gerät anzeigen' }).click();
  await expect(page.locator('main.wall')).toBeVisible();
}

test.afterEach(async ({ request }) => {
  for (const { id } of (await (await request.get('/api/v1/admin/displays')).json()) as { id: number }[]) await request.delete(`/api/v1/admin/displays/${id}`);
});

test('a display is set up with a link and taken down again', async ({ browser, page, request }) => {
  await household(request);
  const name = uniqueName('Küche');
  await page.goto('/admin');
  await page.getByRole('button', { name: 'Anzeige hinzufügen' }).click();
  await sheet(page).getByLabel('Wo hängt sie?').fill(name);
  await sheet(page).getByRole('button', { name: 'Link erstellen' }).click();
  const link = await sheet(page).getByLabel('Link für das Gerät').inputValue();
  expect(link).toContain('/display#');

  // The device has no account. Opening the link does not use it up, the tap does
  const wall = await anonymousPage(browser);
  await wall.page.goto(pathOf(link));
  await expect(wall.page.getByRole('heading', { name: 'Anzeige für die Wand' })).toBeVisible();
  await wall.page.goto('about:blank');
  await wall.page.goto(pathOf(link));
  await wall.page.getByRole('button', { name: 'Auf diesem Gerät anzeigen' }).click();
  await expect(wall.page.locator('main.wall')).toBeVisible();
  expect(new URL(wall.page.url()).hash).toBe('');
  if (APPS) {
    await expect(wall.page.getByRole('region', { name: 'Essen' })).toContainText('Gulasch');
    await expect(wall.page.getByRole('region', { name: 'Aufgaben' })).toContainText('Müll hinaustragen');
    await expect(wall.page.getByRole('region')).toHaveCount(4);
    await expect(wall.page.getByText('Lesen')).toHaveCount(0);
  }
  // Nothing to press, and no way into the rest of the app
  await expect(wall.page.locator('a, button, input')).toHaveCount(0);
  expect((await wall.context.request.get('/api/v1/today')).status()).toBe(401);
  await wall.page.reload();
  await expect(wall.page.locator('main.wall')).toBeVisible();

  // The link is good for one device only
  const second = await anonymousPage(browser);
  await second.page.goto(pathOf(link));
  await second.page.getByRole('button', { name: 'Auf diesem Gerät anzeigen' }).click();
  await expect(second.page.getByRole('alert')).toContainText('Dieser Code ist falsch, abgelaufen oder schon verwendet.');
  await second.context.close();

  await page.goto('/admin');
  const details = await openSetting(page, new RegExp(`^${name}`));
  await expect(details).toContainText('Zuletzt gesehen');
  await details.getByRole('button', { name: 'Anzeige entfernen' }).click();
  await confirmDialog(page, 'Entfernen');
  await expect(page.getByRole('status').filter({ hasText: 'ist entfernt' })).toBeVisible();
  await expect(page.locator('main').getByText(name)).toHaveCount(0);
  await wall.page.reload();
  await expect(wall.page.getByLabel('Code')).toBeVisible();
  await wall.context.close();
});

test('a code can be typed in by hand, and a new one takes the place of the device', async ({ browser, request }) => {
  await household(request);
  const made = await addDisplay(request);
  const first = await anonymousPage(browser);
  await first.page.goto('/display');
  await first.page.getByLabel('Code').fill('2222-2222-2222');
  await first.page.getByRole('button', { name: 'Auf diesem Gerät anzeigen' }).click();
  await expect(first.page.getByRole('alert')).toBeVisible();
  // Small letters and spaces are no mistake
  await first.page.getByLabel('Code').fill(made.code.toLowerCase().replaceAll('-', ' '));
  await first.page.getByRole('button', { name: 'Auf diesem Gerät anzeigen' }).click();
  await expect(first.page.locator('main.wall')).toBeVisible();

  const renewed = await request.post(`/api/v1/admin/displays/${made.display.id}/code`);
  // Until another device has used it, the one on the wall stays
  await first.page.reload();
  await expect(first.page.locator('main.wall')).toBeVisible();
  const second = await anonymousPage(browser);
  await letIn(second.page, (await renewed.json()) as Code);
  await first.page.reload();
  await expect(first.page.getByLabel('Code')).toBeVisible();
  await first.context.close();
  await second.context.close();
});

test('the wall keeps the last state without a connection, goes dark at night and turns the page at midnight', async ({ browser, request }) => {
  test.skip(!APPS, 'E2E_APPS is not set: no stand-ins for the apps');
  await household(request);
  const { context, page } = await anonymousPage(browser);
  await page.clock.install({ time: new Date(new Date().setUTCHours(21, 50, 0, 0)) });
  await letIn(page, await addDisplay(request));
  await expect(page.locator('main.wall')).not.toHaveClass(/night/);
  await context.route('**/api/v1/display', (route) => route.abort());
  await page.clock.runFor('15:00');
  await expect(page.locator('main.wall')).toHaveClass(/night/);
  await expect(page.locator('.clock')).toHaveText('22:05');
  await expect(page.getByRole('region', { name: 'Essen' })).toContainText('Gulasch');
  await expect(page.locator('.foot')).toContainText('Stand: 21:50');
  // What was today is not shown as tomorrow's
  await page.clock.runFor('02:00:00');
  await expect(page.locator('.clock')).toHaveText('00:05');
  await expect(page.locator('main.wall')).not.toContainText('Müll hinaustragen');
  await context.close();
});

for (const scheme of ['light', 'dark'] as const) {
  test(`the wall and the way in without violations in the ${scheme} scheme, and within the window`, async ({ browser, page, request }) => {
    await household(request);
    const found: string[] = [];
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await page.goto('/admin?open=wall');
    await expect(sheet(page)).toBeVisible();
    found.push(...(await axeViolations(page, 'the form')));
    await sheet(page).getByLabel('Wo hängt sie?').fill(uniqueName('Flur'));
    await sheet(page).getByRole('button', { name: 'Link erstellen' }).click();
    await expect(sheet(page).getByLabel('Link für das Gerät')).toBeVisible();
    found.push(...(await axeViolations(page, 'the link')));
    const made = await addDisplay(request);
    await page.goto(`/admin?open=display-${made.display.id}`);
    await expect(sheet(page)).toBeVisible();
    found.push(...(await axeViolations(page, 'the details')));

    const wall = await anonymousPage(browser);
    await wall.page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await wall.page.goto('/display');
    await expect(wall.page.getByLabel('Code')).toBeVisible();
    found.push(...(await axeViolations(wall.page, 'the way in')));
    await letIn(wall.page, made);
    const folder = process.env.E2E_SHOTS;
    for (const [name, width, height] of [['tablet', 1280, 800], ['upright', 800, 1280], ['television', 1920, 1080], ['phone', 390, 844]] as const) {
      await wall.page.setViewportSize({ width, height });
      found.push(...(await axeViolations(wall.page, name)));
      expect(await wall.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), name).toBeLessThanOrEqual(0);
      if (folder) await wall.page.screenshot({ path: `${folder}/${test.info().project.name}-wall-${name}-${scheme}.png`, fullPage: true });
    }
    await wall.context.close();
    expect(found).toEqual([]);
  });
}
