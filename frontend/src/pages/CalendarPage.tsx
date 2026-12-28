import { useSearchParams } from 'react-router-dom';
import { MonthView } from './days/MonthView';
import { WeekView } from './days/WeekView';
import '../styles/days.css';

/** What the apps and calendars say about the days: a week, or a month with one of its days in full
 * (?view=month). Each keeps its place in the address, so a link leads to it. */
export function CalendarPage() {
  const [params] = useSearchParams();
  return params.get('view') === 'month' ? <MonthView /> : <WeekView />;
}
