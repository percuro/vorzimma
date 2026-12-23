import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useFeedback } from '../../components/feedback-context';
import { useSession } from '../../hooks/useSession';
import { useSignedOut } from '../../hooks/useSignedOut';
import { useT } from '../../i18n';
import { apiFetch } from '../../lib/api';
import { Refusal } from './Reauth';

export function DeleteAccount() {
  const a = useT().account;
  const { confirm } = useFeedback();
  const signedOut = useSignedOut();
  const hasPassword = useSession().has_password !== false;
  const [password, setPassword] = useState('');
  const remove = useMutation({
    mutationFn: () =>
      apiFetch<void>('/v1/account', { method: 'DELETE', body: JSON.stringify({ password: hasPassword ? password : null }) }),
    onSuccess: signedOut,
  });
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (await confirm(a.deleteConfirm, { confirmLabel: a.deleteSubmit, danger: true })) remove.mutate();
  };
  return (
    <form className="form" onSubmit={(event) => void submit(event)}>
      {hasPassword && (
        <label className="field">
          <span>{a.deleteConfirmPassword}</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
        </label>
      )}
      <Refusal error={remove.error} />
      <button type="submit" className="button primary danger" disabled={remove.isPending || (hasPassword && !password)}>{a.deleteSubmit}</button>
    </form>
  );
}
