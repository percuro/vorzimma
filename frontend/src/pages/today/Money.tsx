import type { CSSProperties } from 'react';
import type { MoneyFree, MoneyToday } from '../../lib/types';
import { useT } from '../../i18n';
import { useFormat } from '../../hooks/useFormat';
import { useSession } from '../../hooks/useSession';
import { addDays, daysBetween } from '../../lib/dates';
import { joined } from '../../lib/dayItems';
import { freeDetails, freeWords, nextDue } from './lines';

/** The days until payday or the end of the month, a stroke for each: tall where something goes off, payday itself at the end. */
function Strip({ free, due, day }: { free: MoneyFree; due: MoneyToday['due']; day: string }) {
  const t = useT();
  const f = useFormat();
  const left = daysBetween(day, free.until);
  if (left < 1) return null;
  const on = new Set(due.map((item) => item.day));
  return (
    <div className="until" style={{ '--n': left + 1 } as CSSProperties} aria-hidden="true">
      <div>
        {Array.from({ length: left }, (_, index) => <i key={index} className={on.has(addDays(day, index)) ? 'due' : undefined} />)}
        {free.until_payday && <i className="then" />}
      </div>
      <p className="scale"><span>{t.today.dueToday}</span><span>{f.short(free.until_payday ? free.until : addDays(free.until, -1))}</span></p>
    </div>
  );
}

export function MoneyTile({ money, day }: { money: MoneyToday; day: string }) {
  const t = useT();
  const f = useFormat();
  const { hide_amounts: hidden } = useSession();
  const { free, due } = money;
  const next = nextDue(money, day, t, f);
  if (!free) {
    return (
      <div>
        <p className="txt">{t.money.noStanding}</p>
        <p className="sub">{next ? t.money.next(next) : t.money.noStandingText}</p>
      </div>
    );
  }
  return (
    <>
      <div>
        {hidden
          ? <p className="fig"><b className="veiled" aria-hidden="true" /><span className="sr-only">{t.money.hidden}</span> <small>{t.money.until(free.until_payday)}</small></p>
          : <p className="fig"><b>{f.euros(free.cents)}</b> <small>{freeWords(free, t)}</small></p>}
        <p className="sub">{joined([!hidden && freeDetails(free, day, t, f), next ? t.money.next(next) : t.money.nothingDue])}</p>
      </div>
      <Strip free={free} due={due} day={day} />
    </>
  );
}
