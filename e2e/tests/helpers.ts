import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';

/** The product name, from the same file the app is built with. */
export const APP_NAME = (JSON.parse(readFileSync(join(import.meta.dirname, '../../brand.json'), 'utf8')) as { name: string }).name;

let counter = 0;

/** Unique name per test run, so tests never see each other's data. */
export function uniqueName(prefix: string): string {
  counter += 1;
  return `${prefix} ${Date.now().toString(36)}${counter}`;
}

async function created<T>(response: Awaited<ReturnType<APIRequestContext['post']>>): Promise<T> {
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()) as T;
}

export const OTHER_PASSWORD = 'e2e-password-456';

/** A one-time link to create an account on the instance (PUBLIC_URL/invite#<token>). */
export async function invitation(request: APIRequestContext, note = uniqueName('für')) {
  return created<{ url: string; expires_at: string }>(await request.post('/api/v1/admin/invitations', { data: { note } }));
}

/** A fresh browser without the e2e account's session. */
export async function anonymousPage(browser: Browser) {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, locale: 'de-AT' });
  return { context, page: await context.newPage() };
}

/** Fills the account form of the invitation and registration pages. */
export async function fillAccount(page: Page, name: string, username: string) {
  await page.getByLabel('Dein Name').fill(name);
  await page.getByLabel('Benutzername').fill(username);
  await page.getByLabel('Passwort (mind. 12 Zeichen)').fill(OTHER_PASSWORD);
  await page.getByLabel('Passwort wiederholen').fill(OTHER_PASSWORD);
}

export function uniqueUsername(): string {
  return uniqueName('user').replace(' ', '-').toLowerCase();
}

/** Registers a second person through an invitation link in a separate browser context. */
export async function joinByInvite(browser: Browser, request: APIRequestContext, name: string) {
  const invite = await invitation(request);
  const { context, page } = await anonymousPage(browser);
  const username = uniqueUsername();
  await page.goto(invite.url);
  await fillAccount(page, name, username);
  await page.getByRole('button', { name: 'Zugang anlegen' }).click();
  await expect(page.getByRole('link', { name: 'Profil', exact: true })).toBeVisible();
  // WebKit reports the change of address a moment later; a goto() right now would run into it
  await page.waitForURL((url) => url.pathname === '/');
  return { context, page, username };
}

