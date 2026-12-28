import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { APP_NAME } from '../../app/brand';
import { AppMark } from '../../components/AppMark';
import { CopyField } from '../../components/CopyField';
import { useFeedback } from '../../components/feedback-context';
import { LinkIcon } from '../../components/Icons';
import { SettingRow } from '../../components/SettingRow';
import { CLIENTS_KEY } from '../../hooks/useAdmin';
import { useFormat } from '../../hooks/useFormat';
import { useT } from '../../i18n';
import { useProviderT } from '../../i18n/provider';
import { apiFetch, errorText } from '../../lib/api';
import { settingsLines, type ClientRead, type ClientSecret } from '../../lib/signin';
import type { AdminApp } from '../../lib/types';

/** What the app has to be told, shown only now. */
function Lines({ made }: { made: ClientSecret }) {
  const t = useT().common;
  const w = useProviderT();
  return (
    <div className="notice key-box">
      <p className="m-0" role="status">{w.ready(made.client.name)}</p>
      <CopyField value={settingsLines(made, APP_NAME)} label={w.lines} copy={t.copy} copied={t.copied} rows={4} />
    </div>
  );
}

function useAdd() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (app: { source_id: number } | { name: string; redirect_uri: string }) =>
      apiFetch<ClientSecret>('/v1/admin/clients', { method: 'POST', body: JSON.stringify(app) }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: CLIENTS_KEY }),
  });
}

/** One of the household's apps with a tap, any other with its name and address. */
export function ClientChoice({ apps, clients, show }: { apps: AdminApp[]; clients: ClientRead[]; show: (sheet: string) => void }) {
  const p = useT().apps;
  const w = useProviderT();
  const add = useAdd();
  if (add.data) return <Lines made={add.data} />;
  const left = apps.filter((app) => app.kind !== 'calendar' && !clients.some((client) => client.source_id === app.id));
  return (
    <>
      {add.isError && <p className="error" role="alert">{errorText(add.error)}</p>}
      <ul className="group">
        {left.map((app) => (
          <SettingRow key={app.id} icon={<AppMark kind={app.kind} />} title={app.name} value={p.kindTexts[app.kind]} onAct={() => add.mutate({ source_id: app.id })} disabled={add.isPending} />
        ))}
        <SettingRow icon={<LinkIcon />} title={w.other} value={w.otherShort} onOpen={() => show('signin-other')} />
      </ul>
    </>
  );
}

export function ClientForm() {
  const w = useProviderT();
  const add = useAdd();
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  if (add.data) return <Lines made={add.data} />;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim()) add.mutate({ name: name.trim(), redirect_uri: address.trim() });
  };
  return (
    <form className="form" onSubmit={submit}>
      <label className="field">
        <span>{w.name}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} autoComplete="off" />
      </label>
      <Address value={address} onChange={setAddress} />
      {add.isError && <p className="error m-0" role="alert">{errorText(add.error)}</p>}
      <button type="submit" className="button primary" disabled={add.isPending}>{w.create}</button>
    </form>
  );
}

function Address({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const w = useProviderT();
  return (
    <label className="field">
      <span>{w.address}</span>
      <input type="url" inputMode="url" value={value} onChange={(e) => onChange(e.target.value)} required maxLength={500} autoComplete="off" spellCheck={false} aria-describedby="address-hint" />
      <span className="hint" id="address-hint">{w.addressHint}</span>
    </label>
  );
}

/** One app that logs in here: its address, another secret for it, and the end of it. */
export function ClientDetails({ client, onGone }: { client: ClientRead; onGone: () => void }) {
  const w = useProviderT();
  const f = useFormat();
  const { confirm, toast } = useFeedback();
  const queryClient = useQueryClient();
  const [address, setAddress] = useState(client.redirect_uri);
  const changed = () => void queryClient.invalidateQueries({ queryKey: CLIENTS_KEY });
  const path = `/v1/admin/clients/${client.id}`;
  const save = useMutation({
    mutationFn: () => apiFetch<ClientRead>(path, { method: 'PATCH', body: JSON.stringify({ redirect_uri: address.trim() }) }),
    onSuccess: () => {
      toast(w.saved);
      changed();
    },
  });
  const renew = useMutation({ mutationFn: () => apiFetch<ClientSecret>(`${path}/secret`, { method: 'POST' }), onSuccess: changed });
  const remove = useMutation({
    mutationFn: () => apiFetch<void>(path, { method: 'DELETE' }),
    onSuccess: () => {
      toast(w.removed(client.name));
      changed();
      onGone();
    },
  });
  const askRenew = async () => {
    if (await confirm(w.confirmSecret(client.name), { confirmLabel: w.newSecret, danger: true })) renew.mutate();
  };
  const askRemove = async () => {
    if (await confirm(w.confirmRemove(client.name), { confirmLabel: w.confirm, danger: true })) remove.mutate();
  };
  const failed = save.error ?? renew.error ?? remove.error;
  return (
    <>
      <dl className="particulars">
        <dt>{w.clientId}</dt>
        <dd>{client.client_id}</dd>
        <dt>{w.lastUsed}</dt>
        <dd>{client.last_used_at ? f.moment(client.last_used_at) : '–'}</dd>
      </dl>
      {failed && <p className="error" role="alert">{errorText(failed)}</p>}
      <form className="form" onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
        <Address value={address} onChange={setAddress} />
        <button type="submit" className="button" disabled={save.isPending || address.trim() === client.redirect_uri}>{w.save}</button>
      </form>
      {renew.data ? <Lines made={renew.data} /> : (
        <>
          <p className="hint">{w.newSecretHint}</p>
          <button type="button" className="button wide" onClick={() => void askRenew()} disabled={renew.isPending}>{w.newSecret}</button>
        </>
      )}
      <button type="button" className="button danger wide" onClick={() => void askRemove()} disabled={remove.isPending}>{w.remove}</button>
    </>
  );
}
