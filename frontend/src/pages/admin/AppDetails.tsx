import { useMutation } from '@tanstack/react-query';
import { useFeedback } from '../../components/feedback-context';
import { KeyIcon, LinkIcon, MinusIcon, PencilIcon, PlusIcon, TrashIcon } from '../../components/Icons';
import { SettingRow } from '../../components/SettingRow';
import { useAppsChanged } from '../../hooks/useAdmin';
import { useMeta } from '../../hooks/useMeta';
import { useOidcLabel } from '../../hooks/useOidcLabel';
import { useT } from '../../i18n';
import { apiFetch, errorText } from '../../lib/api';
import type { AdminApp, AppState } from '../../lib/types';
import { isGroupKind, whyDown } from './appWords';

interface AppDetailsProps {
  app: AdminApp;
  state: AppState | undefined;
  checking: boolean;
  /** To the next step of the sheet: the form or the key */
  show: (sheet: string) => void;
  onGone: () => void;
}

/** An app or a calendar: whether it answers, what is entered for it, and what an admin can do about it. */
export function AppDetails({ app, state, checking, show, onGone }: AppDetailsProps) {
  const p = useT().apps;
  const d = p.details;
  const provider = useOidcLabel();
  const oidc = !!useMeta().data?.oidc;
  const calendar = app.kind === 'calendar';
  return (
    <>
      {state && !state.reachable && <div className="error-box" role="alert"><p>{whyDown(app, state, p)}</p></div>}
      {state?.warning === 'pass_login_too_old' && oidc && state.needs_version && (
        <div className="notice"><p>{p.state.tooOld(app.name, provider, state.needs_version, state.version ?? '')}</p></div>
      )}
      <dl className="particulars">
        {(state?.reachable || (!state && checking)) && <><dt>{d.state}</dt><dd>{state ? p.state.ok(state.version) : p.state.checking}</dd></>}
        {calendar ? (
          <><dt>{d.source}</dt><dd>{app.household_key_hint ?? p.missing}</dd></>
        ) : (
          <>
            <dt>{d.address}</dt>
            <dd>{app.public_url}</dd>
            {app.internal_url && <><dt>{d.reads}</dt><dd>{app.internal_url}</dd></>}
            {isGroupKind(app.kind) && app.group_id && <><dt>{app.kind === 'fahrma' ? d.group : d.household}</dt><dd>{app.group_id}</dd></>}
            <dt>{d.connected}</dt>
            <dd>{app.key_holder === null ? p.noKeyNeeded : p.connected(app.person_keys)}</dd>
            {app.household_key_hint && <><dt>{p.householdKey}</dt><dd>{p.keyEnds(app.household_key_hint)}</dd></>}
            {oidc && <><dt>{d.login}</dt><dd>{app.pass_login ? p.opensLoggedIn(provider) : p.ownLogin}</dd></>}
          </>
        )}
      </dl>
      <AppActions app={app} show={show} onGone={onGone} />
    </>
  );
}

function AppActions({ app, show, onGone }: Pick<AppDetailsProps, 'app' | 'show' | 'onGone'>) {
  const t = useT();
  const p = t.apps;
  const { confirm, toast } = useFeedback();
  const changed = useAppsChanged();
  const calendar = app.kind === 'calendar';
  const path = `/v1/admin/apps/${app.id}`;
  const hide = useMutation({
    mutationFn: () => apiFetch<AdminApp>(path, { method: 'PATCH', body: JSON.stringify({ enabled: !app.enabled }) }),
    onSuccess: (saved) => {
      toast(t.common.saved);
      changed((apps) => apps.map((entry) => (entry.id === saved.id ? saved : entry)));
    },
  });
  const remove = useMutation({
    mutationFn: () => apiFetch<void>(path, { method: 'DELETE' }),
    onSuccess: () => {
      toast(p.removed(app.name));
      onGone();
      changed((apps) => apps.filter((entry) => entry.id !== app.id));
    },
  });
  const ask = async () => {
    if (await confirm(p.removeConfirm(app.name), { confirmLabel: p.remove, danger: true })) remove.mutate();
  };
  const error = hide.error ?? remove.error;
  return (
    <>
      <ul className="group">
        {app.key_holder !== null && !calendar && <SettingRow icon={<LinkIcon />} title={p.connectSelf} value={p.connectSelfShort} to={`/profile?open=app-${app.id}`} />}
        <SettingRow icon={<PencilIcon />} title={p.edit} value={calendar ? p.editCalendarShort : p.editShort} onOpen={() => show(`app-${app.id}-edit`)} />
        {app.key_holder === 'household' && (
          <SettingRow
            icon={<KeyIcon />}
            title={calendar ? p.calendarReplace : p.householdKey}
            value={calendar ? undefined : app.household_key_hint ? p.householdKeySet : p.householdKeyTodo}
            onOpen={() => show(`app-${app.id}-key`)}
          />
        )}
        <SettingRow icon={app.enabled ? <MinusIcon /> : <PlusIcon />} title={app.enabled ? p.hide : p.show} value={p.hideShort} onAct={() => hide.mutate()} disabled={hide.isPending} />
        <SettingRow icon={<TrashIcon />} title={p.remove} danger onAct={() => void ask()} disabled={remove.isPending} />
      </ul>
      {error && <p className="error" role="alert">{errorText(error)}</p>}
    </>
  );
}
