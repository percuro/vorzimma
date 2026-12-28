import { useState } from 'react';
import type { TodaySource } from '../../lib/types';
import type { KitchenWeek, PlanEntry } from '../../lib/areaTypes';
import { useT } from '../../i18n';
import { useAreaT } from '../../i18n/areas';
import { useAddress } from '../../hooks/useAddress';
import { allows, useArea } from '../../hooks/useArea';
import { useAreaSource } from '../../hooks/useAreaSource';
import { useFormat } from '../../hooks/useFormat';
import { useSession } from '../../hooks/useSession';
import { useShopping } from '../../hooks/useShopping';
import { useSwipe } from '../../hooks/useSwipe';
import { Badge } from '../../components/Badge';
import { CheckIcon, PlusIcon } from '../../components/Icons';
import { queryState } from '../../components/queryState';
import { addDays, mondayOf, validDay, weekNumber } from '../../lib/dates';
import { joined } from '../../lib/dayItems';
import { appHref } from '../../lib/openApp';
import { PeriodHead } from '../days/PeriodHead';
import { OpenApp } from '../today/AppLinks';
import { expiringLine } from '../today/lines';
import { MealForm } from './MealForm';
import { MealSheet } from './MealSheet';
import { AreaHead, ConnectHint } from './shared';
import { ShoppingPart } from './ShoppingPart';
import '../../styles/days.css';
import '../../styles/areas.css';

/** The kitchen's week and its shopping list. */
export function FoodPage() {
  const w = useAreaT();
  const { title, source, day, state } = useAreaSource('kochma', w.food);
  const [params] = useAddress();
  if (state !== null) return <><AreaHead title={title} />{state}</>;
  const Part = params.get('show') === 'shopping' ? Shopping : Plan;
  return <Part title={title} source={source} day={day} />;
}

interface Props {
  title: string;
  source: TodaySource;
  day: string;
}

/** The plan or the list; the other one is the same place seen differently, so back leaves the page. */
function PartChoice({ shopping }: { shopping: boolean }) {
  const w = useAreaT();
  const [, change] = useAddress();
  const show = (value: string | null) => change({ show: value, from: null }, { replace: true });
  return (
    <div className="chips" role="group" aria-label={w.show}>
      <button type="button" className="chip" aria-pressed={!shopping} onClick={() => shopping && show(null)}>{w.plan}</button>
      <button type="button" className="chip" aria-pressed={shopping} onClick={() => shopping || show('shopping')}>{w.shopping}</button>
    </div>
  );
}

function Shopping({ title, source }: Props) {
  const w = useAreaT();
  const shopping = useShopping(source);
  const open = shopping.list.data?.items.filter((line) => !line.checked).length;
  return (
    <div className="single">
      <PeriodHead title={title} period={open === undefined ? '' : w.onList(open)} view={<PartChoice shopping />} />
      <ShoppingPart source={source} shopping={shopping} />
      <OpenApp source={source} path={source.kitchen?.shopping_path} />
    </div>
  );
}

function Plan({ title, source, day }: Props) {
  const t = useT();
  const w = useAreaT();
  const f = useFormat();
  const me = useSession();
  const [params, change] = useAddress();
  const start = mondayOf(validDay(params.get('from')) ?? me.today);
  const week = useArea<KitchenWeek>(source, `meals?week=${start}`);
  const today = week.data?.today ?? me.today;
  const thisWeek = mondayOf(today);
  const [adding, setAdding] = useState<string | null>(null);
  const [opened, setOpened] = useState<PlanEntry | null>(null);
  const editable = allows(source, 'kitchen');
  const end = addDays(start, 6);
  const [before, after] = [addDays(start, -7), addDays(start, 7)];
  const go = (monday: string) => change({ from: monday === thisWeek ? null : monday });
  const { ref, glide } = useSwipe<HTMLDivElement>((direction) => () => go(direction > 0 ? after : before));
  const year = start.slice(0, 4) === today.slice(0, 4) ? '' : ` ${end.slice(0, 4)}`;
  const soon = source.kitchen && start === thisWeek && expiringLine(source.kitchen, day, t, f);
  return (
    <>
      <PeriodHead
        title={title}
        view={<PartChoice shopping={false} />}
        period={`${f.range(start, end)}${year} · ${t.week.number(weekNumber(start))}`}
        before={{ label: t.week.before(weekNumber(before)), onTurn: () => glide(-1, () => go(before)) }}
        after={{ label: t.week.after(weekNumber(after)), onTurn: () => glide(1, () => go(after)) }}
        now={start === thisWeek ? null : { label: t.week.current, onTurn: () => glide(start < today ? 1 : -1, () => go(thisWeek)) }}
      />
      {soon && <p className="foot">{soon}</p>}
      <div className="leaf" ref={ref}>
        {queryState([week], week.data !== undefined) ?? (
          <ol className="agenda meals">
            {Array.from({ length: 7 }, (_, index) => addDays(start, index)).map((date) => {
              const entries = week.data!.entries.filter((entry) => entry.day === date);
              return (
                <li key={date} className={date === today ? 'now' : date < today ? 'past' : undefined} aria-current={date === today ? 'date' : undefined}>
                  <h2>
                    <span className="sr-only">{f.long(date)}</span>
                    <span className="wd" aria-hidden="true">{f.weekday(date)}</span>
                    <span className="nr" aria-hidden="true">{Number(date.slice(8))}</span>
                  </h2>
                  <div>
                    {entries.length > 0
                      ? <ul>{entries.map((entry) => <li key={entry.id}><Meal source={source} entry={entry} week={week.data!} onOpen={editable && !entry.done ? () => setOpened(entry) : null} /></li>)}</ul>
                      : <p className="beside">{w.nothing}</p>}
                  </div>
                  {editable && <button type="button" className="icon-button" aria-label={w.planFor(f.long(date))} onClick={() => setAdding(date)}><PlusIcon /></button>}
                </li>
              );
            })}
          </ol>
        )}
      </div>
      {!editable && <ConnectHint source={source}>{w.connectFood}</ConnectHint>}
      <OpenApp source={source} />
      {adding && <MealForm source={source} day={adding} onClose={() => setAdding(null)} />}
      {opened && <MealSheet source={source} entry={opened} slots={week.data?.slots ?? []} onClose={() => setOpened(null)} />}
    </>
  );
}

/** A meal of the week. It opens to be changed, or with its recipe in kochma once it is eaten. */
function Meal({ source, entry, week, onOpen }: { source: TodaySource; entry: PlanEntry; week: KitchenWeek; onOpen: (() => void) | null }) {
  const t = useT();
  const w = useAreaT();
  const className = entry.done ? 'entry done' : 'entry';
  const slot = week.slots.find(({ id }) => id === entry.slot_id)?.name;
  const content = (
    <>
      <Badge topic="food" />
      <span className="title">{entry.title ?? w.meal}</span>
      {entry.done && <span className="sr-only">, {t.today.eaten}</span>}
      <span className="time">{joined([slot, entry.kind === 'leftovers' && t.today.leftovers, entry.servings !== null && w.servingsOf(entry.servings)])}</span>
      {entry.done && <CheckIcon />}
    </>
  );
  if (onOpen) return <button type="button" className={className} onClick={onOpen}>{content}</button>;
  if (entry.path) return <a className={className} href={appHref(source.open_url, entry.path)}>{content}<span className="sr-only">, {t.nav.openApp(source.name)}</span></a>;
  return <span className={className}>{content}</span>;
}
