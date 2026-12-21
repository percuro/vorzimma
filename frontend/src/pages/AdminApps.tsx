import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch, errorText } from '../lib/api';
import type { AdminApp, AppKind, AppState } from '../lib/types';
import { useFeedback } from '../components/feedback-context';
import { queryState } from '../components/queryState';
import { AppMark } from '../components/AppMark';
import { ArrowDownIcon, ArrowUpIcon } from '../components/Icons';
import { useT } from '../i18n';
import { useMeta } from '../hooks/useMeta';
import { useOidcLabel } from '../hooks/useOidcLabel';

const ADMIN_APPS_KEY = ['admin', 'apps'] as const;
const KINDS: AppKind[] = ['kochma', 'pomale', 'machma', 'fahrma', 'rennma', 'calendar'];
/** The apps that read one household (a group there): its number is part of the address read */
type GroupKind = 'kochma' | 'machma' | 'fahrma';
const isGroupKind = (kind: AppKind): kind is GroupKind => kind !== 'pomale' && kind !== 'rennma' && kind !== 'calendar';

/** The household's apps: which there are, where they are, in which order; the household's keys. */
export function AdminApps() {
  const t = useT();
  const p = t.apps;
  const queryClient = useQueryClient();
  const provider = useOidcLabel();
  const oidc = !!useMeta().data?.oidc;
  const apps = useQuery({ queryKey: ADMIN_APPS_KEY, queryFn: () => apiFetch<AdminApp[]>('/v1/admin/apps') });
  // Asked after the list is there: the apps may take a moment to answer
  const states = useQuery({
    queryKey: [...ADMIN_APPS_KEY, 'state'],
    queryFn: () => apiFetch<AppState[]>('/v1/admin/apps/state'),
    enabled: !!apps.data?.length,
    staleTime: 60_000,
  });
  const stateOf = (app: AdminApp) => states.data?.find((found) => found.id === app.id);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ADMIN_APPS_KEY });
    void queryClient.invalidateQueries({ queryKey: ['apps'] });
    void queryClient.invalidateQueries({ queryKey: ['today'] });
    void queryClient.invalidateQueries({ queryKey: ['days'] });
  };
  const order = useMutation({
    mutationFn: (ids: number[]) => apiFetch<AdminApp[]>('/v1/admin/apps/order', { method: 'PUT', body: JSON.stringify({ ids }) }),
    onSuccess: refresh,
  });
  const move = (index: number, by: number) => {
    const ids = apps.data!.map((app) => app.id);
    [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
    order.mutate(ids);
  };
  const state = queryState([apps], !!apps.data);
  return (
    <section className="admin-apps">
      <p className="subtle">{p.intro}</p>
      {state ?? (
        <ul className="list card">
          {apps.data!.length === 0 && <li className="row"><span className="main subtle">{p.none}</span></li>}
          {apps.data!.map((app, index) => (
            <li key={app.id} className="key-row">
              <div className="top">
                <AppMark kind={app.kind} />
                <span className="title">{app.name}</span>
                {!app.enabled && <span className="badge">{p.hidden}</span>}
                <span className="order">
                  <button type="button" className="icon-button" aria-label={p.moveUp(app.name)} disabled={index === 0 || order.isPending} onClick={() => move(index, -1)}><ArrowUpIcon /></button>
                  <button type="button" className="icon-button" aria-label={p.moveDown(app.name)} disabled={index === apps.data!.length - 1 || order.isPending} onClick={() => move(index, 1)}><ArrowDownIcon /></button>
                </span>
              </div>
              <p className="hint">{describe(app, p, oidc ? provider : null)}</p>
              <StateLine app={app} state={stateOf(app)} checking={states.isPending} provider={oidc ? provider : null} />
              <details>
                <summary className="link-button">{p.change}</summary>
                <AppForm app={app} onDone={refresh} />
              </details>
              {app.key_holder === 'household' && <HouseholdKey app={app} onDone={refresh} />}
            </li>
          ))}
        </ul>
      )}
      {order.isError && <p className="error" role="alert">{errorText(order.error)}</p>}
      <details className="card">
        <summary><h2 className="inline">{p.add}</h2></summary>
        <AppForm onDone={refresh} />
      </details>
    </section>
  );
}

