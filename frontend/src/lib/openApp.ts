/**
 * The address a pane, a row of Tasks or the list of apps opens. In a browser tab it carries `from=home`: the app then
 * shows a way back to its configured overview, for as long as the tab stays in the app.
 *
 * Not in the installed app: on a phone it opens other apps in a browser window of its own, whose
 * "Done" already leads back. A link back from there would load the overview in that window,
 * logged out (the installed app and the browser keep their cookies apart).
 */
export function appHref(url: string): string {
  if (installed()) return url;
  const address = new URL(url);
  address.searchParams.set('from', 'home');
  return address.toString();
}

function installed(): boolean {
  const ios = (globalThis.navigator as (Navigator & { standalone?: boolean }) | undefined)?.standalone === true;
  return ios || (globalThis.matchMedia?.('(display-mode: standalone)').matches ?? false);
}
