import { expect, test, type Page } from '@playwright/test';
import { addApp, appUrl, APPS, axeViolations, joinByInvite, KEYS, removeApps } from './helpers';

/** The training galaxy: what rennma sends about all the years, as stars and as a list. */
test.skip(!APPS, 'the stand-ins for the apps are not running');

async function withTraining(page: Page) {
  await removeApps(page.request);
  const rennma = await addApp(page.request, { kind: 'rennma', name: 'rennma', public_url: appUrl(6) });
  expect((await page.request.put(`/api/v1/account/keys/${rennma.id}`, { data: { key: KEYS.rennma } })).status()).toBe(200);
}

/** The sum of the colours of a picture's middle: a sky without anything in it is nearly black. */
const lightOf = (page: Page, selector: string) =>
  page.locator(selector).evaluate(async (canvas: HTMLCanvasElement) => {
    // What WebGL drew is only there within the frame it was drawn in: a copy of the page would be black
    await new Promise(requestAnimationFrame);
    const copy = document.createElement('canvas');
    [copy.width, copy.height] = [40, 40];
    const context = copy.getContext('2d')!;
    context.drawImage(canvas, 0, 0, 40, 40);
    return context.getImageData(0, 0, 40, 40).data.reduce((sum, value, index) => (index % 4 === 3 ? sum : sum + value), 0);
  });

const drawable = (page: Page) => page.evaluate(() => document.createElement('canvas').getContext('webgl') !== null);

test('from the tile through the area into the galaxy and back', async ({ page }) => {
  await withTraining(page);
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Training' })).toBeVisible();
  if (await drawable(page)) {
    await expect(page.locator('.tile .mini-sky[data-drawn]')).toBeVisible();
    expect(await lightOf(page, '.tile .mini-sky')).toBeGreaterThan(20_000);
  }
  await page.getByRole('link', { name: 'Training: Einzelheiten zeigen' }).click();
  await page.getByRole('link', { name: 'Zur Trainings-Galaxie' }).click();
  await expect(page).toHaveURL('/galaxy');
  await expect(page.getByRole('heading', { level: 1, name: 'Trainings-Galaxie' })).toBeVisible();
  // The frame of the page is behind the sky and out of reach
  await expect(page.locator('.topbar')).toHaveAttribute('inert', '');
  await page.getByRole('button', { name: 'Zurück' }).click();
  await expect(page).toHaveURL('/areas/training');
  await expect(page.locator('.topbar')).not.toHaveAttribute('inert');
});

test('filters, the time, a star and its neighbours', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await withTraining(page);
  await page.goto('/galaxy');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  test.skip(!(await drawable(page)), 'this browser draws no WebGL');
  const count = page.locator('.gx-sum strong');
  const number = async () => Number((await count.innerText()).replace(/\D/g, ''));
  const all = await number();
  expect(all).toBeGreaterThan(600);

  await page.getByRole('button', { name: 'Laufen' }).click();
  const running = await number();
  expect(running).toBeLessThan(all);
  await page.getByRole('button', { name: 'sehr hart' }).click();
  expect(await number()).toBeLessThan(running);
  await page.getByRole('button', { name: 'sehr hart' }).click();
  expect(await number()).toBe(running);
  await page.getByRole('button', { name: 'Alle Sportarten' }).click();

  // Halfway through the years there were fewer
  const time = page.getByRole('slider', { name: 'Zeitpunkt' });
  await time.fill('500');
  expect(await number()).toBeLessThan(all * 0.7);
  await time.fill('1000');
  expect(await number()).toBe(all);

  // Enter picks the newest, which is today's
  await page.locator('.galaxy canvas').press('Enter');
  const card = page.locator('.gx-card');
  await expect(card.getByRole('heading', { name: 'Kraft' })).toBeVisible();
  await expect(card.getByText('Intensität: mittel')).toBeVisible();
  await expect(card.getByRole('link', { name: 'rennma öffnen' })).toHaveAttribute('href', /\/activities\/2512\?/);
  await expect(card.getByRole('button', { name: 'Danach' })).toBeDisabled();
  await card.getByRole('button', { name: 'Davor' }).click();
  await expect(card.getByRole('link', { name: 'rennma öffnen' })).not.toHaveAttribute('href', /\/2512\?/);
  // It stands in the middle now: a tap there finds it again
  const chosen = await card.getByRole('link', { name: 'rennma öffnen' }).getAttribute('href');
  // The ring gets its new place with the next frame, and only while the card is open
  await page.evaluate(() => new Promise(requestAnimationFrame));
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  const ring = await page.locator('.gx-tags circle').evaluate((circle) => [circle.getAttribute('cx'), circle.getAttribute('cy')].map(Number));
  await page.mouse.click(ring[0], ring[1]);
  await expect(card.getByRole('link', { name: 'rennma öffnen' })).toHaveAttribute('href', chosen!);
  expect(await axeViolations(page, 'galaxy with a star')).toEqual([]);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL('/');
});

