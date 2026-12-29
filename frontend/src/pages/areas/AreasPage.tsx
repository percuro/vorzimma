import { Link } from 'react-router-dom';
import type { AppKind, TodaySource } from '../../lib/types';
import { useSession } from '../../hooks/useSession';
import { useFormat } from '../../hooks/useFormat';
import { useFrame } from '../../hooks/useFrame';
import { useToday } from '../../hooks/useToday';
import { useT, type Messages } from '../../i18n';
import { queryState } from '../../components/queryState';
import { Badge } from '../../components/Badge';
import { useAreaT, type AreaMessages } from '../../i18n/areas';
import { useSearchT } from '../../i18n/places';
import { AppMark } from '../../components/AppMark';
import { ChevronRightIcon, SearchIcon } from '../../components/Icons';
import type { Format } from '../../lib/format';
import { TOPIC, type Topic } from '../../lib/topics';
import { carNow } from '../../lib/car';
import { clockNow } from '../../lib/dates';
import { joined } from '../../lib/dayItems';
import { freeLine, nextDue, trainingLine, weekLine } from '../today/lines';
import { sharedLine } from '../today/open';
import { appHref } from '../../lib/openApp';
import { NoApps } from '../../components/NoApps';
import '../../styles/areas.css';

/** What an app says about today, in one line under the name of its area; `hide`: without amounts of money. */
function line(source: TodaySource, day: string, hide: boolean, t: Messages, f: Format): string {
  if (source.status !== 'ok') {
    if (source.reason === 'no_data' || source.reason === null) return '';
    const badge = t.today.missing.badge;
    return source.reason in badge ? badge[source.reason as keyof typeof badge] : badge.noAnswer;
  }
  const parts: string[] = [];
  if (source.kitchen) {
    const next = source.kitchen.meals.find((meal) => !meal.done && meal.title)?.title;
    if (next) parts.push(t.launcher.meal(next));
    const count = source.kitchen.shopping_count;
    if (count > 0) parts.push(`${count} ${t.today.shoppingWord(count)}`);
    if (!parts.length) parts.push(t.today.nothingPlanned);
  }
  if (source.training) parts.push(joined([trainingLine(source.training, t), weekLine(source.training, t)]));
  if (source.money) parts.push(joined([(!hide || !source.money.free) && freeLine(source.money, t, f), nextDue(source.money, day, t, f)]));
  if (source.shared) parts.push(sharedLine(source.shared, hide, t, f));
  if (source.car) {
    const car = carNow(source.car, `${day}T${clockNow()}`);
    for (const trip of car.out) parts.push(trip.mine ? t.launcher.myTrip(trip.car, f.short(trip.date)) : t.launcher.out(trip.car, trip.name, f.short(trip.date)));
    // Until when: with the day when that is not today
    const until = (ends: string) => (ends.slice(0, 10) === day ? f.clock(ends) : `${f.short(ends)} ${f.clock(ends)}`);
    for (const r of car.running) parts.push(r.mine ? t.launcher.reservedUntil(until(r.ends_at)) : t.launcher.takenUntil(r.car, r.name, until(r.ends_at)));
    const mine = car.later.find((r) => r.mine);
    if (mine) parts.push(t.launcher.reservedFrom(f.clock(mine.starts_at)));
    else if (car.later.length > 0) parts.push(t.launcher.reservations(car.later.length));
    if (car.free) parts.push(t.launcher.carFree);
  }
  return parts.join(' · ');
}

interface Area {
  to: string;
  topic: Topic;
  title: string;
  sources: TodaySource[];
}

/** The areas the household has apps for. Two apps of one kind are two areas, told apart by their names. */
function areasOf(sources: TodaySource[], w: AreaMessages): Area[] {
  const of = (...kinds: AppKind[]) => sources.filter((source) => kinds.includes(source.kind));
  const each = (kind: AppKind, to: string, title: string): Area[] => {
    const all = of(kind);
    return all.map((source) => ({ to: all.length > 1 ? `${to}?source=${source.id}` : to, topic: TOPIC[kind], title: all.length > 1 ? source.name : title, sources: [source] }));
  };
  const money = of('leistma', 'teilma');
  return [
    ...each('kochma', '/areas/food', w.food),
    ...each('fahrma', '/areas/car', w.car),
    ...(money.length > 0 ? [{ to: '/areas/money', topic: 'money' as const, title: w.money, sources: money }] : []),
    ...each('rennma', '/areas/training', w.training),
  ];
}

/** What one can do here beyond today, each area with its day in a line; below them the apps themselves. */
export function AreasPage() {
  const t = useT();
  const w = useAreaT();
  const f = useFormat();
  const me = useSession();
  const { today } = useToday();
  const frame = useFrame();
  const s = useSearchT();
  const waiting = queryState([today], today.data !== undefined);
  const head = <div className="page-head"><h1>{w.title}</h1></div>;
  if (waiting) return <>{head}{waiting}</>;
  const day = today.data!;
  // A calendar is no app: nothing to open
  const apps = day.sources.filter((source) => source.kind !== 'calendar');
  if (apps.length === 0) return <>{head}<NoApps admin={me.role === 'admin'} /></>;
  const areas = areasOf(apps, w);
  return (
    <>
      {head}
      {/* Who comes here looks for something: the same search as behind the magnifier, in words */}
      {frame && <button type="button" className="find" onClick={frame.search}><SearchIcon />{s.title}</button>}
      {areas.length > 0 && (
        <nav aria-label={w.title}>
          <ul className="group launcher">
            {areas.map((area) => {
              const meta = joined(area.sources.map((source) => line(source, day.date, me.hide_amounts, t, f)));
              return (
                <li key={area.to}>
                  <Link className="row" to={area.to} viewTransition>
                    <Badge topic={area.topic} />
                    <span className="main">
                      <span className="title">{area.title}</span>
                      {meta && <span className="meta">{meta}</span>}
                    </span>
                    <ChevronRightIcon />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
      <nav aria-labelledby="apps-title">
        <h2 className="label" id="apps-title">{w.apps}</h2>
        <ul className="group launcher">
          {apps.map((source) => {
            const fault = source.status === 'ok' ? '' : line(source, day.date, true, t, f);
            return (
              <li key={source.id}>
                <a className="row" href={appHref(source.open_url)} title={t.nav.openApp(source.name)}>
                  <AppMark kind={source.kind} />
                  <span className="main">
                    <span className="title">{source.name}</span>
                    {fault && <span className="meta">{fault}</span>}
                  </span>
                  <ChevronRightIcon />
                </a>
              </li>
            );
          })}
        </ul>
        <p className="foot">{t.launcher.hint}</p>
      </nav>
    </>
  );
}
