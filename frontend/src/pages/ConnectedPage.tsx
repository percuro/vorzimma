import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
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
  const client = useQueryClient();
  const { toast } = useFeedback();
  const changed = useKeyChanged();
  // A query, not an effect: asked once, however often React renders the page
  const done = useQuery({ queryKey: CONNECTED, queryFn: finishConnection, retry: false, staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false });

  useEffect(() => {
    if (!done.isSuccess) return;
    client.removeQueries({ queryKey: CONNECTED });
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