/** Confirms the app's own confirmation dialog (it replaces window.confirm). */
export async function confirmDialog(page: Page, button: string | RegExp) {
  // A sheet below it is a dialog too
  const dialog = page.locator('dialog.dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: button }).click();
  await expect(dialog).toBeHidden();
}

/** The sheet that is open over the page: a setting, a person, an app, the details behind a tile. */
export const sheet = (page: Page) => page.locator('dialog.sheet');

/** Taps a row of the profile or the administration, found by its name; the sheet it opens. */
export async function openSetting(page: Page, name: string | RegExp) {
  await page.getByRole('main').getByRole('listitem').getByRole('button', { name }).first().click();
  await expect(sheet(page)).toBeVisible();
  return sheet(page);
}

export async function closeSheet(page: Page) {
  await sheet(page).getByRole('button', { name: 'Schließen' }).click();
  await expect(sheet(page)).toHaveCount(0);
}

/**
 * Mails of the instance, written as files when it runs with MAIL_DIR (see docs/development.md).
 * E2E_MAIL_DIR is that directory as seen from the tests; without it, mail tests are skipped.
 */
export const MAIL_DIR = process.env.E2E_MAIL_DIR;

export interface Mail {
  to: string;
  subject: string;
  body: string;
  link: string | null;
}

function decodeQuotedPrintable(text: string): string {
  const bytes = text.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/g, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
  return Buffer.from(bytes, 'latin1').toString('utf8');
}

/** Header values like "=?utf-8?q?f=C3=BCr?=" (RFC 2047). */
function decodeHeader(value: string): string {
  return value
    .replace(/\?=\s+=\?/g, '?==?')
    .replace(/=\?utf-8\?([qb])\?(.*?)\?=/gi, (_, kind: string, text: string) =>
      kind.toLowerCase() === 'b'
        ? Buffer.from(text, 'base64').toString('utf8')
        : decodeQuotedPrintable(text.replace(/_/g, ' ')),
    );
}

export function mailsTo(address: string): Mail[] {
  if (!MAIL_DIR) return [];
  return readdirSync(MAIL_DIR)
    .filter((name) => name.endsWith('.eml'))
    .sort()
    .map((name) => {
      const raw = readFileSync(join(MAIL_DIR, name), 'utf8');
      const [folded, ...rest] = raw.split(/\r?\n\r?\n/);
      const head = folded.replace(/\r?\n[ \t]+/g, ' ');
      const header = (key: string) => decodeHeader(head.match(new RegExp(`^${key}: (.*)$`, 'mi'))?.[1].trim() ?? '');
      const body = decodeQuotedPrintable(rest.join('\n\n'));
      return { to: header('To'), subject: header('Subject'), body, link: body.match(/https?:\/\/\S+\/invite#[A-Za-z0-9_-]+/)?.[0] ?? null };
    })
    .filter((mail) => mail.to === address);
}

/** Waits for the next mail to an address (after `seen` earlier ones). */
export async function nextMail(address: string, seen = 0): Promise<Mail> {
  await expect.poll(() => mailsTo(address).length, { timeout: 10_000 }).toBeGreaterThan(seen);
  return mailsTo(address)[seen];
}

export function uniqueEmail(): string {
  return `${uniqueUsername()}@example.org`;
}

/**
 * Push notifications of the instance, written as JSON files when it runs with PUSH_DIR.
 * E2E_PUSH_DIR is that directory as seen from the tests; without it, those tests are skipped.
 */
export const PUSH_DIR = process.env.E2E_PUSH_DIR;

export interface PushMessage {
  endpoint: string;
  title: string;
  body: string;
  url: string;
  tag: string;
}

export function pushesTo(endpoint: string): PushMessage[] {
  if (!PUSH_DIR) return [];
  return readdirSync(PUSH_DIR)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => readFileSync(join(PUSH_DIR, name), 'utf8'))
    // The server may still be writing the newest one: the next look finds it whole
    .filter((text) => text.trimEnd().endsWith('}'))
    .map((text) => JSON.parse(text) as PushMessage)
    .filter((message) => message.endpoint === endpoint);
}

/** What a browser hands to the server when subscribing, with keys that encrypt correctly. */
export function fakePushSubscription(name: string) {
  const { publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = publicKey.export({ format: 'jwk' });
  const point = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, 'base64url'), Buffer.from(jwk.y!, 'base64url')]);
  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/e2e-${name}-${Date.now().toString(36)}`,
    keys: { p256dh: point.toString('base64url'), auth: randomBytes(16).toString('base64url') },
    locale: 'de',
  };
}

export const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** WCAG 2.2 AA violations of what the page shows now, as "label: rule (count) first element". */
export async function axeViolations(page: Page, label: string): Promise<string[]> {
  // From the top: content scrolled under the sticky top bar would count as covered by its buttons
  await page.evaluate(() => window.scrollTo(0, 0));
  // What is still fading in has less contrast than it will have in a moment. Not for long: inside a closed
  // <details> an animation stands still and never ends
  await page.evaluate(async () => {
    const short = document.getAnimations().filter(({ effect }) =>
      Number(effect?.getComputedTiming().endTime) < 2000 && (effect as KeyframeEffect).target?.checkVisibility());
    const ended = Promise.allSettled(short.map((one) => one.finished));
    await Promise.race([ended, new Promise((resolve) => setTimeout(resolve, 2000))]);
  });
  const result = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  return result.violations.map((v) => `${label}: ${v.id} (${v.nodes.length}) ${v.nodes[0].target.join(' ')}`);
}

// --- The apps of the overview: stand-ins from e2e/stubs/apps.py -------------------------------

/** Where the stand-ins run (pomale on this port, kochma on the next, a slow app on the one after). */
export const APPS = process.env.E2E_APPS;

export const KEYS = {
  pomaleErika: 'pm_e2e-erika-0001',
  pomaleSam: 'pm_e2e-sam-0002',
  // May only read
  pomaleRead: 'pm_e2e-erika-read',
  kochmaRead: 'ak_e2e-household-read',
  kochma: 'ak_e2e-household-01',
  kochmaGroup: 3,
  machma: 'ak_e2e-chores-01',
  // May also tick off
  machmaTick: 'ak_e2e-chores-tick',
  machmaGroup: 2,
  rennma: 'ak_e2e-training-erika-01',
  leistma: 'ak_e2e-money-erika-01',
  teilma: 'ak_e2e-shared-erika-01',
  fahrmaErika: 'ak_e2e-car-erika-01',
  fahrmaSam: 'ak_e2e-car-sam-02',
  fahrmaGroup: 5,
  calendar: 'e2e-calendar-01',
};

/** 0 pomale, 1 kochma, 2 a slow app, 3 machma, 4 fahrma, 5 a calendar, 6 rennma, 7 leistma, 8 teilma */
export function appUrl(offset: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8): string {
  const url = new URL(APPS!);
  url.port = String(Number(url.port) + offset);
  return url.origin;
}

/** The address of the stand-in for a calendar; what follows `token=` must never come back from the server. */
export const calendarUrl = () => `${appUrl(5)}/calendar.ics?token=${KEYS.calendar}`;

export interface AdminApp {
  id: number;
  kind: string;
  name: string;
  public_url: string;
}

/** Removes every app and takes back every tick, so each test starts from an empty overview. */
export async function removeApps(request: APIRequestContext) {
  const apps = (await (await request.get('/api/v1/admin/apps')).json()) as AdminApp[];
  for (const app of apps) expect((await request.delete(`/api/v1/admin/apps/${app.id}`)).status()).toBe(204);
  if (APPS) for (const offset of [0, 1, 3, 4, 6, 7, 8] as const) expect((await request.put(`${appUrl(offset)}/_e2e`, { data: { reset: true }, headers: { Origin: '' } })).status()).toBe(200);
}

export async function addApp(request: APIRequestContext, data: Record<string, unknown>) {
  return created<AdminApp>(await request.post('/api/v1/admin/apps', { data }));
}

/** kochma with its household key, and pomale with the e2e account's own key. */
export async function addBothApps(request: APIRequestContext) {
  const kochma = await addApp(request, { kind: 'kochma', name: 'kochma', public_url: appUrl(1), group_id: KEYS.kochmaGroup });
  expect((await request.put(`/api/v1/admin/apps/${kochma.id}/key`, { data: { key: KEYS.kochma } })).status()).toBe(200);
  const pomale = await addApp(request, { kind: 'pomale', name: 'pomale', public_url: appUrl(0) });
  expect((await request.put(`/api/v1/account/keys/${pomale.id}`, { data: { key: KEYS.pomaleErika } })).status()).toBe(200);
  return { kochma, pomale };
}

type Connectable = 0 | 1 | 3 | 4 | 6 | 7 | 8;

/** A stand-in reports a version that can be connected, until the next reset. */
export async function makeConnectable(request: APIRequestContext, offset: Connectable) {
  expect((await request.put(`${appUrl(offset)}/_e2e`, { data: { connect: true }, headers: { Origin: '' } })).status()).toBe(200);
}

/** It reports one that can also be asked to let somebody new in. */
export async function makeInviting(request: APIRequestContext, offset: Connectable) {
  expect((await request.put(`${appUrl(offset)}/_e2e`, { data: { invite: true }, headers: { Origin: '' } })).status()).toBe(200);
}

/** Connects an app as the person of `request`: what the profile and the app's page do, without their pages (connect.spec.ts looks at those). */
export async function connect(request: APIRequestContext, offset: Connectable, id: number) {
  await makeConnectable(request, offset);
  const started = await request.post(`/api/v1/account/keys/${id}/connect`);
  expect(started.status()).toBe(200);
  const asked = new URLSearchParams(new URL(((await started.json()) as { url: string }).url).hash.slice(1));
  const confirmed = await request.post(`${appUrl(offset)}/api/v1/connect`, {
    data: { state: asked.get('state'), code_challenge: asked.get('code_challenge'), scopes: asked.get('scopes')!.split(',') }, headers: { Origin: '' },
  });
  expect(confirmed.status()).toBe(200);
  const back = new URLSearchParams(new URL(((await confirmed.json()) as { redirect_to: string }).redirect_to).hash.slice(1));
  expect((await request.post('/api/v1/account/keys/connected', { data: { state: back.get('state'), code: back.get('code') } })).status()).toBe(200);
}

/** Lets a stand-in answer 503 (down) or normally again. */
export async function switchApp(request: APIRequestContext, offset: 0 | 1 | 3, down: boolean) {
  const response = await request.put(`${appUrl(offset)}/_e2e`, { data: { down }, headers: { Origin: '' } });
  expect(response.status()).toBe(200);
}

/** Set by CI (and local runs) when Dex runs next to the instance; see e2e/oidc/dex.yaml. */
export const OIDC = process.env.E2E_OIDC === '1';
export const ADMIN_PASSWORD = process.env.E2E_PASSWORD ?? 'e2e-password-123';
const DEX_PASSWORD = 'password';

/** Log in on Dex's own page; the browser then returns to the app. */
export async function dexLogin(page: Page, email: string) {
  await page.locator('#login').fill(email);
  await page.locator('#password').fill(DEX_PASSWORD);
  await page.locator('#submit-login').click();
}

/**
 * Both projects (chromium, webkit) run the same tests against the same Dex users:
 * remove accounts that earlier runs linked, and the e2e account's own link.
 */
export async function forgetProviderAccounts(admin: APIRequestContext) {
  const me = (await (await admin.get('/api/v1/auth/me')).json()) as { id: number };
  const users = (await (await admin.get('/api/v1/admin/users')).json()) as { id: number; oidc_linked?: boolean }[];
  for (const user of users.filter((u) => u.oidc_linked)) {
    const response = user.id === me.id
      ? await admin.delete('/api/v1/account/oidc', { data: { password: ADMIN_PASSWORD } })
      : await admin.delete(`/api/v1/admin/users/${user.id}`);
    expect(response.status(), await response.text()).toBe(204);
  }
}

/** Joins through an invitation, with the account at Dex instead of a password. */
export async function joinWithDex(browser: Browser, request: APIRequestContext, email: string) {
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
