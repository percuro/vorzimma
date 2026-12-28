import { createHash, randomBytes } from 'node:crypto';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import {
  addBothApps,
  anonymousPage,
  APPS,
  axeViolations,
  closeSheet,
  confirmDialog,
  dexLogin,
  forgetProviderAccounts,
  joinByInvite,
  joinWithDex,
  OIDC,
  openSetting,
  OTHER_PASSWORD,
  removeApps,
  sheet,
  uniqueName,
} from './helpers';

// vorzimma as a login provider for other apps (LOGIN_PROVIDER=on). The rules of the protocol have their
// tests in backend/tests/test_provider.py; here it is the way of a person through the browser

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:8000';

interface App { id: string; secret: string; back: string }

async function register(request: APIRequestContext, name = uniqueName('Notizen')): Promise<App & { name: string }> {
  // Any address that answers: the tests read the code from it
  const back = `${process.env.E2E_APPS ?? BASE}/api/v1/auth/oidc/callback`;
  const response = await request.post('/api/v1/admin/clients', { data: { name, redirect_uri: back } });
  expect(response.status(), await response.text()).toBe(201);
  const made = (await response.json()) as { client: { client_id: string }; client_secret: string };
  return { name, id: made.client.client_id, secret: made.client_secret, back };
}

/** What an app does when somebody wants to log in. */
function ask(app: App, more: Record<string, string> = {}) {
  const verifier = randomBytes(32).toString('base64url');
  const nonce = randomBytes(16).toString('base64url');
  const state = randomBytes(16).toString('base64url');
  const params = new URLSearchParams({
    client_id: app.id, redirect_uri: app.back, response_type: 'code', scope: 'openid profile email', state, nonce,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', ...more,
  });
  return { url: `/api/v1/oauth/authorize?${params}`, verifier, nonce, state };
}

/** Back at the app: it swaps the code and asks who it is. */
async function arrived(page: Page, request: APIRequestContext, app: App, asked: ReturnType<typeof ask>) {
  await page.waitForURL((url) => url.href.startsWith(app.back));
  const answer = new URL(page.url()).searchParams;
  expect(answer.get('state')).toBe(asked.state);
  const swapped = await request.post('/api/v1/oauth/token', {
    form: { grant_type: 'authorization_code', code: answer.get('code') ?? '', redirect_uri: app.back, code_verifier: asked.verifier, client_id: app.id, client_secret: app.secret },
  });
  expect(swapped.status(), await swapped.text()).toBe(200);
  const tokens = (await swapped.json()) as { id_token: string; access_token: string };
  const claims = JSON.parse(Buffer.from(tokens.id_token.split('.')[1], 'base64url').toString()) as { nonce: string; auth_time: number; sub: string };
  expect(claims.nonce).toBe(asked.nonce);
  const who = await request.get('/api/v1/oauth/userinfo', { headers: { Authorization: `Bearer ${tokens.access_token}` } });
  expect(who.status()).toBe(200);
  return { ...claims, ...((await who.json()) as { preferred_username: string }) };
}

test.afterEach(async ({ request }) => {
  for (const { id } of (await (await request.get('/api/v1/admin/clients')).json()) as { id: number }[]) await request.delete(`/api/v1/admin/clients/${id}`);
});

test('an app of the household gets its lines, a new secret and is taken out again', async ({ page, request }) => {
  test.skip(!APPS, 'needs the stand-ins for the apps');
  await removeApps(request);
  await addBothApps(request);
  await page.goto('/admin');
  const group = page.getByRole('region', { name: 'Anmeldung für Apps' });
  await expect(group).toContainText('einmal anmelden, überall drin');
  await group.getByRole('button', { name: 'App zur Anmeldung hinzufügen' }).click();
  expect(await axeViolations(page, 'choice')).toEqual([]);
  await sheet(page).getByRole('button', { name: /^kochma/ }).click();
  const lines = sheet(page).getByLabel('Zeilen für die App');
  await expect(lines).toHaveValue(/^OIDC_ISSUER=http.+\nOIDC_CLIENT_ID=.+\nOIDC_CLIENT_SECRET=.{40,}\nOIDC_LABEL=.+$/);
  const before = await lines.inputValue();
  expect(await axeViolations(page, 'lines')).toEqual([]);
  await closeSheet(page);

  // In the list now, and no longer among those to add
  await expect(group.getByRole('button', { name: /^kochma/ })).toContainText('Noch keine Anmeldung');
  await group.getByRole('button', { name: 'App zur Anmeldung hinzufügen' }).click();
  await expect(sheet(page).getByRole('button', { name: /^pomale/ })).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: /^kochma/ })).toHaveCount(0);
  await closeSheet(page);

  await group.getByRole('button', { name: /^kochma/ }).click();
  await expect(sheet(page).getByLabel('Adresse für die Rückkehr')).toHaveValue(/\/api\/v1\/auth\/oidc\/callback$/);
  expect(await axeViolations(page, 'details')).toEqual([]);
  await sheet(page).getByRole('button', { name: 'Neues Geheimnis' }).click();
  await confirmDialog(page, 'Neues Geheimnis');
  await expect(lines).toBeVisible();
  expect(await lines.inputValue()).not.toBe(before);
  await sheet(page).getByRole('button', { name: 'Anmeldung entfernen' }).click();
  await confirmDialog(page, 'Entfernen');
  await expect(sheet(page)).toHaveCount(0);
  await expect(group.getByRole('button', { name: /^kochma/ })).toHaveCount(0);
});

