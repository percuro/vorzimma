import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { AppMark } from '../components/AppMark';
import { AlertIcon, LinkIcon, ListIcon, PlusIcon, ShieldIcon, UserIcon } from '../components/Icons';
import { queryState } from '../components/queryState';
import { SettingGroup, SettingRow } from '../components/SettingRow';
import { Sheet } from '../components/Sheet';
import { useAdminApps, useAppStates, useInvitations, useUsers } from '../hooks/useAdmin';
import { useFormat } from '../hooks/useFormat';
import { useOpenSheet } from '../hooks/useOpenSheet';
import { useSession } from '../hooks/useSession';
import { useT, type Messages } from '../i18n';
import type { AdminApp, AdminUser, AppKind, AppState, InvitationRead } from '../lib/types';
import { AppDetails } from './admin/AppDetails';
import { AppForm, HouseholdKey, KindChoice } from './admin/AppForms';
import { AppOrder } from './admin/AppOrder';
import { attention, KINDS } from './admin/appWords';
import { InvitationDetails, InviteForm } from './admin/Invitations';
import { PersonDetails } from './admin/PersonDetails';
import { AdminSecurityLog } from './SecurityLog';

/** Instance administration: the household's apps, accounts and invitations; never a person's keys. */
export function AdminPage() {
  const me = useSession();
  return me.role === 'admin' ? <Administration /> : <Navigate to="/profile" replace />;
}

function Administration() {
  const t = useT();
  const a = t.admin;
  const [open, show] = useOpenSheet();
  const apps = useAdminApps();
  const states = useAppStates(!!apps.data?.length);
  const users = useUsers();
  const invitations = useInvitations();
  const state = queryState([apps, users, invitations], !!apps.data && !!users.data && !!invitations.data);
  const all = { apps: apps.data!, states: states.data, checking: states.isPending, users: users.data!, invitations: invitations.data! };
  return (
    <>
      <h1>{a.title}</h1>
      <p className="subtle">{a.intro}</p>
      {state ?? (
        <div className="settings">
          <div>
            <Apps {...all} show={show} />
          </div>
          <div>
            <People users={all.users} show={show} />
            {all.invitations.length > 0 && <Open invitations={all.invitations} show={show} />}
            <SettingGroup title={a.security}>
              <SettingRow icon={<ShieldIcon />} title={t.security.title} value={a.securityShort} onOpen={() => show('log')} />
            </SettingGroup>
          </div>
        </div>
      )}
      {open && !state && <OpenSheet name={open} {...all} show={show} onClose={() => show(null)} />}
    </>
  );
}

interface AppsProps {
  apps: AdminApp[];
  states: AppState[] | undefined;
  checking: boolean;
}

interface Show {
  show: (sheet: string) => void;
}

const stateOf = (app: AdminApp, states: AppState[] | undefined) => states?.find((entry) => entry.id === app.id);

/** Each app with whether it answers, and what is left to do for it. */
function Apps({ apps, states, checking, show }: AppsProps & Show) {
  const p = useT().apps;
  return (
    <SettingGroup
      title={p.title}
      action={<button type="button" className="button small quiet" aria-label={p.add} onClick={() => show('add')}><PlusIcon />{p.addShort}</button>}
    >
      {apps.length === 0 && <li className="row"><span className="main subtle">{p.none}</span></li>}
      {apps.map((app) => {
        const state = stateOf(app, states);
        const todo = attention(app, state, p);
        return (
          <SettingRow
            key={app.id}
            icon={<AppMark kind={app.kind} />}
            title={app.name}
            value={state ? <AppStateWords state={state} /> : checking ? p.state.checking : undefined}
            badge={todo ? <span className="badge warn"><AlertIcon />{todo}</span> : !app.enabled && <span className="badge">{p.hidden}</span>}
            onOpen={() => show(`app-${app.id}`)}
          />
        );
      })}
      {apps.length > 1 && <SettingRow icon={<ListIcon />} title={p.order} value={p.orderShort} onOpen={() => show('order')} />}
    </SettingGroup>
  );
}

/** A dot with the words, never the colour alone. */
function AppStateWords({ state }: { state: AppState }) {
  const s = useT().apps.state;
  return <span className={state.reachable ? 'app-state up' : 'app-state down'}><i aria-hidden="true" />{state.reachable ? s.ok(state.version) : s.down}</span>;
}

