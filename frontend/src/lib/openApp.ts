/**
 * The address a pane, a row or the list of apps opens. In a browser tab it carries `from=home`: the app then
 * shows a way back to its configured overview, for as long as the tab stays in the app.
 *
 * `path` is the page of a single entry in the app (a reservation, a task, a recipe), as the server
 * built it, with a query where the entry is a sheet there (`/fixed?open=contract-3`). It takes the place
 * of the pane's page; what else the address carries (`via=provider`) stays, so the entry opens logged
 * in like the app itself.
 *
 * Not in the installed app: on a phone it opens other apps in a browser window of its own, whose
 * "Done" already leads back. A link back from there would load the overview in that window,
 * logged out (the installed app and the browser keep their cookies apart).
 */
export function appHref(url: string, path?: string | null): string {
  const address = new URL(url);
  if (path) {
    const [page, query] = path.split('?', 2);
    address.pathname = page;
    for (const [name, value] of new URLSearchParams(query)) address.searchParams.set(name, value);
  }
  if (!installed()) address.searchParams.set('from', 'home');
  // Without anything to add, the address stays as it was written (no "/" put after a bare host)
  return !path && installed() ? url : address.toString();
}

function installed(): boolean {
  const ios = (globalThis.navigator as (Navigator & { standalone?: boolean }) | undefined)?.standalone === true;
  return ios || (globalThis.matchMedia?.('(display-mode: standalone)').matches ?? false);
}