test('any other app is entered by hand', async ({ page }) => {
  const name = uniqueName('Wiki');
  await page.goto('/admin?open=signin');
  await sheet(page).getByRole('button', { name: /^Andere App/ }).click();
  await sheet(page).getByLabel('Name').fill(name);
  await sheet(page).getByLabel('Adresse für die Rückkehr').fill('https://wiki.example.org/login/back');
  await sheet(page).getByRole('button', { name: 'Zeilen erstellen' }).click();
  await expect(sheet(page).getByLabel('Zeilen für die App')).toBeVisible();
  await closeSheet(page);
  await openSetting(page, new RegExp(`^${name}`));
  await sheet(page).getByLabel('Adresse für die Rückkehr').fill('https://wiki.example.org/other');
  await sheet(page).getByRole('button', { name: 'Adresse speichern' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Die Adresse ist gespeichert' })).toBeVisible();
});

test('an app sends somebody here to log in, and the next app opens without asking', async ({ browser, request }) => {
  const { context: before, username } = await joinByInvite(browser, request, 'Nora');
  await before.close();
  const app = await register(request);
  const { context, page } = await anonymousPage(browser);
  const first = ask(app, { login_hint: username });
  await page.goto(first.url);
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
  await expect(page.getByText(`Danach geht es weiter zu ${app.name}.`)).toBeVisible();
  // The request does not stay in the address
  expect(new URL(page.url()).pathname + new URL(page.url()).hash).toBe('/signin');
  expect(await axeViolations(page, 'signin')).toEqual([]);
  await expect(page.getByLabel('Benutzername')).toHaveValue(username);
  await page.getByLabel('Passwort').fill('wrong-password-123');
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('falsch');
  await page.getByLabel('Passwort').fill(OTHER_PASSWORD);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
  const there = await arrived(page, request, app, first);
  expect(there.preferred_username).toBe(username);

  const other = await register(request);
  const second = ask(other);
  await page.goto(second.url);
  expect((await arrived(page, request, other, second)).sub).toBe(there.sub);

  // An app that wants to be sure: the password again, although somebody is logged in
  const again = ask(app, { prompt: 'login' });
  await page.goto(again.url);
  await page.getByLabel('Benutzername').fill(username);
  await page.getByLabel('Passwort').fill(OTHER_PASSWORD);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
  expect((await arrived(page, request, app, again)).auth_time).toBeGreaterThanOrEqual(there.auth_time);
  await context.close();
});

test('a login through another provider on the way still leads on to the app', async ({ browser, request }) => {
  test.skip(!OIDC, 'needs Dex: set E2E_OIDC=1');
  await forgetProviderAccounts(request);
  const { context: before, username } = await joinWithDex(browser, request, 'anna@example.org');
  await before.close();
  const app = await register(request);
  const { context, page } = await anonymousPage(browser);
  const asked = ask(app);
  await page.goto(asked.url);
  await page.getByRole('button', { name: 'Anmelden mit Dex' }).click();
  await dexLogin(page, 'anna@example.org');
  expect((await arrived(page, request, app, asked)).preferred_username).toBe(username);
  await context.close();

  // Somebody Dex knows, but nobody here: the reason stands on the page, and it can go on from there
  const stranger = await anonymousPage(browser);
  await stranger.page.goto(ask(app).url);
  await stranger.page.getByRole('button', { name: 'Anmelden mit Dex' }).click();
  await dexLogin(stranger.page, 'carla@example.org');
  await expect(stranger.page.getByRole('alert')).toContainText('gibt es hier noch keinen Zugang');
  await expect(stranger.page.getByText(`Danach geht es weiter zu ${app.name}.`)).toBeVisible();
  await stranger.context.close();
});

test('an app that is not registered gets nothing, and the page says so', async ({ page, request }) => {
  const app = await register(request);
  await page.goto(ask({ ...app, id: 'somebody-else' }).url);
  await expect(page.getByRole('heading', { name: 'Diese Anmeldung geht nicht weiter' })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('nicht eingetragen');
  expect(await axeViolations(page, 'failed')).toEqual([]);
  await page.goto(ask({ ...app, back: 'https://evil.example.org/' }).url);
  await expect(page.getByRole('alert')).toContainText('nicht die eingetragene');
  // Opened without an app
  await page.goto('/signin');
  await expect(page.getByRole('alert')).toContainText('unvollständig');
  await page.getByRole('link', { name: /^Zu / }).click();
  await expect(page.getByRole('link', { name: 'Profil', exact: true })).toBeVisible();
});
