import type { KitchenToday, TodaySource } from '../../lib/types';
import { useT } from '../../i18n';
import { shoppingEntry, useTick } from '../../hooks/useTick';
import { Badge } from '../../components/Badge';
import { Sheet } from '../../components/Sheet';
import { TickRow } from '../../components/Tick';
import { AddLine } from '../today/AddLine';
import { OpenApp } from '../today/AppLinks';

/** One more thing for the shopping list, with what is on it already. */
export function ShoppingSheet({ source, kitchen, onClose }: { source: TodaySource; kitchen: KitchenToday; onClose: () => void }) {
  const t = useT();
  const { setBought } = useTick();
  const more = kitchen.shopping_count - kitchen.shopping.filter((item) => !item.checked).length;
  return (
    <Sheet name={t.today.shoppingList} title={kitchen.shopping_count > 0 ? `${kitchen.shopping_count} ${t.today.things(kitchen.shopping_count)}` : t.today.listEmpty} onClose={onClose}>
      <AddLine source={source} first />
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
