import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useFeedback } from '../../components/feedback-context';
import { useKeyChanged } from '../../hooks/useApps';
import { useFormat } from '../../hooks/useFormat';
import { useOnline } from '../../hooks/useOnline';
import { useT, type Messages } from '../../i18n';
import { apiFetch, errorText } from '../../lib/api';
import type { AccountKey, KeyRemoved } from '../../lib/types';

/**
 * What an app shows and lets somebody do here: connected with one confirmation there, or with a key
 * that was entered by hand. A key is never shown again.
 */
export function AppKey({ app }: { app: AccountKey }) {
  const k = useT().keys;
  const [byHand, setByHand] = useState(false);
  if (app.connected) return <Connected app={app} />;
  if (app.connectable && !byHand) return <NotConnected app={app} onByHand={() => setByHand(true)} />;
  if (app.key_holder === null) return <p className="m-0">{k.noPreviewHint}</p>;
  if (app.key_holder === 'household') return <p className="m-0">{k.householdHint}</p>;
  return app.has_key && !byHand
    ? <Entered app={app} onReplace={() => setByHand(true)} />
    : <KeyForm app={app} onDone={() => setByHand(false)} onCancel={byHand ? () => setByHand(false) : undefined} />;
}

/** Leaves for the app, which asks for the confirmation and sends the person back to /connected. */
function ConnectButton({ app, label, primary }: { app: AccountKey; label: string; primary: boolean }) {
  const online = useOnline();
  const start = useMutation({
    mutationFn: () => apiFetch<{ url: string }>(`/v1/account/keys/${app.source_id}/connect`, { method: 'POST' }),
    onSuccess: ({ url }) => window.location.assign(url),
  });
  return (
    <>
      {/* Stays busy while the browser leaves the page */}
      <button type="button" className={primary ? 'button primary wide' : 'button wide'} disabled={!online || start.isPending || start.isSuccess} onClick={() => start.mutate()}>
        {label}
      </button>
      {start.isError && <p className="error m-0" role="alert">{errorText(start.error)}</p>}
    </>
  );
}

function NotConnected({ app, onByHand }: { app: AccountKey; onByHand: () => void }) {
  const k = useT().keys;
  const soFar = app.has_key && (app.key_holder === 'household' ? k.householdSoFar : k.keySoFar);
  return (
    <div className="form">
      <p className="m-0">{k.can[app.kind]} {k.how(app.name)}</p>
      {soFar && <p className="hint m-0">{soFar}</p>}
      <ConnectButton app={app} label={k.connectWith(app.name)} primary />
      {app.key_holder === 'person' && (app.has_key
        ? <Entered app={app} onReplace={onByHand} />
        : <button type="button" className="button quiet wide" onClick={onByHand}>{k.byHand}</button>)}
    </div>
  );
}

function Connected({ app }: { app: AccountKey }) {
  const k = useT().keys;
  const f = useFormat();
  return (
    <div className="form">
      <p className="m-0">{k.can[app.kind]}</p>
      <p className="subtle m-0">
        {k.since(app.account_name, app.updated_at ? f.date(app.updated_at) : null)}
        {app.group_name && <><br />{k.group}: {app.group_name}</>}
      </p>
      {app.outdated && <p className="notice info m-0">{k.outdatedHint(app.name)}</p>}
      <ConnectButton app={app} label={k.again} primary={app.outdated} />
      <RemoveKey app={app} label={k.disconnect} question={k.disconnectConfirm(app.name)} />
    </div>
  );
}

function RemoveKey({ app, label, question }: { app: AccountKey; label: string; question: string }) {
  const k = useT().keys;
  const { confirm, toast } = useFeedback();
  const changed = useKeyChanged();
  const remove = useMutation({
    mutationFn: () => apiFetch<KeyRemoved>(`/v1/account/keys/${app.source_id}`, { method: 'DELETE' }),
    onSuccess: ({ in_app }) => {
      toast({ withdrawn: k.disconnected, kept: k.keptThere, unreachable: k.unreachable }[in_app](app.name));
      changed();
    },
  });
  const ask = async () => {
    if (await confirm(question, { confirmLabel: label, danger: true })) remove.mutate();
  };
  return (
    <>
      <button type="button" className="button danger wide" onClick={() => void ask()} disabled={remove.isPending}>{label}</button>
      {remove.isError && <p className="error m-0" role="alert">{errorText(remove.error)}</p>}
    </>
  );
}

function Entered({ app, onReplace }: { app: AccountKey; onReplace: () => void }) {
  const k = useT().keys;
  const f = useFormat();
  return (
    <div className="form">
      <p className="m-0">{k.endsWith(app.hint ?? '', app.updated_at ? f.date(app.updated_at) : null)}</p>
      <button type="button" className="button wide" onClick={onReplace}>{k.replace}</button>
      <RemoveKey app={app} label={k.remove} question={k.removeConfirm(app.name)} />
    </div>
  );
}

const howTo = (app: AccountKey, k: Messages['keys']) =>
  ({ pomale: k.howToPomale, fahrma: k.howToFahrma, rennma: k.howToRennma, leistma: k.howToLeistma, teilma: k.howToTeilma } as Partial<Record<AccountKey['kind'], string>>)[app.kind] ?? k.howToGeneric(app.name);

function KeyForm({ app, onDone, onCancel }: { app: AccountKey; onDone: () => void; onCancel?: () => void }) {
  const t = useT();
  const k = t.keys;
  const { toast } = useFeedback();
  const changed = useKeyChanged();
  const [key, setKey] = useState('');
  const save = useMutation({
    mutationFn: () => apiFetch<AccountKey>(`/v1/account/keys/${app.source_id}`, { method: 'PUT', body: JSON.stringify({ key }) }),
    onSuccess: () => {
      toast(k.saved(app.name));
      changed();
      onDone();
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };
  return (
    <form className="form" onSubmit={submit}>
      <p className="m-0">{howTo(app, k)}</p>
      <label className="field">
        <span>{k.label(app.name)}</span>
        {/* The form came in place of the button that was tapped: the field takes over its focus */}
        <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={k.placeholder} autoFocus={!!onCancel}
          autoComplete="off" spellCheck={false} required minLength={8} maxLength={200} />
      </label>
      {save.isError && <p className="error m-0" role="alert">{errorText(save.error)}</p>}
      <div className="button-row wide">
        <button type="submit" className="button primary" disabled={save.isPending || key.trim().length < 8}>{t.common.save}</button>
        {onCancel && <button type="button" className="button quiet" onClick={onCancel}>{t.common.cancel}</button>}
      </div>
      <p className="hint m-0">{k.stored}</p>
    </form>
  );
}
