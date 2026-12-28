import { Suspense, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { CarToday, ChoresToday, Days, HabitItem, HabitsToday, KitchenToday, MoneyToday, SharedToday, TodaySource, TrainingToday } from '../../lib/types';
import { useT } from '../../i18n';
import { useFormat } from '../../hooks/useFormat';
import { habitEntry, shoppingEntry, useTick } from '../../hooks/useTick';
import { Badge } from '../../components/Badge';
import { ChevronRightIcon, MinusIcon, PlusIcon } from '../../components/Icons';
import { HideAmounts } from '../../components/HideAmounts';
import { Sheet } from '../../components/Sheet';
import { TickRow } from '../../components/Tick';
import { daysBetween } from '../../lib/dates';
import { joined } from '../../lib/dayItems';
import { appHref } from '../../lib/openApp';
import { moreChores, nextState, shareOf } from '../../lib/tick';
import { MiniSky } from '../../galaxy/lazyMini';
import { ChoreRow } from './ChoreRow';
import { habitMeta } from './entries';
import { Lanes } from './Lanes';
import { adviceLine, balanceWord, carLine, expiringLine, freeDetails, freeLine, trainingLine, weekLine } from './lines';
import { openLine } from './open';
import { TrainingDetails } from './Training';
import { BalanceLine, type SheetTopic } from './Tiles';

interface Props {
  source: TodaySource;
  topic: SheetTopic;
  day: string;
  days?: Days;
  onClose: () => void;
}

/** The details behind a tile. What can be done here is done here; the rest is a tap away in its app. */
export function DetailSheet(props: Props) {
  const { source, topic } = props;
  if (topic === 'habits' && source.habits) return <HabitsSheet {...props} habits={source.habits} />;
  if (topic === 'chores' && source.chores) return <ChoresSheet {...props} chores={source.chores} />;
  if (topic === 'food' && source.kitchen) return <FoodSheet {...props} kitchen={source.kitchen} />;
  if (topic === 'shopping' && source.kitchen) return <ShoppingSheet source={source} kitchen={source.kitchen} onClose={props.onClose} />;
  if (topic === 'car' && source.car) return <CarSheet {...props} car={source.car} />;
  if (topic === 'training' && source.training) return <TrainingSheet {...props} training={source.training} />;
  if (topic === 'money' && source.money) return <MoneySheet {...props} money={source.money} />;
  if (topic === 'shared' && source.shared) return <SharedSheet {...props} shared={source.shared} />;
  return null;
}

function TrainingSheet({ source, training, onClose }: Props & { training: TrainingToday }) {
  const t = useT();
  const { goal, readiness } = training;
  // The balance has weighed the recovery already: one of the two is enough
  const state = balanceWord(training, t) ?? (adviceLine(training, t) || (readiness && t.training.readiness[readiness]));
  return (
    <Sheet
      name={t.today.cardTitle.training}
      title={trainingLine(training, t)}
      text={joined([weekLine(training, t), state, goal && t.training.daysLeft(goal.days_left, goal.name)])}
      onClose={onClose}
    >
      <Link className="sky-link" to="/galaxy"><Suspense><MiniSky /></Suspense><span>{t.galaxy.enter}<ChevronRightIcon /></span></Link>
      <TrainingDetails source={source} training={training} />
      <OpenApp source={source} />
    </Sheet>
  );
}

function OpenApp({ source, path }: { source: TodaySource; path?: string | null }) {
  const t = useT();
  return <a className="button wide" href={appHref(source.open_url, path)}>{t.nav.openApp(source.name)}<ChevronRightIcon /></a>;
}

function LinkRow({ source, path, children }: { source: TodaySource; path: string | null; children: ReactNode }) {
  const t = useT();
  if (!path) return <li className="row">{children}</li>;
  return <li><a className="row" href={appHref(source.open_url, path)}>{children}<span className="sr-only">{t.nav.openApp(source.name)}</span><ChevronRightIcon /></a></li>;
}

function HabitRow({ source, habit }: { source: TodaySource; habit: HabitItem }) {
  const t = useT();
  const { tapHabit, setHabit } = useTick();
  const meta = habitMeta(habit, t);
  if (habit.id === null) return <li className="row"><Badge topic="habits" /><span className="main"><span className="title">{habit.name}</span>{meta && <span className="meta">{meta}</span>}</span></li>;
  const { target } = habit;
  const value = habit.value ?? 0;
  return (
    <TickRow entry={habitEntry(source, habit)} title={habit.name} meta={meta} done={habit.done} share={shareOf(habit)} finishes={nextState(habit).done} onTick={() => tapHabit(source, habit)}>
      {target !== null && (
        <span className="steps">
          <button type="button" className="icon-button" aria-label={t.tick.less(habit.name)} disabled={value === 0} onClick={() => setHabit(source, habit, { value: value - 1, done: value - 1 >= target })}><MinusIcon /></button>
          {!habit.done && <button type="button" className="button small" aria-label={t.tick.whole(habit.name)} onClick={() => setHabit(source, habit, { value: target, done: true })}>{t.tick.all}</button>}
        </span>
      )}
    </TickRow>
  );
}

function HabitsSheet({ source, habits, onClose }: Props & { habits: HabitsToday }) {
  const t = useT();
  const f = useFormat();
  const most = Math.max(...habits.last_days.map((day) => day.due), 1);
  return (
    <Sheet name={t.today.cardTitle.habits} title={habits.due === 0 ? t.today.noHabitsDue : t.today.doneOf(habits.done, habits.due)} onClose={onClose}>
      {habits.items.length > 0 && <ul className="group">{habits.items.map((habit, index) => <HabitRow key={habit.id ?? index} source={source} habit={habit} />)}</ul>}
      {habits.last_days.length === 7 && (
        <>
          <h3>{t.today.lastDays}</h3>
          <ol className="group bars">
            {habits.last_days.map((day, index) => (
              <li key={day.date} className={index === 6 ? 'now' : undefined}>
                <span aria-hidden="true">{day.done}</span>
                <i style={{ '--v': day.done / most } as CSSProperties} aria-hidden="true" />
                <span aria-hidden="true">{f.weekday(day.date)}</span>
                <span className="sr-only">{t.today.dayCount(f.weekday(day.date), day.done, day.due)}</span>
              </li>
            ))}
          </ol>
        </>
      )}
      <OpenApp source={source} />
    </Sheet>
  );
}

function ChoresSheet({ source, chores, onClose }: Props & { chores: ChoresToday }) {
  const t = useT();
  const more = moreChores(chores);
  return (
    <Sheet
      name={t.today.cardTitle.chores}
      title={chores.due_count > 0 ? t.today.openCount(chores.due_count) : chores.done > 0 ? t.today.allChoresDone : t.today.noChoresDue}
      text={joined([chores.due_count > 0 && chores.done > 0 && t.today.choresDone(chores.done), chores.week && chores.week.total > 0 && t.today.weekDone(chores.week.done, chores.week.total)])}
      onClose={onClose}
    >
      {chores.due.length > 0 && (
        <ul className="group">
          {chores.due.map((task, index) => <ChoreRow key={task.id ?? index} source={source} chores={chores} task={task} />)}
        </ul>
      )}
      {more > 0 && <p className="foot">{t.tasks.moreIn(more, source.name)}</p>}
      <OpenApp source={source} />
    </Sheet>
  );
}

function FoodSheet({ source, kitchen, day, days, onClose }: Props & { kitchen: KitchenToday }) {
  const t = useT();
  const f = useFormat();
  const next = kitchen.meals.find((meal) => !meal.done);
  const ahead = days?.sources.find((entry) => entry.id === source.id)?.meals.filter((meal) => meal.day > day) ?? [];
  const row = (meal: KitchenToday['meals'][number], when: string, key: string) => (
    <LinkRow key={key} source={source} path={meal.path}>
      <Badge topic="food" />
      <span className="main">
        <span className="title">{meal.title ?? t.today.mealKind(meal.kind)}</span>
        <span className="meta">{joined([when, meal.slot, meal.kind === 'leftovers' && meal.title !== null && t.today.leftovers, meal.done && t.today.eaten])}</span>
      </span>
    </LinkRow>
  );
  return (
    <Sheet
      name={t.today.cardTitle.food}
      title={next ? (next.title ?? t.today.mealKind(next.kind)) : kitchen.meals.length > 0 ? t.today.allEaten : t.today.nothingPlanned}
      text={expiringLine(kitchen, day, t, f)}
      onClose={onClose}
    >
      {kitchen.meals.length > 0 && <ul className="group">{kitchen.meals.map((meal, index) => row(meal, '', `m${index}`))}</ul>}
      {ahead.length > 0 && <><h3>{t.today.nextDays}</h3><ul className="group">{ahead.map((meal, index) => row(meal, daysBetween(day, meal.day) === 1 ? t.today.tomorrow : f.short(meal.day), `a${index}`))}</ul></>}
      <OpenApp source={source} />
    </Sheet>
  );
}

const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (byte) => byte.toString(16).padStart(2, '0')).join('');

