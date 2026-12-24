import { Link } from 'react-router-dom';
import type { AppKind, TodaySource } from '../../lib/types';
import type { Topic } from '../../lib/topics';
import { useT } from '../../i18n';
import { Badge } from '../../components/Badge';
import { ChevronRightIcon } from '../../components/Icons';
import { keyPlace } from '../../lib/keyPlace';
import { appHref } from '../../lib/openApp';
import { faultOf, type Fault } from './fault';

function Mend({ action, source, onRetry }: { action: Fault['action']; source: Pick<TodaySource, 'id' | 'reason'>; onRetry: () => void }) {
  const t = useT();
  if (action === 'retry') return <button type="button" className="button small" onClick={onRetry}>{t.common.retry}</button>;
  if (action === 'profile') return <Link className="button small" to={keyPlace('profile', source.id)}>{t.today.missing.toProfile}</Link>;
  if (action === 'admin') return <Link className="button small" to={source.reason === 'no_group' ? `/admin?open=app-${source.id}-edit` : keyPlace('admin', source.id)}>{t.today.missing.toAdmin}</Link>;
  return null;
}

/** What an app could not tell, where it is the only thing on the page. */
export function Missing({ source, admin, onRetry }: { source: Pick<TodaySource, 'id' | 'kind' | 'name' | 'reason' | 'key_holder'>; admin: boolean; onRetry: () => void }) {
  const { badge, tone, text, action } = faultOf(source, admin, useT());
  if (!badge) return <p className="foot">{text}</p>;
  return (
    <div className="state">
      <p><span className={`badge ${tone}`}>{badge}</span></p>
      <p>{text}</p>
      <Mend action={action} source={source} onRetry={onRetry} />
    </div>
  );
}

const TOPIC_OF: Record<AppKind, Topic> = { pomale: 'habits', machma: 'chores', kochma: 'food', fahrma: 'car', rennma: 'training', leistma: 'money', calendar: 'calendar' };

/** Every app that said nothing today, a row each: what is wrong and the one thing to do about it. */
export function Faults({ sources, admin, onRetry }: { sources: TodaySource[]; admin: boolean; onRetry: () => void }) {
  const t = useT();
  const silent = sources.filter((source) => source.status !== 'ok');
  if (silent.length === 0) return null;
  const titles = t.today.cardTitle;
  return (
    <section className="plan faults" aria-labelledby="faults-title">
      <h2 id="faults-title">{t.today.faultsTitle}</h2>
      <ul className="group">
        {silent.map((source) => {
          const topic = TOPIC_OF[source.kind];
          const { badge, tone, text, action } = faultOf(source, admin, t);
          return (
            <li key={source.id} className="row">
              <Badge topic={topic} />
              <div className="main">
                <h3 className="title">{source.kind === 'kochma' ? titles.kitchen : titles[topic]}{badge && <span className={`badge ${tone}`}>{badge}</span>}</h3>
                <p className="meta">{text}</p>
                {(action || source.kind !== 'calendar') && (
                  <p className="mend">
                    <Mend action={action} source={source} onRetry={onRetry} />
                    {source.kind !== 'calendar' && <a className="into-app" href={appHref(source.open_url)}>{t.nav.openApp(source.name)}<ChevronRightIcon /></a>}
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
