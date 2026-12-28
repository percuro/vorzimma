import { useId, useState } from 'react';
import type { MoneyToday, SharedToday, TodaySource } from '../../lib/types';
import type { SharedArea } from '../../lib/areaTypes';
import { useT } from '../../i18n';
import { useAreaT } from '../../i18n/areas';
import { allows, useArea } from '../../hooks/useArea';
import { useFormat } from '../../hooks/useFormat';
import { useSession } from '../../hooks/useSession';
import { useToday } from '../../hooks/useToday';
import { Badge } from '../../components/Badge';
import { HideAmounts } from '../../components/HideAmounts';
import { PlusIcon } from '../../components/Icons';
import { NoApps } from '../../components/NoApps';
import { queryState } from '../../components/queryState';
import { daysBetween } from '../../lib/dates';
import { joined } from '../../lib/dayItems';
import { LinkRow, OpenApp } from '../today/AppLinks';
import { freeDetails, freeLine } from '../today/lines';
import { Missing } from '../today/Missing';
import { openLine } from '../today/open';
import { ExpenseForm } from './ExpenseForm';
import { AreaHead, ConnectHint } from './shared';
import '../../styles/areas.css';

/** One's own money (leistma) beside the shared costs (teilma). Opened on purpose: the amounts are shown here even when Today hides them. */
export function MoneyPage() {
  const w = useAreaT();
  const me = useSession();
  const { today, retry } = useToday();
  const waiting = queryState([today], today.data !== undefined);
  if (waiting) return <><AreaHead title={w.money} />{waiting}</>;
  const { date: day, sources } = today.data!;
  const admin = me.role === 'admin';
  const [own, shared] = (['leistma', 'teilma'] as const).map((kind) => sources.filter((source) => source.kind === kind));
  if (own.length + shared.length === 0) return <><AreaHead title={w.money} />{sources.length === 0 ? <NoApps admin={admin} /> : <p className="empty">{w.noApp}</p>}</>;
  const missing = (source: TodaySource) => (source.status !== 'ok' && source.reason !== 'no_data' ? <Missing key={source.id} source={source} admin={admin} onRetry={retry} /> : null);
  return (
    <>
      <AreaHead title={w.money} />
      <div className={own.length + shared.length > 1 ? 'area-parts two' : 'area-parts'}>
        {own.map((source) => missing(source) ?? <Finances key={source.id} source={source} title={own.length > 1 ? source.name : w.finances} day={day} />)}
        {shared.map((source) => missing(source) ?? <SharedCosts key={source.id} source={source} title={shared.length > 1 ? source.name : w.sharedCosts} />)}
      </div>
      <HideAmounts />
    </>
  );
}

interface Props {
  source: TodaySource;
  title: string;
}

function Finances({ source, title, day }: Props & { day: string }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <div className="label-row"><h2 className="label" id={id}>{title}</h2></div>
      {source.money && <Standing source={source} money={source.money} day={day} />}
      <OpenApp source={source} />
    </section>
  );
}

function Standing({ source, money, day }: { source: TodaySource; money: MoneyToday; day: string }) {
  const t = useT();
  const f = useFormat();
  const { free, due } = money;
  const details = free ? freeDetails(free, day, t, f) : t.money.noStandingText;
  return (
    <>
      <p className="txt says">{freeLine(money, t, f)}</p>
      {details && <p className="foot">{details}</p>}
      {due.length > 0 ? (
        <>
          <h3 className="label">{t.money.due(!!free?.until_payday)}</h3>
          <ul className="group">
            {due.map((item, index) => (
              <LinkRow key={index} source={source} path={item.path}>
                <Badge topic="money" />
                <span className="main"><span className="title">{item.name}</span><span className="meta">{t.today.relativeDay(daysBetween(day, item.day), f.short(item.day))}</span></span>
                <span className="tail">{f.money(item.cents, 'EUR')}</span>
              </LinkRow>
            ))}
          </ul>
        </>
      ) : free && <p className="foot">{t.money.nothingDue}</p>}
    </>
  );
}

function SharedCosts({ source, title }: Props) {
  const w = useAreaT();
  const id = useId();
  const [entering, setEntering] = useState(false);
  const connected = allows(source, 'groups');
  return (
    <section aria-labelledby={id}>
      <div className="label-row">
        <h2 className="label" id={id}>{title}</h2>
        {connected && <button type="button" className="button small quiet" onClick={() => setEntering(true)}><PlusIcon />{w.enterExpense}</button>}
      </div>
      {connected ? <Balances source={source} /> : (
        <>
          {source.shared && <OpenAmounts shared={source.shared} />}
          <ConnectHint source={source}>{w.connectShared}</ConnectHint>
        </>
      )}
      <OpenApp source={source} />
      {entering && <ExpenseForm source={source} onClose={() => setEntering(false)} />}
    </section>
  );
}

/** With whom something is open, over all groups; behind it how each group stands. */
function Balances({ source }: { source: TodaySource }) {
  const t = useT();
  const w = useAreaT();
  const f = useFormat();
  const area = useArea<SharedArea>(source, 'shared');
  const waiting = queryState([area], area.data !== undefined);
  if (waiting) return waiting;
  const { groups, people } = area.data!;
  if (groups.length === 0) return <p className="empty">{w.noGroups}</p>;
  const open = people.filter((person) => person.cents !== 0);
  return (
    <>
      {open.length > 0 ? (
        <ul className="group">
          {open.map((person) => (
            <li key={`${person.user_id}${person.currency}`} className="row">
              <Badge topic="shared" />
              <span className="main"><span className="title">{person.display_name}</span><span className="meta">{person.cents > 0 ? w.owesYou : w.youOwe}</span></span>
              <span className="tail">{f.money(person.cents, person.currency)}</span>
            </li>
          ))}
        </ul>
      ) : <p className="empty">{t.shared.even}</p>}
      <details className="behind">
        <summary>{w.allBalances}</summary>
        {groups.map((group) => (
          <section key={group.id} aria-label={group.name}>
            <h3 className="label">{group.name}</h3>
            <ul className="group">
              {group.people.map(({ user_id, me, display_name, balance_cents: cents }) => (
                <li key={user_id} className="row">
                  <span className="main"><span className="title">{!me ? display_name : cents === 0 ? t.today.you : cents > 0 ? t.shared.youGet : t.shared.youOwe}</span></span>
                  <span className="tail">{cents === 0 ? w.isEven : joined([!me && (cents > 0 ? w.gets : w.owes), f.money(cents, group.currency)])}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </details>
    </>
  );
}

/** With a key that only knows the sums: each currency and way in a row. */
function OpenAmounts({ shared: { open } }: { shared: SharedToday }) {
  const t = useT();
  const f = useFormat();
  if (open.length === 0) return <p className="empty">{t.shared.even}</p>;
  // Something to get and something to owe in one currency: that is over several groups
  const both = open.some((item, index) => open.findIndex((other) => other.currency === item.currency) !== index);
  return (
    <>
      <p className="txt says">{openLine(open[0], t, f)}</p>
      {open.length > 1 && (
        <ul className="group">
          {open.map((item) => (
            <li key={`${item.currency}${item.to_me}`} className="row">
              <Badge topic="shared" />
              <span className="main"><span className="title">{item.to_me ? t.shared.youGet : t.shared.youOwe}</span></span>
              <span className="tail">{f.money(item.cents, item.currency)}</span>
            </li>
          ))}
        </ul>
      )}
      {both && <p className="foot">{t.shared.apart}</p>}
    </>
  );
}