/** The shopping list: tick off, and put something on it. Also behind the "+" of every page (`write`). */
export function ShoppingSheet({ source, kitchen, write = false, onClose }: { source: TodaySource; kitchen: KitchenToday; write?: boolean; onClose: () => void }) {
  const t = useT();
  const { setBought, add } = useTick();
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
  const more = kitchen.shopping_count - kitchen.shopping.filter((item) => !item.checked).length;
  return (
    <Sheet name={t.today.shoppingList} title={kitchen.shopping_count > 0 ? `${kitchen.shopping_count} ${t.today.things(kitchen.shopping_count)}` : t.today.listEmpty} onClose={onClose}>
      <form className="add" onSubmit={(event) => void submit(event)}>
        <input
          data-first={write ? '' : undefined}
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
      {kitchen.shopping.length > 0 && (
        <ul className="group">
          {kitchen.shopping.map((item, index) => item.id === null
            ? <li key={index} className="row"><Badge topic="shopping" /><span className="main"><span className="title">{item.text}</span></span></li>
            : <TickRow key={item.id} entry={shoppingEntry(source, item)} title={item.text} done={!!item.checked} finishes={!item.checked} onTick={() => setBought(source, item, !item.checked)} />)}
        </ul>
      )}
      {more > 0 && <p className="foot">{t.tasks.moreIn(more, source.name)}</p>}
      <OpenApp source={source} path={kitchen.shopping_path} />
    </Sheet>
  );
}