/** Whether the app answers, with its version; and the warning when it is too old for the provider. */
function StateLine({ app, state, checking, provider }: { app: AdminApp; state: AppState | undefined; checking: boolean; provider: string | null }) {
  const s = useT().apps.state;
  if (!state) return checking ? <p className="hint app-state">{s.checking}</p> : null;
  return (
    <>
      <p className={`hint app-state ${state.reachable ? 'up' : 'down'}`}>
        <span className="dot" aria-hidden="true" />
        {state.reachable
          ? s.ok(state.version)
          : app.kind === 'calendar'
            ? `${s.down}: ${s.calendarReasons[state.reason ?? 'unreachable']}.`
            : `${s.down}: ${s.reasons[state.reason ?? 'unreachable']}. ${s.downHint}`}
      </p>
      {state.warning === 'pass_login_too_old' && provider && state.needs_version && (
        <p className="notice app-warning">{s.tooOld(app.name, provider, state.needs_version, state.version ?? '')}</p>
      )}
    </>
  );
}

function describe(app: AdminApp, p: ReturnType<typeof useT>['apps'], provider: string | null): string {
  if (app.kind === 'calendar') return app.household_key_hint ? p.readsCalendar(app.household_key_hint) : p.calendarAddressMissing;
  const parts = [app.public_url];
  if (app.pass_login && provider) parts.push(p.passesLogin(provider));
  if (app.internal_url) parts.push(p.readsFrom(app.internal_url));
  if (app.kind === 'fahrma') parts.push(app.group_id ? p.group(app.group_id) : p.groupMissing);
  else if (isGroupKind(app.kind)) parts.push(app.group_id ? p.household(app.group_id) : p.householdMissing);
  if (app.key_holder === 'person') parts.push(p.personKeys(app.person_keys));
  if (app.key_holder === 'household') parts.push(app.household_key_hint ? p.householdKeySet(app.household_key_hint) : p.householdKeyMissing);
  if (app.key_holder === null) parts.push(p.noPreview);
  return parts.join(' · ');
}