test('a finger turns it, wheel and keys zoom, the years play', async ({ page, isMobile }) => {
  await withTraining(page);
  await page.goto('/galaxy');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  test.skip(!(await drawable(page)), 'this browser draws no WebGL');
  expect(await lightOf(page, '.galaxy canvas')).toBeGreaterThan(20_000);
  const month = page.locator('.gx-tags span').first();
  // Whoever turns it while it still rises stops it there, too near for the months
  await expect(month).toHaveAttribute('style', /translate/);
  const before = await month.getAttribute('style');
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width / 2, height / 2);
  await page.mouse.down();
  await page.mouse.move(width / 2 + 90, height / 2 + 60, { steps: 6 });
  await page.mouse.up();
  await expect(month).not.toHaveAttribute('style', before!);
  await page.getByRole('button', { name: 'Ansicht von oben zeigen' }).click();
  await expect(month).toHaveCSS('opacity', /0\.[7-9]|1/);
  // From afar: without a graphics chip, as in CI, each picture from nearby takes seconds
  await page.getByRole('button', { name: 'Zeitraffer abspielen' }).click();
  await expect(page.getByRole('button', { name: 'Zeitraffer anhalten' })).toBeVisible();
  await expect.poll(async () => Number(await page.getByRole('slider', { name: 'Zeitpunkt' }).inputValue())).toBeLessThan(900);
  await page.getByRole('button', { name: 'Zeitraffer anhalten' }).click();
  await expect(page.getByRole('button', { name: 'Zeitraffer abspielen' })).toBeVisible();
  // Near enough the months give way to the years
  await page.mouse.move(width / 2, height / 2);
  // A phone has no wheel
  if (isMobile) for (let times = 0; times < 4; times += 1) await page.locator('.galaxy canvas').press('+');
  else await page.mouse.wheel(0, -900);
  await expect(month).toHaveCSS('opacity', '0');
});

test('the list has the same workouts and opens them in rennma', async ({ page }) => {
  await withTraining(page);
  await page.goto('/galaxy');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  if (await drawable(page)) await page.getByRole('button', { name: 'Als Liste zeigen' }).click();
  const rows = page.locator('.gx-list li');
  await expect(rows).toHaveCount(60);
  await expect(rows.first()).toContainText('Kraft, mittel');
  await expect(rows.first().getByRole('link')).toHaveAttribute('href', /\/activities\/2512\?/);
  await page.getByRole('button', { name: /Weitere zeigen/ }).click();
  await expect(rows).toHaveCount(120);
  await page.getByRole('button', { name: 'Schwimmen' }).click();
  await expect(rows).toHaveCount(60);
  await expect(rows.first()).toContainText('Schwimmen');
  expect(await axeViolations(page, 'galaxy as a list')).toEqual([]);
});

test('without the app, and without a key of their own', async ({ page, browser }) => {
  await removeApps(page.request);
  await page.goto('/galaxy');
  await expect(page.getByText('In diesem Haushalt ist keine App für das Training eingetragen.')).toBeVisible();
  await withTraining(page);
  const sam = await joinByInvite(browser, page.request, 'Sam');
  await sam.page.goto('/galaxy');
  await expect(sam.page.getByText('nicht verbunden')).toBeVisible();
  await expect(sam.page.locator('canvas')).toHaveCount(0);
  await sam.context.close();
});

// E2E_SHOTS=<folder>, as in design.spec.ts
test('pictures of the galaxy', async ({ page }) => {
  const folder = process.env.E2E_SHOTS;
  test.skip(!folder, 'E2E_SHOTS is not set');
  test.setTimeout(120_000);
  await withTraining(page);
  for (const [size, width, height] of [['phone', 390, 844], ['small', 320, 640], ['wide', 1200, 800]] as const) {
    const shot = (name: string) => page.screenshot({ path: `${folder}/${test.info().project.name}-galaxy-${name}-${size}.png` });
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    await page.waitForTimeout(1500);
    await page.locator('.tiles').screenshot({ path: `${folder}/${test.info().project.name}-galaxy-tile-${size}.png` });
    await page.getByRole('link', { name: 'Training: Einzelheiten zeigen' }).click();
    await page.waitForTimeout(1200);
    await shot('area');
    await page.getByRole('link', { name: 'Zur Trainings-Galaxie' }).click();
    await page.waitForTimeout(3000);
    await shot('tilted');
    await page.locator('.galaxy canvas').press('Enter');
    await page.locator('.gx-card').getByRole('button', { name: 'Davor' }).click();
    await page.waitForTimeout(1500);
    await shot('card');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Ansicht von oben zeigen' }).click();
    await page.getByRole('button', { name: 'Laufen' }).click();
    await page.waitForTimeout(2500);
    await shot('running');
    await page.getByRole('button', { name: 'Als Liste zeigen' }).click();
    await shot('list');
  }
});
