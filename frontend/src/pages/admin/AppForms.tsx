import { useState, type FormEvent, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AppMark } from '../../components/AppMark';
import { useFeedback } from '../../components/feedback-context';
import { MoreFields } from '../../components/MoreFields';
import { SettingRow } from '../../components/SettingRow';
import { useAppsChanged } from '../../hooks/useAdmin';
import { useMeta } from '../../hooks/useMeta';
import { useOidcLabel } from '../../hooks/useOidcLabel';
import { useT } from '../../i18n';
import { apiFetch, errorText } from '../../lib/api';
import type { AdminApp, AppKind } from '../../lib/types';
import { isGroupKind, KINDS } from './appWords';

/** First which app it is: the form after it asks only for what that one needs. */
export function KindChoice({ show }: { show: (sheet: string) => void }) {
  const p = useT().apps;
  return (
    <ul className="group">
      {KINDS.map((kind) => (
        <SettingRow key={kind} icon={<AppMark kind={kind} />} title={p.kinds[kind]} value={p.kindTexts[kind]} onOpen={() => show(`add-${kind}`)} />
      ))}
    </ul>
  );
}

interface AppFormProps {
  kind: AppKind;
  /** The one to change; without it a new one */
  app?: AdminApp;
  onSaved: (app: AdminApp) => void;
  onCancel: () => void;
}

/** What is entered for an app, or for a calendar. */
export function AppForm({ kind, app, onSaved, onCancel }: AppFormProps) {
  const t = useT();
  const p = t.apps;
  const { toast } = useFeedback();
  const changed = useAppsChanged();
  const [name, setName] = useState(app?.name ?? p.kinds[kind]);
  const [publicUrl, setPublicUrl] = useState(app?.public_url ?? '');
  const [internalUrl, setInternalUrl] = useState(app?.internal_url ?? '');
  const [groupId, setGroupId] = useState(app?.group_id ? String(app.group_id) : '');
  const [address, setAddress] = useState('');
  const [passLogin, setPassLogin] = useState(app?.pass_login ?? false);
  // Only with a provider here: otherwise nobody is linked to one, and nothing would change
  const oidc = !!useMeta().data?.oidc;
  const provider = useOidcLabel();
  const calendar = kind === 'calendar';
  const body = calendar
    ? { name: name.trim(), ...(app ? {} : { address: address.trim() }) }
    : {
        name: name.trim(),
        public_url: publicUrl.trim(),
        internal_url: internalUrl.trim() || null,
        group_id: isGroupKind(kind) && groupId ? Number(groupId) : null,
        ...(oidc ? { pass_login: passLogin } : {}),
      };
  const save = useMutation({
    mutationFn: () =>
      app
        ? apiFetch<AdminApp>(`/v1/admin/apps/${app.id}`, { method: 'PATCH', body: JSON.stringify(body) })
        : apiFetch<AdminApp>('/v1/admin/apps', { method: 'POST', body: JSON.stringify({ kind, enabled: true, ...body }) }),
    onSuccess: (saved) => {
      toast(app ? t.common.saved : p.added(saved.name));
      changed((apps) => (app ? apps.map((entry) => (entry.id === saved.id ? saved : entry)) : [...apps, saved]));
      onSaved(saved);
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };
  return (
    <form className="form" onSubmit={submit}>
      <label className="field">
        <span>{p.name}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} />
      </label>
      {calendar && !app && (
        <Hinted id="address" hint={p.calendarAddressHint}>
          <label className="field">
            <span>{p.calendarAddress}</span>
            <input value={address} onChange={(e) => setAddress(e.target.value)} required maxLength={2000} minLength={8} aria-describedby="address"
              placeholder="https://cloud.example.org/…?export" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} />
          </label>
        </Hinted>
      )}
      {!calendar && (
        <Hinted id="public" hint={p.publicUrlHint}>
          <label className="field">
            <span>{p.publicUrl}</span>
            <input type="url" value={publicUrl} onChange={(e) => setPublicUrl(e.target.value)} required maxLength={255} aria-describedby="public"
              placeholder={`https://${kind}.example.org`} inputMode="url" autoComplete="off" />
          </label>
        </Hinted>
      )}
      {!calendar && (
        <MoreFields title={p.more} holds={isGroupKind(kind) ? p.moreHoldsGroup : p.moreHolds} open={!!app && !!(app.internal_url || app.group_id)}>
          <Hinted id="internal" hint={p.internalUrlHint}>
            <label className="field">
              <span>{p.internalUrl}</span>
              <input type="url" value={internalUrl} onChange={(e) => setInternalUrl(e.target.value)} maxLength={255} aria-describedby="internal"
                placeholder={`http://${kind}:8000`} inputMode="url" autoComplete="off" />
            </label>
          </Hinted>
          {isGroupKind(kind) && (
            <Hinted id="group" hint={`${p.groupIdFor} ${p.groupIdHint[kind]}`}>
              <label className="field">
                <span>{p.groupId[kind]}</span>
                <input type="number" min={1} step={1} value={groupId} onChange={(e) => setGroupId(e.target.value)} inputMode="numeric" aria-describedby="group" />
              </label>
            </Hinted>
          )}
        </MoreFields>
      )}
      {oidc && !calendar && (
        <Hinted id="pass" hint={p.passLoginHint(provider)}>
          <label className="check">
            <input type="checkbox" checked={passLogin} onChange={(e) => setPassLogin(e.target.checked)} aria-describedby="pass" />
            <span>{p.passLogin(provider)}</span>
          </label>
        </Hinted>
      )}
      {save.isError && <p className="error m-0" role="alert">{errorText(save.error)}</p>}
      <div className="button-row wide">
        <button type="submit" className="button primary" disabled={save.isPending}>{app ? t.common.save : p.addShort}</button>
        <button type="button" className="button quiet" onClick={onCancel}>{t.common.cancel}</button>
      </div>
    </form>
  );
}

