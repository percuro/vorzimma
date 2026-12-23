import { useT } from '../i18n';
import { queryState } from '../components/queryState';
import { GalaxyView } from '../galaxy/GalaxyView';
import { useSession } from '../hooks/useSession';
import { useWorkouts } from '../hooks/useWorkouts';
import { Missing } from './today/Missing';
import '../styles/galaxy.css';

/** All workouts of the person as a galaxy; without any it is an ordinary page that says why. */
export function GalaxyPage() {
  const t = useT();
  const me = useSession();
  const { workouts, retry } = useWorkouts();
  const source = workouts.data?.source;
  if (source?.status === 'ok' && source.workouts.length > 0) return <GalaxyView source={source} />;
  return (
    <>
      <h1>{t.galaxy.title}</h1>
      {queryState([workouts], workouts.data !== undefined) ?? (
        <div className="card">
          {!source ? <p>{t.galaxy.noApp}</p>
            : source.status === 'ok' ? <p>{t.galaxy.empty}</p>
              : source.reason === 'too_old' ? <p>{t.days.tooOld(source.name, source.needs_version ?? '')}</p>
                : <Missing source={{ ...source, kind: 'rennma' }} admin={me.role === 'admin'} onRetry={retry} />}
        </div>
      )}
    </>
  );
}
