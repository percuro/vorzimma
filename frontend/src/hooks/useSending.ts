import { useState } from 'react';

/** What a form sends, one at a time. `onDone` only follows what the app took: anything else stays there to be put right. */
export function useSending(onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const send = async (write: () => Promise<object | null>) => {
    if (busy) return;
    setBusy(true);
    if (await write()) onDone();
    else setBusy(false);
  };
  return [busy, send] as const;
}
