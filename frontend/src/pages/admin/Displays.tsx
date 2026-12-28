import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CopyField } from '../../components/CopyField';
import { useFeedback } from '../../components/feedback-context';
import { DISPLAYS_KEY } from '../../hooks/useAdmin';
import { useFormat } from '../../hooks/useFormat';
import { useT } from '../../i18n';
import { useDisplayT } from '../../i18n/display';
import { apiFetch, errorText } from '../../lib/api';
import type { DisplayCode, DisplayRead } from '../../lib/wall';

/** The way in for one device, shown only now: as a link, and as a code where nobody can send one. */
function WayIn({ made }: { made: DisplayCode }) {
  const t = useT().common;
  const w = useDisplayT();
  const f = useFormat();
  return (
    <div className="notice key-box">
      <p className="m-0" role="status">{w.ready(f.moment(made.expires_at))}</p>
      <CopyField value={made.url} label={w.link} copy={t.copy} copied={t.copied} />
      <p className="m-0">{w.byHand(made.url.split('#')[0].replace(/^https?:\/\//, ''))} <b className="code">{made.code}</b></p>
    </div>
  );
}

export function DisplayForm() {
  const w = useDisplayT();
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const create = useMutation({
    mutationFn: () => apiFetch<DisplayCode>('/v1/admin/displays', { method: 'POST', body: JSON.stringify({ name: name.trim() }) }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: DISPLAYS_KEY }),
  });
  if (create.data) return <WayIn made={create.data} />;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim()) create.mutate();
  };
  return (
    <form className="form" onSubmit={submit}>
      <label className="field">
        <span>{w.name}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} autoComplete="off" />
      </label>
      {create.isError && <p className="error m-0" role="alert">{errorText(create.error)}</p>}
      <button type="submit" className="button primary" disabled={create.isPending}>{w.create}</button>
    </form>
  );
}

/** One screen: which device it is, another link for it, and taking it down. */
export function DisplayDetails({ display, onGone }: { display: DisplayRead; onGone: () => void }) {
  const w = useDisplayT();
  const f = useFormat();
  const { confirm, toast } = useFeedback();
  const queryClient = useQueryClient();
  const changed = () => void queryClient.invalidateQueries({ queryKey: DISPLAYS_KEY });
  const path = `/v1/admin/displays/${display.id}`;
  const renew = useMutation({ mutationFn: () => apiFetch<DisplayCode>(`${path}/code`, { method: 'POST' }), onSuccess: changed });
  const remove = useMutation({
    mutationFn: () => apiFetch<void>(path, { method: 'DELETE' }),
    onSuccess: () => {
      toast(w.removed(display.name));
      changed();
      onGone();
    },
  });
  const ask = async () => {
    if (await confirm(w.confirmRemove(display.name), { confirmLabel: w.confirm, danger: true })) remove.mutate();
  };
  const failed = renew.error ?? remove.error;
  return (
    <>
      <dl className="particulars">
        <dt>{w.device}</dt>
        <dd>{display.opened ? (display.device ?? '–') : w.noDevice}</dd>
        {display.last_seen_at && <><dt>{w.lastSeen}</dt><dd>{f.moment(display.last_seen_at)}</dd></>}
        <dt>{w.readsAs}</dt>
        <dd>{w.sees(display.created_by)}</dd>
      </dl>
      {!display.active && !renew.data && <p className="hint">{w.inactive(display.created_by)}</p>}
      {failed && <p className="error" role="alert">{errorText(failed)}</p>}
      {renew.data ? <WayIn made={renew.data} /> : (
        <>
          <p className="hint">{w.newCodeHint}</p>
          <button type="button" className="button wide" onClick={() => renew.mutate()} disabled={renew.isPending}>{w.newCode}</button>
        </>
      )}
      <button type="button" className="button danger wide" onClick={() => void ask()} disabled={remove.isPending}>{w.remove}</button>
    </>
  );
}
