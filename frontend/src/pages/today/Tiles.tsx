import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { CarToday, ChoresToday, Days, HabitsToday, KitchenToday, TodaySource } from '../../lib/types';
import { useT } from '../../i18n';
import { useFormat } from '../../hooks/useFormat';
import { Badge } from '../../components/Badge';
import { ChevronRightIcon } from '../../components/Icons';
import { appHref } from '../../lib/openApp';
import type { Topic } from '../../lib/topics';
import { joined } from '../../lib/dayItems';
import { daysAround } from './entries';
import { Lanes } from './Lanes';
import { carLine, expiringLine } from './lines';
import { TrainingTile } from './Training';
import { Missing } from './Missing';

export type SheetTopic = Exclude<Topic, 'calendar'>;

/** One thing at a glance, each with its own instrument. A tap anywhere opens its sheet. */
function Tile({ topic, title, className = '', order, onOpen, children }: { topic: Topic; title: string; className?: string; order: number; onOpen?: () => void; children: ReactNode }) {
  const t = useT();
  return (
    <section className={`tile ${className}`} style={{ '--n': order } as CSSProperties} aria-label={title}>
      <h2 className="tile-head"><Badge topic={topic} />{title}</h2>
      {children}
      {onOpen && <button type="button" className="cover" aria-label={t.today.details(title)} onClick={onOpen} />}
    </section>
  );
}

const cell = (share: number | null) => ({ className: share === null ? 'off' : undefined, style: { '--p': `${(share ?? 0) * 100}%` } as CSSProperties });

/** Seven days as a field of light, a row per habit; the last column is today. */
function HabitField({ habits }: { habits: HabitsToday }) {
  const known = habits.items.filter((item) => item.days.length === 7).slice(0, 8);
  const rows = known.length > 0 ? known.map((item) => item.days) : habits.last_days.length === 7 ? [habits.last_days.map((day) => (day.due > 0 ? day.done / day.due : null))] : [];
  if (rows.length === 0) return null;
  return <div className="field-of-days" aria-hidden="true">{rows.flatMap((row, line) => row.map((share, index) => <i key={`${line}-${index}`} {...cell(share)} />))}</div>;
}

function HabitsTile({ habits }: { habits: HabitsToday }) {
  const t = useT();
  const f = useFormat();
  if (habits.due === 0) return <p className="txt">{t.today.noHabitsDue}</p>;
  return (
    <>
      <p className="fig"><b>{habits.done}</b> <small>{t.today.ofTotal(habits.due)}</small></p>
      <HabitField habits={habits} />
      {habits.last_days.length === 7 && <p className="sr-only">{t.today.habitsChart(habits.last_days.map((day) => t.today.dayCount(f.weekday(day.date), day.done, day.due)))}</p>}
    </>
  );
}

/** Capsules: a column per day around today, a capsule per chore, filled when it is done. */
function ChoreCapsules({ chores, days, id, today }: { chores: ChoresToday; days: Days | undefined; id: number; today: string }) {
  const tasks = days?.sources.find((source) => source.id === id && source.status === 'ok')?.tasks;
  if (!tasks) return null;
  return (
    <div className="caps" aria-hidden="true">
      {daysAround(today).map((day) => {
        const now = day === today;
        const done = now ? chores.done : tasks.filter((task) => task.day === day && task.done).length;
        const all = now ? chores.done + chores.due_count : tasks.filter((task) => task.day === day).length;
        // Three fit; more of them share the three by how far the day is
        const filled = all > 3 ? Math.floor((done / all) * 3) : done;
        return <span key={day} className={now ? 'now' : undefined}>{Array.from({ length: Math.min(all, 3) }, (_, index) => <i key={index} {...cell(index < filled ? 1 : 0)} />)}</span>;
      })}
    </div>
  );
}

function ChoresTile({ chores, days, id, today }: { chores: ChoresToday; days: Days | undefined; id: number; today: string }) {
  const t = useT();
  return (
    <>
      <div>
        <p className="fig"><b>{chores.due_count}</b> <small>{t.today.openWord}</small></p>
        {chores.due_count === 0 ? <p className="sub">{chores.done > 0 ? t.today.allChoresDone : t.today.noChoresDue}</p> : chores.overdue_count > 0 && <p className="sub late">{t.today.overdueCount(chores.overdue_count)}</p>}
      </div>
      <ChoreCapsules chores={chores} days={days} id={id} today={today} />
    </>
  );
}

function FoodTile({ kitchen, day }: { kitchen: KitchenToday; day: string }) {
  const t = useT();
  const f = useFormat();
  const next = kitchen.meals.find((meal) => !meal.done);
  const expiring = expiringLine(kitchen, day, t, f);
  return (
    <>
      <svg className="steam" viewBox="0 0 92 100" aria-hidden="true">
        <linearGradient id="steam" x1="0" y1="1" x2="0" y2="0"><stop className="a" /><stop offset=".55" className="b" /><stop offset="1" className="b" stopOpacity="0" /></linearGradient>
        {next && Array.from({ length: 7 }, (_, i) => (
          <path key={i} style={{ animationDelay: `${i * 90}ms`, opacity: 1 - Math.abs(i - 3) * 0.24 }} d={`M${28 + i * 6} 98C${4 + i * 9} 74 ${70 - i * 3} 58 ${34 + i * 6} 34S${50 + i * 4} 12 ${44 + i * 5} 0`} />
        ))}
      </svg>
      <div>
        <p className="txt">{next ? (next.title ?? t.today.mealKind(next.kind)) : kitchen.meals.length > 0 ? t.today.allEaten : t.today.nothingPlanned}</p>
        {next && <p className="sub">{joined([next.slot, next.kind === 'leftovers' && next.title !== null && t.today.leftovers])}</p>}
        {expiring && <p className="sub late">{expiring}</p>}
      </div>
    </>
  );
}

