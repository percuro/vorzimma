import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import {
  addApp,
  anonymousPage,
  APPS,
  closeSheet,
  confirmDialog,
  invitation,
  joinByInvite,
  openSetting,
  OTHER_PASSWORD,
  removeApps,
  sheet,
  uniqueUsername,
} from './helpers';

/** Set by CI (and local runs) when Dex runs next to the instance; see e2e/oidc/dex.yaml. */
const OIDC = process.env.E2E_OIDC === '1';
const ADMIN_PASSWORD = process.env.E2E_PASSWORD ?? 'e2e-password-123';
const DEX_PASSWORD = 'password';

/** Log in on Dex's own page; the browser then returns to the app. */
async function dexLogin(page: Page, email: string) {
  await page.locator('#login').fill(email);
  await page.locator('#password').fill(DEX_PASSWORD);
  await page.locator('#submit-login').click();
}

/**
 * Both projects (chromium, webkit) run the same tests against the same Dex users:
 * remove accounts that earlier runs linked, and the e2e account's own link.
 */
async function forgetProviderAccounts(admin: APIRequestContext) {
  const me = (await (await admin.get('/api/v1/auth/me')).json()) as { id: number };
  const users = (await (await admin.get('/api/v1/admin/users')).json()) as { id: number; oidc_linked?: boolean }[];
  for (const user of users.filter((u) => u.oidc_linked)) {
    const response = user.id === me.id
      ? await admin.delete('/api/v1/account/oidc', { data: { password: ADMIN_PASSWORD } })
      : await admin.delete(`/api/v1/admin/users/${user.id}`);
    expect(response.status(), await response.text()).toBe(204);
  }
}

async function joinWithDex(browser: Browser, request: APIRequestContext, email: string) {
  const invite = await invitation(request);
  const { context, page } = await anonymousPage(browser);
  const username = uniqueUsername();
  await page.goto(invite.url);
  await page.getByLabel('Dein Name').fill('Anna');
  await page.getByLabel('Benutzername').fill(username);
  await page.getByRole('button', { name: 'Weiter mit Dex' }).click();
  await dexLogin(page, email);
  await expect(page.getByRole('link', { name: 'Profil', exact: true })).toBeVisible();
  return { context, page, username };
}

