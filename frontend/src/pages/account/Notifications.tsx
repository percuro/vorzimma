import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useFeedback } from '../../components/feedback-context';
import { queryState } from '../../components/queryState';
import { useApps } from '../../hooks/useApps';
import { useMeta } from '../../hooks/useMeta';
import { NOTIFICATIONS_KEY, useNotifications } from '../../hooks/useNotifications';
import { useI18n, useT } from '../../i18n';
import { notificationProblem, useNotificationsT } from '../../i18n/notifications';
import { apiFetch } from '../../lib/api';
import { pushSupport, subscribe, unsubscribe } from '../../lib/push';
import type { NotificationsState } from '../../lib/types';

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

/** The message in the morning: whether this device gets it, and when it comes (for every device of the account). */
export function Notifications() {
  const t = useT();
  const n = useNotificationsT();
  const { lang } = useI18n();
  const { toast } = useFeedback();
  const queryClient = useQueryClient();
  const vapidKey = useMeta().data?.vapid_public_key ?? null;
  const state = useNotifications();
  const reminds = useApps().data?.some((app) => app.kind === 'machma');
  const support = pushSupport();
  const [problem, setProblem] = useState('');
  const failed = (error: unknown) => setProblem(notificationProblem(error, n));
  const keep = (data: NotificationsState) => queryClient.setQueryData(NOTIFICATIONS_KEY, data);

  const toggle = useMutation({
    mutationFn: async (on: boolean): Promise<NotificationsState | null> => {
      if (on) return subscribe(vapidKey!, lang);
      await unsubscribe();
      return null;
    },
    onMutate: () => setProblem(''),
    onSuccess: (data, on) => {
      if (data) keep(data);
      else void queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY });
      toast(on ? n.on : n.off);
    },
    onError: failed,
  });
  const save = useMutation({
    mutationFn: (hour: number) => apiFetch<NotificationsState>('/v1/account/notifications', { method: 'PUT', body: JSON.stringify({ hour }) }),
    onMutate: () => setProblem(''),
    onSuccess: (data) => {
      keep(data);
      toast(t.common.saved);
    },
    onError: failed,
  });
  const test = useMutation({
    mutationFn: () => apiFetch<void>('/v1/account/push-test', { method: 'POST' }),
    onMutate: () => setProblem(''),
    onSuccess: () => toast(n.testSent),
    onError: failed,
  });

  const data = state.data;
  if (!data) return queryState([state], false);
  const others = data.devices - (data.this_device ? 1 : 0);
  const blocked = support === 'supported' && Notification.permission === 'denied';
  return (
    <div className="form">
      {support === 'supported' ? (
        <label className="check">
          <input type="checkbox" checked={data.this_device} disabled={toggle.isPending} onChange={(e) => toggle.mutate(e.target.checked)} />
          <span>{n.thisDevice}<span className="hint">{n.thisDeviceHint}</span></span>
        </label>
      ) : (
        <p className="notice m-0">{support === 'install-first' ? n.installFirst : n.unsupported}</p>
      )}
      {blocked && !data.this_device && !problem && <p className="notice m-0">{n.blocked}</p>}
      {others > 0 && <p className="subtle small m-0">{n.otherDevices(others)}</p>}
      {problem && <p className="error m-0" role="alert">{problem}</p>}
      {data.devices > 0 && (
        <label className="field">
          <span>{n.time}</span>
          {/* What was just chosen shows at once, until the server has answered */}
          <select value={save.isPending ? save.variables : data.hour} onChange={(e) => save.mutate(Number(e.target.value))}>
            {HOURS.map((hour) => <option key={hour} value={hour}>{n.hour(hour)}</option>)}
          </select>
          {others > 0 && <span className="hint">{n.timeHint}</span>}
        </label>
      )}
      {data.devices > 0 && reminds && <p className="subtle small m-0">{n.machma}</p>}
      {data.this_device && <button type="button" className="button" onClick={() => test.mutate()} disabled={test.isPending}>{n.test}</button>}
    </div>
  );
}
