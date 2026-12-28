import { Suspense } from 'react';
import { Link } from 'react-router-dom';
import type { TrainingToday } from '../../lib/types';
import { useT } from '../../i18n';
import { useAreaT } from '../../i18n/areas';
import { useAreaSource } from '../../hooks/useAreaSource';
import { ChevronRightIcon } from '../../components/Icons';
import { MiniSky } from '../../galaxy/lazyMini';
import { joined } from '../../lib/dayItems';
import { OpenApp } from '../today/AppLinks';
import { adviceLine, balanceWord, trainingLine, weekLine } from '../today/lines';
import { TrainingDetails } from '../today/Training';
import { AreaHead } from './shared';
import '../../styles/areas.css';

/** The training as rennma sees it: to read; recording and feeling are entered there. */
export function TrainingPage() {
  const w = useAreaT();
  const { title, source, state } = useAreaSource('rennma', w.training);
  if (state !== null) return <><AreaHead title={title} />{state}</>;
  return (
    <div className="single">
      <AreaHead title={title} />
      {source.training && (
        <>
          <Standing training={source.training} />
          <TrainingDetails source={source} training={source.training} />
        </>
      )}
      <OpenApp source={source} />
    </div>
  );
}

function Standing({ training }: { training: TrainingToday }) {
  const t = useT();
  const { goal, readiness } = training;
  // The balance has weighed the recovery already: one of the two is enough
  const state = balanceWord(training, t) ?? (adviceLine(training, t) || (readiness && t.training.readiness[readiness]));
  const details = joined([weekLine(training, t), state, goal && t.training.daysLeft(goal.days_left, goal.name)]);
  return (
    <>
      <p className="txt says">{trainingLine(training, t)}</p>
      {details && <p className="foot">{details}</p>}
      <Link className="sky-link" to="/galaxy"><Suspense><MiniSky /></Suspense><span>{t.galaxy.enter}<ChevronRightIcon /></span></Link>
    </>
  );
}
