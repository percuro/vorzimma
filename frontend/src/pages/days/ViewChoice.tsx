import { useSearchParams } from 'react-router-dom';
import { useT } from '../../i18n';

/** A week or a month; the other view opens on `day`. */
export function ViewChoice({ month, day, today }: { month: boolean; day: string; today: string }) {
  const t = useT();
  const [, setParams] = useSearchParams();
  // The same place seen differently: back leaves the calendar
  const show = (view: 'week' | 'month') => {
    const params: Record<string, string> = view === 'month' ? { view } : {};
    if (day !== today) params[view === 'month' ? 'day' : 'from'] = day;
    setParams(params, { replace: true });
  };
  return (
    <div className="chips" role="group" aria-label={t.planner.views}>
      <button type="button" className="chip" aria-pressed={!month} onClick={() => month && show('week')}>{t.week.title}</button>
      <button type="button" className="chip" aria-pressed={month} onClick={() => month || show('month')}>{t.planner.month}</button>
    </div>
  );
}