function CarSheet({ source, car, day, onClose }: Props & { car: CarToday }) {
  const t = useT();
  const f = useFormat();
  // A time on a day other than today says which day: "morgen 07:30", "Mo 14.12. 18:00"
  const at = (local: string) => {
    const offset = daysBetween(day, local.slice(0, 10));
    return offset === 0 ? f.clock(local) : `${offset === 1 ? t.today.relativeDay(1, '') : f.short(local)} ${f.clock(local)}`;
  };
  const span = (start: string, end: string) => (start.slice(0, 10) === end.slice(0, 10) ? `${at(start)}–${f.clock(end)}` : `${at(start)} – ${at(end)}`);
  const more = car.reservations_count - car.reservations.length;
  return (
    <Sheet name={t.today.cardTitle.car} title={carLine(car, day, t, f)} text={car.balance && <BalanceLine balance={car.balance} />} onClose={onClose}>
      <Lanes car={car} day={day} />
      {car.open_trips.length + car.reservations.length > 0 ? (
        <ul className="group">
          {car.open_trips.map((trip, index) => (
            <LinkRow key={`t${index}`} source={source} path={trip.path}>
              <Badge topic="car" />
              <span className="main"><span className="title">{t.today.tripOpen}</span><span className="meta">{joined([trip.car, trip.mine ? t.today.you : trip.name, t.today.fromKm(f.number(trip.start_km))])}</span></span>
              <span className="tail">{t.today.since(f.short(trip.date))}</span>
            </LinkRow>
          ))}
          {car.reservations.map((reservation, index) => (
            <LinkRow key={`r${index}`} source={source} path={reservation.path}>
              <Badge topic="car" />
              <span className="main"><span className="title">{span(reservation.starts_at, reservation.ends_at)}</span><span className="meta">{joined([reservation.car, !reservation.mine && reservation.name])}</span></span>
              {reservation.mine && <span className="badge info">{t.today.you}</span>}
            </LinkRow>
          ))}
        </ul>
      ) : <p className="foot">{t.today.noReservations}</p>}
      {more > 0 && <p className="foot">{t.today.moreReservations(more)}</p>}
      <OpenApp source={source} />
    </Sheet>
  );
}

/** Opened on purpose: the amounts stand here even where Today hides them. */
function MoneySheet({ source, money, day, onClose }: Props & { money: MoneyToday }) {
  const t = useT();
  const f = useFormat();
  const { free, due } = money;
  return (
    <Sheet name={t.today.cardTitle.money} title={freeLine(money, t, f)} text={free ? freeDetails(free, day, t, f) : t.money.noStandingText} onClose={onClose}>
      {due.length > 0 ? (
        <>
          <h3>{t.money.due(!!free?.until_payday)}</h3>
          <ul className="group">
            {due.map((item, index) => (
              <LinkRow key={index} source={source} path={item.path}>
                <Badge topic="money" />
                <span className="main"><span className="title">{item.name}</span><span className="meta">{t.today.relativeDay(daysBetween(day, item.day), f.short(item.day))}</span></span>
                <span className="tail">{f.money(item.cents, 'EUR')}</span>
              </LinkRow>
            ))}
          </ul>
        </>
      ) : free && <p className="foot">{t.money.nothingDue}</p>}
      <HideAmounts />
      <OpenApp source={source} />
    </Sheet>
  );
}

/** Every open amount, a row each; who with is in teilma. Opened on purpose, like the money. */
function SharedSheet({ source, shared: { open }, onClose }: Props & { shared: SharedToday }) {
  const t = useT();
  const f = useFormat();
  // Something to get and something to owe in one currency: that is over several groups
  const both = open.some((item, index) => open.findIndex((other) => other.currency === item.currency) !== index);
  return (
    <Sheet name={t.today.cardTitle.shared} title={open.length > 0 ? openLine(open[0], t, f) : t.shared.even} text={open.length > 0 ? undefined : t.shared.evenText} onClose={onClose}>
      {open.length > 1 && (
        <ul className="group">
          {open.map((item) => (
            <li key={`${item.currency}${item.to_me}`} className="row">
              <Badge topic="shared" />
              <span className="main"><span className="title">{item.to_me ? t.shared.youGet : t.shared.youOwe}</span></span>
              <span className="tail">{f.money(item.cents, item.currency)}</span>
            </li>
          ))}
        </ul>
      )}
      {both && <p className="foot">{t.shared.apart}</p>}
      <HideAmounts />
      <OpenApp source={source} />
    </Sheet>
  );
}
