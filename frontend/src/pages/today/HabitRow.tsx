import type { HabitItem } from '../../lib/types';
import { useT } from '../../i18n';
import { Badge } from '../../components/Badge';
import { MinusIcon, PlusIcon } from '../../components/Icons';
import { TickRow } from '../../components/Tick';
import { habitMeta, limitAt, nextState, shareOf, type HabitState } from '../../lib/tick';

/** A habit on a day: a tap is the next step, one with an amount can also go back or be done as a whole. */
export function HabitRow({ entry, habit, onSet }: { entry: string; habit: HabitItem; onSet: (state: HabitState) => void }) {
  const t = useT();
  const meta = habitMeta(habit, t);
  if (habit.id === null) return <li className="row"><Badge topic="habits" /><span className="main"><span className="title">{habit.name}</span>{meta && <span className="meta">{meta}</span>}</span></li>;
  const { target } = habit;
  const value = habit.value ?? 0;
  if (habit.at_most && target !== null) return <LimitRow habit={habit} target={target} meta={meta} onSet={onSet} />;
  const next = nextState(habit);
  return (
    <TickRow entry={entry} title={habit.name} meta={meta} done={habit.done} share={shareOf(habit)} finishes={next.done} onTick={() => onSet(next)}>
      {target !== null && (
        <span className="steps">
          <button type="button" className="icon-button" aria-label={t.tick.less(habit.name)} disabled={value === 0} onClick={() => onSet({ value: value - 1, done: value - 1 >= target })}><MinusIcon /></button>
          {!habit.done && <button type="button" className="button small" aria-label={t.tick.whole(habit.name)} onClick={() => onSet({ value: target, done: true })}>{t.tick.all}</button>}
        </span>
      )}
    </TickRow>
  );
}

/** "At most 2": nothing one could finish, so there is only more and less. */
function LimitRow({ habit, target, meta, onSet }: { habit: HabitItem; target: number; meta: string; onSet: (state: HabitState) => void }) {
  const t = useT();
  const value = habit.value ?? 0;
  return (
    <li className="row">
      <Badge topic="habits" />
      <span className="main"><span className="title">{habit.name}</span><span className="meta">{meta}</span></span>
      <span className="steps">
        <button type="button" className="icon-button" aria-label={t.tick.less(habit.name)} disabled={value === 0} onClick={() => onSet(limitAt(value - 1, target))}><MinusIcon /></button>
        <button type="button" className="icon-button" aria-label={t.tick.more(habit.name)} onClick={() => onSet(limitAt(value + 1, target))}><PlusIcon /></button>
      </span>
    </li>
  );
}
