import type { DaysSource } from '../lib/types';
import { useT } from '../i18n';

/** Which apps and calendars say nothing about these days, and why as far as it helps. */
export function DaysMissing({ sources, onRetry }: { sources: DaysSource[]; onRetry: () => void }) {
  const t = useT();
  const silent = sources.filter((source) => source.status !== 'ok' && source.reason !== 'no_data');
  if (silent.length === 0) return null;
  const old = silent.filter((source) => source.reason === 'too_old');
  const other = silent.filter((source) => source.reason !== 'too_old');
  return (
    <div className="days-missing subtle small">
      {old.map((source) => <p key={source.id}>{t.days.tooOld(source.name, source.needs_version ?? '')}</p>)}
      {other.length > 0 && <p>{t.tasks.unread(other.map((source) => source.name))}</p>}
      {other.some((source) => source.status === 'error') && (
        <button type="button" className="button small" onClick={onRetry}>{t.common.retry}</button>
      )}
    </div>
  );
}
