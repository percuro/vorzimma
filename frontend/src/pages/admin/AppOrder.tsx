import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AppMark } from '../../components/AppMark';
import { ArrowDownIcon, ArrowUpIcon } from '../../components/Icons';
import { useAppsChanged } from '../../hooks/useAdmin';
import { useT } from '../../i18n';
import { apiFetch, errorText } from '../../lib/api';
import type { AdminApp } from '../../lib/types';

/** Which app comes first, one step at a time; each step counts at once. */
export function AppOrder({ apps }: { apps: AdminApp[] }) {
  const p = useT().apps;
  const changed = useAppsChanged();
  const [said, setSaid] = useState('');
  const order = useMutation({
    // Quick steps reach the server one after the other
    scope: { id: 'app-order' },
    mutationFn: (ids: number[]) => apiFetch<AdminApp[]>('/v1/admin/apps/order', { method: 'PUT', body: JSON.stringify({ ids }) }),
    onSuccess: (saved) => changed(() => saved),
  });
  // What was tapped, until the server answered
  const ids = order.isPending ? order.variables : apps.map((app) => app.id);
  const shown = ids.flatMap((id) => apps.find((app) => app.id === id) ?? []);
  const move = (index: number, by: number) => {
    const next = [...ids];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    setSaid(p.movedTo(shown[index].name, index + by + 1, ids.length));
    order.mutate(next);
  };
  return (
    <>
      <ol className="group order">
        {shown.map((app, index) => (
          <li key={app.id} className="row">
            <span className="row-icon"><AppMark kind={app.kind} /></span>
            <span className="main"><span className="title">{app.name}</span></span>
            {/* At the end a button stays reachable, so that the focus does not get lost on the way there */}
            <Step label={p.moveUp(app.name)} end={index === 0} onStep={() => move(index, -1)}><ArrowUpIcon /></Step>
            <Step label={p.moveDown(app.name)} end={index === shown.length - 1} onStep={() => move(index, 1)}><ArrowDownIcon /></Step>
          </li>
        ))}
      </ol>
      <p className="sr-only" role="status">{said}</p>
      {order.isError && <p className="error" role="alert">{errorText(order.error)}</p>}
    </>
  );
}

function Step({ label, end, onStep, children }: { label: string; end: boolean; onStep: () => void; children: React.ReactNode }) {
  return <button type="button" className="icon-button" aria-label={label} aria-disabled={end} onClick={end ? undefined : onStep}>{children}</button>;
}
