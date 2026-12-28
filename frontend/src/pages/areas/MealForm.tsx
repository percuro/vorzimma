import { useRef, useState, type FormEvent } from 'react';
import type { TodaySource } from '../../lib/types';
import type { KitchenWeek, PlanEntry, Recipe } from '../../lib/areaTypes';
import { useAreaT } from '../../i18n/areas';
import { useArea, useAreaWrite } from '../../hooks/useArea';
import { useDayWords } from '../../hooks/useDayWords';
import { useFormat } from '../../hooks/useFormat';
import { useOnce } from '../../hooks/useOnce';
import { useSending } from '../../hooks/useSending';
import { useSession } from '../../hooks/useSession';
import { Badge } from '../../components/Badge';
import { queryState } from '../../components/queryState';
import { Sheet } from '../../components/Sheet';
import { mondayOf, validDay } from '../../lib/dates';
import { matching } from '../../lib/search';

const SHOWN = 12;

/** The last meal of the day that nothing is planned for yet: people plan their dinner. */
const freeSlot = (week: KitchenWeek | undefined, day: string): number | null =>
  week?.slots.filter((slot) => !week.entries.some((entry) => entry.day === day && entry.slot_id === slot.id)).at(-1)?.id ?? week?.slots.at(-1)?.id ?? null;

/** Something to eat for a day. */
export function MealForm({ source, day, onClose }: { source: TodaySource; day?: string; onClose: () => void }) {
  const w = useAreaT();
  return <Sheet name={w.planMeal} title={w.whatToEat} onClose={onClose}><MealChoice source={source} day={day} onDone={onClose} /></Sheet>;
}

/**
 * A recipe, found by a few letters, or in words what there is: a tap enters it. `instead`: in place of that
 * meal, on its day.
 */
export function MealChoice({ source, day: first, instead, onDone }: { source: TodaySource; day?: string; instead?: PlanEntry; onDone: () => void }) {
  const w = useAreaT();
  const f = useFormat();
  const me = useSession();
  const words = useDayWords();
  const withOnce = useOnce();
  const write = useAreaWrite(source);
  const [typed, setTyped] = useState('');
  const [chosenDay, setChosenDay] = useState(first ?? me.today);
  // null: not chosen, the page proposes one
  const [chosenSlot, setChosenSlot] = useState<number | 'none' | null>(null);
  const [busy, send] = useSending(onDone);
  const field = useRef<HTMLInputElement>(null);
  const day = validDay(chosenDay) ?? me.today;
  const week = useArea<KitchenWeek>(source, `meals?week=${mondayOf(day)}`, !instead);
  const recipes = useArea<Recipe[]>(source, 'recipes');
  const slots = week.data?.slots ?? [];
  const slot = chosenSlot === 'none' ? null : (chosenSlot ?? freeSlot(week.data, day));
  const found = matching(recipes.data ?? [], typed);
  const own = typed.trim();

  const plan = (what: { recipe_id: number } | { note: string }, title: string) => {
    const place = instead ? { day: instead.day, slot_id: instead.slot_id, ...('recipe_id' in what && { servings: instead.servings }) } : { day, slot_id: slot };
    void send(() => write('POST', instead ? `meals/${instead.id}/swap` : 'meals', withOnce({ ...place, ...what }), w.planned(title, words(me.today, place.day))));
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (found.length === 1 && own) plan({ recipe_id: found[0].id }, found[0].title);
    else if (found.length === 0 && own && recipes.data) plan({ note: own }, own);
    // Several fit: without the keyboard they are all in sight
    else field.current?.blur();
  };

  const waiting = queryState([recipes], recipes.data !== undefined);
  return (
    <>
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>{w.search}</span>
          <input ref={field} data-first="" type="search" value={typed} onChange={(event) => setTyped(event.target.value)} maxLength={200} autoComplete="off" enterKeyHint="done" />
        </label>
        {!instead && (
          <div className="grid-2">
            <label className="field"><span>{w.day}</span><input type="date" value={chosenDay} onChange={(event) => setChosenDay(event.target.value)} required /></label>
            {slots.length > 0 && (
              <label className="field">
                <span>{w.slot}</span>
                <select value={slot ?? 'none'} onChange={(event) => setChosenSlot(event.target.value === 'none' ? 'none' : Number(event.target.value))}>
                  {slots.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
                  <option value="none">{w.noSlot}</option>
                </select>
              </label>
            )}
          </div>
        )}
      </form>
      <h3>{w.recipes}</h3>
      {waiting ?? (
        <>
          {(found.length > 0 || own) && (
            <ul className="group">
              {found.slice(0, SHOWN).map((recipe) => (
                <li key={recipe.id}>
                  <button type="button" className="row" disabled={busy} onClick={() => plan({ recipe_id: recipe.id }, recipe.title)}>
                    <Badge topic="food" />
                    <span className="main"><span className="title">{recipe.title}</span><span className="meta">{recipe.last_cooked_on ? w.cooked(f.date(recipe.last_cooked_on)) : w.neverCooked}</span></span>
                  </button>
                </li>
              ))}
              {own && (
                <li>
                  <button type="button" className="row" disabled={busy} onClick={() => plan({ note: own }, own)}>
                    <Badge topic="food" /><span className="main"><span className="title">{w.asNote(own)}</span></span>
                  </button>
                </li>
              )}
            </ul>
          )}
          {found.length === 0 && <p className="foot">{own ? w.noRecipe : w.noRecipes}</p>}
          {found.length > SHOWN && <p className="foot">{w.moreRecipes(found.length - SHOWN)}</p>}
        </>
      )}
    </>
  );
}