test.describe('login through OIDC (Dex)', () => {
  test.skip(!OIDC, 'needs Dex: set E2E_OIDC=1');

  test.beforeEach(async ({ request }) => {
    await forgetProviderAccounts(request);
  });

  test('an invited person joins and logs in again with the provider', async ({ browser, request }) => {
    const { context, page, username } = await joinWithDex(browser, request, 'anna@example.org');
    await page.goto('/profile');
    await expect(page.getByText(`Angemeldet als @${username}`)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Anmeldung mit Dex Verknüpft als anna@example.org' })).toBeVisible();
    // No password yet: the account can set one, without a current password
    const password = await openSetting(page, 'Passwort Keines, nur mit Dex');
    await expect(password.getByText('Passwort festlegen')).toBeVisible();
    await expect(password.getByLabel('Neues Passwort')).toBeVisible();
    await expect(password.getByLabel('Aktuelles Passwort')).toHaveCount(0);
    await closeSheet(page);

    await page.getByRole('button', { name: 'Abmelden', exact: true }).click();
    await confirmDialog(page, 'Abmelden');
    await page.getByRole('button', { name: 'Anmelden mit Dex' }).click();
    await dexLogin(page, 'anna@example.org');
    await expect(page.getByRole('link', { name: 'Profil', exact: true })).toBeVisible();
    await context.close();
  });

  test('apps on the same provider open logged in, for people linked to it', async ({ browser, page, request }) => {
    test.skip(!APPS, 'needs the stand-ins for the apps');
    await removeApps(request);
    await addApp(request, { kind: 'machma', name: 'machma', public_url: 'https://machma.example.org', group_id: 7, pass_login: true });
    await addApp(request, { kind: 'fahrma', name: 'fahrma', public_url: 'https://fahrma.example.org' });

    // Linked to the provider: the marked app opens with ?via=provider, the other one as it is
    const { context, page: anna } = await joinWithDex(browser, request, 'anna@example.org');
    await anna.goto('/apps');
    const dock = anna.getByRole('navigation', { name: 'Apps' });
    const machma = 'https://machma.example.org/g/7/today?via=provider&from=home';
    await expect(dock.getByRole('link', { name: 'machma' })).toHaveAttribute('href', machma);
    // Without the household's id: the app's start
    await expect(dock.getByRole('link', { name: 'fahrma' })).toHaveAttribute('href', 'https://fahrma.example.org/?from=home');
    await anna.goto('/');
    await expect(anna.getByRole('link', { name: 'machma öffnen' }).first()).toHaveAttribute('href', machma);
    await context.close();

    // The e2e account logs in with its password: the app's own login page
    await page.goto('/apps');
    const own = page.getByRole('navigation', { name: 'Apps' });
    await expect(own.getByRole('link', { name: 'machma' })).toHaveAttribute('href', 'https://machma.example.org/g/7/today?from=home');
    await removeApps(request);
  });

  test('the e2e account links and unlinks the provider', async ({ page }) => {
    await page.goto('/profile');
    const section = await openSetting(page, 'Anmeldung mit Dex Nicht verknüpft');
    await section.getByLabel('Dein Passwort zum Verknüpfen').fill(ADMIN_PASSWORD);
    await section.getByRole('button', { name: 'Mit Dex verknüpfen' }).click();
    await dexLogin(page, 'ben@example.org');
    await expect(page.getByRole('status').filter({ hasText: 'jetzt mit Dex verknüpft' })).toBeVisible();
    await expect(section.getByText('Verknüpft mit Dex als ben@example.org.')).toBeVisible();

    await page.goto('/admin');
    await openSetting(page, /@e2e /);
    await expect(sheet(page).getByText('mit Passwort, mit Dex')).toBeVisible();

    await page.goto('/profile');
    await openSetting(page, 'Anmeldung mit Dex Verknüpft als ben@example.org');
    await section.getByLabel('Dein Passwort zur Bestätigung').fill(ADMIN_PASSWORD);
    await section.getByRole('button', { name: 'Verknüpfung entfernen' }).click();
    await confirmDialog(page, 'Verknüpfung entfernen');
    await expect(section.getByText('dann kannst du dich auch dort anmelden')).toBeVisible();
  });

  test('a provider account without an account here gets a clear message', async ({ browser }) => {
    const { context, page } = await anonymousPage(browser);
    await page.goto('/');
    await page.getByRole('button', { name: 'Anmelden mit Dex' }).click();
    await dexLogin(page, 'carla@example.org');
    await expect(page.getByRole('alert')).toContainText('gibt es hier noch keinen Zugang');
    await context.close();
  });

  test('registering with the provider needs the terms', async ({ browser }) => {
    const { context, page } = await anonymousPage(browser);
    await page.goto('/register');
    await page.getByRole('button', { name: 'Registrieren mit Dex' }).click();
    await expect(page.getByRole('alert')).toContainText('Nutzungsbedingungen');
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Registrieren mit Dex' }).click();
    await dexLogin(page, 'carla@example.org');
    await expect(page.getByRole('link', { name: 'Profil', exact: true })).toBeVisible();
    await context.close();
  });
  test('a linked account removes its password and then needs the provider', async ({ browser, request }) => {
    const { context, page, username } = await joinByInvite(browser, request, 'Ben');
    await page.goto('/profile');
    const section = await openSetting(page, 'Anmeldung mit Dex Nicht verknüpft');
    await section.getByLabel('Dein Passwort zum Verknüpfen').fill(OTHER_PASSWORD);
    await section.getByRole('button', { name: 'Mit Dex verknüpfen' }).click();
    await dexLogin(page, 'ben@example.org');
    await expect(section.getByText('Verknüpft mit Dex als ben@example.org.')).toBeVisible();

    // Logged in with the password: the provider has to confirm first, then the same sheet is open again
    await closeSheet(page);
    await openSetting(page, 'Passwort Festgelegt');
    await section.getByRole('button', { name: 'Passwort entfernen' }).click();
    await confirmDialog(page, 'Passwort entfernen');
    await section.getByRole('button', { name: 'Mit Dex bestätigen' }).click();
    await dexLogin(page, 'ben@example.org');
    await expect(page.getByRole('status').filter({ hasText: 'Bestätigt' })).toBeVisible();
    await section.getByRole('button', { name: 'Passwort entfernen' }).click();
    await confirmDialog(page, 'Passwort entfernen');
    await expect(page.getByRole('status').filter({ hasText: 'Passwort entfernt' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Passwort Keines, nur mit Dex' })).toBeVisible();

    // The password no longer opens the account
    const other = await anonymousPage(browser);
    await other.page.goto('/');
    await other.page.getByLabel('Benutzername').fill(username);
    await other.page.getByLabel('Passwort').fill(OTHER_PASSWORD);
    await other.page.getByRole('button', { name: 'Anmelden', exact: true }).click();
    await expect(other.page.getByRole('alert')).toContainText('falsch');
    await other.context.close();
    await context.close();
  });
});