function ShoppingTile({ kitchen }: { kitchen: KitchenToday }) {
  const t = useT();
  const open = kitchen.shopping.filter((item) => !item.checked);
  return (
    <>
      <p className="fig"><b>{kitchen.shopping_count}</b> <small>{t.today.things(kitchen.shopping_count)}</small></p>
      {open.length > 0 ? <ul className="names">{open.slice(0, 3).map((item, index) => <li key={item.id ?? index}>{item.text}</li>)}</ul> : <p className="sub">{t.today.listEmpty}</p>}
    </>
  );
}

export function BalanceLine({ balance }: { balance: CarToday['balance'] }) {
  const t = useT();
  const f = useFormat();
  if (!balance) return null;
  if (balance.cents === 0) return <span>{t.today.balance.even}</span>;
  const owes = balance.cents < 0;
  return <span><b className="num">{owes ? '−' : '+'}{f.money(balance.cents, balance.currency)}</b> {owes ? t.today.balance.pay : t.today.balance.get}</span>;
}

function CarTile({ car, day }: { car: CarToday; day: string }) {
  const t = useT();
  const f = useFormat();
  return (
    <>
      <div className="headline">
        <p className="txt">{carLine(car, day, t, f)}</p>
        <p className="sub"><BalanceLine balance={car.balance} /></p>
      </div>
      <Lanes car={car} day={day} />
    </>
  );
}

export function Tiles({ sources, days, day, admin, onRetry, onOpen }: {
  sources: TodaySource[];
  days: Days | undefined;
  day: string;
  admin: boolean;
  onRetry: () => void;
  onOpen: (source: TodaySource, topic: SheetTopic) => void;
}) {
  const t = useT();
  const titles = t.today.cardTitle;
  const tiles: { key: string; topic: Topic; title: string; className?: string; open?: SheetTopic; source: TodaySource; body: ReactNode }[] = [];
  for (const source of sources) {
    const add = (topic: SheetTopic, title: string, body: ReactNode, className?: string) => tiles.push({ key: `${topic}${source.id}`, topic, title, className, open: topic, source, body });
    if (source.habits) add('habits', titles.habits, <HabitsTile habits={source.habits} />);
    if (source.chores) add('chores', titles.chores, <ChoresTile chores={source.chores} days={days} id={source.id} today={day} />);
    if (source.kitchen) {
      add('food', titles.food, <FoodTile kitchen={source.kitchen} day={day} />, 'food');
      add('shopping', titles.shopping, <ShoppingTile kitchen={source.kitchen} />);
    }
    if (source.training) add('training', titles.training, <TrainingTile training={source.training} />);
    if (source.car) add('car', titles.car, <CarTile car={source.car} day={day} />, 'full');
    // A calendar has no tile of its own while it can be read: its events stand in the day
    if (source.kind === 'calendar' && source.status !== 'ok') tiles.push({ key: `e${source.id}`, topic: 'calendar', title: titles.calendar, className: 'full', source, body: <CalendarProblem source={source} admin={admin} onRetry={onRetry} /> });
    else if (source.status !== 'ok') {
      const [topic, title] = ({ pomale: ['habits', titles.habits], machma: ['chores', titles.chores], kochma: ['food', titles.kitchen], fahrma: ['car', titles.car], rennma: ['training', titles.training], calendar: ['calendar', titles.calendar] } as const)[source.kind];
      tiles.push({ key: `x${source.id}`, topic, title, className: 'full', source, body: <><Missing source={source} admin={admin} onRetry={onRetry} /><OpenLink source={source} /></> });
    }
  }
  if (tiles.length === 0) return null;
  // Two side by side; one that would stand alone in its row takes the whole of it
  let column = 0;
  return (
    <div className="tiles">
      {tiles.map(({ key, topic, title, className, open, source, body }, index) => {
        const full = className === 'full';
        const alone = !full && column === 0 && (index === tiles.length - 1 || tiles[index + 1].className === 'full');
        column = full || alone ? 0 : 1 - column;
        return <Tile key={key} topic={topic} title={title} className={[className, alone && 'alone'].filter(Boolean).join(' ')} order={index} onOpen={open && (() => onOpen(source, open))}>{body}</Tile>;
      })}
    </div>
  );
}

/** An app that says nothing here can still be opened. */
function OpenLink({ source }: { source: TodaySource }) {
  const t = useT();
  return <a className="into-app" href={appHref(source.open_url)}>{t.nav.openApp(source.name)}<ChevronRightIcon /></a>;
}

function CalendarProblem({ source, admin, onRetry }: { source: TodaySource; admin: boolean; onRetry: () => void }) {
  const t = useT();
  const mended = admin && source.reason !== 'timeout' && source.reason !== 'unreachable';
  return (
    <div className="state">
      <p><span className="badge warn">{t.today.calendarProblem.badge}</span></p>
      <p>{t.today.calendarProblem.text(source.name, source.reason ?? 'unreachable')}</p>
      {mended
        ? <Link className="button small" to="/admin?tab=apps">{t.today.missing.toAdmin}</Link>
        : <button type="button" className="button small" onClick={onRetry}>{t.common.retry}</button>}
    </div>
  );
}
