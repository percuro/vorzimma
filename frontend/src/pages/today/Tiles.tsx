import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { CarToday, KitchenToday, TodaySource } from '../../lib/types';
import { useT } from '../../i18n';
import { useFormat } from '../../hooks/useFormat';
import { useSession } from '../../hooks/useSession';
import { Badge } from '../../components/Badge';
import { ChevronRightIcon } from '../../components/Icons';
import type { Topic } from '../../lib/topics';
import { BalanceLine } from './BalanceLine';
import { Lanes } from './Lanes';
import { carLine, expiringLine, quietWords } from './lines';
import { MoneyTile } from './Money';
import { SharedTile } from './Shared';
import { spans } from './spans';
import { TrainingTile } from './Training';

type TileTopic = Extract<Topic, 'shopping' | 'shared' | 'car' | 'training' | 'money'>;

/** One thing at a glance, each with its own instrument. A tap anywhere leads to its area. */
function Tile({ topic, title, to, className, style, children }: { topic: Topic; title: string; to: string; className: string; style: CSSProperties; children: ReactNode }) {
  const t = useT();
  return (
    <section className={`tile ${className}`} style={style} aria-label={title}>
      <h2 className="tile-head"><Badge topic={topic} />{title}</h2>
      {children}
      <Link className="cover" to={to} viewTransition aria-label={t.today.details(title)} />
    </section>
  );
}

function ShoppingTile({ kitchen, day }: { kitchen: KitchenToday; day: string }) {
  const t = useT();
  const f = useFormat();
  const open = kitchen.shopping.filter((item) => !item.checked);
  const expiring = expiringLine(kitchen, day, t, f);
  return (
    <>
      <p className="fig"><b>{kitchen.shopping_count}</b> <small>{t.today.things(kitchen.shopping_count)}</small></p>
      <div>
        {open.length > 0 ? <ul className="names">{open.slice(0, 3).map((item, index) => <li key={item.id ?? index}>{item.text}</li>)}</ul> : <p className="sub">{t.today.listEmpty}</p>}
        {expiring && <p className="sub late">{expiring}</p>}
      </div>
    </>
  );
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

/** Where a tile leads, and how many columns it needs to be read: the car, the training and the money have a scale. The small ones first, two of them share a row. */
const TILES: Record<TileTopic, { to: string; size: 1 | 2 }> = {
  shopping: { to: '/areas/food?show=shopping', size: 1 },
  shared: { to: '/areas/money', size: 1 },
  car: { to: '/areas/car', size: 2 },
  training: { to: '/areas/training', size: 2 },
  money: { to: '/areas/money', size: 2 },
};
const ORDER = Object.keys(TILES) as TileTopic[];

/**
 * What the apps know beside the day: what is on today, to tick off or to eat, stands in its list and not
 * here again. One that has nothing to tell takes a row at the end instead of a tile.
 */
export function Tiles({ sources, day }: { sources: TodaySource[]; day: string }) {
  const t = useT();
  const f = useFormat();
  const titles = t.today.cardTitle;
  const all: { topic: TileTopic; source: TodaySource; words: string | null; body: ReactNode }[] = [];
  for (const source of sources) {
    const quiet = quietWords(source, day, t, f);
    const add = (topic: TileTopic, body: ReactNode) => all.push({ topic, source, words: quiet[topic] ?? null, body });
    if (source.kitchen) add('shopping', <ShoppingTile kitchen={source.kitchen} day={day} />);
    if (source.shared) add('shared', <SharedTile shared={source.shared} />);
    if (source.car) add('car', <CarTile car={source.car} day={day} />);
    if (source.training) add('training', <TrainingTile training={source.training} />);
    if (source.money) add('money', <MoneyTile money={source.money} day={day} />);
  }
  all.sort((a, b) => ORDER.indexOf(a.topic) - ORDER.indexOf(b.topic));
  const tiles = all.filter((entry) => entry.words === null);
  const quiet = all.filter((entry) => entry.words !== null);
  const columns = spans(tiles.map(({ topic }) => TILES[topic].size), 2);
  return (
    <>
      {tiles.length > 0 && (
        <div className="tiles">
          {tiles.map(({ topic, source, body }, index) => (
            <Tile key={`${topic}${source.id}`} topic={topic} title={titles[topic]} to={TILES[topic].to} className={TILES[topic].size === 2 ? `${topic} broad` : topic} style={{ '--n': index, '--two': columns[index] } as CSSProperties}>{body}</Tile>
          ))}
        </div>
      )}
      {quiet.length > 0 && (
        <ul className="group quiet">
          {quiet.map(({ topic, source, words }) => (
            <li key={`${topic}${source.id}`}>
              <Link className="row" to={TILES[topic].to} viewTransition>
                <Badge topic={topic} />
                <span className="main"><span className="title">{titles[topic]}</span><span className="meta">{words}</span></span>
                <ChevronRightIcon />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