/** The hint stands next to its field, not in the label, so that the field's name stays short. */
function Hinted({ id, hint, children }: { id: string; hint: string; children: ReactNode }) {
  return (
    <div>
      {children}
      <p id={id} className="hint m-0">{hint}</p>
    </div>
  );
}

/** The household's key for an app with one key for everybody (kochma, machma), or a calendar's address. Write only. */
export function HouseholdKey({ app, onDone, onCancel }: { app: AdminApp; onDone: () => void; onCancel: () => void }) {
  const t = useT();
  const p = t.apps;
  const calendar = app.kind === 'calendar';
  const { toast } = useFeedback();
  const changed = useAppsChanged();
  const [key, setKey] = useState('');
  const path = `/v1/admin/apps/${app.id}/key`;
  const saved = (result: AdminApp) => {
    toast(calendar || !result.household_key_hint ? t.common.saved : p.keySaved(app.name));
    changed((apps) => apps.map((entry) => (entry.id === result.id ? result : entry)));
    onDone();
  };
  const save = useMutation({ mutationFn: () => apiFetch<AdminApp>(path, { method: 'PUT', body: JSON.stringify({ key }) }), onSuccess: saved });
  const remove = useMutation({ mutationFn: () => apiFetch<AdminApp>(path, { method: 'DELETE' }), onSuccess: saved });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };
  const error = save.error ?? remove.error;
  return (
    <form className="form" onSubmit={submit}>
      <p className="m-0">{calendar ? p.calendarSecret : p.householdKeyHint(app.name)}{app.kind === 'kochma' && ` ${p.householdKeyHintShopping}`}</p>
      <label className="field">
        <span>{calendar ? p.calendarNewAddress(app.name) : p.householdKeyLabel(app.name)}</span>
        <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={calendar ? 'https://…' : t.keys.placeholder}
          autoComplete="off" spellCheck={false} minLength={8} maxLength={calendar ? 2000 : 200} required />
      </label>
      {error && <p className="error m-0" role="alert">{errorText(error)}</p>}
      <div className="button-row wide">
        <button type="submit" className="button primary" disabled={save.isPending || key.trim().length < 8}>{t.common.save}</button>
        <button type="button" className="button quiet" onClick={onCancel}>{t.common.cancel}</button>
        {app.household_key_hint && !calendar && (
          <button type="button" className="button danger" onClick={() => remove.mutate()} disabled={remove.isPending}>{p.remove}</button>
        )}
      </div>
    </form>
  );
}
