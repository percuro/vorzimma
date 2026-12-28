import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { useFeedback } from '../components/feedback-context';
import { useKeyChanged } from '../hooks/useApps';
import { useT } from '../i18n';
import { errorText } from '../lib/api';
import { finishConnection } from '../lib/connected';

const CONNECTED = ['connected'];

/** Back from an app: the server fetches the key there, then the profile shows the connection. */
export function ConnectedPage() {
  const k = useT().keys;
  const navigate = useNavigate();
  const { toast } = useFeedback();
  const changed = useKeyChanged();
  // A query, not an effect: asked once, however often React renders the page. It is forgotten when the
  // page is left (gcTime), not before: asked again, the answer would be "nothing was connected"
  const done = useQuery({ queryKey: CONNECTED, queryFn: finishConnection, retry: false, staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false });

  useEffect(() => {
    if (!done.isSuccess) return;
    toast(done.data ? k.nowConnected(done.data.name) : k.declined);
    if (done.data) changed();
    void navigate('/profile', { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done.isSuccess]);

  if (!done.isError) return <p role="status">{k.connecting}</p>;
  return (
    <>
      <h1>{k.notConnected}</h1>
      <p role="alert">{errorText(done.error)}</p>
      <Link className="button primary" to="/profile">{k.toProfile}</Link>
    </>
  );
}
