import { useState, type CSSProperties } from 'react';
import type { WorkoutsSource } from '../lib/types';
import { useT } from '../i18n';
import { useFormat } from '../hooks/useFormat';
import { ChevronRightIcon } from '../components/Icons';
import { joined, sessionMeta } from '../lib/dayItems';
import { appHref } from '../lib/openApp';
import { LEVEL_COLOURS, type Star } from './space';

const STEP = 60;

/** The same workouts as rows, the newest first; each opens in its app. */
export function WorkoutList({ source, stars }: { source: WorkoutsSource; stars: Star[] }) {
  const t = useT();
  const f = useFormat();
  const [rows, setRows] = useState(STEP);
  if (stars.length === 0) return <p>{t.galaxy.none}</p>;
  const left = stars.length - rows;
  return (
    <>
      <ul className="group">
        {stars.slice(-rows).reverse().map(({ workout, level }) => (
          <li key={workout.id}>
            <a className="row" href={appHref(source.open_url, source.path.replace('{id}', String(workout.id)))}>
              <i className="star-dot" style={{ '--c': LEVEL_COLOURS[level] } as CSSProperties} />
              <span className="main">
                <span className="title">{t.training.sports[workout.sport]}, {t.galaxy.levels[level]}</span>
                <span className="meta">{joined([f.date(workout.date), sessionMeta({ minutes: workout.minutes, meters: workout.km === null ? null : workout.km * 1000 }, t, f)])}</span>
              </span>
              <ChevronRightIcon />
            </a>
          </li>
        ))}
      </ul>
      {left > 0 && <button type="button" className="gx-wide" onClick={() => setRows(rows + STEP)}>{t.galaxy.more(f.number(left))}</button>}
    </>
  );
}
