const underway = new Map<string, Promise<unknown>>();

/** Several taps on one entry reach the app in their order, whichever is answered first. */
export function inOrder<T>(entry: string, send: () => Promise<T>): Promise<T> {
  const next = (underway.get(entry) ?? Promise.resolve()).catch(() => undefined).then(send);
  underway.set(entry, next);
  return next;
}
