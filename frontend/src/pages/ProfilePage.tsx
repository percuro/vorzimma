import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { APP_NAME } from '../app/brand';
import { AppearanceChoice } from '../components/AppearanceChoice';
import { AppMark } from '../components/AppMark';
import { HideAmounts } from '../components/HideAmounts';
import { WalletIcon } from '../components/WalletIcon';
import { useFeedback } from '../components/feedback-context';
import {
  AlertIcon, BellIcon, ContrastIcon, DevicesIcon, DownloadIcon, GlobeIcon, LinkIcon, LockIcon, LogoutIcon, MailIcon, ShieldIcon, SlidersIcon, SunIcon,
  TrashIcon, UserIcon,
} from '../components/Icons';
import { LegalLinks } from '../components/LegalLinks';
import { queryState } from '../components/queryState';
import { SettingGroup, SettingRow } from '../components/SettingRow';
import { Sheet } from '../components/Sheet';
import { useApps } from '../hooks/useApps';
import { useCallbackParams } from '../hooks/useCallbackParams';
import { useDevices } from '../hooks/useDevices';
import { useMeta } from '../hooks/useMeta';
import { useNotifications } from '../hooks/useNotifications';
import { useOidcLabel } from '../hooks/useOidcLabel';
import { useOpenSheet, useSheetAfterReturn } from '../hooks/useOpenSheet';
import { useSession } from '../hooks/useSession';
import { useSignedOut } from '../hooks/useSignedOut';
import { useT } from '../i18n';
import { useNotificationsT } from '../i18n/notifications';
import { useStepsT } from '../i18n/steps';
import { useSecurityT } from '../i18n/security';
import { apiFetch, apiUrl, errorText } from '../lib/api';
import { storedAppearance } from '../lib/appearance';
import { callbackErrorText } from '../lib/oidc';
import { AppKey } from './account/AppKey';
import { BackdropChoice } from './account/BackdropChoice';
import { DeleteAccount } from './account/DeleteAccount';
import { Devices } from './account/Devices';
import { EmailForm } from './account/Email';
import { keyState } from './account/keyState';
import { Notifications } from './account/Notifications';
import { PasswordForm } from './account/Password';
import { LanguageChoice, NameForm } from './account/Personal';
import { ProviderLink } from './account/SignIn';
import { toConnect } from './account/toConnect';
import { LatestEvent, OwnSecurityLog } from './SecurityLog';

/** Everything a person sets for themselves: rows with what is set, each part in a sheet of its own. */
export function ProfilePage() {
  const t = useT();
  const me = useSession();
  const [open, show] = useOpenSheet();
  // Back from the provider: #oidc=linked, #reauth=ok or #error=<code>
  const callback = useCallbackParams();
  const [problem, setProblem] = useState(() => callbackErrorText(callback.error));
  useSheetAfterReturn(open, show, !!(callback.oidc || callback.reauth || callback.error));
  const provider = useOidcLabel();
  const { toast } = useFeedback();
  useEffect(() => {
    if (callback.oidc === 'linked') toast(t.account.linked(provider));
    if (callback.reauth === 'ok') toast(t.account.reauthDone);
  }, [callback, provider, t, toast]);
  const close = () => {
    setProblem('');
    show(null);
  };
  const error = problem && <p className="error" role="alert">{problem}</p>;
  return (
    <>
      <h1>{t.profile.title}</h1>
      <p className="subtle">{t.profile.signedInAs(me.username)}</p>
      {!open && error}
      <div className="settings">
        <div>
          <Personal show={show} />
          <Apps show={show} />
        </div>
        <div>
          <Security show={show} />
          <Data show={show} />
        </div>
      </div>
      <p className="subtle version">{APP_NAME} {__APP_VERSION__}</p>
      <LegalLinks />
      {open && <OpenSheet name={open} error={error} onClose={close} />}
    </>
  );
}

interface GroupProps {
  show: (sheet: string) => void;
}

