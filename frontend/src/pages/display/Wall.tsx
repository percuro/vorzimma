import type { ReactNode } from 'react';
import { Badge } from '../../components/Badge';
import { CheckIcon } from '../../components/Icons';
import { Sky } from '../../components/Sky';
import { useFormat } from '../../hooks/useFormat';
import { useT } from '../../i18n';
import { useDisplayT } from '../../i18n/display';
import { addDays, plusMinutes } from '../../lib/dates';
import { eventTime, joined } from '../../lib/dayItems';
import type { Topic } from '../../lib/topics';
import { fit, isNight, isOver, type WallDay, type WallEvent, type WallMeal, type WallRead, type WallTask } from '../../lib/wall';

// More than that is no glance any more
const ROOM_TODAY = 6;
const ROOM_AHEAD = 4;
// Asked every five minutes: after two answers that did not come it says how old it is
const OLD_AFTER = 12;

type WallTopic = Extract<Topic, 'food' | 'chores' | 'calendar'>;

interface WallProps {
  wall: WallRead;
  /** Now, and when the answer came, on the household's clock: "2026-12-28T17:42" */
  now: string;
  asOf: string;
}

/** The day in large type, for a screen nobody touches: today, and smaller what the next days bring. */
export function Wall({ wall, now, asOf }: WallProps) {
  const t = useT();
  const w = useDisplayT();
  const f = useFormat();
  const day = now.slice(0, 10);
  const today = wall.days.find((entry) => entry.day === day);
  const ahead = wall.days.filter((entry) => entry.day > day);
  const old = plusMinutes(asOf, OLD_AFTER) < now;
  const silent = wall.missing.map((entry) => entry.name).join(', ');
  const titles = t.today.cardTitle;
  return (
    <main className={isNight(now) ? 'wall night' : 'wall'}>
      <Sky backdrop={wall.backdrop} />
      <header>
        <p className="clock">{f.clock(`${now}:00`)}</p>
        <h1>{f.long(day)}</h1>
      </header>
      {today ? (
        <div className="wall-today">
          {wall.has_meals && (
            <Part topic="food" title={titles.food} empty={w.nothing.food} list={today.meals} over={(meal) => meal.done} line={(meal) => <MealLine meal={meal} />} />
          )}
          {wall.has_tasks && (
            <Part topic="chores" title={titles.chores} empty={w.nothing.chores} list={[...today.tasks].sort((a, b) => Number(a.done) - Number(b.done))} over={(task) => task.done} line={(task) => <TaskLine task={task} />} />
          )}
          {wall.has_events && (
            <Part topic="calendar" title={titles.calendar} empty={w.nothing.calendar} list={today.events} over={(event) => isOver(event, now)} line={(event) => <EventLine event={event} day={day} />} />
          )}
        </div>
      ) : <p className="tile">{w.noDay}</p>}
      {ahead.length > 0 && (
        <section aria-labelledby="ahead">
          <h2 className="sr-only" id="ahead">{w.ahead}</h2>
          <ol className="wall-ahead">
            {ahead.map((entry) => (
              <li key={entry.day}>
                <h3>{entry.day === addDays(day, 1) ? w.tomorrow : f.short(entry.day)}</h3>
                <Ahead day={entry} />
              </li>
            ))}
          </ol>
        </section>
      )}
      {(old || silent) && <p className="foot" role="status">{joined([old && w.asOf(asOf.slice(0, 10) === day ? f.clock(`${asOf}:00`) : `${f.short(asOf)} ${f.clock(`${asOf}:00`)}`), silent && w.silent(silent)])}</p>}
    </main>
  );
}

interface PartProps<T> {
  topic: WallTopic;
  title: string;
  empty: string;
  list: T[];
  over: (entry: T) => boolean;
  line: (entry: T) => ReactNode;
}

function Part<T>({ topic, title, empty, list, over, line }: PartProps<T>) {
  const w = useDisplayT();
  const { shown, more } = fit(list, ROOM_TODAY, over);
  return (
    <section className="tile" aria-label={title}>
      <h2 className="tile-head"><Badge topic={topic} />{title}</h2>
      {list.length === 0 ? <p className="none">{empty}</p> : (
        <ul>
          {shown.map((entry, index) => <li key={index} className={over(entry) ? 'over' : undefined}>{line(entry)}</li>)}
          {more > 0 && <li className="more">{w.more(more)}</li>}
        </ul>
      )}
    </section>
  );
}

const Line = ({ title, meta, late, done }: { title: string; meta: string; late?: boolean; done?: boolean }) => (
  <>
    <b>{title}{done && <CheckIcon />}</b>
    {meta && <span className={late ? 'late' : undefined}>{meta}</span>}
  </>
);

function MealLine({ meal }: { meal: WallMeal }) {
  const t = useT().today;
  return <Line title={meal.title ?? t.mealKind(meal.kind)} meta={joined([meal.slot, meal.kind === 'leftovers' && meal.title !== null && t.leftovers, meal.done && t.eaten])} done={meal.done} />;
}

function TaskLine({ task }: { task: WallTask }) {
  const t = useT();
  const w = useDisplayT();
  const meta = task.done
    ? (task.name ? t.days.doneBy(task.name) : w.done)
    : joined([task.name && t.today.turn(task.name), task.overdue_days > 0 && `${t.today.overdueLabel} ${t.today.overdue(task.overdue_days)}`]);
  return <Line title={task.title} meta={meta} late={!task.done && task.overdue_days > 0} done={task.done} />;
}

function EventLine({ event, day }: { event: WallEvent; day: string }) {
  const t = useT();
  const f = useFormat();
  return <Line title={event.title ?? t.today.untitled} meta={eventTime(event, day, t, f)} />;
}

/** A day to come in a few words: what is cooked, when somebody has to be somewhere, what is due. */
function Ahead({ day }: { day: WallDay }) {
  const t = useT();
  const w = useDisplayT();
  const f = useFormat();
  const lines: { topic: WallTopic; title: string; meta: string }[] = [
    ...day.events.map((event) => ({ topic: 'calendar' as const, title: event.title ?? t.today.untitled, meta: event.starts_at ? eventTime(event, day.day, t, f) : '' })),
    ...day.meals.map((meal) => ({ topic: 'food' as const, title: meal.title ?? t.today.mealKind(meal.kind), meta: '' })),
    ...day.tasks.filter((task) => !task.done).map((task) => ({ topic: 'chores' as const, title: task.title, meta: task.name ?? '' })),
  ];
  const { shown, more } = fit(lines, ROOM_AHEAD, () => false);
  if (lines.length === 0) return <p className="none">{DASH}</p>;
  return (
    <ul>
      {shown.map((line, index) => (
        <li key={index}>
          <Badge topic={line.topic} />
          <span>{line.title}{line.meta && <small>{line.meta}</small>}</span>
        </li>
      ))}
      {more > 0 && <li className="more">{w.more(more)}</li>}
    </ul>
  );
}

const DASH = '–';
