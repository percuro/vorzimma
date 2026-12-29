import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useFeedback } from '../components/feedback-context';
import { useKeyChanged } from '../hooks/useApps';
import { useT } from '../i18n';
import { useStepsT } from '../i18n/steps';
import { errorText } from '../lib/api';
import { nextInChain, placeInChain, readChain, withFailure, type Chain } from '../lib/chain';
import { finishConnection } from '../lib/connected';

const CONNECTED = ['connected'];

/**
 * Back from an app: the server fetches the key there. Then the profile shows the connection, or, when
 * several apps are connected in one go, the browser goes on to the next.
 */
export function ConnectedPage() {
  const k = useT().keys;
  const s = useStepsT();
  const navigate = useNavigate();
  const { toast } = useFeedback();
  const changed = useKeyChanged();
  // Read once: going on changes what is kept
  const [chain] = useState(readChain);
  // A query, not an effect: asked once, however often React renders the page. It is forgotten when the
  // page is left (gcTime), not before: asked again, the answer would be "nothing was connected"
  const done = useQuery({ queryKey: CONNECTED, queryFn: finishConnection, retry: false, staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false });

  const goOn = async (from: Chain) => {
    const url = await nextInChain(from);
    if (url) window.location.assign(url);
    else void navigate(from.back, { replace: true });
  };
  useEffect(() => {
    if (done.isPending) return;
    if (done.data) changed();
    if (chain) {
      void goOn(done.isError ? withFailure(chain, errorText(done.error)) : chain);
    } else if (done.isSuccess) {
      toast(done.data ? k.nowConnected(done.data.name) : k.declined);
      void navigate('/profile', { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done.status]);

  if (chain || !done.isError) {
    const next = !done.isPending && chain?.rest[0];
    return <p role="status">{next ? s.goingOn(next.name, placeInChain(chain!) + 1, chain!.total) : k.connecting}</p>;
  }
  return (
    <>
      <h1>{k.notConnected}</h1>
      <p role="alert">{errorText(done.error)}</p>
      <Link className="button primary" to="/profile">{k.toProfile}</Link>
    </>
  );
}
