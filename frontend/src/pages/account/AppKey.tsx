import { useState, type FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useFeedback } from '../../components/feedback-context';
import { APPS_KEY } from '../../hooks/useApps';
import { useFormat } from '../../hooks/useFormat';
import { useT, type Messages } from '../../i18n';
import { apiFetch, errorText } from '../../lib/api';
import type { AccountKey } from '../../lib/types';

/** The person's own key for an app: entering it, replacing it, taking it away. It is never shown again. */
export function AppKey({ app }: { app: AccountKey }) {
  const k = useT().keys;
  const [replacing, setReplacing] = useState(false);
  if (app.key_holder === null) return <p className="m-0">{k.noPreviewHint}</p>;
  if (app.key_holder === 'household') return <p className="m-0">{k.householdHint}</p>;
  return app.has_key && !replacing
    ? <Entered app={app} onReplace={() => setReplacing(true)} />
    : <KeyForm app={app} onDone={() => setReplacing(false)} onCancel={replacing ? () => setReplacing(false) : undefined} />;
}

function useKeyChanged() {
  const queryClient = useQueryClient();
  return () => {
    for (const queryKey of [APPS_KEY, ['today'], ['workouts'], ['days']]) void queryClient.invalidateQueries({ queryKey });
  };
}

function Entered({ app, onReplace }: { app: AccountKey; onReplace: () => void }) {
  const k = useT().keys;
  const f = useFormat();
  const { confirm, toast } = useFeedback();
  const changed = useKeyChanged();
  const remove = useMutation({
    mutationFn: () => apiFetch<void>(`/v1/account/keys/${app.source_id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast(k.removed(app.name));
      changed();
    },
  });
  const ask = async () => {
    if (await confirm(k.removeConfirm(app.name), { confirmLabel: k.remove, danger: true })) remove.mutate();
  };
  return (
    <>
      <p className="m-0">{k.endsWith(app.hint ?? '', app.updated_at ? f.date(app.updated_at) : null)}</p>
      <div className="button-row wide">
        <button type="button" className="button" onClick={onReplace}>{k.replace}</button>
        <button type="button" className="button danger" onClick={() => void ask()} disabled={remove.isPending}>{k.remove}</button>
      </div>
      {remove.isError && <p className="error" role="alert">{errorText(remove.error)}</p>}
    </>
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
