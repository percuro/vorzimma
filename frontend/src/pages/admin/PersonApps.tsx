import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useFeedback } from '../../components/feedback-context';
import { queryState } from '../../components/queryState';
import { ADMIN_KEY, useInvitableApps, usePersonApps } from '../../hooks/useAdmin';
import { useT } from '../../i18n';
import { useStepsT } from '../../i18n/steps';
import { apiFetch, errorText } from '../../lib/api';
import type { AdminUser, InvitableApp, PersonApp } from '../../lib/types';
import { AppPicks } from './AppPicks';

/** Inviting somebody who has an account here already into more apps. */
export function PersonApps({ user, back, onDone }: { user: AdminUser; back: string; onDone: () => void }) {
  const apps = useInvitableApps();
  const has = usePersonApps(user.id);
  const waiting = queryState([apps, has], !!(apps.data && has.data));
  return waiting ?? <Offer user={user} apps={apps.data!} has={has.data!} back={back} onDone={onDone} />;
}

function Offer({ user, apps, has, back, onDone }: { user: AdminUser; apps: InvitableApp[]; has: PersonApp[]; back: string; onDone: () => void }) {
  const t = useT();
  const s = useStepsT();
  const { toast } = useFeedback();
  const queryClient = useQueryClient();
  const allowed = new Set(apps.filter((app) => app.allowed).map((app) => app.source_id));
  const invited = has.filter((app) => app.state === 'invited' && allowed.has(app.source_id)).map((app) => app.source_id);
  const [chosen, setChosen] = useState(invited);
  const save = useMutation({
    mutationFn: () => apiFetch<PersonApp[]>(`/v1/admin/users/${user.id}/apps`, { method: 'PUT', body: JSON.stringify({ source_ids: chosen }) }),
    onSuccess: () => {
      toast(t.common.saved);
      void queryClient.invalidateQueries({ queryKey: ADMIN_KEY });
      onDone();
    },
  });
  const settled = new Map(has.filter((app) => app.state === 'connected').map((app) => [app.source_id, s.isConnected]));
  const changed = chosen.length !== invited.length || chosen.some((id) => !invited.includes(id));
  return (
    <form
      className="form"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <AppPicks label={s.app} apps={apps} chosen={chosen} onChange={setChosen} settled={settled} back={back} />
      {save.isError && <p className="error m-0" role="alert">{errorText(save.error)}</p>}
      {allowed.size > 0 && <button type="submit" className="button primary" disabled={save.isPending || !changed}>{t.common.save}</button>}
    </form>
  );
}
