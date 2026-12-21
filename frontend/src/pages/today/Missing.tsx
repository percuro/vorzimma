import { Link } from 'react-router-dom';
import type { TodaySource } from '../../lib/types';
import { useT } from '../../i18n';

/** What an app could not tell: no key yet, no answer, or no data for the overview at all. */
export function Missing({ source, admin, onRetry }: { source: Pick<TodaySource, 'name' | 'reason' | 'key_holder'>; admin: boolean; onRetry: () => void }) {
  const t = useT();
  const m = t.today.missing;
  switch (source.reason) {
    case 'no_data':
      return <p className="foot">{m.noData}</p>;
    case 'no_key':
    case 'unauthorized':
    case 'key_unreadable':
      return (
        <div className="state">
          <p><span className={source.reason === 'no_key' ? 'badge info' : 'badge warn'}>{m.badge[source.reason]}</span></p>
          <p>{source.key_holder === 'household' ? m.householdKeyText[source.reason](source.name) : m.keyText[source.reason](source.name)}</p>
          {source.key_holder === 'person' && <Link className="button small" to="/profile#keys">{m.toProfile}</Link>}
          {source.key_holder === 'household' && admin && <Link className="button small" to="/admin?tab=apps">{m.toAdmin}</Link>}
        </div>
      );
    case 'no_household_key':
    case 'no_group':
      return (
        <div className="state">
          <p><span className="badge info">{m.badge[source.reason]}</span></p>
          <p>{admin ? m.adminSetsUp(source.name) : m.askAdmin(source.name)}</p>
          {admin && <Link className="button small" to="/admin?tab=apps">{m.toAdmin}</Link>}
        </div>
      );
    default:
      return (
        <div className="state">
          <p><span className="badge warn">{m.badge[source.reason === 'invalid' ? 'invalid' : 'noAnswer']}</span></p>
          <p>{source.reason === 'invalid' ? m.invalid(source.name) : m.noAnswer(source.name)}</p>
          <button type="button" className="button small" onClick={onRetry}>{t.common.retry}</button>
        </div>
      );
  }
}