function Personal({ show }: GroupProps) {
  const p = useT().profile;
  const n = useNotificationsT();
  const me = useSession();
  const morning = useNotifications().data;
  // The apps that show amounts of money on Today
  const money = useApps().data?.some((app) => app.kind === 'leistma' || app.kind === 'teilma' || app.kind === 'fahrma');
  return (
    <SettingGroup title={p.personal}>
      <SettingRow icon={<UserIcon />} title={p.name} value={me.display_name} onOpen={() => show('name')} />
      <SettingRow icon={<GlobeIcon />} title={p.language} value={me.locale ? p.languages[me.locale] : p.languageAuto} onOpen={() => show('language')} />
      <SettingRow icon={<ContrastIcon />} title={p.appearance} value={p.appearances[storedAppearance()]} onOpen={() => show('appearance')} />
      <SettingRow icon={<SunIcon />} title={p.backdrop} value={p.backdrops[me.backdrop]} onOpen={() => show('backdrop')} />
      {money && <SettingRow icon={<WalletIcon />} title={p.amounts} value={me.hide_amounts ? p.amountsHidden : p.amountsShown} onOpen={() => show('amounts')} />}
      {morning && <SettingRow icon={<BellIcon />} title={n.title} value={morning.this_device ? n.dailyAt(n.hour(morning.hour)) : morning.devices > 0 ? n.elsewhere : n.nowhere} onOpen={() => show('notifications')} />}
    </SettingGroup>
  );
}

/** What each app shows and allows here, and whether it is connected. */
function Apps({ show }: GroupProps) {
  const k = useT().keys;
  const s = useStepsT();
  const apps = useApps();
  const state = queryState([apps], !!apps.data);
  const open = toConnect(apps.data ?? []);
  return (
    <SettingGroup title={k.title} action={open.length > 1 && <Link className="button small quiet" to="/steps">{s.connectAll(open.length, open[0].name)}</Link>}>
      {state ? (
        <li className="row">{state}</li>
      ) : apps.data!.length === 0 ? (
        <li className="row"><span className="main subtle">{k.noApps}</span></li>
      ) : (
        apps.data!.map((app) => (
          <SettingRow
            key={app.source_id}
            icon={<AppMark kind={app.kind} />}
            title={app.name}
            value={keyState(app, k)}
            badge={app.outdated ? <span className="badge warn"><AlertIcon />{k.outdated}</span> : app.key_holder && !app.has_key && !app.connected && <span className="badge warn"><AlertIcon />{k.missing}</span>}
            onOpen={() => show(`app-${app.source_id}`)}
          />
        ))
      )}
    </SettingGroup>
  );
}

function Security({ show }: GroupProps) {
  const t = useT();
  const log = useSecurityT();
  const a = t.account;
  const me = useSession();
  const meta = useMeta().data;
  const provider = useOidcLabel();
  const devices = useDevices().data;
  return (
    <SettingGroup title={t.profile.security}>
      {hasEmail(meta, me) && (
        <SettingRow icon={<MailIcon />} title={a.email} value={me.email_pending ? a.emailWaiting : (me.email ?? a.noEmail)} onOpen={() => show('email')} />
      )}
      {(meta?.oidc || me.oidc) && (
        <SettingRow icon={<LinkIcon />} title={a.signInWith(provider)} value={me.oidc ? a.isLinked(linkedAs(me)) : a.isNotLinked} onOpen={() => show('signin')} />
      )}
      {meta?.password_login !== false && (
        <SettingRow icon={<LockIcon />} title={a.passwordName} value={me.has_password === false ? a.noPassword(provider) : a.hasPassword} onOpen={() => show('password')} />
      )}
      <SettingRow icon={<DevicesIcon />} title={a.devicesName} value={devices && a.devicesCount(devices.length)} onOpen={() => show('devices')} />
      <SettingRow icon={<ShieldIcon />} title={log.ownName} value={<LatestEvent />} onOpen={() => show('log')} />
    </SettingGroup>
  );
}

