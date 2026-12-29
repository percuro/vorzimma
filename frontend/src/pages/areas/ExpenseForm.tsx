import { useId, useState, type FormEvent } from 'react';
import type { TodaySource } from '../../lib/types';
import type { SharedArea, SharedGroup } from '../../lib/areaTypes';
import { useT } from '../../i18n';
import { useAreaT } from '../../i18n/areas';
import { useArea, useAreaWrite } from '../../hooks/useArea';
import { useFormat } from '../../hooks/useFormat';
import { useOnce } from '../../hooks/useOnce';
import { useSending } from '../../hooks/useSending';
import { Picks } from '../../components/Picks';
import { queryState } from '../../components/queryState';
import { Sheet } from '../../components/Sheet';
import { readAmount } from '../../lib/amount';
import { startGroup } from '../../lib/sharing';

interface Props {
  source: TodaySource;
  onClose: () => void;
}

/** What someone paid for several, in equal parts. Everything finer is done in teilma. */
export function ExpenseForm({ source, onClose }: Props) {
  const w = useAreaT();
  const area = useArea<SharedArea>(source, 'shared');
  const groups = area.data?.groups;
  return (
    <Sheet name={w.expense} title={w.enterExpense} fields step={groups ? 'form' : 'wait'} onClose={onClose}>
      {queryState([area], groups !== undefined) ?? (groups!.length > 0 ? <Fields source={source} groups={groups!} onClose={onClose} /> : <p className="empty">{w.noGroups}</p>)}
    </Sheet>
  );
}

function Fields({ source, groups, onClose }: Props & { groups: SharedGroup[] }) {
  const t = useT();
  const w = useAreaT();
  const f = useFormat();
  const wrong = useId();
  const withOnce = useOnce();
  const write = useAreaWrite(source);
  const [busy, send] = useSending(onClose);
  const [groupId, setGroupId] = useState(startGroup(groups).id);
  const group = groups.find((entry) => entry.id === groupId) ?? groups[0];
  const people = group.people.map((person) => ({ id: person.user_id, name: person.me ? t.today.you : person.display_name }));
  const [title, setTitle] = useState('');
  const [typed, setTyped] = useState('');
  const [date, setDate] = useState(group.today);
  // Belong to the group: chosen anew with it
  const [payer, setPayer] = useState<number | null>(null);
  const [sharing, setSharing] = useState<number[] | null>(null);
  const [asked, setAsked] = useState(false);
  const paidBy = payer ?? group.people.find((person) => person.me)?.user_id ?? people[0]?.id;
  const sharedBy = sharing ?? people.map((person) => person.id);
  // Until somebody is left out or added, the group's own parts hold: teilma knows them
  const asUsual = group.usual_split && sharing === null;
  const cents = readAmount(typed);
  const change = (id: number) => {
    setGroupId(id);
    setPayer(null);
    setSharing(null);
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    setAsked(true);
    if (cents === null || sharedBy.length === 0) return;
    void send(() => write('POST', 'expenses', withOnce({ group_id: group.id, title: title.trim(), date, amount_cents: cents, currency: group.currency, payer_id: paidBy, ...(!asUsual && { people: sharedBy }) }), w.entered(title.trim())));
  };
  return (
    <form className="form" onSubmit={save}>
      <label className="field"><span>{w.whatFor}</span><input data-first="" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} autoComplete="off" required /></label>
      <label className="field">
        <span>{w.amount} ({group.currency})</span>
        <input inputMode="decimal" value={typed} onChange={(event) => setTyped(event.target.value)} maxLength={20} autoComplete="off" aria-invalid={asked && cents === null} aria-describedby={asked && cents === null ? wrong : undefined} required />
      </label>
      {asked && cents === null && <p className="error m-0" id={wrong} role="alert">{w.badAmount}</p>}
      {groups.length > 1 && (
        <label className="field">
          <span>{w.group}</span>
          <select value={group.id} onChange={(event) => change(Number(event.target.value))}>{groups.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select>
        </label>
      )}
      <div className="grid-2">
        <label className="field">
          <span>{w.payer}</span>
          <select value={paidBy} onChange={(event) => setPayer(Number(event.target.value))}>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select>
        </label>
        <label className="field"><span>{t.common.date}</span><input type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></label>
      </div>
      <Picks
        label={w.sharedBy}
        hint={asUsual ? w.asUsual : cents !== null && sharedBy.length > 1 ? w.each(f.money(cents / sharedBy.length, group.currency)) : undefined}
        options={people}
        chosen={sharedBy}
        onChange={setSharing}
      />
      <button type="submit" className="button primary" disabled={busy || sharedBy.length === 0}>{w.enterExpense}</button>
      <p className="hint m-0">{w.otherSplits}</p>
    </form>
  );
}