/** Add an app, or change one (then `app` is given and the kind stays). */
function AppForm({ app, onDone }: { app?: AdminApp; onDone: () => void }) {
  const t = useT();
  const p = t.apps;
  const { confirm, toast } = useFeedback();
  const [kind, setKind] = useState<AppKind>(app?.kind ?? 'kochma');
  const [name, setName] = useState(app?.name ?? 'kochma');
  const [publicUrl, setPublicUrl] = useState(app?.public_url ?? '');
  const [internalUrl, setInternalUrl] = useState(app?.internal_url ?? '');
  const [groupId, setGroupId] = useState(app?.group_id ? String(app.group_id) : '');
  const [address, setAddress] = useState('');
  const calendar = kind === 'calendar';
  const [enabled, setEnabled] = useState(app?.enabled ?? true);
  const [passLogin, setPassLogin] = useState(app?.pass_login ?? false);
  // Only with a provider here: otherwise nobody is linked to one, and nothing would change
  const oidc = !!useMeta().data?.oidc;
  const provider = useOidcLabel();
  const body = () => calendar ? { name: name.trim(), enabled, ...(app ? {} : { address: address.trim() }) } : ({
    name: name.trim(),
    public_url: publicUrl.trim(),
    internal_url: internalUrl.trim() || null,
    group_id: isGroupKind(kind) && groupId ? Number(groupId) : null,
    enabled,
    ...(oidc ? { pass_login: passLogin } : {}),
  });
  const save = useMutation({
    mutationFn: () =>
      app
        ? apiFetch<AdminApp>(`/v1/admin/apps/${app.id}`, { method: 'PATCH', body: JSON.stringify(body()) })
        : apiFetch<AdminApp>('/v1/admin/apps', { method: 'POST', body: JSON.stringify({ kind, ...body() }) }),
    onSuccess: (saved) => {
      toast(app ? t.common.saved : p.added(saved.name));
      if (!app) {
        setPublicUrl('');
        setAddress('');
        setInternalUrl('');
        setGroupId('');
      }
      onDone();
    },
  });
  const remove = useMutation({
    mutationFn: () => apiFetch<void>(`/v1/admin/apps/${app!.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast(p.removed(app!.name));
      onDone();
    },
  });
  const onRemove = async () => {
    if (await confirm(p.removeConfirm(app!.name), { confirmLabel: p.remove, danger: true })) remove.mutate();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };
  // The hints sit next to their field, not in its label, so the field's name stays short
  const hint = (name: string) => `${app ? `app-${app.id}` : 'app-new'}-${name}`;
  return (
    <form className="form" onSubmit={submit}>
      {!app && (
        <label className="field">
          <span>{p.kind}</span>
          {/* Named by aria-label: the label around it would add the chosen option to its name */}
          <select aria-label={p.kind} value={kind} onChange={(e) => { setKind(e.target.value as AppKind); setName(e.target.value === 'calendar' ? p.calendarName : e.target.value); }}>
            {KINDS.map((value) => <option key={value} value={value}>{p.kinds[value]}</option>)}
          </select>
        </label>
      )}
      <label className="field">
        <span>{p.name}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} />
      </label>
      {calendar && !app && (
        <>
          <label className="field">
            <span>{p.calendarAddress}</span>
            <input value={address} onChange={(e) => setAddress(e.target.value)} required maxLength={2000} minLength={8}
              placeholder="https://cloud.example.org/…?export" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false} aria-describedby={hint('address')} />
          </label>
          <p id={hint('address')} className="hint m-0">{p.calendarAddressHint}</p>
        </>
      )}
      {!calendar && <>
      <label className="field">
        <span>{p.publicUrl}</span>
        <input type="url" value={publicUrl} onChange={(e) => setPublicUrl(e.target.value)} required maxLength={255}
          placeholder="https://kochma.example.org" inputMode="url" autoComplete="off" aria-describedby={hint('public')} />
      </label>
      <p id={hint('public')} className="hint m-0">{p.publicUrlHint}</p>
      <label className="field">
        <span>{p.internalUrl}</span>
        <input type="url" value={internalUrl} onChange={(e) => setInternalUrl(e.target.value)} maxLength={255}
          placeholder="http://kochma:8000" inputMode="url" autoComplete="off" aria-describedby={hint('internal')} />
      </label>
      <p id={hint('internal')} className="hint m-0">{p.internalUrlHint}</p>
      </>}
      {isGroupKind(kind) && (
        <label className="field">
          <span>{p.groupId[kind]}</span>
          <input type="number" min={1} step={1} value={groupId} onChange={(e) => setGroupId(e.target.value)} inputMode="numeric"
            aria-describedby={hint('group')} />
        </label>
      )}
      {isGroupKind(kind) && <p id={hint('group')} className="hint m-0">{p.groupIdHint[kind]}</p>}
      {app && (
        <label className="check">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          <span>{calendar ? p.calendarEnabled : p.enabled}</span>
        </label>
      )}
      {oidc && !calendar && (
        <label className="check">
          <input type="checkbox" checked={passLogin} onChange={(e) => setPassLogin(e.target.checked)}
            aria-describedby={hint('pass')} />
          <span>{p.passLogin(provider)}</span>
        </label>
      )}
      {oidc && !calendar && <p id={hint('pass')} className="hint m-0">{p.passLoginHint(provider)}</p>}
      {save.isError && <p className="error" role="alert">{errorText(save.error)}</p>}
      <div className="button-row">
        <button type="submit" className="button primary" disabled={save.isPending}>{app ? t.common.save : p.addSubmit}</button>
        {app && <button type="button" className="button danger" onClick={onRemove} disabled={remove.isPending}>{p.remove}</button>}
      </div>
      {remove.isError && <p className="error" role="alert">{errorText(remove.error)}</p>}
    </form>
  );
}

/** The household's key for an app with one key for everybody (kochma, machma), or a calendar's address. Write only. */
function HouseholdKey({ app, onDone }: { app: AdminApp; onDone: () => void }) {
  const t = useT();
  const p = t.apps;
  const calendar = app.kind === 'calendar';
  const { toast } = useFeedback();
  const [key, setKey] = useState('');
  const save = useMutation({
    mutationFn: () => apiFetch<AdminApp>(`/v1/admin/apps/${app.id}/key`, { method: 'PUT', body: JSON.stringify({ key }) }),
    onSuccess: () => {
      setKey('');
      toast(calendar ? t.common.saved : p.keySaved(app.name));
      onDone();
    },
  });
  const remove = useMutation({
    mutationFn: () => apiFetch<AdminApp>(`/v1/admin/apps/${app.id}/key`, { method: 'DELETE' }),
    onSuccess: onDone,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate();
  };
  const id = `household-key-${app.id}`;
  return (
    <>
      <form className="add-row" onSubmit={submit}>
        <label className="sr-only" htmlFor={id}>{calendar ? p.calendarNewAddress(app.name) : p.householdKeyLabel(app.name)}</label>
        <input id={id} type="password" value={key} onChange={(e) => setKey(e.target.value)}
          placeholder={calendar ? p.calendarReplace : app.household_key_hint ? p.replaceKey : t.keys.placeholder}
          autoComplete="off" spellCheck={false} minLength={8} maxLength={calendar ? 2000 : 200} required />
        <button type="submit" className="button" disabled={save.isPending || key.trim().length < 8}>{t.common.save}</button>
        {app.household_key_hint && !calendar && (
          <button type="button" className="button quiet" onClick={() => remove.mutate()} disabled={remove.isPending}>{p.removeKey}</button>
        )}
      </form>
      {(save.isError || remove.isError) && <p className="error" role="alert">{errorText(save.error ?? remove.error)}</p>}
      <p className="hint">{calendar ? p.calendarSecret : p.householdKeyHint(app.name)}{app.kind === 'kochma' && ` ${p.householdKeyHintShopping}`}</p>
    </>
  );
}
