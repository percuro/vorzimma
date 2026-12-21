import { expect, test } from '@playwright/test';
import { addApp, appUrl, APPS, axeViolations, KEYS, removeApps } from './helpers';

test('the administration says whether each app answers, and in which version', async ({ page, request }) => {
  test.skip(!APPS, 'needs the stand-ins for the apps');
  await removeApps(request);
  const provider = ((await (await request.get('/api/v1/meta')).json()) as { oidc: { label: string } | null }).oidc;
  await addApp(request, { kind: 'kochma', name: 'kochma', public_url: appUrl(1), group_id: KEYS.kochmaGroup });
  // The stand-in for machma reports a version from before it could log in at the provider
  await addApp(request, { kind: 'machma', name: 'machma', public_url: appUrl(3), group_id: KEYS.machmaGroup, pass_login: !!provider });
  await addApp(request, { kind: 'pomale', name: 'langsam', public_url: appUrl(2) });
  // Nothing listens there
  await addApp(request, { kind: 'fahrma', name: 'abgeschaltet', public_url: 'https://fahrma.example.org', internal_url: 'http://127.0.0.1:5699' });

  await page.goto('/admin');
  await page.getByRole('tab', { name: 'Apps' }).click();
  const row = (name: string) => page.getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) });
  await expect(row('kochma')).toContainText('Erreichbar · Version 1.4.0');
  await expect(row('machma')).toContainText('Erreichbar · Version 0.1.0-rc.1');
  await expect(row('abgeschaltet')).toContainText('Nicht erreichbar: keine Verbindung, oder die App meldet einen Fehler.');
  // The slow one is given three seconds; the others did not wait for it
  await expect(row('langsam')).toContainText('Nicht erreichbar: keine Antwort in drei Sekunden.', { timeout: 10_000 });
  if (provider) {
    await expect(row('machma')).toContainText(`machma 0.1.0-rc.1 kann die Anmeldung über ${provider.label} noch nicht übernehmen; das geht ab Version 0.1.0-rc.2.`);
    await expect(row('kochma')).not.toContainText('noch nicht übernehmen');
  }
  expect(await axeViolations(page, 'the apps with their state')).toEqual([]);
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await axeViolations(page, 'the apps with their state, dark')).toEqual([]);
  await removeApps(request);
});
