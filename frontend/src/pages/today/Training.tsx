import { Suspense, type CSSProperties } from 'react';
import type { TodaySource, TrainingToday } from '../../lib/types';
import { useT } from '../../i18n';
import { useFormat } from '../../hooks/useFormat';
import { Badge } from '../../components/Badge';
import { joined, sessionMeta, sessionTitle } from '../../lib/dayItems';
import { trainingLine, weekLine } from './lines';
import { MiniSky } from '../../galaxy/lazyMini';
import { appHref } from '../../lib/openApp';
import { ChevronRightIcon } from '../../components/Icons';

const sum = (days: TrainingToday['last_days']) => days.reduce((minutes, day) => minutes + day.minutes, 0);

/** Four weeks as strokes, one per day, as tall as the day was long; today at the end. */
export function Strokes({ training }: { training: TrainingToday }) {
  const t = useT();
  const f = useFormat();
  const days = training.last_days;
  if (sum(days) === 0) return null;
  const most = Math.max(...days.map((day) => day.minutes));
  const weeks = [0, 7, 14, 21].map((start) => days.slice(start, start + 7));
  return (
    <>
      <div className="strokes" aria-hidden="true">
        {days.map((day, index) => <i key={day.date} className={index === days.length - 1 ? 'now' : undefined} style={{ '--v': day.minutes / most } as CSSProperties} />)}
      </div>
      <p className="sr-only">{t.training.fourWeeks}: {weeks.map((week) => t.training.weekSum(f.short(week[0].date), t.training.time(sum(week)))).join(', ')}</p>
    </>
  );
}

export function TrainingTile({ training }: { training: TrainingToday }) {
  const t = useT();
  const f = useFormat();
  const first = training.sessions[0];
  return (
    <>
      <Suspense><MiniSky /></Suspense>
      <div>
        <p className="txt">{trainingLine(training, t)}</p>
        <p className="sub">{first ? joined([first.done && t.training.allDone, sessionMeta(first, t, f)]) : weekLine(training, t)}</p>
      </div>
      <Strokes training={training} />
    </>
  );
}

export function TrainingDetails({ source, training }: { source: TodaySource; training: TrainingToday }) {
  const t = useT();
  const f = useFormat();
  return (
    <>
      {training.sessions.length > 0 && (
        <ul className="group">
          {training.sessions.map((session, index) => {
            const inner = <><Badge topic="training" /><span className="main"><span className="title">{sessionTitle(session, t)}</span><span className="meta">{joined([session.done && t.training.allDone, sessionMeta(session, t, f)])}</span></span></>;
            return session.path
              ? <li key={index}><a className="row" href={appHref(source.open_url, session.path)}>{inner}<span className="sr-only">{t.nav.openApp(source.name)}</span><ChevronRightIcon /></a></li>
              : <li key={index} className="row">{inner}</li>;
          })}
        </ul>
      )}
      {sum(training.last_days) > 0 && <><h3>{t.training.fourWeeks}</h3><Strokes training={training} /></>}
    </>
  );
}
