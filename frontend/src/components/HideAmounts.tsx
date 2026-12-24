import { useState } from 'react';
import { useChangeMe } from '../hooks/useChangeMe';
import { useSession } from '../hooks/useSession';
import { useT } from '../i18n';
import { errorText } from '../lib/api';

/** Whether Today and the list of apps show amounts of money. Applies at once, on all devices. */
export function HideAmounts() {
  const { hide } = useT().money;
  const me = useSession();
  const save = useChangeMe();
  // The tick stands before the answer is there, and goes back when it could not be saved
  const [asked, setAsked] = useState<boolean | null>(null);
  const change = (hidden: boolean) => {
    setAsked(hidden);
    save.mutate({ hide_amounts: hidden }, { onError: () => setAsked(null) });
  };
  return (
    <>
      <label className="check hide-amounts">
        <input type="checkbox" checked={asked ?? me.hide_amounts} onChange={(event) => change(event.target.checked)} />
        {hide}
      </label>
      {save.isError && <p className="error" role="alert">{errorText(save.error)}</p>}
    </>
  );
}
