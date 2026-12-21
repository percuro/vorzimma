import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch, errorText } from '../lib/api';
import type { AccountKey } from '../lib/types';
import { APPS_KEY, useApps } from '../hooks/useApps';
import { useFormat } from '../hooks/useFormat';
import { useFeedback } from '../components/feedback-context';
import { queryState } from '../components/queryState';
import { AppMark } from '../components/AppMark';
import { CheckIcon } from '../components/Icons';
import { useT } from '../i18n';

/** One key per app: the person's own (pomale, fahrma, rennma), the household's (kochma, machma, set by an admin), or none yet. */
export function AppKeys() {
  const t = useT();
  const k = t.keys;
  const apps = useApps();
  const state = queryState([apps], !!apps.data);
  return (
    <section id="keys">
      <h2 className="label">{k.title}</h2>
      {state ?? (apps.data!.length === 0 ? (
        <p className="subtle">{k.noApps}</p>
      ) : (
        <ul className="list card">
          {apps.data!.map((app) => <KeyRow key={app.source_id} app={app} />)}
        </ul>
      ))}
      <p className="hint">{k.stored}</p>
    </section>
  );
}

function KeyRow({ app }: { app: AccountKey }) {
  const t = useT();
  const k = t.keys;
  const f = useFormat();
  const { confirm, toast } = useFeedback();
  const queryClient = useQueryClient();
  const [replacing, setReplacing] = useState(false);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: APPS_KEY });
    void queryClient.invalidateQueries({ queryKey: ['today'] });
    void queryClient.invalidateQueries({ queryKey: ['workouts'] });
    void queryClient.invalidateQueries({ queryKey: ['days'] });
  };
  const remove = useMutation({
    mutationFn: () => apiFetch<void>(`/v1/account/keys/${app.source_id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast(k.removed(app.name));
      refresh();
    },
  });
  const onRemove = async () => {
    if (await confirm(k.removeConfirm(app.name), { confirmLabel: k.remove, danger: true })) remove.mutate();
  };

  let badge = <span className="badge">{k.noPreview}</span>;
  if (app.key_holder === 'person' && app.has_key) badge = <span className="badge ok"><CheckIcon />{k.connected}</span>;
  if (app.key_holder === 'person' && !app.has_key) badge = <span className="badge info">{k.missing}</span>;
  if (app.key_holder === 'household') {
    badge = app.has_key
      ? <span className="badge ok"><CheckIcon />{k.forHousehold}</span>
      : <span className="badge info">{k.householdMissing}</span>;
  }
  return (
    <li className="key-row">
      <div className="top">
        <AppMark kind={app.kind} />
        <span className="title">{app.name}</span>
        {badge}
      </div>
      {app.key_holder === 'household' && <p className="hint">{k.householdHint}</p>}
      {app.key_holder === 'person' && app.has_key && !replacing && (
        <>
          <p className="hint">{k.endsWith(app.hint ?? '', app.updated_at ? f.date(app.updated_at) : null)}</p>
          <div className="button-row">
            <button type="button" className="button small" onClick={() => setReplacing(true)}>{k.replace}</button>
            <button type="button" className="button small quiet" onClick={onRemove} disabled={remove.isPending}>{k.remove}</button>
          </div>
          {remove.isError && <p className="error" role="alert">{errorText(remove.error)}</p>}
        </>
      )}
      {app.key_holder === 'person' && (!app.has_key || replacing) && (
        <KeyForm app={app} onDone={() => { setReplacing(false); refresh(); }} onCancel={replacing ? () => setReplacing(false) : undefined} />
      )}
    </li>
  );
}

function KeyForm({ app, onDone, onCancel }: { app: AccountKey; onDone: () => void; onCancel?: () => void }) {
  const t = useT();
  const k = t.keys;
  const { toast } = useFeedback();
  const [key, setKey] = useState('');
  const save = useMutation({
    mutationFn: () => apiFetch<AccountKey>(`/v1/account/keys/${app.source_id}`, { method: 'PUT', body: JSON.stringify({ key }) }),
    onSuccess: () => {
      setKey('');
      toast(k.saved(app.name));
      onDone();
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };
  const id = `key-${app.source_id}`;
  return (
    <>
      <form className="add-row" onSubmit={submit}>
        <label className="sr-only" htmlFor={id}>{k.label(app.name)}</label>
        <input id={id} type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={k.placeholder}
          autoComplete="off" spellCheck={false} required minLength={8} maxLength={200} />
        <button type="submit" className="button" disabled={save.isPending || key.trim().length < 8}>{t.common.save}</button>
        {onCancel && <button type="button" className="button quiet" onClick={onCancel}>{t.common.cancel}</button>}
      </form>
      {save.isError && <p className="error" role="alert">{errorText(save.error)}</p>}
      <p className="hint">{app.kind === 'pomale' ? k.howToPomale : app.kind === 'fahrma' ? k.howToFahrma : app.kind === 'rennma' ? k.howToRennma : k.howToGeneric(app.name)}</p>
    </>
  );
}
