import type { CSSProperties } from 'react';
import type { SharedToday } from '../../lib/types';
import { useT } from '../../i18n';
import { useFormat } from '../../hooks/useFormat';
import { useSession } from '../../hooks/useSession';
import { openLine } from './open';

/** The beer mat of the first currency: the piece the person gets back beside the one they owe. Not for one amount alone, which is all of it. */
function Mat({ open }: SharedToday) {
  const ours = open.filter((item) => item.currency === open[0].currency);
  if (ours.length < 2) return null;
  const all = ours.reduce((sum, item) => sum + item.cents, 0);
  const mine = ours.reduce((sum, item) => sum + (item.to_me ? item.cents : 0), 0);
  return <i className="mat" style={{ '--p': `${(mine / all) * 100}%` } as CSSProperties} aria-hidden="true" />;
}

/** What is open between the person and others in teilma. Which way it goes is said in words, never by a colour alone. */
export function SharedTile({ shared }: { shared: SharedToday }) {
  const t = useT();
  const f = useFormat();
  const { hide_amounts: hidden } = useSession();
  const [first, second, ...rest] = shared.open;
  if (!first) return <p className="txt">{t.shared.even}</p>;
  // Hidden, not even the way it goes is told
  if (hidden) return <p className="fig"><b className="veiled" aria-hidden="true" /><span className="sr-only">{t.money.hidden}</span> <small>{t.shared.open}</small></p>;
  return (
    <div className="on-mat">
      <div>
        <p className="fig amount"><b>{f.money(first.cents, first.currency)}</b> <small>{first.to_me ? t.shared.get : t.shared.owe}</small></p>
        {second && <p className="sub">{openLine(second, t, f)}{rest.length > 0 && ` ${t.shared.more(rest.length)}`}</p>}
      </div>
      <Mat open={shared.open} />
    </div>
  );
}
