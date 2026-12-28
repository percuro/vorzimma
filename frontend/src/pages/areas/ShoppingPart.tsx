import { useState, type FormEvent } from 'react';
import type { TodaySource } from '../../lib/types';
import type { ShoppingLine } from '../../lib/areaTypes';
import { useI18n } from '../../i18n';
import { useAreaT } from '../../i18n/areas';
import { allows, useAreaWrite } from '../../hooks/useArea';
import { useSending } from '../../hooks/useSending';
import { lineEntry, type useShopping } from '../../hooks/useShopping';
import { PencilIcon } from '../../components/Icons';
import { queryState } from '../../components/queryState';
import { Sheet } from '../../components/Sheet';
import { TickRow } from '../../components/Tick';
import { joined } from '../../lib/dayItems';
import { lineAmount, lineName, lineText } from '../../lib/shopping';
import { AddLine } from '../today/AddLine';

/** The whole list, as one uses it in the shop. What is ticked off here stays where it was, so nothing moves under the finger. */
export function ShoppingPart({ source, shopping: { list, check } }: { source: TodaySource; shopping: ReturnType<typeof useShopping> }) {
  const w = useAreaT();
  const { t, lang } = useI18n();
  const [here, setHere] = useState<ReadonlySet<number>>(new Set());
  const [editing, setEditing] = useState<ShoppingLine | null>(null);
  const editable = allows(source, 'kitchen');
  const items = list.data?.items ?? [];
  const open = items.filter((line) => !line.checked || here.has(line.id));
  const bought = items.filter((line) => line.checked && !here.has(line.id));
  const row = (line: ShoppingLine) => {
    const name = lineName(line);
    return (
      <TickRow
        key={line.id}
        entry={lineEntry(source, line)}
        title={name}
        meta={joined([lineAmount(line, lang), line.note])}
        done={line.checked}
        finishes={!line.checked}
        onTick={() => {
          setHere((now) => new Set(now).add(line.id));
          void check(line, !line.checked);
        }}
      >
        {editable && <button type="button" className="icon-button" aria-label={w.editLine(name)} onClick={() => setEditing(line)}><PencilIcon /></button>}
      </TickRow>
    );
  };
  return (
    <>
      <AddLine source={source} />
      {queryState([list], list.data !== undefined) ?? (
        <>
          {open.length > 0 ? <ul className="group">{open.map(row)}</ul> : <p className="empty">{t.today.listEmpty}</p>}
          {bought.length > 0 && <details className="behind"><summary>{w.inBasket(bought.length)}</summary><ul className="group">{bought.map(row)}</ul></details>}
        </>
      )}
      {editing && <LineSheet source={source} line={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function LineSheet({ source, line, onClose }: { source: TodaySource; line: ShoppingLine; onClose: () => void }) {
  const w = useAreaT();
  const { t, lang } = useI18n();
  const write = useAreaWrite(source);
  const before = lineText(line, lang);
  const [text, setText] = useState(before);
  const [busy, send] = useSending(onClose);
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim() === before) return onClose();
    void send(() => write('PATCH', `shopping/${line.id}`, { text: text.trim(), version: line.version }, t.common.saved));
  };
  return (
    <Sheet name={t.today.shoppingList} title={lineName(line)} fields onClose={onClose}>
      <form className="form" onSubmit={save}>
        <label className="field">
          <span>{w.line}</span>
          <input value={text} onChange={(event) => setText(event.target.value)} maxLength={300} autoComplete="off" enterKeyHint="done" required />
          <span className="hint">{w.lineHint}</span>
        </label>
        <button type="submit" className="button primary" disabled={busy}>{t.common.save}</button>
      </form>
      <div className="sheet-actions">
        <button type="button" className="button danger" disabled={busy} onClick={() => void send(() => write('DELETE', `shopping/${line.id}`, null, w.removed(lineName(line))))}>{t.common.delete}</button>
      </div>
    </Sheet>
  );
}
