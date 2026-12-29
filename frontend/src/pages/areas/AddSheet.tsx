import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAreaT } from '../../i18n/areas';
import { Badge } from '../../components/Badge';
import { ChevronRightIcon, PlusIcon } from '../../components/Icons';
import { Sheet } from '../../components/Sheet';
import { AddLine } from '../today/AddLine';
import { asItStands, type Addable, type Adding } from '../../lib/adding';
import type { Topic } from '../../lib/topics';
import { ExpenseForm } from './ExpenseForm';
import { MealForm } from './MealForm';
import { ReservationForm } from './ReservationForm';
import { ShoppingSheet } from './ShoppingSheet';
import { TaskForm } from './TaskForm';
import '../../styles/areas.css';

const SIGN: Record<Adding, Topic> = { shopping: 'shopping', meal: 'food', reservation: 'car', task: 'chores', expense: 'shared' };

/**
 * Behind the "+" of every page: what to put into which app. The form takes the place of the choice within
 * the same tap, so that a phone brings up its keyboard. Where there is nothing to choose, it opens at once.
 * What is put in most often, a thing to buy, has its line right here; the line does not take the focus, or
 * the keyboard would cover the rest. `day`: the one the person is looking at.
 */
export function AddSheet({ can, more, day, onClose }: { can: Addable[]; more: boolean; day?: string; onClose: () => void }) {
  const w = useAreaT();
  const [chosen, setChosen] = useState<Addable | null>(!more && can.length === 1 ? can[0]! : null);
  if (chosen) return <AddForm {...asItStands(chosen, can)} day={day} onClose={onClose} />;
  const lists = can.filter(({ what }) => what === 'shopping');
  const list = lists.length === 1 ? lists[0]! : null;
  return (
    <Sheet name={w.add} title={w.addWhat} onClose={onClose}>
      {list && <AddLine source={list.source} />}
      <ul className="group">
        {can.filter((entry) => entry !== list).map((entry) => (
          <li key={`${entry.what}${entry.source.id}`}>
            <button type="button" className="row" onClick={() => setChosen(entry)}>
              <Badge topic={SIGN[entry.what]} />
              <span className="main">
                <span className="title">{w[entry.what]}</span>
                <span className="meta">{can.filter(({ what }) => what === entry.what).length > 1 ? entry.source.name : w.addText[entry.what]}</span>
              </span>
              <ChevronRightIcon />
            </button>
          </li>
        ))}
        {more && (
          <li>
            <Link className="row" to="/profile" onClick={onClose}>
              <PlusIcon />
              <span className="main"><span className="title">{w.connectMore}</span><span className="meta">{w.connectMoreText}</span></span>
              <ChevronRightIcon />
            </Link>
          </li>
        )}
      </ul>
    </Sheet>
  );
}

/** The form for one of them, in its own sheet. */
export function AddForm({ what, source, day, onClose }: Addable & { day?: string; onClose: () => void }) {
  if (what === 'meal') return <MealForm source={source} day={day} onClose={onClose} />;
  if (what === 'reservation') return <ReservationForm source={source} day={day} onClose={onClose} />;
  if (what === 'task') return <TaskForm source={source} day={day} onClose={onClose} />;
  if (what === 'expense') return <ExpenseForm source={source} onClose={onClose} />;
  return source.kitchen && <ShoppingSheet source={source} kitchen={source.kitchen} onClose={onClose} />;
}