function People({ users, show }: { users: AdminUser[] } & Show) {
  const a = useT().admin;
  const f = useFormat();
  return (
    <SettingGroup
      title={a.people}
      action={<button type="button" className="button small quiet" onClick={() => show('invite')}><PlusIcon />{a.invite}</button>}
    >
      {users.map((user) => (
        <SettingRow
          key={user.id}
          icon={<UserIcon />}
          title={user.display_name}
          value={`@${user.username} · ${user.last_seen_at ? a.lastSeen(f.date(user.last_seen_at)) : a.neverSeen}`}
          badge={<Standing user={user} />}
          onOpen={() => show(`person-${user.id}`)}
        />
      ))}
    </SettingGroup>
  );
}

/** Only what is out of the ordinary. */
function Standing({ user }: { user: AdminUser }) {
  const a = useT().admin;
  if (!user.is_active) return <span className="badge warn">{a.inactive}</span>;
  return user.role === 'admin' ? <span className="badge">{a.adminRole}</span> : null;
}

function Open({ invitations, show }: { invitations: InvitationRead[] } & Show) {
  const a = useT().admin;
  const f = useFormat();
  return (
    <SettingGroup title={a.openInvitations}>
      {invitations.map((invitation) => (
        <SettingRow
          key={invitation.id}
          icon={<LinkIcon />}
          title={purpose(a, invitation)}
          value={[invitation.email, a.validUntil(f.date(invitation.expires_at))].filter(Boolean).join(' · ')}
          badge={invitation.role === 'admin' && <span className="badge">{a.adminRole}</span>}
          onOpen={() => show(`invitation-${invitation.id}`)}
        />
      ))}
    </SettingGroup>
  );
}

const purpose = (a: Messages['admin'], invitation: InvitationRead) =>
  invitation.purpose === 'password_reset' ? a.resetFor(invitation.target_username ?? '?') : (invitation.note ?? a.signup);

interface OpenSheetProps extends AppsProps, Show {
  name: string;
  users: AdminUser[];
  invitations: InvitationRead[];
  onClose: () => void;
}

/** The sheet of that name; nothing for one that is not there (any more). */
function OpenSheet({ name, apps, states, checking, users, invitations, show, onClose }: OpenSheetProps) {
  const t = useT();
  const { admin: a, apps: p } = t;
  // "app-3-key" is a step of the sheet "app-3", "add-kochma" one of "add"
  const [kind, id, part] = name.split('-');
  const sheet = (row: string, title: string, children: ReactNode, more: { text?: string; fields?: boolean } = {}) => (
    <Sheet key={kind === 'add' ? kind : `${kind}-${id}`} step={name} name={row} title={title} onClose={onClose} {...more}>{children}</Sheet>
  );
  switch (kind) {
    case 'app': {
      const app = apps.find((entry) => String(entry.id) === id);
      if (!app) return null;
      const back = () => show(`app-${id}`);
      if (part === 'edit') return sheet(app.name, p.edit, <AppForm key={name} kind={app.kind} app={app} onSaved={back} onCancel={back} />, { fields: true });
      if (part === 'key' && app.key_holder === 'household') {
        return sheet(app.name, app.kind === 'calendar' ? p.calendarReplace : p.householdKeyTitle(app.name), <HouseholdKey app={app} onDone={back} onCancel={back} />, { fields: true });
      }
      return sheet(p.kindTexts[app.kind], app.name, <AppDetails app={app} state={stateOf(app, states)} checking={checking} show={show} onGone={onClose} />);
    }
    case 'add': {
      const chosen = KINDS.find((entry) => entry === id);
      if (!chosen) return sheet(p.add, p.addTitle, <KindChoice show={show} />);
      // Without its key an app of the household shows nothing: that is the next step
      const next = (app: AdminApp) => show(app.key_holder === 'household' && !app.household_key_hint ? `app-${app.id}-key` : `app-${app.id}`);
      return sheet(p.add, p.addKind(p.kinds[chosen as AppKind]), <AppForm key={name} kind={chosen} onSaved={next} onCancel={() => show('add')} />, { fields: true });
    }
    case 'order':
      return sheet(p.order, p.orderTitle, <AppOrder apps={apps} />);
    case 'invite':
      return sheet(a.invite, a.inviteTitle, <InviteForm />, { text: a.invitationsHint, fields: true });
    case 'log':
      return sheet(a.security, t.security.title, <AdminSecurityLog />);
    case 'person': {
      const user = users.find((entry) => String(entry.id) === id);
      return user ? sheet(`@${user.username}`, user.display_name, <PersonDetails user={user} onGone={onClose} />) : null;
    }
    case 'invitation': {
      const invitation = invitations.find((entry) => String(entry.id) === id);
      return invitation ? sheet(a.openInvitation, purpose(a, invitation), <InvitationDetails invitation={invitation} onGone={onClose} />) : null;
    }
    default:
      return null;
  }
}
