import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { askToConnect, failures, newChain, nextInChain, saveChain, type ChainApp } from '../lib/chain';

/** Leaves for an app, or for several one after the other; each sends the person back to /connected. */
export function useConnect() {
  const leave = useMutation({
    mutationFn: ({ apps, invite, back, ownAccess }: { apps: ChainApp[]; invite?: boolean; back?: string; ownAccess?: boolean }) => {
      if (back) return nextInChain(newChain(apps, { invite, back }));
      // Only this one, and back to the profile
      saveChain(null);
      return askToConnect(apps[0].id, ownAccess ? { own_access: true } : {});
    },
    onSuccess: (url) => {
      if (url) window.location.assign(url);
    },
  });
  // Why apps were passed over on the way that ended here: said once, then forgotten
  const [before] = useState(failures);
  useEffect(() => {
    if (Object.keys(before).length > 0) saveChain(null);
  }, [before]);
  const { reset } = leave;
  // Back with the browser's button: the page is the one that was left, with its buttons still busy
  useEffect(() => {
    const shown = (event: PageTransitionEvent) => {
      if (event.persisted) reset();
    };
    window.addEventListener('pageshow', shown);
    return () => window.removeEventListener('pageshow', shown);
  }, [reset]);
  return {
    leave: leave.mutate,
    /** Stays busy while the browser leaves the page */
    busy: leave.isPending || !!leave.data,
    error: leave.error,
    /** Why an app was passed over, by its number; also when none could be asked and the browser never left */
    failed: leave.isSuccess && leave.data === null ? { ...before, ...failures() } : before,
  };
}