function Data({ show }: GroupProps) {
  const t = useT();
  const a = t.account;
  const me = useSession();
  const { confirm, toast } = useFeedback();
  const signedOut = useSignedOut();
  const logout = useMutation({
    mutationFn: () => apiFetch<void>('/v1/auth/logout', { method: 'POST' }),
    onSuccess: signedOut,
    onError: (error) => toast(errorText(error)),
  });
  const ask = async () => {
    if (await confirm(t.auth.confirmLogout, { confirmLabel: t.auth.logout })) logout.mutate();
  };
  return (
    <SettingGroup title={t.profile.data}>
      <SettingRow icon={<DownloadIcon />} title={a.myData} value={a.myDataShort} onOpen={() => show('data')} />
      {me.role === 'admin' && <SettingRow icon={<SlidersIcon />} title={t.nav.admin} value={t.admin.short} to="/admin" />}
      <SettingRow icon={<LogoutIcon />} title={t.auth.logout} onAct={() => void ask()} disabled={logout.isPending} />
      <SettingRow icon={<TrashIcon />} title={a.deleteTitle} danger onOpen={() => show('delete')} />
    </SettingGroup>
  );
}

type Session = ReturnType<typeof useSession>;

/** Without e-mail on the instance an address is useless; an old one can still be removed. */
const hasEmail = (meta: ReturnType<typeof useMeta>['data'], me: Session) => !!(meta?.mail || me.email);

const linkedAs = (me: Session) => me.oidc?.email ?? me.oidc?.preferred_username ?? null;

/** The sheet of that name; nothing for a name that is unknown or not for this person. */
function OpenSheet({ name, error, onClose }: { name: string; error: ReactNode; onClose: () => void }) {
  const t = useT();
  const { profile: p, account: a, keys: k } = t;
  const log = useSecurityT();
  const n = useNotificationsT();
  const me = useSession();
  const meta = useMeta().data;
  const provider = useOidcLabel();
  const apps = useApps().data;
  const sheet = (row: string, title: string, children: ReactNode, more: { text?: string; fields?: boolean } = {}) => (
    <Sheet key={name} name={row} title={title} onClose={onClose} {...more}>{error}{children}</Sheet>
  );
  if (name.startsWith('app-')) {
    const app = apps?.find((entry) => `app-${entry.source_id}` === name);
    if (!app) return null;
    const title = app.connected || app.has_key || app.key_holder === null ? keyState(app, k) : app.connectable || app.key_holder === 'person' ? k.connectWith(app.name) : k.missing;
    return sheet(app.name, title, <AppKey app={app} />);
  }
  switch (name) {
    case 'name':
      return sheet(p.name, p.nameTitle, <NameForm onDone={onClose} />, { fields: true });
    case 'language':
      return sheet(p.language, p.languageTitle, <LanguageChoice />);
    case 'appearance':
      return sheet(p.appearance, p.appearanceTitle, <AppearanceChoice label={p.appearance} options={p.appearances} />, { text: p.appearanceHint });
    case 'backdrop':
      return sheet(p.backdrop, p.backdropTitle, <BackdropChoice />, { text: p.backdropHint });
    case 'amounts':
      return sheet(p.amounts, p.amountsTitle, <HideAmounts />, { text: p.amountsHint });
    case 'notifications':
      if (!meta?.vapid_public_key) return null;
      return sheet(n.title, n.question, <Notifications />, { text: n.text });
    case 'email':
      if (!hasEmail(meta, me)) return null;
      return sheet(a.email, me.email ? a.emailCurrent(me.email) : a.emailNone, <EmailForm />, { text: a.emailHint });
    case 'signin':
      if (!meta?.oidc && !me.oidc) return null;
      return sheet(a.signInWith(provider), me.oidc ? a.linkedAs(provider, linkedAs(me)) : a.linkTitle(provider), <ProviderLink />, {
        text: me.oidc ? undefined : a.notLinked(provider),
      });
    case 'password':
      if (meta?.password_login === false) return null;
      return sheet(a.passwordName, me.has_password === false ? a.setPassword : a.password, <PasswordForm onDone={onClose} />, {
        text: me.has_password === false ? a.onlyProvider(provider) : undefined,
        fields: true,
      });
    case 'devices':
      return sheet(a.devicesName, a.devices, <Devices />);
    case 'log':
      return sheet(log.ownName, log.ownTitle, <OwnSecurityLog />, { text: log.ownIntro });
    case 'data':
      return sheet(a.myData, a.myDataTitle, <a className="button wide" href={apiUrl('/v1/account/export.json')} download>{a.download}</a>, { text: a.myDataHint });
    case 'delete':
      return sheet(a.deleteTitle, a.deleteQuestion, <DeleteAccount />, { text: a.deleteIntro });
    default:
      return null;
  }
}
