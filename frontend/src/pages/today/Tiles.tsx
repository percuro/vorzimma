import { Suspense, type CSSProperties, type ReactNode } from 'react';
import type { CarToday, ChoresToday, Days, HabitsToday, KitchenToday, TodaySource } from '../../lib/types';
import { useT } from '../../i18n';
import { useFormat } from '../../hooks/useFormat';
import { useSession } from '../../hooks/useSession';
import { Badge } from '../../components/Badge';
import type { Topic } from '../../lib/topics';
import { joined } from '../../lib/dayItems';
import { daysAround } from './entries';
import { Lanes } from './Lanes';
import { MoneyTile, SharedTile } from './lazyParts';
import { carLine, expiringLine } from './lines';
import { TrainingTile } from './Training';
import { spans } from './spans';

export type SheetTopic = Exclude<Topic, 'calendar'>;

/** One thing at a glance, each with its own instrument. A tap anywhere opens its sheet. */
function Tile({ topic, title, className, style, onOpen, children }: { topic: Topic; title: string; className: string; style: CSSProperties; onOpen: () => void; children: ReactNode }) {
  const t = useT();
  return (
    <section className={`tile ${className}`} style={style} aria-label={title}>
      <h2 className="tile-head"><Badge topic={topic} />{title}</h2>
      <Suspense>{children}</Suspense>
      <button type="button" className="cover" aria-label={t.today.details(title)} onClick={onOpen} />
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
  const { hide_amounts: hidden } = useSession();
  return (
    <>
      <div className="headline">
        <p className="txt">{carLine(car, day, t, f)}</p>
        {!hidden && <p className="sub"><BalanceLine balance={car.balance} /></p>}
      </div>
      <Lanes car={car} day={day} />
    </>
  );
}

/** What a tile needs to be read: the car, the training and the money have a scale that wants two columns. */
const SIZE: Record<SheetTopic, 1 | 2> = { habits: 1, chores: 1, food: 1, shopping: 1, training: 2, money: 2, shared: 1, car: 2 };

/** A tile per app that has something to say. `first`: the topic of what is on soon, it leads the rest. */
export function Tiles({ sources, days, day, first, onOpen }: {
  sources: TodaySource[];
  days: Days | undefined;
  day: string;
  first: Topic | null;
  onOpen: (source: TodaySource, topic: SheetTopic) => void;
}) {
  const titles = useT().today.cardTitle;
  const tiles: { topic: SheetTopic; source: TodaySource; body: ReactNode }[] = [];
  for (const source of sources) {
    const add = (topic: SheetTopic, body: ReactNode) => tiles.push({ topic, source, body });
    if (source.habits) add('habits', <HabitsTile habits={source.habits} />);
    if (source.chores) add('chores', <ChoresTile chores={source.chores} days={days} id={source.id} today={day} />);
    if (source.kitchen) {
      add('food', <FoodTile kitchen={source.kitchen} day={day} />);
      add('shopping', <ShoppingTile kitchen={source.kitchen} />);
    }
    if (source.training) add('training', <TrainingTile training={source.training} />);
    if (source.money) add('money', <MoneyTile money={source.money} day={day} />);
    if (source.shared) add('shared', <SharedTile shared={source.shared} />);
    if (source.car) add('car', <CarTile car={source.car} day={day} />);
  }
  if (tiles.length === 0) return null;
  tiles.sort((a, b) => Number(b.topic === first) - Number(a.topic === first));
  const sizes = tiles.map(({ topic }) => SIZE[topic]);
  const [two, four] = [spans(sizes, 2), spans(sizes, 4)];
  return (
    <div className="tiles">
      {tiles.map(({ topic, source, body }, index) => (
        <Tile key={`${topic}${source.id}`} topic={topic} title={titles[topic]} className={SIZE[topic] === 2 ? `${topic} broad` : topic} style={{ '--n': index, '--two': two[index], '--four': four[index] } as CSSProperties} onOpen={() => onOpen(source, topic)}>{body}</Tile>
      ))}
    </div>
  );
}
