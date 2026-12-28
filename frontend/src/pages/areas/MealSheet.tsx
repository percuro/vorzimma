import { useState, type FormEvent } from 'react';
import type { TodaySource } from '../../lib/types';
import type { KitchenWeek, PlanEntry } from '../../lib/areaTypes';
import { useT } from '../../i18n';
import { useAreaT } from '../../i18n/areas';
import { useAreaWrite } from '../../hooks/useArea';
import { useFormat } from '../../hooks/useFormat';
import { useSending } from '../../hooks/useSending';
import { useFeedback } from '../../components/feedback-context';
import { Sheet } from '../../components/Sheet';
import { joined } from '../../lib/dayItems';
import { OpenApp } from '../today/AppLinks';
import { MealChoice } from './MealForm';

/** A planned meal: on another day, for more people, something else instead, or not at all. */
export function MealSheet({ source, entry, slots, onClose }: { source: TodaySource; entry: PlanEntry; slots: KitchenWeek['slots']; onClose: () => void }) {
  const t = useT();
  const w = useAreaT();
  const f = useFormat();
  const { confirm } = useFeedback();
  const write = useAreaWrite(source);
  const [swapping, setSwapping] = useState(false);
  const [day, setDay] = useState(entry.day);
  const [slot, setSlot] = useState(entry.slot_id);
  const [servings, setServings] = useState(String(entry.servings ?? ''));
  const [busy, send] = useSending(onClose);
  const title = entry.title ?? w.meal;

  const save = (event: FormEvent) => {
    event.preventDefault();
    const changes = {
      ...(day !== entry.day && { day }),
      ...(slot !== entry.slot_id && { slot_id: slot }),
      ...(entry.servings !== null && Number(servings) !== entry.servings && { servings: Number(servings) }),
    };
    if (Object.keys(changes).length === 0) return onClose();
    void send(() => write('PATCH', `meals/${entry.id}`, { version: entry.version, ...changes }, t.common.saved));
  };
  const drop = async () => {
    if (await confirm(w.dropMealSure(title), { confirmLabel: w.dropMeal, danger: true })) await send(() => write('DELETE', `meals/${entry.id}`, null, w.dropped(title)));
  };

  if (swapping) {
    return (
      <Sheet name={w.swap} title={w.swapFor(title)} text={f.long(entry.day)} step="swap" onClose={onClose}>
        <MealChoice source={source} instead={entry} onDone={onClose} />
      </Sheet>
    );
  }
  return (
    <Sheet name={w.meal} title={title} text={joined([f.long(entry.day), slots.find(({ id }) => id === entry.slot_id)?.name])} step="edit" onClose={onClose}>
      <form className="form" onSubmit={save}>
        <div className="grid-2">
          <label className="field"><span>{w.day}</span><input type="date" value={day} onChange={(event) => setDay(event.target.value)} required /></label>
          {slots.length > 0 && (
            <label className="field">
              <span>{w.slot}</span>
              <select value={slot ?? 'none'} onChange={(event) => setSlot(event.target.value === 'none' ? null : Number(event.target.value))}>
                {slots.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                <option value="none">{w.noSlot}</option>
              </select>
            </label>
          )}
          {entry.servings !== null && <label className="field"><span>{w.servings}</span><input type="number" inputMode="numeric" min={1} max={99} value={servings} onChange={(event) => setServings(event.target.value)} required /></label>}
        </div>
        <button type="submit" className="button primary" disabled={busy}>{t.common.save}</button>
      </form>
      <div className="sheet-actions">
        <button type="button" className="button" disabled={busy} onClick={() => setSwapping(true)}>{w.swap}</button>
        <button type="button" className="button danger" disabled={busy} onClick={() => void drop()}>{w.dropMeal}</button>
      </div>
      <OpenApp source={source} path={entry.path} />
    </Sheet>
  );
}
