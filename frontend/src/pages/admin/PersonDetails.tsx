import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useFeedback } from '../../components/feedback-context';
import { GridIcon, KeyIcon, LinkIcon, LockIcon, MailIcon, SlidersIcon, TrashIcon } from '../../components/Icons';
import { SettingRow } from '../../components/SettingRow';
import { ShareLink } from '../../components/ShareLink';
import { APP_NAME } from '../../app/brand';
import { ADMIN_KEY, useInvitableApps, usePersonApps } from '../../hooks/useAdmin';
import { useFormat } from '../../hooks/useFormat';
import { useMeta } from '../../hooks/useMeta';
import { useOidcLabel } from '../../hooks/useOidcLabel';
import { useSession } from '../../hooks/useSession';
import { useT } from '../../i18n';
import { useStepsT } from '../../i18n/steps';
import { apiFetch, errorText } from '../../lib/api';
import type { AdminUser, InvitationCreated } from '../../lib/types';

/** An account: how the person gets in, and what an admin can do about it. Never what they trained. */
export function PersonDetails({ user, show, onGone }: { user: AdminUser; show: (sheet: string) => void; onGone: () => void }) {
  const a = useT().admin;
  const f = useFormat();
  const provider = useOidcLabel();
  const isMe = useSession().id === user.id;
  const ways = [user.has_password !== false && a.withPassword, user.oidc_linked && a.withProvider(provider)].filter(Boolean);
  return (
    <>
      <dl className="particulars">
        <dt>{a.role}</dt>
        <dd>{user.role === 'admin' ? a.roleAdmin : a.roleUser}</dd>
        {!user.is_active && <><dt>{a.state}</dt><dd>{a.inactive}</dd></>}
        {user.email && <><dt>{a.email}</dt><dd>{user.email}</dd></>}
        <dt>{a.signsIn}</dt>
        <dd>{ways.length ? ways.join(', ') : a.noWayIn}</dd>
        <dt>{a.last}</dt>
        <dd>{user.last_seen_at ? f.date(user.last_seen_at) : a.neverSeen}</dd>
      </dl>
      {isMe ? <p className="hint">{a.yourself}</p> : <PersonActions user={user} show={show} onGone={onGone} />}
    </>
  );
}

/** The apps the person has or was invited to, on the way to inviting them into more. */
function AppsRow({ user, show }: { user: AdminUser; show: (sheet: string) => void }) {
  const s = useStepsT();
  const apps = useInvitableApps().data;
  const has = usePersonApps(user.id).data;
  if (!apps?.length || !has) return null;
  const names = apps.filter((app) => has.some((entry) => entry.source_id === app.source_id)).map((app) => app.name);
  return <SettingRow icon={<GridIcon />} title={s.app} value={names.join(', ') || s.noneYet} onOpen={() => show(`person-${user.id}-apps`)} />;
}

function PersonActions({ user, show, onGone }: { user: AdminUser; show: (sheet: string) => void; onGone: () => void }) {
  const t = useT();
  const a = t.admin;
  const { confirm, toast } = useFeedback();
  const queryClient = useQueryClient();
  const mail = useMeta().data?.mail;
  const provider = useOidcLabel();
  const path = `/v1/admin/users/${user.id}`;
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ADMIN_KEY });
  const update = useMutation({
    mutationFn: (change: Partial<Pick<AdminUser, 'role' | 'is_active'>>) =>
      apiFetch<AdminUser>(path, { method: 'PATCH', body: JSON.stringify(change) }),
    onSuccess: () => {
      toast(t.common.saved);
      refresh();
    },
  });
  const unlink = useMutation({
    mutationFn: () => apiFetch<void>(`${path}/oidc`, { method: 'DELETE' }),
    onSuccess: () => {
      toast(a.oidcUnlinked(user.username));
      refresh();
    },
  });
  const reset = useMutation({
    mutationFn: (byMail: boolean) =>
      apiFetch<InvitationCreated>(`${path}/password-reset`, { method: 'POST', body: JSON.stringify({ send_email: byMail }) }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: () => apiFetch<void>(path, { method: 'DELETE' }),
    onSuccess: () => {
      toast(t.common.deleted);
      refresh();
      onGone();
    },
  });
  const deactivate = async () => {
    if (await confirm(a.confirmDeactivate(user.username), { confirmLabel: a.deactivate, danger: true })) update.mutate({ is_active: false });
  };
  const removeLink = async () => {
    if (await confirm(a.oidcUnlinkConfirm(user.username, provider), { confirmLabel: a.oidcUnlink, danger: true })) unlink.mutate();
  };
  const del = async () => {
    if (await confirm(a.confirmDelete(user.username), { confirmLabel: a.deletePerson, danger: true })) remove.mutate();
  };
  const busy = update.isPending || unlink.isPending || reset.isPending || remove.isPending;
  const error = update.error ?? unlink.error ?? reset.error ?? remove.error;
  return (
    <>
      {reset.data && (
        <div className="notice key-box">
          <p className="m-0" role="status">
            {reset.data.email_sent && user.email ? a.resetSent(user.username, user.email) : a.resetCreated(user.username)}
          </p>
          <ShareLink key={reset.data.url} url={reset.data.url} label={a.link} title={a.resetTitle(APP_NAME)} words={t.common.link} />
        </div>
      )}
      {error && <p className="error" role="alert">{errorText(error)}</p>}
      <ul className="group">
        {user.is_active && <AppsRow user={user} show={show} />}
        {user.is_active && <SettingRow icon={<KeyIcon />} title={a.resetLink} value={a.resetHint} onAct={() => reset.mutate(false)} disabled={busy} />}
        {user.is_active && user.email && mail && (
          <SettingRow icon={<MailIcon />} title={a.resetByMail} value={a.resetMailHint(user.email)} onAct={() => reset.mutate(true)} disabled={busy} />
        )}
        <SettingRow
          icon={<SlidersIcon />}
          title={user.role === 'admin' ? a.revokeAdmin : a.makeAdmin}
          onAct={() => update.mutate({ role: user.role === 'admin' ? 'user' : 'admin' })}
          disabled={busy}
        />
        {user.oidc_linked && <SettingRow icon={<LinkIcon />} title={a.oidcUnlink} onAct={() => void removeLink()} disabled={busy} />}
        {user.is_active ? (
          <SettingRow icon={<LockIcon />} title={a.deactivate} value={a.deactivateHint} onAct={() => void deactivate()} disabled={busy} />
        ) : (
          <SettingRow icon={<LockIcon />} title={a.reactivate} onAct={() => update.mutate({ is_active: true })} disabled={busy} />
        )}
        <SettingRow icon={<TrashIcon />} title={a.deletePerson} danger onAct={() => void del()} disabled={busy} />
      </ul>
    </>
  );
}
