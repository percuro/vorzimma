import { useState, type FormEvent } from 'react';
import type { TodaySource } from '../../lib/types';
import { useT } from '../../i18n';
import { useTick } from '../../hooks/useTick';
import { PlusIcon } from '../../components/Icons';
import { newKey } from '../../lib/once';

/** One more thing for the shopping list, in the words one would write on paper. `first`: has the focus in its sheet. */
export function AddLine({ source, first = false }: { source: TodaySource; first?: boolean }) {
  const t = useT();
  const { add } = useTick();
  // One key per line: sent again after a lost answer, it is still added once
  const [draft, setDraft] = useState({ text: '', once: newKey() });
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const text = draft.text.trim();
    if (!text || busy) return;
    setBusy(true);
    if (await add(source, text, draft.once)) setDraft((now) => (now.once === draft.once ? { text: '', once: newKey() } : now));
    setBusy(false);
  };
  return (
    <form className="add" onSubmit={(event) => void submit(event)}>
      <input
        data-first={first ? '' : undefined}
        aria-label={t.tick.addLabel}
        placeholder={t.tick.add}
        value={draft.text}
        onChange={(event) => setDraft({ text: event.target.value, once: newKey() })}
        maxLength={300}
        autoComplete="off"
        enterKeyHint="done"
      />
      <button type="submit" className="round" aria-label={t.tick.addButton}><PlusIcon /></button>
    </form>
  );
}
